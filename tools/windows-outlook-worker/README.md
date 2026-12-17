# mahMail render worker (Windows)

Real Classic Outlook renders for mahMail, made on your own Windows PC with
Office. Nothing to install, no admin rights, no token, no server: it uses
Windows PowerShell 5.1, .NET 4.8, Office COM, Win32 and Windows' own PDF renderer.

The worker listens on `http://127.0.0.1:24818`, the loopback address, so other
computers can't reach it. It answers only the mahMail app's pages (their
`Origin`): `https://mahmail.pugg.in`, `https://mamail.pugg.in`, and a copy
served on the same PC (`http://localhost` or `http://127.0.0.1`, any port, e.g.
the packaged app's `node serve.js`). Your browser on the same PC sends it the
email and gets the picture back.

## Engines

| Engine | How | Speed | Notes |
| --- | --- | --- | --- |
| **Word** | Hidden Word instances open the email as a web archive (`.mht`), export a PDF, and `Windows.Data.Pdf` turns it into one PNG. | 4 in parallel, about 1–2 s each | Same HTML engine as Outlook. Never touches your mailbox or your screen. Emails taller than 22 in (2112 px) span several PDF pages, so a gap can appear where Word breaks the page. |
| **Outlook** | Opens the email (`.eml`) in Outlook, puts the window behind your other windows, captures the message body and scrolls to stitch the whole email. | One at a time, about 2–5 s | Outlook's own reading view. Dark mode follows your Office theme (Black, or "Use system setting" with dark Windows apps). If the capture comes back black, the message body is printed instead. |

The worker packs every image into the email before Office opens it: project
images come from the app, and remote `http(s)` images are downloaded by the
worker. Office itself never goes online.

## Use it

1. In mahMail, preview **Classic Outlook (Windows)**, pick **Word** in the bar,
   and click **Worker** in the notice to download `mahmail-outlook-worker.bat`.
   It's also in the repo at `tools/windows-outlook-worker/`.
2. Double-click it. That one file is the whole worker: its first lines are
   batch, which start Windows PowerShell on the rest of the same file. If
   Windows says it "protected your PC", click **More info → Run anyway**.
3. Back in mahMail, the dot next to **Word / Outlook** turns green. Chrome and
   Edge ask once to let the site reach devices on your local network. Allow
   it: that's the worker on `127.0.0.1`.

Check that Word works first: `mahmail-outlook-worker.bat -SelfTest` renders a
sample to `%TEMP%\mahmail-selftest.png` and opens it.

## Options

```
mahmail-outlook-worker.bat -WordWorkers 6                         # more parallel Word instances (1-8)
mahmail-outlook-worker.bat -NoOutlook                             # Word engine only
mahmail-outlook-worker.bat -MaxHeightPx 20000                     # taller Outlook captures
mahmail-outlook-worker.bat -AllowOrigin https://staging.example   # another mahMail address
mahmail-outlook-worker.bat -Port 24819                            # another port (set mah-outlook-worker in the app's localStorage)
```

## Stopping

Ctrl+C (or close the window). Only the Word processes the worker started are
closed; your own Word and Outlook windows are left alone. It never sends mail.

## Batch renders

The `mah` CLI can render a whole project through the worker, from any machine
that reaches the worker's address. That's the PC itself if it has Node, or
another machine through a tunnel (`ssh -L 24818:127.0.0.1:24818 <pc>`):

```
npm run mah -- outlook-render examples/nest-retirement --out ./outlook-previews [--mode word|outlook] [--data sample.json]
```

## Troubleshooting

- **"PowerShell runs in ConstrainedLanguage mode"**: the PC's policy blocks
  scripts like this one. Ask IT, or use another PC.
- **"Port 24818 is taken"**: the worker is already running (look for its window).
- **The app says the worker isn't running, but it is**: the browser blocked the
  local request. Allow "local network access" for the site (the icon at the left
  of the address bar), then click Refresh.
- **"Refused a request from …"** in the worker window: that page isn't a mahMail
  address. Add it with `-AllowOrigin`.
- **Outlook opens nothing**: Outlook needs a mail profile set up on the PC.
- **Word dialogs appear**: close them once (first-run privacy prompts), then
  restart the worker.
