#!/usr/bin/env bash
# mahMail: make the golden Wine prefix with Office, once, for the render farm.
#
#   tools/wine-outlook/setup-golden.sh <office.iso | office-folder> [windows-fonts-folder] [--force] [--show]
#
# <office…>  A 32-bit volume-licence (MSI) Office 2010, 2013 or 2016: the ISO
#            or its unpacked folder (setup.exe next to a ProPlus.WW-like folder).
#            Click-to-Run installers (OfficeSetup.exe, Microsoft 365) don't
#            work under Wine and are refused.
# [fonts]    Optional: TTFs copied from a Windows PC's C:\Windows\Fonts
#            (calibri*, cambria*, segoeui*, arial*, times*, verdana*, tahoma*,
#            georgia*, consola*…) for Outlook-exact text.
# --force    Replace an existing golden prefix.
# --show     Install on your own display (to answer Office setup yourself)
#            instead of a hidden Xvfb.
#
# Needs: wine, winetricks, Xvfb, xdotool, 7z (for an ISO). On Arch:
#   sudo pacman -S --needed xorg-server-xvfb xdotool xorg-xwininfo winetricks openbox
#
# Result: $WINE_GOLDEN_PREFIX (default ~/.local/share/mahmail-outlook/golden),
# read-only, with an offline Outlook profile "MahmailOffline" and the marker
# drive_c/mahmail/golden.ok the server looks for. Keep it on the same Btrfs
# volume as $WINE_WORK_DIR (default ~/.cache/mahmail-wine), never on /tmp.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
src="" fonts="" force=0 show=0
for a in "$@"; do
  case "$a" in
    --force) force=1 ;;
    --show) show=1 ;;
    -h|--help) sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) if [[ -z "$src" ]]; then src="$a"; elif [[ -z "$fonts" ]]; then fonts="$a"; else echo "Unexpected argument: $a" >&2; exit 2; fi ;;
  esac
done
[[ -n "$src" ]] || { sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

say() { printf '\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\033[31mError: %s\033[0m\n' "$*" >&2; exit 1; }

GOLDEN="${WINE_GOLDEN_PREFIX:-$HOME/.local/share/mahmail-outlook/golden}"
WORK="${WINE_WORK_DIR:-$HOME/.cache/mahmail-wine}"

need=(wine wineserver winetricks)
[[ $show == 1 ]] || need+=(Xvfb)
for t in "${need[@]}"; do command -v "$t" >/dev/null || die "$t is not installed (sudo pacman -S --needed xorg-server-xvfb xdotool xorg-xwininfo winetricks openbox)"; done

case "$GOLDEN" in /tmp/*|/dev/shm/*) die "WINE_GOLDEN_PREFIX must not be on tmpfs ($GOLDEN)";; esac
mkdir -p "$(dirname "$GOLDEN")" "$WORK"
if [[ "$(stat -f -c %T "$(dirname "$GOLDEN")")" != "$(stat -f -c %T "$WORK")" || "$(df --output=source "$(dirname "$GOLDEN")" | tail -1)" != "$(df --output=source "$WORK" | tail -1)" ]]; then
  echo "Warning: $GOLDEN and $WORK are on different volumes: slots will be full copies (slow, big)." >&2
fi
[[ "$(stat -f -c %T "$WORK")" == btrfs ]] || echo "Warning: $WORK is not Btrfs: slots will be full copies instead of reflinks." >&2

if [[ -e "$GOLDEN" ]]; then
  [[ $force == 1 ]] || die "$GOLDEN already exists (use --force to replace it)"
  chmod -R u+w "$GOLDEN"
  WINEPREFIX="$GOLDEN" wineserver -k 2>/dev/null || true
  rm -rf "$GOLDEN"
fi

# ---- the installer ----
tmp="$(mktemp -d "$WORK/setup-XXXXXX")"
xvfb_pid=""
cleanup() {
  [[ -n "$xvfb_pid" ]] && kill "$xvfb_pid" 2>/dev/null || true
  rm -rf "$tmp"
}
trap cleanup EXIT

if [[ -f "$src" ]]; then
  case "${src,,}" in
    *.iso|*.img) command -v 7z >/dev/null || die "7z is needed to unpack $src (sudo pacman -S 7zip)"
      say "Unpacking $(basename "$src")"
      7z x -y -o"$tmp/office" "$src" >/dev/null
      src="$tmp/office" ;;
    *officesetup*.exe|*setup*.exe) src="$(dirname "$src")" ;;
    *) die "Give the Office ISO or its folder: $src" ;;
  esac
fi
[[ -d "$src" ]] || die "Not found: $src"
setup_exe="$(find "$src" -maxdepth 1 -iname 'setup.exe' | head -1)"
product_dir="$(find "$src" -maxdepth 1 -type d -iname '*.WW' | grep -viE '/(office|proof|osm|osmux)[^/]*\.ww$' | head -1 || true)"
if [[ -z "$setup_exe" || -n "$(find "$src" -maxdepth 1 \( -iname 'OfficeSetup.exe' -o -iname 'configuration*.xml' \) | head -1)" || -d "$src/Office/Data" ]]; then
  die "This looks like a Click-to-Run Office (OfficeSetup.exe / Office\\Data). It doesn't run under Wine: use a volume-licence MSI Office 2010, 2013 or 2016 (setup.exe with a ProPlus.WW-like folder)."
fi
[[ -n "$product_dir" ]] || die "No product folder (like ProPlus.WW or Standard.WW) next to setup.exe in $src"
product="$(basename "$product_dir" | sed -E 's/\.WW$//I')"
# The product code says the version: {90140000-…} 2010, {90150000-…} 2013, {90160000-…} 2016.
office="$(grep -ohiE 'ProductCode="\{90(1[456])' "$product_dir"/*.xml 2>/dev/null | head -1 | grep -oE '1[456]$' || true)"
office="${office:-16}"
say "Office $office ($product) from $src"

# ---- a display ----
if [[ $show == 1 ]]; then
  [[ -n "${DISPLAY:-}" ]] || die "--show needs a display (DISPLAY is empty)"
else
  disp=99
  while [[ -e "/tmp/.X${disp}-lock" ]]; do disp=$((disp + 1)); done
  Xvfb ":$disp" -screen 0 1600x1200x24 -nolisten tcp >/dev/null 2>&1 &
  xvfb_pid=$!
  export DISPLAY=":$disp"
  for _ in $(seq 50); do [[ -S "/tmp/.X11-unix/X$disp" ]] && break; sleep 0.1; done
fi

export WINEPREFIX="$GOLDEN" WINEDEBUG=-all WINEDLLOVERRIDES="mscoree,mshtml=;winemenubuilder.exe=d"

say "New Wine prefix at $GOLDEN"
wineboot -i >/dev/null 2>&1
wineserver -w

say "winetricks: riched20 riched30 gdiplus msxml6 corefonts"
vcrun=vcrun2015; [[ $office == 14 ]] && vcrun=vcrun2010
winetricks -q riched20 riched30 gdiplus msxml6 corefonts "$vcrun"
if [[ $office == 16 ]]; then winetricks -q win10; else winetricks -q win7; fi
wineserver -w

if [[ -n "$fonts" ]]; then
  [[ -d "$fonts" ]] || die "Fonts folder not found: $fonts"
  say "Windows fonts from $fonts"
  fdir="$GOLDEN/drive_c/windows/Fonts"
  mkdir -p "$fdir"
  reg="$tmp/fonts.reg"
  printf 'Windows Registry Editor Version 5.00\r\n\r\n[HKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts]\r\n' >"$reg"
  n=0
  while IFS= read -r -d '' f; do
    base="$(basename "$f")"
    cp -f "$f" "$fdir/$base"
    name="$(fc-scan --format '%{fullname[0]}' "$f" 2>/dev/null || true)"
    [[ -n "$name" ]] || name="${base%.*}"
    kind="TrueType"; [[ "${base,,}" == *.otf ]] && kind="OpenType"
    printf '"%s (%s)"="%s"\r\n' "${name//\"/}" "$kind" "$base" >>"$reg"
    n=$((n + 1))
  done < <(find "$fonts" -maxdepth 1 -type f \( -iname '*.ttf' -o -iname '*.ttc' -o -iname '*.otf' \) -print0)
  wine regedit /S "$(winepath -w "$reg")"
  say "$n fonts added"
fi

# ---- Office: Outlook and Word ----
config="$tmp/config.xml"
cat >"$config" <<XML
<Configuration Product="$product">
  <Display Level="none" CompletionNotice="no" SuppressModal="yes" AcceptEula="yes" />
  <Setting Id="SETUP_REBOOT" Value="Never" />
  <Setting Id="REBOOT" Value="ReallySuppress" />
  <OptionState Id="OUTLOOKFiles" State="Local" Children="force" />
  <OptionState Id="WORDFiles" State="Local" Children="force" />
</Configuration>
XML
say "Installing Office (Outlook, Word): this takes a few minutes"
if [[ $show == 1 ]]; then
  wine "$setup_exe" || true
else
  wine "$setup_exe" /config "$(winepath -w "$config")" || true
fi
wineserver -w

outlook_exe="$(find "$GOLDEN/drive_c" -ipath '*Microsoft Office*' -iname 'OUTLOOK.EXE' -print -quit)"
word_exe="$(find "$GOLDEN/drive_c" -ipath '*Microsoft Office*' -iname 'WINWORD.EXE' -print -quit)"
[[ -n "$outlook_exe$word_exe" ]] || die "Office didn't install (no OUTLOOK.EXE or WINWORD.EXE under drive_c). Try --show to see the installer."
engines=""
[[ -n "$word_exe" ]] && engines="word"
[[ -n "$outlook_exe" ]] && engines="${engines:+$engines,}outlook"
say "Installed: $engines"

say "Registry: no first-run, EULA, hardware acceleration or blocked pictures"
wine regedit /S "$(winepath -w "$here/office-registry.reg")"
wineserver -w

if [[ -n "$outlook_exe" ]]; then
  say "Offline Outlook profile MahmailOffline (no account)"
  prof="$tmp/profile.reg"
  printf 'Windows Registry Editor Version 5.00\r\n\r\n[HKEY_CURRENT_USER\\Software\\Microsoft\\Office\\%s.0\\Outlook]\r\n"DefaultProfile"="MahmailOffline"\r\n\r\n[HKEY_CURRENT_USER\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Windows Messaging Subsystem\\Profiles]\r\n"DefaultProfile"="MahmailOffline"\r\n' "$office" >"$prof"
  wine regedit /S "$(winepath -w "$prof")"
  # /PIM makes a profile with only a local data file, then opens Outlook.
  wine "$outlook_exe" /PIM MahmailOffline >/dev/null 2>&1 &
  ol_pid=$!
  for _ in $(seq 120); do
    sleep 1
    if command -v xdotool >/dev/null && xdotool search --name 'Outlook' >/dev/null 2>&1; then sleep 8; break; fi
  done
  wine taskkill /IM OUTLOOK.EXE >/dev/null 2>&1 || true
  for _ in $(seq 30); do kill -0 "$ol_pid" 2>/dev/null || break; sleep 1; done
  kill "$ol_pid" 2>/dev/null || true
  wineserver -w
fi

# ---- smoke test: the helper starts the engines ----
mm="$GOLDEN/drive_c/mahmail"
mkdir -p "$mm/in" "$mm/out"
cp "$here/slot-helper.js" "$mm/helper.js"
say "Smoke test: starting $engines through the helper"
rm -f "$mm/ready" "$mm/stop"
warm=both; [[ "$engines" == word ]] && warm=word; [[ "$engines" == outlook ]] && warm=outlook
wine cscript.exe //nologo //B 'C:\mahmail\helper.js' "$warm" >/dev/null 2>&1 &
helper=$!
ok=0
for _ in $(seq 180); do
  if [[ -f "$mm/ready" ]]; then grep -q '^ok=1' "$mm/ready" && ok=1; break; fi
  sleep 1
done
touch "$mm/stop"
for _ in $(seq 20); do kill -0 "$helper" 2>/dev/null || break; sleep 1; done
kill "$helper" 2>/dev/null || true
wineserver -k 2>/dev/null || true
if [[ $ok != 1 ]]; then
  [[ -f "$mm/ready" ]] && cat "$mm/ready" >&2
  die "Office didn't start through the helper. The prefix is left at $GOLDEN (not marked ready) to look into."
fi
rm -rf "$mm/ready" "$mm/stop" "$mm/in" "$mm/out" "$mm/helper.js"
mkdir -p "$mm/in" "$mm/out"

printf 'office=%s\nproduct=%s\nengines=%s\nmade=%s\n' "$office" "$product" "$engines" "$(date -Iseconds)" >"$mm/golden.ok"
chmod -R a-w "$GOLDEN"
say "Golden prefix ready: $GOLDEN (Office $office: $engines)"
echo "Check it: curl -s http://127.0.0.1:24817/api/outlook-render/status"
