<# : batch part, a comment to PowerShell
@echo off
rem mahMail render worker: real Classic Outlook renders for mahMail in this PC's browser.
rem One file, nothing to install, no token. Double-click it, or from a console:
rem   mahmail-outlook-worker.bat
rem   mahmail-outlook-worker.bat -WordWorkers 2 -NoOutlook
rem   mahmail-outlook-worker.bat -SelfTest      (render a sample with Word and open it)
rem It runs the PowerShell script below this header with Windows PowerShell 5.1.
setlocal
set "MAHMAIL_WORKER_FILE=%~f0"
rem Started from PowerShell 7 its module path leaks in, and Windows PowerShell can't load those modules.
set "PSModulePath="
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -STA -Command "& ([scriptblock]::Create([IO.File]::ReadAllText($env:MAHMAIL_WORKER_FILE))) %*"
set "MAHMAIL_RC=%errorlevel%"
if not "%MAHMAIL_RC%"=="0" if not defined MAHMAIL_NO_PAUSE pause
exit /b %MAHMAIL_RC%
: end of batch part #>
<#
.SYNOPSIS
  mahMail render worker: real Classic Outlook renders for the mahMail app,
  served to the browser on this PC from http://127.0.0.1:24818.

.DESCRIPTION
  Nothing to install, no admin rights, no token: Windows PowerShell 5.1,
  .NET 4.8, Office 2016+ (COM), Win32 and Windows' own PDF renderer.

  It listens on the loopback address only (other computers can't reach it)
  and answers only the mahMail app's own pages (the Origin header): any
  https://*.pugg.in address (mahmail.pugg.in, mamail.pugg.in, ...) and a copy
  served on this PC (localhost, 127.0.0.1 or [::1], any port). The browser on
  this PC sends the email; the worker sends the picture back.

  Two engines:
    word     Hidden Word copies open the email (an .htm file with its images
             beside it), export a PDF, and Windows.Data.Pdf turns it into one
             PNG on a separate thread while Word takes the next email. One
             Word copy stays open; more start only while emails wait (up to
             -WordWorkers, by default from the PC's cores and memory) and
             close after -IdleMinutes. Never touches your mailbox or screen.
    outlook  Opens the email (.eml) in Outlook itself, puts the window behind
             your other windows, captures the message body and scrolls down
             to stitch the whole email. One at a time.

  Ctrl+C stops it. Only Word processes this script started are closed. It
  never sends mail.

.EXAMPLE
  mahmail-outlook-worker.bat
.EXAMPLE
  mahmail-outlook-worker.bat -WordWorkers 2 -AllowOrigin https://staging.example.com
.EXAMPLE
  mahmail-outlook-worker.bat -SelfTest      # render a sample with Word and open the PNG
#>
[CmdletBinding()]
param(
  [ValidateRange(1024, 65535)][int]$Port = 24818,
  [string[]]$AllowOrigin = @(),
  [ValidateRange(0, 8)][int]$WordWorkers = 0,      # 0: from this PC's cores and memory
  [ValidateRange(0, 4)][int]$RasterWorkers = 0,    # PDF -> PNG threads beside Word; 0: from the cores
  [ValidateRange(1, 240)][int]$IdleMinutes = 10,   # extra Word copies close after this long without work
  [switch]$NoOutlook,
  [ValidateRange(1000, 60000)][int]$MaxHeightPx = 12000,
  [ValidateRange(0, 4096)][int]$CacheMB = 300,     # Word renders kept on disk; 0: none
  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Off

# The mahMail app's addresses: only their pages may use the worker.
$DefaultOrigins = @('https://mahmail.pugg.in', 'https://mamail.pugg.in')
$Version = '1.5'

# ---------------------------------------------------------------------------
# Native helpers (compiled once, shared by every runspace in this process).
# C# 5 only: Windows PowerShell 5.1 compiles with the .NET Framework compiler.
# ---------------------------------------------------------------------------
$NativeSource = @'
using System;
using System.Collections;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Net.Http;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

/* ---------------- HTTP on a loopback socket ---------------- */

public class MahRequest {
  public string Method = "";
  public string Path = "";
  public Dictionary<string, string> Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
  public byte[] Body = new byte[0];
  public bool TooLarge;
  public string Header(string name) { string v; return Headers.TryGetValue(name, out v) ? v : ""; }
}

public static class MahHttp {
  static int Find(byte[] buf, int len) {
    for (int i = 3; i < len; i++) if (buf[i - 3] == 13 && buf[i - 2] == 10 && buf[i - 1] == 13 && buf[i] == 10) return i - 3;
    return -1;
  }

  /// One request (Content-Length bodies only); null when the client went away or sent garbage.
  public static MahRequest Read(TcpClient client, int maxBody) {
    client.ReceiveTimeout = 20000;
    client.SendTimeout = 60000;
    NetworkStream s = client.GetStream();
    var head = new MemoryStream();
    var chunk = new byte[8192];
    int end = -1;
    while (end < 0) {
      int n = s.Read(chunk, 0, chunk.Length);
      if (n <= 0) return null;
      head.Write(chunk, 0, n);
      end = Find(head.GetBuffer(), (int)head.Length);
      if (end < 0 && head.Length > 65536) return null;
    }
    byte[] all = head.ToArray();
    string[] lines = Encoding.ASCII.GetString(all, 0, end).Split(new[] { "\r\n" }, StringSplitOptions.None);
    string[] first = lines[0].Split(' ');
    if (first.Length < 2) return null;
    var r = new MahRequest();
    r.Method = first[0].ToUpperInvariant();
    int q = first[1].IndexOf('?');
    r.Path = q >= 0 ? first[1].Substring(0, q) : first[1];
    for (int i = 1; i < lines.Length; i++) {
      int c = lines[i].IndexOf(':');
      if (c > 0) r.Headers[lines[i].Substring(0, c).Trim()] = lines[i].Substring(c + 1).Trim();
    }
    long len = 0;
    long.TryParse(r.Header("Content-Length"), out len);
    if (len < 0) return null;
    if (len > maxBody) { r.TooLarge = true; return r; }
    var body = new byte[len];
    int have = Math.Min((int)len, all.Length - (end + 4));
    Array.Copy(all, end + 4, body, 0, have);
    while (have < len) {
      int n = s.Read(body, have, (int)len - have);
      if (n <= 0) return null;
      have += n;
    }
    r.Body = body;
    return r;
  }

  static string Reason(int code) {
    switch (code) {
      case 200: return "OK"; case 204: return "No Content"; case 400: return "Bad Request"; case 403: return "Forbidden";
      case 404: return "Not Found"; case 405: return "Method Not Allowed"; case 413: return "Payload Too Large";
      case 500: return "Internal Server Error"; case 503: return "Service Unavailable"; default: return "Status";
    }
  }

  /// Answer and close the connection.
  public static void Respond(TcpClient client, int status, string type, byte[] body, IDictionary headers) {
    var sb = new StringBuilder();
    sb.Append("HTTP/1.1 ").Append(status).Append(' ').Append(Reason(status)).Append("\r\n");
    if (!String.IsNullOrEmpty(type)) sb.Append("Content-Type: ").Append(type).Append("\r\n");
    sb.Append("Content-Length: ").Append(body == null ? 0 : body.Length).Append("\r\n");
    sb.Append("Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n");
    if (headers != null) {
      foreach (DictionaryEntry e in headers) {
        string v = Convert.ToString(e.Value).Replace("\r", "").Replace("\n", "");
        sb.Append(Convert.ToString(e.Key)).Append(": ").Append(v).Append("\r\n");
      }
    }
    sb.Append("\r\n");
    try {
      NetworkStream s = client.GetStream();
      byte[] h = Encoding.ASCII.GetBytes(sb.ToString());
      s.Write(h, 0, h.Length);
      if (body != null && body.Length > 0) s.Write(body, 0, body.Length);
      s.Flush();
    } catch { } finally { try { client.Close(); } catch { } }
  }

  /// The browser hung up (the user edited again, or switched client).
  public static bool IsClosed(TcpClient client) {
    try {
      Socket sock = client.Client;
      return sock == null || (sock.Poll(0, SelectMode.SelectRead) && sock.Available == 0);
    } catch { return true; }
  }
}

/* ---------------- The email as files Word or Outlook opens ---------------- */

public class MahPart {
  public string Cid = "";
  public string ContentType = "";
  public string FileName = "";
  public byte[] Data;
  public string File = "";
}

/// The email with its images resolved: HTML pointing at `Parts`.
public class MahPrepared {
  public string Html = "";
  public List<MahPart> Parts = new List<MahPart>();
  public int Missing;
}

public static class MahMime {
  // src= / background= quoted or not (production HTML may drop quotes), and CSS url().
  static readonly Regex AttrRe = new Regex(@"(\s(?:src|background)\s*=\s*)(?:""([^""]*)""|'([^']*)'|([^\s""'>]+))", RegexOptions.IgnoreCase);
  static readonly Regex CssRe = new Regex(@"url\(\s*(&quot;|['""]?)([^\n]*?)\1\s*\)", RegexOptions.IgnoreCase);
  static readonly Regex DataRe = new Regex(@"^data:(image/[\w.+-]+)(?:;[^,]*)?;base64,(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
  static readonly Regex SvgDataRe = new Regex(@"^data:image/svg\+xml((?:;[^,;]*)*?)(;base64)?,(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
  static readonly Regex ImgRe = new Regex(@"<img\b[^>]*>", RegexOptions.IgnoreCase);
  static readonly Regex ImgSrcRe = new Regex(@"\ssrc\s*=\s*(?:""([^""]*)""|'([^']*)'|([^\s""'>]+))", RegexOptions.IgnoreCase);
  // This app's placeholder images (/placeholders/600x300-3b82f6.png), on any host or none.
  static readonly Regex PlaceholderRe = new Regex(@"/placeholders/(\d{1,4})(?:[xX\u00d7](\d{1,4}))?(?:-([0-9a-fA-F]{6}|[0-9a-fA-F]{3}))?(?:\.png)?(?:$|[?#])");
  static readonly Dictionary<string, string> Exts = new Dictionary<string, string> {
    { "image/png", "png" }, { "image/jpeg", "jpg" }, { "image/gif", "gif" }, { "image/webp", "webp" }, { "image/bmp", "bmp" }, { "image/svg+xml", "svg" }
  };

  public static string TypeOf(string header, byte[] d, string name) {
    string h = (header ?? "").Split(';')[0].Trim().ToLowerInvariant();
    if (h.StartsWith("image/")) return h;
    if (d != null && d.Length >= 12) {
      if (d[0] == 0x89 && d[1] == 0x50) return "image/png";
      if (d[0] == 0xFF && d[1] == 0xD8) return "image/jpeg";
      if (d[0] == 'G' && d[1] == 'I' && d[2] == 'F') return "image/gif";
      if (d[0] == 'R' && d[1] == 'I' && d[8] == 'W' && d[9] == 'E') return "image/webp";
      if (d[0] == '<' || (d[0] == 0xEF && d[1] == 0xBB && d[2] == 0xBF)) {
        string head = Encoding.UTF8.GetString(d, 0, Math.Min(d.Length, 512));
        if (head.IndexOf("<svg", StringComparison.OrdinalIgnoreCase) >= 0) return "image/svg+xml";
      }
    }
    string ext = Path.GetExtension(name ?? "").TrimStart('.').ToLowerInvariant();
    if (ext == "jpeg") ext = "jpg";
    foreach (var kv in Exts) if (kv.Value == ext) return kv.Key;
    return "";
  }

  static string Decode(string s) { return s.Replace("&amp;", "&").Replace("&#38;", "&").Trim(); }

  static string Wrap(byte[] data) {
    string b = Convert.ToBase64String(data);
    var sb = new StringBuilder(b.Length + b.Length / 76 * 2 + 4);
    for (int i = 0; i < b.Length; i += 76) { if (i > 0) sb.Append("\r\n"); sb.Append(b, i, Math.Min(76, b.Length - i)); }
    return sb.ToString();
  }

  static string WithCharset(string html) {
    if (Regex.IsMatch(html, @"<meta[^>]+charset", RegexOptions.IgnoreCase)) return html;
    const string meta = "<meta http-equiv=\"Content-Type\" content=\"text/html; charset=utf-8\">";
    var head = new Regex(@"<head[^>]*>", RegexOptions.IgnoreCase);
    if (head.IsMatch(html)) return head.Replace(html, m => m.Value + meta, 1);
    return "<!DOCTYPE html><html><head>" + meta + "</head><body>" + html + "</body></html>";
  }

  static string AttrValue(Match m) { return m.Groups[2].Success ? m.Groups[2].Value : m.Groups[3].Success ? m.Groups[3].Value : m.Groups[4].Value; }
  static string AttrQuote(Match m) { return m.Groups[3].Success ? "'" : "\""; }

  /// Every image the email names (attributes, VML, CSS url()).
  public static List<string> Refs(string html) {
    var seen = new List<string>();
    foreach (Match m in AttrRe.Matches(html)) { string v = AttrValue(m); if (v.Trim().Length > 0 && !seen.Contains(v)) seen.Add(v); }
    foreach (Match m in CssRe.Matches(html)) { string v = m.Groups[2].Value; if (v.Trim().Length > 0 && !seen.Contains(v)) seen.Add(v); }
    return seen;
  }

  /// Width and height each <img> asks for, by its src (0 when not given in px).
  static Dictionary<string, int[]> ImgSizes(string html) {
    var o = new Dictionary<string, int[]>();
    foreach (Match m in ImgRe.Matches(html)) {
      Match s = ImgSrcRe.Match(m.Value);
      if (!s.Success) continue;
      string src = Decode(s.Groups[1].Success ? s.Groups[1].Value : s.Groups[2].Success ? s.Groups[2].Value : s.Groups[3].Value);
      if (!o.ContainsKey(src)) o[src] = new int[] { AttrPx(m.Value, "width"), AttrPx(m.Value, "height") };
    }
    return o;
  }

  static int AttrPx(string tag, string name) {
    Match m = Regex.Match(tag, @"\s" + name + @"\s*=\s*[""']?(\d{1,4})(?:px)?(?=[""'\s>/])", RegexOptions.IgnoreCase);
    return m.Success ? int.Parse(m.Groups[1].Value) : 0;
  }

  /// The size a placeholder takes, as the app's canvas draws it: the image's
  /// own size; a missing height is 3:2 (a small icon stays square); else 600x300.
  static int[] PlaceholderSize(int[] size) {
    int w = size != null ? size[0] : 0, h = size != null ? size[1] : 0;
    int pw = Math.Max(16, Math.Min(2000, w > 0 ? w : 600));
    int ph = h > 0 ? h : (w > 0 ? (pw <= 96 ? pw : (int)Math.Round(pw * 2.0 / 3.0)) : 300);
    return new int[] { pw, Math.Max(16, Math.Min(2000, ph)) };
  }

  /// The width and height an SVG names (0 when it doesn't).
  static int[] SvgSize(string svg) {
    int w = 0, h = 0;
    Match tag = Regex.Match(svg ?? "", @"<svg\b[^>]*>", RegexOptions.IgnoreCase);
    if (tag.Success) {
      Match mw = Regex.Match(tag.Value, @"\swidth\s*=\s*[""']?(\d+(?:\.\d+)?)", RegexOptions.IgnoreCase);
      Match mh = Regex.Match(tag.Value, @"\sheight\s*=\s*[""']?(\d+(?:\.\d+)?)", RegexOptions.IgnoreCase);
      if (mw.Success) w = (int)Math.Round(double.Parse(mw.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture));
      if (mh.Success) h = (int)Math.Round(double.Parse(mh.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture));
    }
    return new int[] { w, h };
  }

  /// Office doesn't draw SVG: a placeholder of its size (the app sends SVG as PNG already).
  static byte[] SvgStandIn(string svg, int[] size) {
    int[] s = SvgSize(svg);
    if (size != null && size[0] > 0) { s[0] = size[0]; if (size[1] > 0) s[1] = size[1]; }
    int[] p = PlaceholderSize(s);
    return MahImg.Placeholder(p[0], p[1], "", p[0] + "\u00d7" + p[1]);
  }

  /* Remote images: fetched once and kept (the same logo in every render), failures remembered for a minute. */
  class Fetched { public byte[] Data; public string Type = ""; public DateTime At; }
  static readonly ConcurrentDictionary<string, Fetched> Remote = new ConcurrentDictionary<string, Fetched>();
  static long remoteBytes;
  const long RemoteMax = 48L * 1024 * 1024;
  static HttpClient local;
  static readonly object localLock = new object();

  /// This PC's own servers (the app's `node serve.js`), never through the proxy.
  static HttpClient Local() {
    lock (localLock) {
      if (local == null) {
        var h = new HttpClientHandler();
        h.UseProxy = false;
        local = new HttpClient(h);
        local.Timeout = TimeSpan.FromSeconds(5);
      }
      return local;
    }
  }

  static bool IsLoopback(string url) { try { return new Uri(url).IsLoopback; } catch { return false; } }

  static void Remember(string url, Fetched f) {
    if (f.Data != null) {
      if (Interlocked.Add(ref remoteBytes, f.Data.Length) > RemoteMax) { Remote.Clear(); Interlocked.Exchange(ref remoteBytes, f.Data.Length); }
    }
    Remote[url] = f;
  }

  /// The email with every image resolved: `cid:` images from `inline`, `data:`
  /// images unpacked, http(s) images downloaded here (so Office never goes
  /// online), and placeholders drawn for `cid:` images with no file, this app's
  /// /placeholders/ images and SVG. `folder`: links for email.htm + email_files\
  /// (Word); else `cid:` links (Outlook's .eml).
  public static MahPrepared Prepare(string html, IList<MahPart> inline, bool folder, HttpClient http) {
    var r = new MahPrepared();
    var parts = r.Parts;
    var map = new Dictionary<string, MahPart>();
    var byCid = new Dictionary<string, MahPart>(StringComparer.OrdinalIgnoreCase);
    if (inline != null) foreach (var p in inline) if (p != null && p.Data != null && !byCid.ContainsKey(p.Cid)) byCid[p.Cid] = p;
    var sizes = ImgSizes(html);
    var remote = new List<KeyValuePair<string, string>>();

    foreach (string raw in Refs(html)) {
      string url = Decode(raw);
      int[] size; sizes.TryGetValue(url, out size);
      Match ph = PlaceholderRe.Match(url);
      if (url.StartsWith("cid:", StringComparison.OrdinalIgnoreCase)) {
        string name = url.Substring(4);
        MahPart p;
        if (byCid.TryGetValue(name, out p)) {
          string type = TypeOf(p.ContentType, p.Data, p.FileName);
          if (type == "image/svg+xml") map[raw] = Add(parts, SvgStandIn(Encoding.UTF8.GetString(p.Data), size), "image/png", "");
          else map[raw] = Add(parts, p.Data, type, p.FileName);
        } else {
          // No file yet: the labelled placeholder the canvas shows.
          int[] s = PlaceholderSize(size);
          map[raw] = Add(parts, MahImg.Placeholder(s[0], s[1], "", "cid:" + name), "image/png", "");
        }
      } else if (url.StartsWith("data:image/svg+xml", StringComparison.OrdinalIgnoreCase)) {
        Match m = SvgDataRe.Match(url);
        string svg = "";
        if (m.Success) {
          try { svg = m.Groups[2].Success && m.Groups[2].Length > 0 ? Encoding.UTF8.GetString(Convert.FromBase64String(m.Groups[3].Value)) : Uri.UnescapeDataString(m.Groups[3].Value); } catch { svg = ""; }
        }
        map[raw] = Add(parts, SvgStandIn(svg, size), "image/png", "");
      } else if (url.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase)) {
        Match m = DataRe.Match(url);
        if (m.Success) { try { map[raw] = Add(parts, Convert.FromBase64String(m.Groups[2].Value), m.Groups[1].Value.ToLowerInvariant(), ""); } catch { r.Missing++; } }
      } else if (ph.Success && !url.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) {
        int w = int.Parse(ph.Groups[1].Value);
        int h = ph.Groups[2].Success ? int.Parse(ph.Groups[2].Value) : w;
        string bg = ph.Groups[3].Success ? ph.Groups[3].Value : "78c5d6";
        map[raw] = Add(parts, MahImg.Placeholder(w, h, bg, w + "\u00d7" + h), "image/png", "");
      } else if (url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("//")) {
        remote.Add(new KeyValuePair<string, string>(raw, url.StartsWith("//") ? "https:" + url : url));
      }
    }

    if (remote.Count > 0) {
      var tasks = new Task<HttpResponseMessage>[remote.Count];
      var cached = new Fetched[remote.Count];
      for (int i = 0; i < remote.Count; i++) {
        Fetched f;
        if (Remote.TryGetValue(remote[i].Value, out f) && (f.Data != null || DateTime.UtcNow - f.At < TimeSpan.FromMinutes(1))) { cached[i] = f; continue; }
        HttpClient c = IsLoopback(remote[i].Value) ? Local() : http;
        if (c == null) continue;
        try { tasks[i] = c.GetAsync(remote[i].Value); } catch { tasks[i] = null; }
      }
      var pending = new List<Task>();
      foreach (var t in tasks) if (t != null) pending.Add(t);
      if (pending.Count > 0) { try { Task.WaitAll(pending.ToArray(), 10000); } catch (AggregateException) { } }
      for (int i = 0; i < remote.Count; i++) {
        Fetched f = cached[i];
        if (f == null && tasks[i] != null) {
          f = new Fetched(); f.At = DateTime.UtcNow;
          try {
            if (tasks[i].Status == TaskStatus.RanToCompletion && tasks[i].Result.IsSuccessStatusCode) {
              byte[] data = tasks[i].Result.Content.ReadAsByteArrayAsync().Result;
              string ct = tasks[i].Result.Content.Headers.ContentType == null ? "" : tasks[i].Result.Content.Headers.ContentType.MediaType;
              string type = TypeOf(ct, data, new Uri(remote[i].Value).AbsolutePath);
              if (type.Length > 0) { f.Data = data; f.Type = type; }
            }
          } catch { }
          Remember(remote[i].Value, f);
        }
        if (f == null || f.Data == null) { r.Missing++; continue; }
        if (f.Type == "image/svg+xml") map[remote[i].Key] = Add(parts, SvgStandIn(Encoding.UTF8.GetString(f.Data), sizes.ContainsKey(remote[i].Value) ? sizes[remote[i].Value] : null), "image/png", "");
        else map[remote[i].Key] = Add(parts, f.Data, f.Type, "");
      }
    }

    MatchEvaluator attr = m => {
      MahPart p;
      if (!map.TryGetValue(AttrValue(m), out p)) return m.Value;
      string q = AttrQuote(m);
      return m.Groups[1].Value + q + Link(p, folder) + q;
    };
    MatchEvaluator css = m => { MahPart p; return map.TryGetValue(m.Groups[2].Value, out p) ? "url(" + m.Groups[1].Value + Link(p, folder) + m.Groups[1].Value + ")" : m.Value; };
    r.Html = WithCharset(CssRe.Replace(AttrRe.Replace(html, attr), css));
    return r;
  }

  /// Word's copy: `dir`\email.htm with its images in `dir`\email_files\ (plain
  /// files, nothing for Word to decode or bind). Returns the .htm path.
  public static string WriteFolder(MahPrepared p, string dir) {
    string files = Path.Combine(dir, "email_files");
    Directory.CreateDirectory(files);
    foreach (var part in p.Parts) System.IO.File.WriteAllBytes(Path.Combine(files, part.File), part.Data);
    string htm = Path.Combine(dir, "email.htm");
    System.IO.File.WriteAllText(htm, p.Html, new UTF8Encoding(true));
    return htm;
  }

  /// Outlook's copy: an .eml with every image as a `cid:` part.
  public static byte[] BuildEml(MahPrepared p, string subject) {
    string boundary = "----=_mahmail_" + Guid.NewGuid().ToString("N");
    var o = new StringBuilder();
    o.Append("From: mahMail <render@mahmail.invalid>\r\nTo: preview@mahmail.invalid\r\nSubject: ").Append((subject ?? "").Replace("\r", " ").Replace("\n", " ")).Append("\r\n");
    o.Append("Date: ").Append(DateTime.UtcNow.ToString("r")).Append("\r\nMessage-ID: <").Append(Guid.NewGuid().ToString("N")).Append("@mahmail>\r\nMIME-Version: 1.0\r\n");
    o.Append("Content-Type: multipart/related; boundary=\"").Append(boundary).Append("\"; type=\"text/html\"\r\n\r\n");
    o.Append("--").Append(boundary).Append("\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n");
    o.Append(Wrap(Encoding.UTF8.GetBytes(p.Html))).Append("\r\n");
    foreach (var part in p.Parts) {
      o.Append("--").Append(boundary).Append("\r\nContent-Type: ").Append(part.ContentType).Append("; name=\"").Append(part.File).Append("\"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <").Append(part.Cid).Append(">\r\nContent-Disposition: inline; filename=\"").Append(part.File).Append("\"\r\n\r\n");
      o.Append(Wrap(part.Data)).Append("\r\n");
    }
    o.Append("--").Append(boundary).Append("--\r\n");
    return Encoding.UTF8.GetBytes(o.ToString());
  }

  static MahPart Add(List<MahPart> parts, byte[] data, string type, string name) {
    string ext;
    if (!Exts.TryGetValue(type ?? "", out ext)) { ext = Path.GetExtension(name ?? "").TrimStart('.').ToLowerInvariant(); if (ext.Length == 0) ext = "bin"; }
    var p = new MahPart();
    p.Data = data;
    p.ContentType = String.IsNullOrEmpty(type) ? "application/octet-stream" : type;
    p.File = "image" + (parts.Count + 1).ToString("000") + "." + ext;
    p.Cid = p.File + "@mahmail";
    parts.Add(p);
    return p;
  }

  static string Link(MahPart p, bool folder) { return folder ? "email_files/" + p.File : "cid:" + p.Cid; }
}

/* ---------------- Renders kept on disk (instant after a restart) ---------------- */

public static class MahCache {
  public static string Dir = "";
  public static long MaxBytes = 300L * 1024 * 1024;
  static int writes;

  static bool Ok(string key) { return Dir.Length > 0 && !String.IsNullOrEmpty(key) && Regex.IsMatch(key, "^[0-9A-Fa-f]{16,128}$"); }

  /// The render kept for `key`, or null. Headers come back as written.
  public static byte[] Get(string key, out string type, out Hashtable headers) {
    type = ""; headers = null;
    if (!Ok(key)) return null;
    try {
      string bin = Path.Combine(Dir, key + ".bin"), meta = Path.Combine(Dir, key + ".txt");
      if (!System.IO.File.Exists(bin) || !System.IO.File.Exists(meta)) return null;
      var h = new Hashtable(StringComparer.OrdinalIgnoreCase);
      foreach (string line in System.IO.File.ReadAllLines(meta, Encoding.UTF8)) {
        int t = line.IndexOf('\t');
        if (t <= 0) continue;
        string k = line.Substring(0, t), v = line.Substring(t + 1);
        if (k == ":type") type = v; else h[k] = v;
      }
      if (type.Length == 0) return null;
      byte[] data = System.IO.File.ReadAllBytes(bin);
      try { System.IO.File.SetLastWriteTimeUtc(bin, DateTime.UtcNow); } catch { }
      headers = h;
      return data;
    } catch { headers = null; return null; }
  }

  public static void Put(string key, byte[] data, string type, IDictionary headers) {
    if (!Ok(key) || data == null) return;
    try {
      Directory.CreateDirectory(Dir);
      var sb = new StringBuilder();
      sb.Append(":type\t").Append(type).Append('\n');
      if (headers != null) foreach (DictionaryEntry e in headers) {
        string k = Convert.ToString(e.Key);
        if (k.StartsWith("Access-Control-", StringComparison.OrdinalIgnoreCase) || k == "Vary") continue;
        sb.Append(k).Append('\t').Append(Convert.ToString(e.Value).Replace("\r", "").Replace("\n", "")).Append('\n');
      }
      string bin = Path.Combine(Dir, key + ".bin");
      string tmp = Path.Combine(Dir, key + "." + Guid.NewGuid().ToString("N") + ".tmp");
      System.IO.File.WriteAllText(Path.Combine(Dir, key + ".txt"), sb.ToString(), new UTF8Encoding(false));
      System.IO.File.WriteAllBytes(tmp, data);
      if (System.IO.File.Exists(bin)) System.IO.File.Delete(bin);
      System.IO.File.Move(tmp, bin);
      if (Interlocked.Increment(ref writes) % 20 == 0) Prune();
    } catch { }
  }

  /// Newest first up to MaxBytes; nothing older than 30 days.
  public static void Prune() {
    try {
      if (Dir.Length == 0 || !Directory.Exists(Dir)) return;
      var info = new DirectoryInfo(Dir);
      FileInfo[] files = info.GetFiles("*.bin");
      Array.Sort(files, delegate (FileInfo a, FileInfo b) { return b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc); });
      long total = 0;
      DateTime old = DateTime.UtcNow.AddDays(-30);
      foreach (FileInfo f in files) {
        total += f.Length;
        if (total > MaxBytes || f.LastWriteTimeUtc < old) {
          try { f.Delete(); } catch { }
          try { System.IO.File.Delete(Path.ChangeExtension(f.FullName, ".txt")); } catch { }
        }
      }
      foreach (FileInfo t in info.GetFiles("*.tmp")) if (t.LastWriteTimeUtc < DateTime.UtcNow.AddHours(-1)) { try { t.Delete(); } catch { } }
    } catch { }
  }
}

/* ---------------- Console ---------------- */

public static class MahConsole {
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateFile(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
  [DllImport("kernel32.dll")] static extern bool GetConsoleMode(IntPtr h, out uint mode);
  [DllImport("kernel32.dll")] static extern bool SetConsoleMode(IntPtr h, uint mode);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);

  // A click in a console window with QuickEdit starts a selection, and until Esc every
  // program writing to that window stops: this worker (its log) and mahMail's server, so
  // renders hang. Turns QuickEdit off for this window only. False: no console, or no change.
  public static bool NoQuickEdit() {
    IntPtr h = CreateFile("CONIN$", 0xC0000000u, 3u, IntPtr.Zero, 3u, 0u, IntPtr.Zero);
    if (h == IntPtr.Zero || h == new IntPtr(-1)) return false;
    try {
      uint mode;
      if (!GetConsoleMode(h, out mode) || (mode & 0x40u) == 0) return false;
      return SetConsoleMode(h, (mode & ~0x40u) | 0x80u);
    } finally { CloseHandle(h); }
  }
}

/* ---------------- Windows ---------------- */

public static class MahWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }

  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);

  public static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
  public const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10;
  public const uint WM_CLOSE = 0x10, WM_VSCROLL = 0x115;

  public static string ClassOf(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, sb.Capacity); return sb.ToString(); }
  public static string TitleOf(IntPtr h) { var sb = new StringBuilder(512); GetWindowText(h, sb, sb.Capacity); return sb.ToString(); }

  /// A top-level window of this class whose title contains `part`.
  public static IntPtr FindTop(string className, string part) {
    IntPtr found = IntPtr.Zero;
    EnumProc cb = delegate (IntPtr h, IntPtr l) {
      if (ClassOf(h) == className && TitleOf(h).IndexOf(part, StringComparison.OrdinalIgnoreCase) >= 0) { found = h; return false; }
      return true;
    };
    EnumWindows(cb, IntPtr.Zero);
    GC.KeepAlive(cb);
    return found;
  }

  /// The largest visible descendant of this class (the message body is a `_WwG`).
  public static IntPtr FindChild(IntPtr parent, string className) {
    IntPtr best = IntPtr.Zero; long bestArea = -1;
    EnumProc cb = delegate (IntPtr h, IntPtr l) {
      if (ClassOf(h) == className && IsWindowVisible(h)) {
        RECT r; GetClientRect(h, out r);
        long a = (long)(r.Right - r.Left) * (r.Bottom - r.Top);
        if (a > bestArea) { bestArea = a; best = h; }
      }
      return true;
    };
    EnumChildWindows(parent, cb, IntPtr.Zero);
    GC.KeepAlive(cb);
    return best;
  }

  public static Rectangle ScreenClient(IntPtr h) {
    RECT r; GetClientRect(h, out r);
    POINT p = new POINT(); ClientToScreen(h, ref p);
    return new Rectangle(p.X, p.Y, r.Right - r.Left, r.Bottom - r.Top);
  }

  public static Rectangle WindowRect(IntPtr h) {
    RECT r; GetWindowRect(h, out r);
    return new Rectangle(r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top);
  }

  /// The child's client area, cut from a full-content capture of its top-level
  /// window (PW_RENDERFULLCONTENT works through DWM even when covered).
  public static Bitmap CaptureClient(IntPtr top, IntPtr child) {
    Rectangle wr = WindowRect(top);
    if (wr.Width <= 0 || wr.Height <= 0) throw new InvalidOperationException("The window has no size");
    using (var full = new Bitmap(wr.Width, wr.Height, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(full)) {
        IntPtr hdc = g.GetHdc();
        try { PrintWindow(top, hdc, 2); } finally { g.ReleaseHdc(hdc); }
      }
      Rectangle c = ScreenClient(child);
      var crop = new Rectangle(c.X - wr.X, c.Y - wr.Y, c.Width, c.Height);
      crop.Intersect(new Rectangle(0, 0, wr.Width, wr.Height));
      if (crop.Width <= 0 || crop.Height <= 0) throw new InvalidOperationException("The message body is not on the window");
      return full.Clone(crop, PixelFormat.Format32bppArgb);
    }
  }
}

/* ---------------- Pictures ---------------- */

public static class MahImg {
  /// Per row: a hash of its pixels, whether it is one flat color, and that color.
  public static void Rows(Bitmap b, out uint[] hashes, out bool[] flat, out int[] color) {
    int w = b.Width, h = b.Height;
    hashes = new uint[h]; flat = new bool[h]; color = new int[h];
    var data = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    try {
      var row = new int[w];
      for (int y = 0; y < h; y++) {
        Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), row, 0, w);
        uint hash = 2166136261; bool same = true; int first = row[0] & 0xFFFFFF;
        for (int x = 0; x < w; x++) {
          int px = row[x] & 0xFFFFFF;
          hash = unchecked((hash ^ (uint)px) * 16777619);
          if (px != first) same = false;
        }
        hashes[y] = hash; flat[y] = same; color[y] = first;
      }
    } finally { b.UnlockBits(data); }
  }

  /// Rows down to the last one that isn't the page's bottom color (0 when blank).
  /// Scanned bottom-up, stopping at the first pixel of content.
  public static int ContentBottom(Bitmap b) {
    int w = b.Width, h = b.Height;
    if (w <= 0 || h <= 0) return 0;
    var data = b.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    try {
      var row = new int[w];
      Marshal.Copy(IntPtr.Add(data.Scan0, (h - 1) * data.Stride), row, 0, w);
      int bg = row[0] & 0xFFFFFF;
      for (int y = h - 1; y >= 0; y--) {
        Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), row, 0, w);
        for (int x = 0; x < w; x++) if ((row[x] & 0xFFFFFF) != bg) return y + 1;
      }
      return 0;
    } finally { b.UnlockBits(data); }
  }

  /// Nearly every row flat black: the capture failed (GPU-composed window).
  public static bool IsBlack(Bitmap b) {
    uint[] hs; bool[] flat; int[] col;
    Rows(b, out hs, out flat, out col);
    int black = 0;
    for (int y = 0; y < col.Length; y++) if (flat[y] && col[y] == 0) black++;
    return black > col.Length * 0.98;
  }

  public static bool Same(Bitmap a, Bitmap b) {
    if (a.Width != b.Width || a.Height != b.Height) return false;
    uint[] ha, hb; bool[] f; int[] c;
    Rows(a, out ha, out f, out c); Rows(b, out hb, out f, out c);
    for (int i = 0; i < ha.Length; i++) if (ha[i] != hb[i]) return false;
    return true;
  }

  static Bitmap Stack(List<Bitmap> parts, List<Rectangle> srcs) {
    int w = 0, h = 0;
    for (int i = 0; i < parts.Count; i++) { w = Math.Max(w, srcs[i].Width); h += srcs[i].Height; }
    // 24 bpp: a quarter less memory, and a smaller PNG that encodes faster.
    var outB = new Bitmap(Math.Max(1, w), Math.Max(1, h), PixelFormat.Format24bppRgb);
    using (var g = Graphics.FromImage(outB)) {
      g.Clear(Color.White);
      g.InterpolationMode = InterpolationMode.NearestNeighbor;
      int y = 0;
      for (int i = 0; i < parts.Count; i++) {
        g.DrawImage(parts[i], new Rectangle(0, y, srcs[i].Width, srcs[i].Height), srcs[i], GraphicsUnit.Pixel);
        y += srcs[i].Height;
      }
    }
    return outB;
  }

  /// PDF pages, top to bottom; blank trailing pages dropped and the last one
  /// trimmed to its content plus `margin` px.
  public static Bitmap StackPages(Bitmap[] pages, int margin) {
    int last = pages.Length - 1;
    while (last > 0 && ContentBottom(pages[last]) == 0) last--;
    var parts = new List<Bitmap>(); var srcs = new List<Rectangle>();
    for (int i = 0; i <= last; i++) {
      int h = pages[i].Height;
      if (i == last) h = Math.Max(1, Math.Min(h, ContentBottom(pages[i]) + margin));
      parts.Add(pages[i]); srcs.Add(new Rectangle(0, 0, pages[i].Width, h));
    }
    return Stack(parts, srcs);
  }

  /// Scrolled screenshots into one image. Each frame is matched to the one
  /// before by row hashes; where the overlap is ambiguous (flat rows) the
  /// largest consistent scroll is taken, so content is never dropped.
  public static Bitmap StitchScroll(List<Bitmap> frames, int minOverlap, int maxHeight) {
    if (frames.Count == 0) throw new ArgumentException("No frames");
    var parts = new List<Bitmap>(); var srcs = new List<Rectangle>();
    parts.Add(frames[0]); srcs.Add(new Rectangle(0, 0, frames[0].Width, Math.Min(frames[0].Height, maxHeight)));
    int total = srcs[0].Height;
    uint[] prev; bool[] f; int[] c;
    Rows(frames[0], out prev, out f, out c);
    for (int k = 1; k < frames.Count && total < maxHeight; k++) {
      uint[] cur; Rows(frames[k], out cur, out f, out c);
      int H = Math.Min(prev.Length, cur.Length);
      int shift = H;
      for (int s = H - minOverlap; s >= 1; s--) {
        bool ok = true;
        for (int i = 0; i + s < H; i++) if (prev[i + s] != cur[i]) { ok = false; break; }
        if (ok) { shift = s; break; }
      }
      int take = Math.Min(shift, maxHeight - total);
      if (take <= 0) break;
      parts.Add(frames[k]); srcs.Add(new Rectangle(0, cur.Length - shift, frames[k].Width, take));
      total += take;
      prev = cur;
    }
    return Stack(parts, srcs);
  }

  public static byte[] Png(Bitmap b) {
    using (var ms = new MemoryStream()) { b.Save(ms, ImageFormat.Png); return ms.ToArray(); }
  }

  static readonly ConcurrentDictionary<string, byte[]> Drawn = new ConcurrentDictionary<string, byte[]>();

  static Color Hex(string hex, Color fallback) {
    hex = (hex ?? "").Trim().TrimStart('#');
    if (hex.Length == 3) hex = new string(new char[] { hex[0], hex[0], hex[1], hex[1], hex[2], hex[2] });
    int v;
    if (hex.Length != 6 || !int.TryParse(hex, System.Globalization.NumberStyles.HexNumber, null, out v)) return fallback;
    return Color.FromArgb((v >> 16) & 255, (v >> 8) & 255, v & 255);
  }

  /// A placeholder image (PNG): a flat box with a dashed edge and a label, like
  /// the app's canvas shows for images with no file. `bg` empty: a soft
  /// color picked from the label, so one image keeps its color.
  public static byte[] Placeholder(int w, int h, string bg, string label) {
    w = Math.Max(1, Math.Min(2000, w)); h = Math.Max(1, Math.Min(2000, h));
    string key = w + "x" + h + "|" + bg + "|" + label;
    byte[] png;
    if (Drawn.TryGetValue(key, out png)) return png;
    Color fill;
    if (String.IsNullOrEmpty(bg)) {
      uint hash = 2166136261;
      foreach (char c in (label ?? "")) hash = unchecked((hash ^ c) * 16777619);
      Color[] soft = { Color.FromArgb(0xd6, 0xe4, 0xf7), Color.FromArgb(0xd9, 0xf0, 0xe3), Color.FromArgb(0xf7, 0xe6, 0xd2), Color.FromArgb(0xec, 0xdc, 0xf5), Color.FromArgb(0xf5, 0xd9, 0xe0), Color.FromArgb(0xd8, 0xee, 0xf0) };
      fill = soft[hash % (uint)soft.Length];
    } else fill = Hex(bg, Color.FromArgb(0x78, 0xc5, 0xd6));
    double lum = (0.2126 * fill.R + 0.7152 * fill.G + 0.0722 * fill.B) / 255.0;
    Color ink = lum > 0.6 ? Color.FromArgb(52, 62, 72) : Color.White;
    using (var b = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(b)) {
        g.Clear(fill);
        if (w >= 8 && h >= 8) {
          using (var pen = new Pen(Color.FromArgb(110, ink), 1f)) {
            pen.DashPattern = new float[] { 4f, 3f };
            g.DrawRectangle(pen, 0, 0, w - 1, h - 1);
          }
        }
        if (!String.IsNullOrEmpty(label) && w >= 16 && h >= 10) {
          float size = (float)Math.Max(7.0, Math.Min(28.0, Math.Min(h * 0.22, w * 1.5 / Math.Max(label.Length, 1))));
          g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
          using (var font = new Font("Arial", size, FontStyle.Bold, GraphicsUnit.Pixel))
          using (var brush = new SolidBrush(ink))
          using (var sf = new StringFormat()) {
            sf.Alignment = StringAlignment.Center;
            sf.LineAlignment = StringAlignment.Center;
            sf.Trimming = StringTrimming.EllipsisCharacter;
            sf.FormatFlags = StringFormatFlags.NoWrap;
            g.DrawString(label, font, brush, new RectangleF(2, 0, w - 4, h), sf);
          }
        }
      }
      png = Png(b);
    }
    if (Drawn.Count > 300) Drawn.Clear();
    Drawn[key] = png;
    return png;
  }
}
'@

# ---------------------------------------------------------------------------
# Render engines. Dot-sourced into each runspace (Word slots, picture slots,
# Outlook, and the main one for -SelfTest); they use $Sync (shared state) and
# $Cfg (settings).
# A job: @{ Id; Key; Client; Cors; Mode; Html; Parts; Width; Dpi; Format; Sw;
#           Missing; Dir/Htm (Word's folder); Pdf (Word's output); Payload (.eml) }.
# ---------------------------------------------------------------------------
$EngineCode = {
  Add-Type -AssemblyName System.Drawing
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
  $null = [Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]

  # PDF pages come back as BMP: no PNG encode and decode per page. PNG when that type isn't found.
  $script:BmpEncoder = $null
  foreach ($asm in 'Windows.Graphics', 'Windows.Foundation') {
    try {
      $t = [Type]::GetType("Windows.Graphics.Imaging.BitmapEncoder, $asm, ContentType=WindowsRuntime")
      if ($t) { $script:BmpEncoder = $t::BmpEncoderId; if ($script:BmpEncoder) { break } }
    } catch { $script:BmpEncoder = $null }
  }

  $script:AsTaskOp = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  } | Select-Object -First 1
  $script:AsTaskAction = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
  } | Select-Object -First 1
  $script:PdfDocTask = $script:AsTaskOp.MakeGenericMethod([Windows.Data.Pdf.PdfDocument])

  function Write-Log([string]$Message) {
    $Sync.Log.Enqueue(('{0} {1,-3} {2}' -f (Get-Date -Format 'HH:mm:ss'), $script:SlotName, $Message))
  }

  function Format-Scale([double]$Scale) { $Scale.ToString('0.##', [Globalization.CultureInfo]::InvariantCulture) }

  # PowerShell 5.1 can't await WinRT: go through AsTask().
  function Await-PdfDocument($Operation) {
    $task = $script:PdfDocTask.Invoke($null, @($Operation))
    if (-not $task.Wait(60000)) { throw 'Windows PDF renderer timed out' }
    $task.Result
  }
  function Await-WinRTAction($Action) {
    $task = $script:AsTaskAction.Invoke($null, @($Action))
    if (-not $task.Wait(60000)) { throw 'Windows PDF renderer timed out' }
  }

  # One PDF page as a bitmap DestWidth px wide. The stream stays open with the bitmap (no extra copy).
  function Get-PdfPage($Page, [int]$DestWidth, $Streams) {
    for ($try = 0; $try -lt 2; $try++) {
      $opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
      $opts.DestinationWidth = [uint32]$DestWidth
      if ($script:BmpEncoder) { $opts.BitmapEncoderId = $script:BmpEncoder }
      $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
      try {
        Await-WinRTAction ($Page.RenderToStreamAsync($stream, $opts))
        $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream.GetInputStreamAt(0))
        $ms = New-Object System.IO.MemoryStream
        $net.CopyTo($ms); $net.Dispose()
        $ms.Position = 0
        [void]$Streams.Add($ms)
        return [System.Drawing.Bitmap]([System.Drawing.Image]::FromStream($ms))
      } catch {
        if (-not $script:BmpEncoder) { throw }
        $script:BmpEncoder = $null      # BMP pages didn't work on this PC: PNG from now on
      } finally { $stream.Dispose() }
    }
  }

  # PDF -> one PNG, each page DestWidth px wide (Windows.Data.Pdf).
  function Convert-PdfToPng([string]$PdfPath, [int]$DestWidth) {
    # From memory, so the file isn't held open and can be deleted right away.
    $src = New-Object System.IO.MemoryStream(, [IO.File]::ReadAllBytes($PdfPath))
    $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($src)
    $pdf = Await-PdfDocument ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($ras))
    $pages = New-Object 'System.Collections.Generic.List[System.Drawing.Bitmap]'
    $streams = New-Object System.Collections.ArrayList
    try {
      for ($i = 0; $i -lt $pdf.PageCount; $i++) {
        $page = $pdf.GetPage([uint32]$i)
        try { $pages.Add((Get-PdfPage $page $DestWidth $streams)) } finally { $page.Dispose() }
      }
      if ($pages.Count -eq 0) { throw 'The PDF has no pages' }
      $stacked = [MahImg]::StackPages($pages.ToArray(), 16)
      try { , [MahImg]::Png($stacked) } finally { $stacked.Dispose() }
    } finally {
      foreach ($p in $pages) { $p.Dispose() }
      foreach ($s in $streams) { $s.Dispose() }
      $ras.Dispose(); $src.Dispose()
    }
  }

  # A finished render: kept (memory, and disk for Word), sent, logged.
  function Send-Render($Job, [byte[]]$Bytes, [string]$Type, [hashtable]$Extra) {
    $h = @{ 'X-Outlook-Mode' = $Job.Mode; 'X-Outlook-Ms' = [string]$Job.Sw.ElapsedMilliseconds; 'X-Outlook-Cache' = 'miss'; 'X-Outlook-Missing' = [string]$Job.Missing; 'X-Outlook-Worker' = $env:COMPUTERNAME }
    if ($Extra) { foreach ($k in $Extra.Keys) { $h[$k] = $Extra[$k] } }
    $Sync.Cache[$Job.Key] = @{ Bytes = $Bytes; Type = $Type; Headers = $h.Clone(); At = [DateTime]::UtcNow }
    if ($Job.Mode -eq 'word') { [MahCache]::Put($Job.Key, $Bytes, $Type, $h) }
    $out = $h.Clone()
    foreach ($k in $Job.Cors.Keys) { $out[$k] = $Job.Cors[$k] }
    [MahHttp]::Respond($Job.Client, 200, $Type, $Bytes, $out)
    Write-Log ('{0} {1}px  {2} ms  {3} KB{4}{5}' -f $Job.Mode, $Job.Width, $Job.Sw.ElapsedMilliseconds, [Math]::Round($Bytes.Length / 1KB),
      $(if ($Job.Missing) { "  ($($Job.Missing) image(s) missing)" } else { '' }), $(if ($h['X-Outlook-Fallback']) { '  (printed: the capture was black)' } else { '' }))
  }

  function Send-Failure($Job, [string]$Message) {
    Write-Log "Render failed: $Message"
    $body = [Text.Encoding]::UTF8.GetBytes('{"error":' + (ConvertTo-Json ([string]"$($Job.Mode) render failed: $Message")) + '}')
    [MahHttp]::Respond($Job.Client, 500, 'application/json; charset=utf-8', $body, $Job.Cors)
  }

  # Word's PDF -> the PNG the browser gets.
  function Complete-WordPng($Job, [string]$Pdf) {
    try {
      $dpi = [int]$Job.Dpi
      $png = Convert-PdfToPng $Pdf ([int][Math]::Round([int]$Job.Width * $dpi / 96.0))
      Send-Render $Job $png 'image/png' @{ 'X-Outlook-Scale' = (Format-Scale ($dpi / 96.0)) }
    } finally {
      Remove-Item -LiteralPath $Pdf -ErrorAction SilentlyContinue
    }
  }

  # ---------------- Word engine ----------------
  $script:Word = $null
  $script:WordPid = 0
  $script:WordRenders = 0

  function Start-WordEngine {
    [System.Threading.Monitor]::Enter($Sync.CreateLock)
    try {
      $before = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object Id)
      $w = New-Object -ComObject Word.Application
      $deadline = (Get-Date).AddSeconds(5)
      $new = @()
      do {
        Start-Sleep -Milliseconds 100
        $new = @(Get-Process WINWORD -ErrorAction SilentlyContinue | ForEach-Object Id | Where-Object { $before -notcontains $_ -and -not $Sync.WordPids.ContainsKey($_) })
      } while ($new.Count -eq 0 -and (Get-Date) -lt $deadline)
      $script:WordPid = if ($new.Count -eq 1) { [int]$new[0] } else { 0 }
      if ($script:WordPid) { [void]$Sync.WordPids.TryAdd($script:WordPid, 0) }
    } finally { [System.Threading.Monitor]::Exit($Sync.CreateLock) }
    $w.Visible = $false
    $w.DisplayAlerts = 0                      # wdAlertsNone
    $w.ScreenUpdating = $false
    try { $w.AutomationSecurity = 3 } catch { } # msoAutomationSecurityForceDisable: no macros
    try { $w.Options.ConfirmConversions = $false } catch { }
    try { $w.Options.PrintBackgrounds = $true } catch { }
    try { $w.Options.CheckSpellingAsYouType = $false; $w.Options.CheckGrammarAsYouType = $false } catch { }
    # Nothing in the background: no repagination while idle, no autosave copies, no animations.
    try { $w.Options.Pagination = $false } catch { }
    try { $w.Options.BackgroundSave = $false } catch { }
    try { $w.Options.SaveNormalPrompt = $false } catch { }
    try { $w.Options.AnimateScreenMovements = $false } catch { }
    $script:Word = $w
    $script:WordRenders = 0
    Write-Log ('Word ready' + $(if ($script:WordPid) { " (pid $($script:WordPid))" } else { '' }))
  }

  function Stop-WordEngine {
    $w = $script:Word
    $script:Word = $null
    if ($w) {
      try { $w.Quit(0) } catch { }
      try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($w) } catch { }
    }
    if ($script:WordPid) {
      $p = Get-Process -Id $script:WordPid -ErrorAction SilentlyContinue
      if ($p -and -not $p.WaitForExit(3000)) { try { $p.Kill() } catch { } }
      $junk = 0; [void]$Sync.WordPids.TryRemove($script:WordPid, [ref]$junk)
      $script:WordPid = 0
    }
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  }

  # Word opens the email (email.htm with its images beside it in email_files\)
  # and prints it to PDF. Returns the PDF's path; the folder is removed.
  function Invoke-WordJob($Job) {
    if (-not $script:Word -or $script:WordRenders -ge 100) { Stop-WordEngine; Start-WordEngine }
    $script:WordRenders++
    $pdf = Join-Path $env:TEMP ('mahmail-' + $Job.Id + '.pdf')
    $width = [int]$Job.Width; $dpi = [int]$Job.Dpi
    $doc = $null
    try {
      # Open(FileName, ConfirmConversions, ReadOnly, AddToRecentFiles)
      $doc = $script:Word.Documents.Open([string]$Job.Htm, $false, $true, $false)
      try { $doc.ShowSpellingErrors = $false; $doc.ShowGrammaticalErrors = $false } catch { }
      # The page first, then the view: Word lays the email out once.
      $setup = $doc.PageSetup
      $setup.PageWidth = [single]($width * 72.0 / 96.0)             # the reading pane's width, in points
      $setup.PageHeight = [single]1584                              # 22 in, Word's tallest page
      foreach ($m in 'TopMargin', 'BottomMargin', 'LeftMargin', 'RightMargin', 'HeaderDistance', 'FooterDistance') {
        try { $setup.$m = [single]0 } catch { }
      }
      try { $doc.ActiveWindow.View.Type = 3 } catch { }            # wdPrintView
      try { $doc.ActiveWindow.View.DisplayBackgrounds = $true } catch { }
      # Screen quality (images at most 150 ppi: plenty for 96 dpi) unless a sharper picture was asked for.
      $optimize = if ($dpi -gt 144) { 0 } else { 1 }
      try {
        # ExportAsFixedFormat(OutputFileName, wdExportFormatPDF, OpenAfterExport, OptimizeFor, wdExportAllDocument,
        #   From, To, wdExportDocumentContent, IncludeDocProps, KeepIRM, wdExportCreateNoBookmarks,
        #   DocStructureTags, BitmapMissingFonts, UseISO19005_1): no tagged-PDF structure, which is slow for table emails.
        $doc.ExportAsFixedFormat($pdf, 17, $false, $optimize, 0, 1, 1, 0, $false, $true, 0, $false, $true, $false)
      } catch {
        $doc.ExportAsFixedFormat($pdf, 17, $false, 0)
      }
    } finally {
      if ($doc) { try { $doc.Close(0) } catch { }; try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($doc) } catch { } }
      if ($Job.Dir) { Remove-Item -LiteralPath ([string]$Job.Dir) -Recurse -Force -ErrorAction SilentlyContinue }
    }
    $pdf
  }

  # ---------------- Outlook engine ----------------
  $script:Outlook = $null

  function Get-OutlookApp {
    if ($script:Outlook) { try { [void]$script:Outlook.Version; return $script:Outlook } catch { $script:Outlook = $null } }
    try { $script:Outlook = [Runtime.InteropServices.Marshal]::GetActiveObject('Outlook.Application') }
    catch { $script:Outlook = New-Object -ComObject Outlook.Application }
    $script:Outlook
  }

  function Get-OutlookExe {
    foreach ($key in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\OUTLOOK.EXE', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\OUTLOOK.EXE') {
      $p = (Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue).'(default)'
      if ($p -and (Test-Path -LiteralPath $p)) { return $p }
    }
    'outlook.exe'
  }

  # Whether Outlook draws message bodies dark: the Office theme (Black, or
  # "Use system setting" with Windows apps in dark mode).
  function Get-OfficeDark {
    $theme = (Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Office\16.0\Common' -Name 'UI Theme' -ErrorAction SilentlyContinue).'UI Theme'
    if ($theme -eq 4) { return 'on' }
    if ($theme -eq 6) {
      $light = (Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize' -Name AppsUseLightTheme -ErrorAction SilentlyContinue).AppsUseLightTheme
      if ($light -eq 0) { return 'on' }
    }
    'off'
  }

  function Invoke-OutlookJob($Job) {
    $eml = Join-Path $env:TEMP ('mahmail-' + $Job.Id + '.eml')
    [IO.File]::WriteAllBytes($eml, [byte[]]$Job.Payload)
    $ol = Get-OutlookApp
    $tag = [string]$Job.Id
    $width = [int]$Job.Width
    $prevForeground = [MahWin]::GetForegroundWindow()
    $hwnd = [IntPtr]::Zero; $insp = $null; $wwg = [IntPtr]::Zero
    $headers = @{ 'X-Outlook-Dark' = (Get-OfficeDark) }
    try {
      # /eml opens the message in a read window, as a received email. Never .Send().
      Start-Process -FilePath (Get-OutlookExe) -ArgumentList @('/eml', ('"' + $eml + '"'))
      $deadline = (Get-Date).AddSeconds(15)
      while ((Get-Date) -lt $deadline -and $hwnd -eq [IntPtr]::Zero) {
        $hwnd = [MahWin]::FindTop('rctrl_renwnd32', $tag)
        if ($hwnd -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 80 }
      }
      if ($hwnd -eq [IntPtr]::Zero) { throw "Outlook didn't open the message (is Outlook set up with a profile?)" }
      # Behind every other window, without taking focus.
      if ([MahWin]::IsZoomed($hwnd) -or [MahWin]::IsIconic($hwnd)) { [void][MahWin]::ShowWindow($hwnd, 4) }  # SW_SHOWNOACTIVATE
      [void][MahWin]::SetWindowPos($hwnd, [MahWin]::HWND_BOTTOM, 0, 0, 0, 0, [MahWin]::SWP_NOMOVE -bor [MahWin]::SWP_NOSIZE -bor [MahWin]::SWP_NOACTIVATE)
      if ($prevForeground -ne [IntPtr]::Zero) { [void][MahWin]::SetForegroundWindow($prevForeground) }

      foreach ($i in @($ol.Inspectors)) { if ([string]$i.Caption -like "*$tag*") { $insp = $i; break } }
      $deadline = (Get-Date).AddSeconds(8)
      while ((Get-Date) -lt $deadline -and $wwg -eq [IntPtr]::Zero) {
        $wwg = [MahWin]::FindChild($hwnd, '_WwG')
        if ($wwg -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 80 }
      }
      if ($wwg -eq [IntPtr]::Zero) { throw 'The message body window (_WwG) was not found' }

      $wd = $null; $win = $null
      if ($insp) { try { $wd = $insp.WordEditor; $win = $wd.Windows.Item(1) } catch { $wd = $null; $win = $null } }
      if ($win) { try { $win.View.Zoom.Percentage = 100 } catch { } }

      # Size the window so the body is the reading pane's width (in device pixels).
      $scale = [System.Drawing.Graphics]::FromHwnd([IntPtr]::Zero).DpiX / 96.0
      $headers['X-Outlook-Scale'] = (Format-Scale $scale)
      $area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
      $target = [int][Math]::Round($width * $scale)
      for ($pass = 0; $pass -lt 3; $pass++) {
        $wr = [MahWin]::WindowRect($hwnd); $cr = [MahWin]::ScreenClient($wwg)
        if ([Math]::Abs($cr.Width - $target) -le 1) { break }
        $w = [Math]::Max(200, $wr.Width - $cr.Width + $target)
        [void][MahWin]::SetWindowPos($hwnd, [MahWin]::HWND_BOTTOM, $area.X, $area.Y, $w, $area.Height, [MahWin]::SWP_NOACTIVATE)
        Start-Sleep -Milliseconds 200
      }
      if ($win) { try { $win.VerticalPercentScrolled = 0 } catch { } }
      Start-Sleep -Milliseconds 250   # layout and VML settle

      $frames = New-Object 'System.Collections.Generic.List[System.Drawing.Bitmap]'
      try {
        $height = 0
        for ($k = 0; $k -lt 300; $k++) {
          $bmp = [MahWin]::CaptureClient($hwnd, $wwg)
          if ($frames.Count -gt 0 -and [MahImg]::Same($frames[$frames.Count - 1], $bmp)) { $bmp.Dispose(); break }
          $frames.Add($bmp); $height += $bmp.Height
          if ($height -ge $Cfg.MaxHeightPx) { break }
          $scrolled = $false
          if ($win) { try { $win.LargeScroll(1); $scrolled = $true } catch { } }
          if (-not $scrolled) { [void][MahWin]::SendMessage($wwg, [MahWin]::WM_VSCROLL, [IntPtr]3, [IntPtr]::Zero) }  # SB_PAGEDOWN
          Start-Sleep -Milliseconds 140
        }
        if ($frames.Count -gt 0 -and -not [MahImg]::IsBlack($frames[0])) {
          $img = [MahImg]::StitchScroll($frames, 24, $Cfg.MaxHeightPx)
          try { return @{ Bytes = [MahImg]::Png($img); Type = 'image/png'; Headers = $headers } } finally { $img.Dispose() }
        }
      } finally { foreach ($f in $frames) { $f.Dispose() } }

      # The capture came back black (GPU-composed window): print the message body instead.
      if (-not $wd) { throw 'The capture was black and the message body could not be printed' }
      $pdf = Join-Path $env:TEMP ('mahmail-' + $Job.Id + '.pdf')
      try {
        $wd.ExportAsFixedFormat($pdf, 17, $false, 0)
        $headers['X-Outlook-Fallback'] = 'word-editor-pdf'
        return @{ Bytes = (Convert-PdfToPng $pdf ([int][Math]::Round($width * [int]$Job.Dpi / 96.0))); Type = 'image/png'; Headers = $headers }
      } finally { Remove-Item -LiteralPath $pdf -ErrorAction SilentlyContinue }
    } finally {
      if ($insp) { try { $insp.Close(1) } catch { } ; try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($insp) } catch { } }  # olDiscard
      elseif ($hwnd -ne [IntPtr]::Zero -and [MahWin]::IsWindow($hwnd)) { [void][MahWin]::PostMessage($hwnd, [MahWin]::WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero) }
      Start-Sleep -Milliseconds 100
      Remove-Item -LiteralPath $eml -ErrorAction SilentlyContinue
    }
  }
}


# ---------------------------------------------------------------------------
# One slot: take jobs from its engine's queue, render, answer the browser.
# Word slot 1 keeps Word open; the others start Word only when emails are
# waiting and no Word is free, and close it after -IdleMinutes without work.
# ---------------------------------------------------------------------------
$SlotScript = {
  param($Sync, $Cfg, $SlotName, $Engine, $EngineText)
  $ErrorActionPreference = 'Stop'
  $script:SlotName = $SlotName
  . ([scriptblock]::Create($EngineText))
  Add-Type -AssemblyName System.Net.Http

  # For the email's remote images (this PC's own internet, proxy included).
  $handler = New-Object System.Net.Http.HttpClientHandler
  $handler.UseProxy = $true
  $handler.UseDefaultCredentials = $true
  try { $handler.DefaultProxyCredentials = [System.Net.CredentialCache]::DefaultCredentials } catch { }
  $http = New-Object System.Net.Http.HttpClient($handler)
  $http.Timeout = [TimeSpan]::FromSeconds(8)
  $http.MaxResponseContentBufferSize = 5MB
  [void]$http.DefaultRequestHeaders.TryAddWithoutValidation('User-Agent', 'mahmail-worker/1 (PowerShell)')
  $queue = $Sync.Queues[$Engine]
  $keepWarm = ($SlotName -eq 'w1')
  $lastUsed = [DateTime]::UtcNow

  # 0: no Word, 1: Word open and free, 2: rendering.
  function Set-State([int]$State) { $Sync.SlotState[$SlotName] = $State }
  function Get-FreeWords { $n = 0; foreach ($v in $Sync.SlotState.Values) { if ($v -eq 1) { $n++ } }; $n }

  try {
    while (-not $Sync.Stop) {
      if ($Engine -eq 'word' -and -not $script:Word) {
        Set-State 0
        if (-not $keepWarm -and ($queue.Count -eq 0 -or (Get-FreeWords) -gt 0)) { Start-Sleep -Milliseconds 150; continue }
        $why = $null
        $Sync.Starting = [DateTime]::UtcNow
        try { Start-WordEngine; if ([string]$Sync.Errors['word'] -like "Word didn't start*") { $Sync.Errors['word'] = '' } } catch {
          $why = "Word didn't start: $($_.Exception.GetBaseException().Message)"
          $Sync.Errors['word'] = $why
          Write-Log $why
          Stop-WordEngine
        } finally { $Sync.Starting = [DateTime]::MinValue }
        if ($why) {
          # No other Word either: say so to whoever waits (they used to wait forever).
          $open = 0; foreach ($v in $Sync.SlotState.Values) { if ($v -gt 0) { $open++ } }
          $job = $null
          while ($open -eq 0 -and $queue.TryTake([ref]$job)) { Send-Failure $job $why }
          Start-Sleep -Seconds 5
        }
        continue
      }
      if ($Engine -eq 'word') { Set-State 1 }
      $job = $null
      if (-not $queue.TryTake([ref]$job, 500)) {
        if ($Engine -eq 'word' -and -not $keepWarm -and ([DateTime]::UtcNow - $lastUsed).TotalMinutes -ge $Cfg.IdleMinutes) {
          Set-State 0
          Write-Log "Word closed (no work for $($Cfg.IdleMinutes) min)"
          Stop-WordEngine
        }
        continue
      }
      if ($Engine -eq 'word') { Set-State 2 }
      $lastUsed = [DateTime]::UtcNow
      if ([MahHttp]::IsClosed($job.Client)) { Write-Log 'skipped (the browser moved on)'; try { $job.Client.Close() } catch { }; continue }
      try {
        $job.Missing = 0
        if ($Engine -eq 'word') {
          $prep = [MahMime]::Prepare([string]$job.Html, $job.Parts, $true, $http)
          $job.Missing = $prep.Missing
          $job.Dir = Join-Path $env:TEMP ('mahmail-' + $job.Id)
          $job.Htm = [MahMime]::WriteFolder($prep, [string]$job.Dir)
          $prep = $null
          $pdf = Invoke-WordJob $job
          if ($job.Format -eq 'pdf') {
            try { Send-Render $job ([IO.File]::ReadAllBytes($pdf)) 'application/pdf' @{} } finally { Remove-Item -LiteralPath $pdf -ErrorAction SilentlyContinue }
          } elseif ($Cfg.RasterSlots -gt 0) {
            # A picture slot turns the PDF into the PNG: Word takes the next email now.
            $job.Pdf = $pdf
            $Sync.Queues.raster.Add($job)
            $Sync.Errors['word'] = ''
          } else {
            Complete-WordPng $job $pdf
          }
        } else {
          $prep = [MahMime]::Prepare([string]$job.Html, $job.Parts, $false, $http)
          $job.Missing = $prep.Missing
          $job.Payload = [MahMime]::BuildEml($prep, $job.Subject)
          $prep = $null
          $r = Invoke-OutlookJob $job
          Send-Render $job $r.Bytes $r.Type $r.Headers
          $Sync.Errors['outlook'] = ''
        }
      } catch {
        $Sync.Errors[$Engine] = [string]$_.Exception.GetBaseException().Message
        Send-Failure $job $_.Exception.GetBaseException().Message
        if ($job.Dir) { Remove-Item -LiteralPath ([string]$job.Dir) -Recurse -Force -ErrorAction SilentlyContinue }
        if ($Engine -eq 'word') { Stop-WordEngine }   # a fresh Word for the next job
      }
    }
  } finally {
    if ($Engine -eq 'word') { Stop-WordEngine }
    if ($script:Outlook) { try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($script:Outlook) } catch { } }
    $http.Dispose()
  }
}

# ---------------------------------------------------------------------------
# One picture slot: Word's PDFs -> PNG, beside Word (which goes on to the next email).
# ---------------------------------------------------------------------------
$RasterScript = {
  param($Sync, $Cfg, $SlotName, $EngineText)
  $ErrorActionPreference = 'Stop'
  $script:SlotName = $SlotName
  . ([scriptblock]::Create($EngineText))
  $queue = $Sync.Queues.raster
  while (-not $Sync.Stop) {
    $job = $null
    if (-not $queue.TryTake([ref]$job, 500)) { continue }
    if ([MahHttp]::IsClosed($job.Client)) {
      Write-Log 'skipped (the browser moved on)'
      try { $job.Client.Close() } catch { }
      Remove-Item -LiteralPath ([string]$job.Pdf) -ErrorAction SilentlyContinue
      continue
    }
    try { Complete-WordPng $job ([string]$job.Pdf) } catch { Send-Failure $job $_.Exception.GetBaseException().Message }
  }
}

# ---------------------------------------------------------------------------
# Start
# ---------------------------------------------------------------------------
if ($PSVersionTable.PSVersion.Major -lt 5) { throw 'Windows PowerShell 5.1 or later is needed.' }
if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') { throw "PowerShell runs in $($ExecutionContext.SessionState.LanguageMode) mode here; the worker needs FullLanguage." }
if (-not (Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\Word.Application')) { throw 'Microsoft Word (desktop Office) is not installed for this user.' }
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

Add-Type -AssemblyName System.Net.Http
Add-Type -AssemblyName System.Web.Extensions
Add-Type -TypeDefinition $NativeSource -ReferencedAssemblies System.Drawing, System.Net.Http -ErrorAction Stop
[void][MahWin]::SetProcessDPIAware()
# Selecting text in this window would freeze the worker (and mahMail's server in the same
# window) until Esc: renders hung when mahMail ran in the Command Prompt it was installed from.
try { if ([MahConsole]::NoQuickEdit()) { Write-Host 'Text selection by mouse is off in this window (it would pause renders). Edit > Mark still selects.' -ForegroundColor DarkGray } } catch { }

# How many Word copies: from this PC's cores and memory (a thin laptop gets 1 or 2). Only the
# first starts at once; the others start when emails wait, and close again when idle.
$Cores = [Environment]::ProcessorCount
$RamGB = 0
try { Add-Type -AssemblyName Microsoft.VisualBasic; $RamGB = [Math]::Round((New-Object Microsoft.VisualBasic.Devices.ComputerInfo).TotalPhysicalMemory / 1GB) } catch { }
if ($WordWorkers -eq 0) {
  $auto = [int][Math]::Max(1, [Math]::Min(3, [Math]::Floor($Cores / 2)))
  if ($RamGB -gt 0 -and $RamGB -lt 12) { $auto = [Math]::Min($auto, 2) }
  if ($RamGB -gt 0 -and $RamGB -lt 6) { $auto = 1 }
  $WordWorkers = $auto
}
if ($RasterWorkers -eq 0) { $RasterWorkers = $(if ($Cores -ge 4) { 2 } else { 1 }) }

$Sync = [hashtable]::Synchronized(@{
  Stop       = $false
  Log        = New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'
  CreateLock = New-Object Object
  WordPids   = New-Object 'System.Collections.Concurrent.ConcurrentDictionary[int,int]'
  SlotState  = New-Object 'System.Collections.Concurrent.ConcurrentDictionary[string,int]'
  Errors     = New-Object 'System.Collections.Concurrent.ConcurrentDictionary[string,string]'   # engine -> why it last failed
  Starting   = [DateTime]::MinValue   # since when Word is starting (MinValue: it isn't)
  Cache      = New-Object 'System.Collections.Concurrent.ConcurrentDictionary[string,object]'
  Queues     = @{
    word    = New-Object 'System.Collections.Concurrent.BlockingCollection[object]'
    outlook = New-Object 'System.Collections.Concurrent.BlockingCollection[object]'
    raster  = New-Object 'System.Collections.Concurrent.BlockingCollection[object]'
  }
})
$Sync.Errors['word'] = ''; $Sync.Errors['outlook'] = ''
$Cfg = @{ MaxHeightPx = $MaxHeightPx; IdleMinutes = $IdleMinutes; RasterSlots = $RasterWorkers }

# Word renders kept on disk: the same email opens instantly after a restart.
if ($CacheMB -gt 0) {
  $cacheRoot = $(if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { $env:TEMP })
  [MahCache]::Dir = Join-Path $cacheRoot 'mahMail\render-cache'
  [MahCache]::MaxBytes = [long]$CacheMB * 1MB
  [MahCache]::Prune()
}
# Leftovers of a worker that was closed mid-render.
Get-ChildItem -LiteralPath $env:TEMP -Filter 'mahmail-*' -ErrorAction SilentlyContinue |
  Where-Object { $_.LastWriteTime -lt (Get-Date).AddHours(-1) } |
  ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }

function Flush-Log {
  $line = $null
  while ($Sync.Log.TryDequeue([ref]$line)) { Write-Host $line }
}

if ($SelfTest) {
  # A sample with a table, a VML button and images (a cid: image with no file, and one of the
  # app's placeholders: both are drawn by the worker), through the Word engine.
  $script:SlotName = 'st'
  . $EngineCode
  $html = @'
<!DOCTYPE html><html><head><meta charset="utf-8"><title>mahMail self-test</title></head>
<body style="margin:0;background:#eef2f4"><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" style="background:#ffffff;font-family:Segoe UI,Arial,sans-serif">
<tr><td style="padding:24px 24px 8px"><img src="cid:selftest-logo" width="240" height="60" alt="logo" style="display:block"></td></tr>
<tr><td style="padding:16px 24px;font-size:24px;font-weight:bold;color:#2d353b">Real Outlook self-test</td></tr>
<tr><td style="padding:0 24px 16px;font-size:15px;line-height:22px;color:#4f5b58">If you can read this and see two picture boxes in the PNG, Word renders with images and Windows.Data.Pdf rasterizes on this PC.</td></tr>
<tr><td style="padding:0 24px 24px"><img src="/placeholders/552x120-a7c080.png" width="552" height="120" alt="banner" style="display:block"></td></tr>
<tr><td style="padding:0 24px 32px"><!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" style="height:44px;v-text-anchor:middle;width:200px" arcsize="20%" fillcolor="#a7c080" stroke="f"><center style="color:#2d353b;font-weight:bold">VML button</center></v:roundrect><![endif]--></td></tr>
</table></body></html>
'@
  $dir = Join-Path $env:TEMP 'mahmail-selftest'
  Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
  $prep = [MahMime]::Prepare($html, $null, $true, $null)
  $job = @{ Id = 'selftest'; Width = 820; Dpi = 96; Format = 'png'; Dir = $dir; Htm = [MahMime]::WriteFolder($prep, $dir) }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  try {
    Start-WordEngine
    $started = $sw.ElapsedMilliseconds
    $pdf = Invoke-WordJob $job
    $printed = $sw.ElapsedMilliseconds
    try { $png = Convert-PdfToPng $pdf 820 } finally { Remove-Item -LiteralPath $pdf -ErrorAction SilentlyContinue }
    $out = Join-Path $env:TEMP 'mahmail-selftest.png'
    [IO.File]::WriteAllBytes($out, $png)
    Flush-Log
    Write-Host ("Self-test OK in {0} ms (Word start {1} ms, render {2} ms, picture {3} ms{4}): {5}" -f $sw.ElapsedMilliseconds, $started, ($printed - $started), ($sw.ElapsedMilliseconds - $printed),
      $(if ($script:BmpEncoder) { ', BMP pages' } else { ', PNG pages' }), $out) -ForegroundColor Green
    Start-Process $out
  } finally {
    Stop-WordEngine
    Flush-Log
  }
  return
}

# ---------------------------------------------------------------------------
# HTTP: who may ask, and what they get.
# ---------------------------------------------------------------------------
$Origins = @($DefaultOrigins + $AllowOrigin | ForEach-Object { ([string]$_).TrimEnd('/').ToLowerInvariant() } | Where-Object { $_ } | Select-Object -Unique)
$HostsOk = @("127.0.0.1:$Port", "localhost:$Port")
# The app served on this PC (node serve.js from the packaged copy), on any port, and any of
# the app's own pugg.in addresses (mahmail.pugg.in, mamail.pugg.in, ...).
$LocalOrigin = '^https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$'
$AppOrigin = '^https://([a-z0-9-]+\.)*pugg\.in$'
$Json = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$Json.MaxJsonLength = [int]::MaxValue
$HasOutlook = (-not $NoOutlook) -and (Test-Path -LiteralPath 'Registry::HKEY_CLASSES_ROOT\Outlook.Application')
$MaxBody = 40MB
$CacheMax = 60

function Write-Log([string]$Message) { $Sync.Log.Enqueue(('{0} {1,-3} {2}' -f (Get-Date -Format 'HH:mm:ss'), 'web', $Message)) }

function Get-Cors([string]$Origin) {
  if (-not $Origin) { return @{} }
  @{
    'Access-Control-Allow-Origin'   = $Origin
    'Vary'                          = 'Origin'
    'Access-Control-Expose-Headers' = 'X-Outlook-Mode, X-Outlook-Ms, X-Outlook-Cache, X-Outlook-Missing, X-Outlook-Fallback, X-Outlook-Dark, X-Outlook-Scale, X-Outlook-Worker'
  }
}

function Send-Json($Client, [int]$Status, $Data, [hashtable]$Headers) {
  $bytes = [Text.Encoding]::UTF8.GetBytes($Json.Serialize($Data))
  [MahHttp]::Respond($Client, $Status, 'application/json; charset=utf-8', $bytes, $Headers)
}

function Get-Key([string]$Text) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try { [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($Text))).Replace('-', '') } finally { $sha.Dispose() }
}

function Limit-Cache {
  while ($Sync.Cache.Count -gt $CacheMax) {
    $oldest = $Sync.Cache.GetEnumerator() | Sort-Object { $_.Value.At } | Select-Object -First 1
    $gone = $null
    [void]$Sync.Cache.TryRemove($oldest.Key, [ref]$gone)
  }
}

function Send-Cached($Client, $Hit, [hashtable]$Cors) {
  $h = $Hit.Headers.Clone(); $h['X-Outlook-Cache'] = 'hit'; $h['X-Outlook-Ms'] = '0'
  foreach ($k in $Cors.Keys) { $h[$k] = $Cors[$k] }
  [MahHttp]::Respond($Client, 200, $Hit.Type, $Hit.Bytes, $h)
}

$script:Seq = 0
function Invoke-Connection($Client) {
  $req = $null
  try { $req = [MahHttp]::Read($Client, $MaxBody) } catch { $req = $null }
  if (-not $req) { try { $Client.Close() } catch { }; return }

  # Only this PC's browser on the mahMail app's pages (and local tools, which send no Origin).
  if ($HostsOk -notcontains $req.Header('Host').ToLowerInvariant()) { return Send-Json $Client 403 @{ error = 'Wrong host.' } @{} }
  $origin = $req.Header('Origin').TrimEnd('/').ToLowerInvariant()
  if ($origin -and $Origins -notcontains $origin -and $origin -notmatch $LocalOrigin -and $origin -notmatch $AppOrigin) {
    Write-Log "Refused a request from $origin (not a mahMail address; add it with -AllowOrigin)."
    return Send-Json $Client 403 @{ error = "$origin may not use this worker." } @{}
  }
  $cors = Get-Cors $req.Header('Origin')

  # mahMail stops the worker: its server on this PC before a restart, or Settings > Emulators
  # (an allowed page, checked above). The worker closes its Word copies on the way out.
  if ($req.Path -eq '/quit' -and $req.Method -eq 'POST') {
    Write-Log 'Stopping: mahMail asked for it.'
    $script:Quit = $true
    return Send-Json $Client 200 @{ ok = $true } $cors
  }

  if ($req.Method -eq 'OPTIONS') {
    $h = $cors.Clone()
    $h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    $h['Access-Control-Allow-Headers'] = 'Content-Type, Accept'
    $h['Access-Control-Max-Age'] = '600'
    $h['Access-Control-Allow-Private-Network'] = 'true'   # Chrome's local network preflight
    return [MahHttp]::Respond($Client, 204, $null, $null, $h)
  }
  if ($req.Path -eq '/status' -and $req.Method -eq 'GET') {
    $open = 0; foreach ($v in $Sync.SlotState.Values) { if ($v -gt 0) { $open++ } }
    $errors = @{}
    foreach ($e in $Sync.Errors.GetEnumerator()) { if ($e.Value) { $errors[$e.Key] = $e.Value } }
    $since = $Sync.Starting
    if ($open -eq 0 -and $since -ne [DateTime]::MinValue -and ([DateTime]::UtcNow - $since).TotalSeconds -gt 25) {
      $errors['word'] = "Word is still starting after $([int]([DateTime]::UtcNow - $since).TotalSeconds) s: look for a Word window that asks something."
    }
    return Send-Json $Client 200 @{
      ok = $true; app = 'mahmail-worker'; version = $Version
      engines = @{ word = $true; outlook = [bool]$HasOutlook }
      slots = @{ word = $WordWorkers; wordOpen = $open; raster = $RasterWorkers; outlook = $(if ($HasOutlook) { 1 } else { 0 }) }
      queue = @{ word = $Sync.Queues.word.Count; raster = $Sync.Queues.raster.Count; outlook = $Sync.Queues.outlook.Count }
      diskCache = ([MahCache]::Dir.Length -gt 0)
      errors = $errors; port = $Port; pid = $PID; canStop = $true
    } $cors
  }
  if ($req.Path -ne '/render') { return Send-Json $Client 404 @{ error = 'Not found.' } $cors }
  if ($req.Method -ne 'POST') { return Send-Json $Client 405 @{ error = 'POST only.' } $cors }
  if ($req.TooLarge) { return Send-Json $Client 413 @{ error = 'The email is too large (40 MB max).' } $cors }

  try { $body = $Json.DeserializeObject([Text.Encoding]::UTF8.GetString($req.Body)) } catch { $body = $null }
  if (-not $body -or -not ([string]$body['html']).Trim()) { return Send-Json $Client 400 @{ error = 'The email is empty.' } $cors }
  $mode = if ($body['mode'] -eq 'outlook') { 'outlook' } else { 'word' }
  if ($mode -eq 'outlook' -and -not $HasOutlook) { return Send-Json $Client 503 @{ error = 'Outlook is not available on this PC (use Word).'; engine = 'outlook' } $cors }
  $width = [int][Math]::Min(2000, [Math]::Max(200, [double]$(if ($body['width']) { $body['width'] } else { 820 })))
  $dpi = [int][Math]::Min(288, [Math]::Max(72, [double]$(if ($body['dpi']) { $body['dpi'] } else { 96 })))
  $format = if ($mode -eq 'word' -and $body['format'] -eq 'pdf') { 'pdf' } else { 'png' }

  $parts = New-Object 'System.Collections.Generic.List[MahPart]'
  $keyText = New-Object System.Text.StringBuilder
  # The worker's version is part of the key: a newer worker draws again.
  [void]$keyText.Append("$Version|$mode|$width|$dpi|$format|").Append([string]$body['html'])
  foreach ($p in @($body['inline'])) {
    if (-not $p -or -not $p['cid'] -or -not $p['data']) { continue }
    try {
      $part = New-Object MahPart
      $part.Cid = [string]$p['cid']; $part.ContentType = [string]$p['contentType']; $part.FileName = [string]$p['filename']
      $part.Data = [Convert]::FromBase64String(([string]$p['data']) -replace '\s', '')
      $parts.Add($part)
      [void]$keyText.Append('|').Append($part.Cid).Append('|').Append([string]$p['data'])
    } catch { }
  }
  $key = Get-Key $keyText.ToString()

  if (-not $body['fresh']) {
    $hit = $null
    if ($Sync.Cache.TryGetValue($key, [ref]$hit)) {
      $hit.At = [DateTime]::UtcNow
      return Send-Cached $Client $hit $cors
    }
    if ($mode -eq 'word') {
      $type = ''; $kept = $null
      $bytes = [MahCache]::Get($key, [ref]$type, [ref]$kept)
      if ($bytes) {
        $hit = @{ Bytes = $bytes; Type = $type; Headers = $kept; At = [DateTime]::UtcNow }
        $Sync.Cache[$key] = $hit
        Limit-Cache
        return Send-Cached $Client $hit $cors
      }
    }
  }

  $script:Seq++
  $id = '{0}{1}' -f [DateTime]::UtcNow.ToString('HHmmssfff'), $script:Seq
  $Sync.Queues[$mode].Add(@{
    Id = $id; Key = $key; Client = $Client; Cors = $cors; Mode = $mode
    Html = [string]$body['html']; Parts = $parts; Subject = "mahmail render $id"
    Width = $width; Dpi = $dpi; Format = $format; Sw = [Diagnostics.Stopwatch]::StartNew(); Missing = 0
  })
  Limit-Cache
}

# ---------------------------------------------------------------------------
# Run
# ---------------------------------------------------------------------------
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch {
  $socket = $_.Exception.GetBaseException()
  if ([string]$socket.SocketErrorCode -eq 'AccessDenied') { throw "Port $Port is blocked by Windows (reserved, often by Hyper-V, WSL or Docker): use another one, -Port 24917." }
  throw "Port $Port is taken: is the worker already running? ($($socket.Message))"
}

$engineText = $EngineCode.ToString()
$slots = @()
for ($i = 1; $i -le $WordWorkers; $i++) { $slots += , @("w$i", 'word') }
if ($HasOutlook) { $slots += , @('o1', 'outlook') }
elseif (-not $NoOutlook) { Write-Host 'Outlook is not installed: only the Word engine runs.' -ForegroundColor Yellow }
for ($i = 1; $i -le $RasterWorkers; $i++) { $slots += , @("p$i", 'raster') }

Write-Host ''
Write-Host "mahMail render worker $Version  ->  http://127.0.0.1:$Port" -ForegroundColor Cyan
Write-Host ("  Up to {0} Word cop{1} (one open now, more while emails wait){2}, {3} picture thread(s)   -   {4} cores{5}" -f $WordWorkers, $(if ($WordWorkers -eq 1) { 'y' } else { 'ies' }),
  $(if ($HasOutlook) { ' + Outlook' } else { '' }), $RasterWorkers, $Cores, $(if ($RamGB) { ", $RamGB GB" } else { '' }))
Write-Host ("  For {0}.  Renders kept on disk: {1}" -f (($Origins + '*.pugg.in' + 'this PC (localhost, any port)') -join ', '), $(if ([MahCache]::Dir) { [MahCache]::Dir } else { 'off' }))
Write-Host '  In mahMail, preview Classic Outlook and pick Word or Outlook.   Ctrl+C stops.'
Write-Host ''

$running = @()
try {
  foreach ($s in $slots) {
    $rs = [runspacefactory]::CreateRunspace([System.Management.Automation.Runspaces.InitialSessionState]::CreateDefault())
    $rs.ApartmentState = 'STA'             # Office COM needs single-threaded apartments
    $rs.ThreadOptions = 'ReuseThread'
    $rs.Open()
    $ps = [powershell]::Create()
    $ps.Runspace = $rs
    if ($s[1] -eq 'raster') { [void]$ps.AddScript($RasterScript).AddArgument($Sync).AddArgument($Cfg).AddArgument($s[0]).AddArgument($engineText) }
    else { [void]$ps.AddScript($SlotScript).AddArgument($Sync).AddArgument($Cfg).AddArgument($s[0]).AddArgument($s[1]).AddArgument($engineText) }
    $running += [pscustomobject]@{ Name = $s[0]; PS = $ps; RS = $rs; Handle = $ps.BeginInvoke(); Reported = $false }
  }
  $script:Quit = $false
  while (-not $script:Quit) {
    if ($listener.Pending()) {
      $client = $listener.AcceptTcpClient()
      try { Invoke-Connection $client } catch { Write-Log "Request failed: $($_.Exception.Message)"; try { $client.Close() } catch { } }
      continue
    }
    Flush-Log
    foreach ($r in $running) {
      if ($r.Handle.IsCompleted -and -not $r.Reported) {
        $r.Reported = $true
        foreach ($e in $r.PS.Streams.Error) { Write-Host "$($r.Name) stopped: $($e.Exception.Message)" -ForegroundColor Red }
      }
    }
    if (-not ($running | Where-Object { -not $_.Handle.IsCompleted })) { Write-Host 'Every slot stopped.' -ForegroundColor Red; break }
    # Wakes as soon as a browser connects (at most 20 ms idle between log flushes).
    [void]$listener.Server.Poll(20000, [System.Net.Sockets.SelectMode]::SelectRead)
  }
} finally {
  Write-Host 'Stopping...' -ForegroundColor DarkGray
  $Sync.Stop = $true
  try { $listener.Stop() } catch { }
  foreach ($q in $Sync.Queues.Values) {
    $job = $null
    while ($q.TryTake([ref]$job)) {
      try { $job.Client.Close() } catch { }
      if ($job.Pdf) { Remove-Item -LiteralPath ([string]$job.Pdf) -ErrorAction SilentlyContinue }
    }
  }
  $deadline = (Get-Date).AddSeconds(25)
  while ((Get-Date) -lt $deadline -and ($running | Where-Object { -not $_.Handle.IsCompleted })) { Flush-Log; Start-Sleep -Milliseconds 200 }
  foreach ($r in $running) { if (-not $r.Handle.IsCompleted) { try { [void]$r.PS.BeginStop($null, $null) } catch { } } }
  Start-Sleep -Milliseconds 500
  # Only the Word processes this worker started.
  foreach ($procId in @($Sync.WordPids.Keys)) {
    $p = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($p -and $p.ProcessName -eq 'WINWORD') { try { $p.Kill() } catch { } }
  }
  foreach ($r in $running) { try { $r.PS.Dispose(); $r.RS.Dispose() } catch { } }
  Flush-Log
}
