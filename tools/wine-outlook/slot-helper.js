// mahMail slot helper: runs inside one Wine slot under cscript.exe (JScript,
// ES3: no JSON, no trim, no forEach). Keeps Outlook (or Word) warm and renders
// the jobs tools/wine-outlook/driver.js drops into C:\mahmail\in.
//
//   cscript //nologo //B C:\mahmail\helper.js outlook|word|both
//
// Job (in\<id>.job):  mode=outlook|word, width=820, dpi=96, file=C:\mahmail\in\<id>.eml, pdf=C:\mahmail\out\<id>.pdf
// Answer (out\<id>.done):
//   ok=1 kind=pdf                       Word exported the page (or Outlook's body was printed)
//   ok=1 kind=rect x= y= w= h=          Outlook shows the body at this screen rectangle;
//                                       the driver captures it, then writes in\<id>.ack:
//                                       "ok" (close the window) or "pdf" (print it: out\<id>.done2)
//   ok=0 error=...
// The driver writes C:\mahmail\stop to end the helper.

var fso = new ActiveXObject("Scripting.FileSystemObject");
var ROOT = "C:\\mahmail";
var IN = ROOT + "\\in";
var OUT = ROOT + "\\out";
var warm = WScript.Arguments.length > 0 ? String(WScript.Arguments.Item(0)) : "outlook";

var word = null;
var outlook = null;
var session = null;

function trim(s) {
  return String(s).replace(/^\s+|\s+$/g, "");
}

function oneLine(s) {
  return String(s).replace(/[\r\n]+/g, " ");
}

function readText(path) {
  var f = fso.OpenTextFile(path, 1, false, 0);
  var text = f.AtEndOfStream ? "" : f.ReadAll();
  f.Close();
  return text;
}

// Written whole, then renamed: the driver never reads half a file.
function writeText(path, text) {
  var tmp = path + ".tmp";
  var f = fso.CreateTextFile(tmp, true, false);
  f.Write(text);
  f.Close();
  if (fso.FileExists(path)) fso.DeleteFile(path, true);
  fso.MoveFile(tmp, path);
}

function parseKv(text) {
  var out = {};
  var lines = String(text).split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    var at = lines[i].indexOf("=");
    if (at > 0) out[trim(lines[i].substring(0, at))] = trim(lines[i].substring(at + 1));
  }
  return out;
}

function kv(obj) {
  var s = "";
  for (var k in obj) s += k + "=" + oneLine(obj[k]) + "\r\n";
  return s;
}

function errText(e) {
  return (e && (e.description || e.message)) || String(e);
}

function getWord() {
  if (word) {
    try {
      var v = word.Version;
      return word;
    } catch (e) {
      word = null;
    }
  }
  word = new ActiveXObject("Word.Application");
  word.Visible = false;
  try { word.DisplayAlerts = 0; } catch (e) {}
  try { word.Options.CheckSpellingAsYouType = false; } catch (e) {}
  try { word.Options.CheckGrammarAsYouType = false; } catch (e) {}
  return word;
}

function getOutlook() {
  if (outlook) {
    try {
      var v = outlook.Version;
      return outlook;
    } catch (e) {
      outlook = null;
      session = null;
    }
  }
  outlook = new ActiveXObject("Outlook.Application");
  session = outlook.GetNamespace("MAPI");
  // The offline profile setup-golden.sh made (no account, no network).
  try { session.Logon("MahmailOffline", "", false, false); } catch (e) {}
  return outlook;
}

// Word: the .mht as a page as wide as the reading pane, exported as PDF.
function renderWord(job) {
  var w = getWord();
  var doc = w.Documents.Open(job.file, false, true, false);
  try {
    try { doc.ShowSpellingErrors = false; doc.ShowGrammaticalErrors = false; } catch (e) {}
    try { doc.ActiveWindow.View.Type = 3; } catch (e) {}
    try { doc.ActiveWindow.View.DisplayBackgrounds = true; } catch (e) {}
    var setup = doc.PageSetup;
    setup.PageWidth = Number(job.width) * 72 / 96;
    setup.PageHeight = 1584;
    var margins = ["TopMargin", "BottomMargin", "LeftMargin", "RightMargin", "HeaderDistance", "FooterDistance"];
    for (var i = 0; i < margins.length; i++) {
      try { setup[margins[i]] = 0; } catch (e) {}
    }
    doc.ExportAsFixedFormat(job.pdf, 17, false, 0);
  } finally {
    try { doc.Close(0); } catch (e) {}
  }
  return { ok: 1, kind: "pdf" };
}

function waitFor(path, ms) {
  for (var t = 0; t < ms; t += 40) {
    if (fso.FileExists(path)) return true;
    WScript.Sleep(40);
  }
  return false;
}

// Outlook: the .eml opened in a read window, sized so the body is `width`
// screen pixels wide and as tall as the virtual screen; the driver captures
// it. Printing the body (WordEditor -> PDF) is the fallback.
function renderOutlook(job, id) {
  getOutlook();
  var item = session.OpenSharedItem(job.file);
  var insp = null;
  try {
    insp = item.GetInspector;
    insp.Display(false);
    try { insp.WindowState = 2; } catch (e) {} // olNormalWindow
    var dpi = Number(job.dpi) || 96;
    var target = Math.round(Number(job.width) * dpi / 96);
    var doc = null;
    var win = null;
    try {
      doc = insp.WordEditor;
      win = doc.Windows.Item(1);
    } catch (e) {
      doc = null;
      win = null;
    }
    if (win) {
      try { win.View.Zoom.Percentage = 100; } catch (e) {}
    }
    insp.Left = 0;
    insp.Top = 0;
    insp.Height = 9900;
    insp.Width = target + 80;
    WScript.Sleep(250);

    var rect = null;
    if (win) {
      try {
        // Widen the window until the body (Word's usable area) is the target width.
        for (var pass = 0; pass < 4; pass++) {
          var usable = Math.round(Number(win.UsableWidth) * dpi / 72);
          if (Math.abs(usable - target) <= 1) break;
          insp.Width = Math.max(200, Number(insp.Width) + target - usable);
          WScript.Sleep(200);
        }
        try { win.VerticalPercentScrolled = 0; } catch (e) {}
        WScript.Sleep(300); // layout and VML settle
        var x = Number(win.PointsToScreenPixelsX(0));
        var y = Number(win.PointsToScreenPixelsY(0));
        var h = Math.round(Number(win.UsableHeight) * dpi / 72);
        if (x >= 0 && y >= 0 && h > 10) rect = { x: x, y: y, w: target, h: h };
      } catch (e) {
        rect = null;
      }
    }

    if (rect) {
      writeText(OUT + "\\" + id + ".done", kv({ ok: 1, kind: "rect", x: rect.x, y: rect.y, w: rect.w, h: rect.h }));
      var ack = IN + "\\" + id + ".ack";
      if (!waitFor(ack, 20000)) return null;
      var verdict = trim(readText(ack));
      if (verdict !== "pdf") return null;
      if (!doc) {
        writeText(OUT + "\\" + id + ".done2", kv({ ok: 0, error: "The body could not be printed" }));
        return null;
      }
      try {
        doc.ExportAsFixedFormat(job.pdf, 17, false, 0);
        writeText(OUT + "\\" + id + ".done2", kv({ ok: 1, kind: "pdf", fallback: "word-editor-pdf" }));
      } catch (e) {
        writeText(OUT + "\\" + id + ".done2", kv({ ok: 0, error: errText(e) }));
      }
      return null;
    }
    if (!doc) throw new Error("Outlook opened the email, but its body could not be reached");
    doc.ExportAsFixedFormat(job.pdf, 17, false, 0);
    return { ok: 1, kind: "pdf", fallback: "word-editor-pdf" };
  } finally {
    try { if (insp) insp.Close(1); } catch (e) {} // olDiscard: never saved, never sent
    try { item.Close(1); } catch (e) {}
  }
}

function nextJob() {
  var list = new Enumerator(fso.GetFolder(IN).Files);
  var best = null;
  for (; !list.atEnd(); list.moveNext()) {
    var name = String(list.item().Name);
    if (/\.job$/i.test(name) && (best === null || name < best)) best = name;
  }
  return best;
}

function main() {
  var engines = [];
  try {
    if (warm === "word" || warm === "both") {
      getWord();
      engines.push("word");
    }
    if (warm === "outlook" || warm === "both") {
      getOutlook();
      engines.push("outlook");
    }
    writeText(ROOT + "\\ready", kv({ ok: 1, engines: engines.join(",") }));
  } catch (e) {
    writeText(ROOT + "\\ready", kv({ ok: 0, error: "Office didn't start: " + errText(e) }));
    return;
  }

  while (!fso.FileExists(ROOT + "\\stop")) {
    var name = nextJob();
    if (!name) {
      WScript.Sleep(30);
      continue;
    }
    var id = name.replace(/\.job$/i, "");
    var job;
    try {
      job = parseKv(readText(IN + "\\" + name));
      fso.DeleteFile(IN + "\\" + name, true);
    } catch (e) {
      WScript.Sleep(30);
      continue;
    }
    var answer;
    try {
      answer = job.mode === "word" ? renderWord(job) : renderOutlook(job, id);
    } catch (e) {
      answer = { ok: 0, error: errText(e) };
    }
    if (answer) writeText(OUT + "\\" + id + ".done", kv(answer));
  }

  try { if (word) word.Quit(0); } catch (e) {}
  try { if (outlook) outlook.Quit(); } catch (e) {}
}

main();
