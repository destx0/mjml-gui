# Classic Outlook under Wine (render farm)

Real Classic Outlook renders made on the mahMail server itself, with no Windows PC.
Up to **4** Wine prefixes ("slots") run in parallel. Each has its own Xvfb
display and a warm `OUTLOOK.EXE`. A slot starts when an email needs it, and
stops after 5 idle minutes. An idle farm uses no memory.

- `/check` → **Classic (Linux · Wine)**. The clients rail shows **Wine farm** (Ready · n of 4 running / Setup needed).
- `npm run mah -- outlook-render <project> --wine` renders a whole project, four at a time.
- API: `tools/outlook-render-api.js`, mounted by `mahmail-serve` and `npm start`.
  The request and the answer are the same as the Windows worker's `/render`.

## One-time setup

```bash
sudo pacman -S --needed xorg-server-xvfb xdotool xorg-xwininfo winetricks openbox
tools/wine-outlook/setup-golden.sh /path/to/office2016-proplus.iso /path/to/windows-fonts/
curl -s http://127.0.0.1:24817/api/outlook-render/status
```

- **Office:** a 32-bit **volume-licence (MSI)** Office 2010, 2013 or 2016, as the ISO or its folder (`setup.exe` next to `ProPlus.WW`).
  Click-to-Run (`OfficeSetup.exe`, Microsoft 365) doesn't run under Wine, and the script refuses it.
- **Fonts (optional):** copy `calibri*`, `cambria*`, `segoeui*`, `arial*`, `times*`, `verdana*`, `tahoma*`, `georgia*` and `consola*` from a Windows PC's `C:\Windows\Fonts`.
- `--show` installs on your own display, so you can answer Office's setup yourself.
- `--force` replaces an existing prefix.

The script makes `~/.local/share/mahmail-outlook/golden`. It installs Office,
merges `office-registry.reg` (no first-run screens or EULA, no hardware
acceleration, pictures not blocked), and creates the offline profile
`MahmailOffline`. It then starts Office once through the helper, marks the
prefix ready (`drive_c/mahmail/golden.ok`), and makes it read-only.

## How a render works

1. The API packs the email into one message: an `.eml` for Outlook, an `.mht` for Word. Every image goes inside it:
   - `cid:` parts from the request
   - `data:` images
   - this server's `/placeholders/…`
   - public http(s) images, fetched here. Loopback, LAN and link-local addresses are blocked, and the limit is 5 MB per image.
2. The farm gives it to an idle slot, or starts one. A new slot is a `cp -a --reflink=always` of the golden prefix into `~/.cache/mahmail-wine/slot-N` (instant on Btrfs).
3. `slot-helper.js` (JScript, Wine's `cscript`) opens the message in Outlook. It sizes the window so the body is the client's width and as tall as the 1024×10000 virtual screen, then reports where the body is.
4. The driver cuts that rectangle off the Xvfb screen with `import` and trims it below the email.
   - If the capture comes back black or empty, Outlook prints the body to PDF instead (`X-Outlook-Fallback: word-editor-pdf`).
   - Word mode exports a PDF, which `pdftoppm` and `magick` turn into a PNG.

## Settings

Set these in the environment or in the repo's `.env`:

| Variable | Default | |
|---|---|---|
| `WINE_MAX_WORKERS` | `4` | slots in parallel (displays `:101`–`:104`) |
| `WINE_MAX_RSS_MB` | `4500` | no new slot while the slots use more than this |
| `WINE_IDLE_TTL_MS` | `300000` | an idle slot stops after this |
| `WINE_RECYCLE_AFTER` | `80` | renders before a slot is replaced (Office leaks) |
| `WINE_JOB_TIMEOUT_MS` | `15000` | a hung render: the slot is killed, the email retried once |
| `WINE_GOLDEN_PREFIX` | `~/.local/share/mahmail-outlook/golden` | |
| `WINE_WORK_DIR` | `~/.cache/mahmail-wine` | must be on the same Btrfs volume, never `/tmp` |
| `OUTLOOK_CACHE_MAX` | `200` | renders kept in memory (SHA-256 of the email and its settings) |
| `OUTLOOK_BACKEND` | `wine` | `off` turns the API off |

Only one server runs the farm at a time (`~/.cache/mahmail-wine/farm.pid`). If
`npm start` runs while the service does, the second one reports "Another
mahMail server runs the farm".
