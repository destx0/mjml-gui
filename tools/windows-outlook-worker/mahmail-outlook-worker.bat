<# : batch part, a comment to PowerShell
@echo off
rem mahMail render worker: real Classic Outlook renders for mahMail in this PC's browser.
rem One file, nothing to install, no token. Double-click it, or from a console:
rem   mahmail-outlook-worker.bat
rem   mahmail-outlook-worker.bat -WordWorkers 6 -NoOutlook
rem   mahmail-outlook-worker.bat -SelfTest      (render a sample with Word and open it)
rem It runs the PowerShell script below this header with Windows PowerShell 5.1.
setlocal
set "MAHMAIL_WORKER_FILE=%~f0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -STA -Command "& ([scriptblock]::Create([IO.File]::ReadAllText($env:MAHMAIL_WORKER_FILE))) %*"
set "MAHMAIL_RC=%errorlevel%"
if not "%MAHMAIL_RC%"=="0" pause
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
  and answers only the mahMail app's own pages (the Origin header): by default
  https://mahmail.pugg.in, https://mamail.pugg.in and a copy served on this PC
  (http://localhost or http://127.0.0.1, any port). The browser on this PC
  sends the email; the worker sends the picture back.

  Two engines:
    word     Several hidden Word instances (one per slot) open the email as a
             web archive (.mht), export a PDF, and Windows.Data.Pdf turns it
             into one PNG. Never touches your mailbox or your screen.
    outlook  Opens the email (.eml) in Outlook itself, puts the window behind
             your other windows, captures the message body and scrolls down
             to stitch the whole email. One at a time.

  Ctrl+C stops it. Only Word processes this script started are closed. It
  never sends mail.

.EXAMPLE
  mahmail-outlook-worker.bat
.EXAMPLE
  mahmail-outlook-worker.bat -WordWorkers 6 -AllowOrigin https://staging.example.com
.EXAMPLE
  mahmail-outlook-worker.bat -SelfTest      # render a sample with Word and open the PNG
#>
[CmdletBinding()]
param(
  [ValidateRange(1024, 65535)][int]$Port = 24818,
  [string[]]$AllowOrigin = @(),
  [ValidateRange(1, 8)][int]$WordWorkers = 4,
  [switch]$NoOutlook,
  [ValidateRange(1000, 60000)][int]$MaxHeightPx = 12000,
  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Off

# The mahMail app's addresses: only their pages may use the worker.
$DefaultOrigins = @('https://mahmail.pugg.in', 'https://mamail.pugg.in')
$Version = '1.0'

# ---------------------------------------------------------------------------
# Native helpers (compiled once, shared by every runspace in this process).
# C# 5 only: Windows PowerShell 5.1 compiles with the .NET Framework compiler.
# ---------------------------------------------------------------------------
$NativeSource = @'
using System;
using System.Collections;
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

/* ---------------- The email as a file Word or Outlook opens ---------------- */

public class MahPart {
  public string Cid = "";
  public string ContentType = "";
  public string FileName = "";
  public byte[] Data;
  public string File = "";
}

public static class MahMime {
  static readonly Regex AttrRe = new Regex(@"(\s(?:src|background)\s*=\s*)([""'])([^""']*)\2", RegexOptions.IgnoreCase);
  static readonly Regex CssRe = new Regex(@"url\(\s*(&quot;|['""]?)([^\n]*?)\1\s*\)", RegexOptions.IgnoreCase);
  static readonly Regex DataRe = new Regex(@"^data:(image/[\w.+-]+)(?:;[^,]*)?;base64,(.*)$", RegexOptions.IgnoreCase | RegexOptions.Singleline);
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

  /// Every image the email names (attributes, VML, CSS url()).
  public static List<string> Refs(string html) {
    var seen = new List<string>();
    foreach (Match m in AttrRe.Matches(html)) { string v = m.Groups[3].Value; if (v.Trim().Length > 0 && !seen.Contains(v)) seen.Add(v); }
    foreach (Match m in CssRe.Matches(html)) { string v = m.Groups[2].Value; if (v.Trim().Length > 0 && !seen.Contains(v)) seen.Add(v); }
    return seen;
  }

  /// The email with every image inside it: `.mht` (Word) or `.eml` (Outlook).
  /// `cid:` images come from `inline`, `data:` images are unpacked, and
  /// http(s) images are downloaded here, so Office never goes online.
  public static byte[] Build(string html, IList<MahPart> inline, bool mht, string subject, HttpClient http, out int missing) {
    missing = 0;
    var parts = new List<MahPart>();
    var map = new Dictionary<string, MahPart>();
    var byCid = new Dictionary<string, MahPart>(StringComparer.OrdinalIgnoreCase);
    if (inline != null) foreach (var p in inline) if (p != null && p.Data != null && !byCid.ContainsKey(p.Cid)) byCid[p.Cid] = p;
    var remote = new List<KeyValuePair<string, string>>();

    foreach (string raw in Refs(html)) {
      string url = Decode(raw);
      if (url.StartsWith("cid:", StringComparison.OrdinalIgnoreCase)) {
        MahPart p;
        if (byCid.TryGetValue(url.Substring(4), out p)) map[raw] = Add(parts, p.Data, TypeOf(p.ContentType, p.Data, p.FileName), p.FileName);
        else missing++;
      } else if (url.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase)) {
        Match m = DataRe.Match(url);
        if (m.Success) { try { map[raw] = Add(parts, Convert.FromBase64String(m.Groups[2].Value), m.Groups[1].Value.ToLowerInvariant(), ""); } catch { missing++; } }
      } else if (url.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || url.StartsWith("//")) {
        remote.Add(new KeyValuePair<string, string>(raw, url.StartsWith("//") ? "https:" + url : url));
      }
    }

    if (remote.Count > 0 && http != null) {
      var tasks = new Task<HttpResponseMessage>[remote.Count];
      for (int i = 0; i < remote.Count; i++) tasks[i] = http.GetAsync(remote[i].Value);
      try { Task.WaitAll(tasks, 20000); } catch (AggregateException) { }
      for (int i = 0; i < remote.Count; i++) {
        try {
          if (tasks[i].Status != TaskStatus.RanToCompletion || !tasks[i].Result.IsSuccessStatusCode) { missing++; continue; }
          byte[] data = tasks[i].Result.Content.ReadAsByteArrayAsync().Result;
          string ct = tasks[i].Result.Content.Headers.ContentType == null ? "" : tasks[i].Result.Content.Headers.ContentType.MediaType;
          string type = TypeOf(ct, data, new Uri(remote[i].Value).AbsolutePath);
          if (type.Length == 0) { missing++; continue; }
          map[remote[i].Key] = Add(parts, data, type, "");
        } catch { missing++; }
      }
    }

    MatchEvaluator attr = m => { MahPart p; return map.TryGetValue(m.Groups[3].Value, out p) ? m.Groups[1].Value + m.Groups[2].Value + Link(p, mht) + m.Groups[2].Value : m.Value; };
    MatchEvaluator css = m => { MahPart p; return map.TryGetValue(m.Groups[2].Value, out p) ? "url(" + m.Groups[1].Value + Link(p, mht) + m.Groups[1].Value + ")" : m.Value; };
    string body = WithCharset(CssRe.Replace(AttrRe.Replace(html, attr), css));

    string boundary = "----=_mahmail_" + Guid.NewGuid().ToString("N");
    var o = new StringBuilder();
    if (mht) {
      o.Append("MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary=\"").Append(boundary).Append("\"; type=\"text/html\"\r\n\r\n");
      o.Append("--").Append(boundary).Append("\r\nContent-Type: text/html; charset=\"utf-8\"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/mahmail/email.htm\r\n\r\n");
      o.Append(Wrap(Encoding.UTF8.GetBytes(body))).Append("\r\n");
      foreach (var p in parts) {
        o.Append("--").Append(boundary).Append("\r\nContent-Type: ").Append(p.ContentType).Append("\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/mahmail/email_files/").Append(p.File).Append("\r\n\r\n");
        o.Append(Wrap(p.Data)).Append("\r\n");
      }
    } else {
      o.Append("From: mahMail <render@mahmail.invalid>\r\nTo: preview@mahmail.invalid\r\nSubject: ").Append((subject ?? "").Replace("\r", " ").Replace("\n", " ")).Append("\r\n");
      o.Append("Date: ").Append(DateTime.UtcNow.ToString("r")).Append("\r\nMessage-ID: <").Append(Guid.NewGuid().ToString("N")).Append("@mahmail>\r\nMIME-Version: 1.0\r\n");
      o.Append("Content-Type: multipart/related; boundary=\"").Append(boundary).Append("\"; type=\"text/html\"\r\n\r\n");
      o.Append("--").Append(boundary).Append("\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n");
      o.Append(Wrap(Encoding.UTF8.GetBytes(body))).Append("\r\n");
      foreach (var p in parts) {
        o.Append("--").Append(boundary).Append("\r\nContent-Type: ").Append(p.ContentType).Append("; name=\"").Append(p.File).Append("\"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <").Append(p.Cid).Append(">\r\nContent-Disposition: inline; filename=\"").Append(p.File).Append("\"\r\n\r\n");
        o.Append(Wrap(p.Data)).Append("\r\n");
      }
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

  static string Link(MahPart p, bool mht) { return mht ? "email_files/" + p.File : "cid:" + p.Cid; }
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
  public static int ContentBottom(Bitmap b) {
    uint[] hs; bool[] flat; int[] col;
    Rows(b, out hs, out flat, out col);
    int bg = col[col.Length - 1];
    for (int y = col.Length - 1; y >= 0; y--) if (!flat[y] || col[y] != bg) return y + 1;
    return 0;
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
    var outB = new Bitmap(Math.Max(1, w), Math.Max(1, h), PixelFormat.Format32bppArgb);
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
}
'@

# ---------------------------------------------------------------------------
# Render engines. Dot-sourced into each slot's runspace (and the main one for
# -SelfTest); they use $Sync (shared state) and $Cfg (settings).
# A job: @{ Id; Payload (bytes: .mht or .eml); Width; Dpi; Format }.
# ---------------------------------------------------------------------------
$EngineCode = {
  Add-Type -AssemblyName System.Drawing
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
  $null = [Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]

  $script:AsTaskOp = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  } | Select-Object -First 1
  $script:AsTaskAction = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
  } | Select-Object -First 1

  function Write-Log([string]$Message) {
    $Sync.Log.Enqueue(('{0} {1,-3} {2}' -f (Get-Date -Format 'HH:mm:ss'), $script:SlotName, $Message))
  }

  function Format-Scale([double]$Scale) { $Scale.ToString('0.##', [Globalization.CultureInfo]::InvariantCulture) }

  # PowerShell 5.1 can't await WinRT: go through AsTask().
  function Await-WinRT($Operation, [Type]$ResultType) {
    $task = $script:AsTaskOp.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
    if (-not $task.Wait(60000)) { throw 'Windows PDF renderer timed out' }
    $task.Result
  }
  function Await-WinRTAction($Action) {
    $task = $script:AsTaskAction.Invoke($null, @($Action))
    if (-not $task.Wait(60000)) { throw 'Windows PDF renderer timed out' }
  }

  # PDF -> one PNG, each page DestWidth px wide (Windows.Data.Pdf).
  function Convert-PdfToPng([string]$PdfPath, [int]$DestWidth) {
    # From memory, so the file isn't held open and can be deleted right away.
    $src = New-Object System.IO.MemoryStream(, [IO.File]::ReadAllBytes($PdfPath))
    $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($src)
    $pdf = Await-WinRT ([Windows.Data.Pdf.PdfDocument]::LoadFromStreamAsync($ras)) ([Windows.Data.Pdf.PdfDocument])
    $pages = New-Object 'System.Collections.Generic.List[System.Drawing.Bitmap]'
    try {
      for ($i = 0; $i -lt $pdf.PageCount; $i++) {
        $page = $pdf.GetPage([uint32]$i)
        try {
          $opts = New-Object Windows.Data.Pdf.PdfPageRenderOptions
          $opts.DestinationWidth = [uint32]$DestWidth
          $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
          Await-WinRTAction ($page.RenderToStreamAsync($stream, $opts))
          $net = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream.GetInputStreamAt(0))
          $ms = New-Object System.IO.MemoryStream
          $net.CopyTo($ms); $net.Dispose(); $stream.Dispose()
          $ms.Position = 0
          $img = [System.Drawing.Image]::FromStream($ms)
          $pages.Add((New-Object System.Drawing.Bitmap $img))
          $img.Dispose(); $ms.Dispose()
        } finally { $page.Dispose() }
      }
      if ($pages.Count -eq 0) { throw 'The PDF has no pages' }
      $stacked = [MahImg]::StackPages($pages.ToArray(), 16)
      try { , [MahImg]::Png($stacked) } finally { $stacked.Dispose() }
    } finally {
      foreach ($p in $pages) { $p.Dispose() }
      $ras.Dispose(); $src.Dispose()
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

  function Invoke-WordJob($Job) {
    if (-not $script:Word -or $script:WordRenders -ge 100) { Stop-WordEngine; Start-WordEngine }
    $script:WordRenders++
    $base = Join-Path $env:TEMP ('mahmail-' + $Job.Id)
    $mht = "$base.mht"; $pdf = "$base.pdf"
    [IO.File]::WriteAllBytes($mht, [byte[]]$Job.Payload)
    $width = [int]$Job.Width; $dpi = [int]$Job.Dpi
    $doc = $null
    try {
      # Open(FileName, ConfirmConversions, ReadOnly, AddToRecentFiles)
      $doc = $script:Word.Documents.Open($mht, $false, $true, $false)
      try { $doc.ShowSpellingErrors = $false; $doc.ShowGrammaticalErrors = $false } catch { }
      try { $doc.ActiveWindow.View.Type = 3 } catch { }            # wdPrintView
      try { $doc.ActiveWindow.View.DisplayBackgrounds = $true } catch { }
      $setup = $doc.PageSetup
      $setup.PageWidth = [single]($width * 72.0 / 96.0)             # the reading pane's width, in points
      $setup.PageHeight = [single]1584                              # 22 in, Word's tallest page
      foreach ($m in 'TopMargin', 'BottomMargin', 'LeftMargin', 'RightMargin', 'HeaderDistance', 'FooterDistance') {
        try { $setup.$m = [single]0 } catch { }
      }
      # ExportAsFixedFormat(OutputFileName, wdExportFormatPDF, OpenAfterExport, wdExportOptimizeForPrint)
      $doc.ExportAsFixedFormat($pdf, 17, $false, 0)
    } finally {
      if ($doc) { try { $doc.Close(0) } catch { }; try { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($doc) } catch { } }
      Remove-Item -LiteralPath $mht -ErrorAction SilentlyContinue
    }
    try {
      if ($Job.Format -eq 'pdf') {
        return @{ Bytes = [IO.File]::ReadAllBytes($pdf); Type = 'application/pdf'; Headers = @{} }
      }
      $png = Convert-PdfToPng $pdf ([int][Math]::Round($width * $dpi / 96.0))
      return @{ Bytes = $png; Type = 'image/png'; Headers = @{ 'X-Outlook-Scale' = (Format-Scale ($dpi / 96.0)) } }
    } finally {
      Remove-Item -LiteralPath $pdf -ErrorAction SilentlyContinue
    }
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
  $http.Timeout = [TimeSpan]::FromSeconds(15)
  $http.MaxResponseContentBufferSize = 5MB
  [void]$http.DefaultRequestHeaders.TryAddWithoutValidation('User-Agent', 'mahmail-worker/1 (PowerShell)')
  $queue = $Sync.Queues[$Engine]

  try {
    if ($Engine -eq 'word') { Start-WordEngine }
    while (-not $Sync.Stop) {
      $job = $null
      if (-not $queue.TryTake([ref]$job, 500)) { continue }
      if ([MahHttp]::IsClosed($job.Client)) { Write-Log 'skipped (the browser moved on)'; try { $job.Client.Close() } catch { }; continue }
      $sw = [Diagnostics.Stopwatch]::StartNew()
      try {
        $missing = 0
        $job.Payload = [MahMime]::Build($job.Html, $job.Parts, ($Engine -eq 'word'), $job.Subject, $http, [ref]$missing)
        $r = if ($Engine -eq 'word') { Invoke-WordJob $job } else { Invoke-OutlookJob $job }
        $h = @{ 'X-Outlook-Mode' = $Engine; 'X-Outlook-Ms' = [string]$sw.ElapsedMilliseconds; 'X-Outlook-Cache' = 'miss'; 'X-Outlook-Missing' = [string]$missing; 'X-Outlook-Worker' = $env:COMPUTERNAME }
        foreach ($k in $r.Headers.Keys) { $h[$k] = $r.Headers[$k] }
        $Sync.Cache[$job.Key] = @{ Bytes = $r.Bytes; Type = $r.Type; Headers = $h.Clone(); At = [DateTime]::UtcNow }
        foreach ($k in $job.Cors.Keys) { $h[$k] = $job.Cors[$k] }
        [MahHttp]::Respond($job.Client, 200, $r.Type, $r.Bytes, $h)
        Write-Log ('{0} {1}px  {2} ms  {3} KB{4}{5}' -f $Engine, $job.Width, $sw.ElapsedMilliseconds, [Math]::Round($r.Bytes.Length / 1KB),
          $(if ($missing) { "  ($missing image(s) missing)" } else { '' }), $(if ($h['X-Outlook-Fallback']) { '  (printed: the capture was black)' } else { '' }))
      } catch {
        $msg = $_.Exception.GetBaseException().Message
        Write-Log "Render failed: $msg"
        $body = [Text.Encoding]::UTF8.GetBytes('{"error":' + (ConvertTo-Json ([string]"$Engine render failed: $msg")) + '}')
        [MahHttp]::Respond($job.Client, 500, 'application/json; charset=utf-8', $body, $job.Cors)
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

$Sync = [hashtable]::Synchronized(@{
  Stop       = $false
  Log        = New-Object 'System.Collections.Concurrent.ConcurrentQueue[string]'
  CreateLock = New-Object Object
  WordPids   = New-Object 'System.Collections.Concurrent.ConcurrentDictionary[int,int]'
  Cache      = New-Object 'System.Collections.Concurrent.ConcurrentDictionary[string,object]'
  Queues     = @{
    word    = New-Object 'System.Collections.Concurrent.BlockingCollection[object]'
    outlook = New-Object 'System.Collections.Concurrent.BlockingCollection[object]'
  }
})
$Cfg = @{ MaxHeightPx = $MaxHeightPx }

function Flush-Log {
  $line = $null
  while ($Sync.Log.TryDequeue([ref]$line)) { Write-Host $line }
}

if ($SelfTest) {
  # A sample with a table and a VML button, through the Word engine.
  $script:SlotName = 'st'
  . $EngineCode
  $html = @'
<!DOCTYPE html><html><head><meta charset="utf-8"><title>mahMail self-test</title></head>
<body style="margin:0;background:#eef2f4"><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" style="background:#ffffff;font-family:Segoe UI,Arial,sans-serif">
<tr><td style="padding:24px;font-size:24px;font-weight:bold;color:#2d353b">Real Outlook self-test</td></tr>
<tr><td style="padding:0 24px 24px;font-size:15px;line-height:22px;color:#4f5b58">If you can read this in the PNG, Word renders and Windows.Data.Pdf rasterizes on this PC.</td></tr>
<tr><td style="padding:0 24px 32px"><!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" style="height:44px;v-text-anchor:middle;width:200px" arcsize="20%" fillcolor="#a7c080" stroke="f"><center style="color:#2d353b;font-weight:bold">VML button</center></v:roundrect><![endif]--></td></tr>
</table></body></html>
'@
  $missing = 0
  $job = @{ Id = 'selftest'; Width = 820; Dpi = 96; Format = 'png'; Payload = [MahMime]::Build($html, $null, $true, 'self-test', $null, [ref]$missing) }
  $sw = [Diagnostics.Stopwatch]::StartNew()
  try {
    Start-WordEngine
    $r = Invoke-WordJob $job
    $out = Join-Path $env:TEMP 'mahmail-selftest.png'
    [IO.File]::WriteAllBytes($out, $r.Bytes)
    Flush-Log
    Write-Host "Self-test OK in $($sw.ElapsedMilliseconds) ms: $out" -ForegroundColor Green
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
# The app served on this PC (node serve.js from the packaged copy), on any port.
$LocalOrigin = '^http://(localhost|127\.0\.0\.1)(:\d+)?$'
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

$script:Seq = 0
function Invoke-Connection($Client) {
  $req = $null
  try { $req = [MahHttp]::Read($Client, $MaxBody) } catch { $req = $null }
  if (-not $req) { try { $Client.Close() } catch { }; return }

  # Only this PC's browser on the mahMail app's pages (and local tools, which send no Origin).
  if ($HostsOk -notcontains $req.Header('Host').ToLowerInvariant()) { return Send-Json $Client 403 @{ error = 'Wrong host.' } @{} }
  $origin = $req.Header('Origin').TrimEnd('/').ToLowerInvariant()
  if ($origin -and $Origins -notcontains $origin -and $origin -notmatch $LocalOrigin) {
    Write-Log "Refused a request from $origin (not a mahMail address; add it with -AllowOrigin)."
    return Send-Json $Client 403 @{ error = "$origin may not use this worker." } @{}
  }
  $cors = Get-Cors $req.Header('Origin')

  if ($req.Method -eq 'OPTIONS') {
    $h = $cors.Clone()
    $h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    $h['Access-Control-Allow-Headers'] = 'Content-Type, Accept'
    $h['Access-Control-Max-Age'] = '600'
    $h['Access-Control-Allow-Private-Network'] = 'true'   # Chrome's local network preflight
    return [MahHttp]::Respond($Client, 204, $null, $null, $h)
  }
  if ($req.Path -eq '/status' -and $req.Method -eq 'GET') {
    return Send-Json $Client 200 @{
      ok = $true; app = 'mahmail-worker'; version = $Version
      engines = @{ word = $true; outlook = [bool]$HasOutlook }
      slots = @{ word = $WordWorkers; outlook = $(if ($HasOutlook) { 1 } else { 0 }) }
      queue = @{ word = $Sync.Queues.word.Count; outlook = $Sync.Queues.outlook.Count }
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
  [void]$keyText.Append("$mode|$width|$dpi|$format|").Append([string]$body['html'])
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

  $hit = $null
  if (-not $body['fresh'] -and $Sync.Cache.TryGetValue($key, [ref]$hit)) {
    $hit.At = [DateTime]::UtcNow
    $h = $hit.Headers.Clone(); $h['X-Outlook-Cache'] = 'hit'; $h['X-Outlook-Ms'] = '0'
    foreach ($k in $cors.Keys) { $h[$k] = $cors[$k] }
    return [MahHttp]::Respond($Client, 200, $hit.Type, $hit.Bytes, $h)
  }

  $script:Seq++
  $id = '{0}{1}' -f [DateTime]::UtcNow.ToString('HHmmssfff'), $script:Seq
  $Sync.Queues[$mode].Add(@{
    Id = $id; Key = $key; Client = $Client; Cors = $cors
    Html = [string]$body['html']; Parts = $parts; Subject = "mahmail render $id"
    Width = $width; Dpi = $dpi; Format = $format
  })
  Limit-Cache
}

# ---------------------------------------------------------------------------
# Run
# ---------------------------------------------------------------------------
$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try { $listener.Start() } catch { throw "Port $Port is taken: is the worker already running? ($($_.Exception.Message))" }

$engineText = $EngineCode.ToString()
$slots = @()
for ($i = 1; $i -le $WordWorkers; $i++) { $slots += , @("w$i", 'word') }
if ($HasOutlook) { $slots += , @('o1', 'outlook') }
elseif (-not $NoOutlook) { Write-Host 'Outlook is not installed: only the Word engine runs.' -ForegroundColor Yellow }

Write-Host ''
Write-Host "mahMail render worker  ->  http://127.0.0.1:$Port" -ForegroundColor Cyan
Write-Host ("  {0} Word slot(s){1}   -   for {2}" -f $WordWorkers, $(if ($HasOutlook) { ' + Outlook' } else { '' }), (($Origins + 'this PC (localhost)') -join ', '))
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
    [void]$ps.AddScript($SlotScript).AddArgument($Sync).AddArgument($Cfg).AddArgument($s[0]).AddArgument($s[1]).AddArgument($engineText)
    $running += [pscustomobject]@{ Name = $s[0]; PS = $ps; RS = $rs; Handle = $ps.BeginInvoke(); Reported = $false }
  }
  while ($true) {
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
    Start-Sleep -Milliseconds 20
  }
} finally {
  Write-Host 'Stopping...' -ForegroundColor DarkGray
  $Sync.Stop = $true
  try { $listener.Stop() } catch { }
  foreach ($q in $Sync.Queues.Values) {
    $job = $null
    while ($q.TryTake([ref]$job)) { try { $job.Client.Close() } catch { } }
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
