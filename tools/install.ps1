# mahMail installer for Windows: no administrator rights, no .exe.
#
#   irm https://mahmail.pugg.in/install | iex
#
# Puts mahMail in %LOCALAPPDATA%\mahMail (your own folder), adds mahMail to the
# Start menu and the desktop, and starts it. Run the same line again to update
# (your .env is kept). Needs Node.js 18 or newer, which the PC already has.
#
# Options (set before the line): $env:MAHMAIL_DIR = 'D:\mahMail' installs
# elsewhere; $env:MAHMAIL_NO_START = '1' installs without starting it.
#
# The page at https://mahmail.pugg.in/install explains this and the other ways.
# Windows PowerShell 5.1: keep this file ASCII.

& {
  $ErrorActionPreference = 'Stop'
  $From = 'https://mahmail.pugg.in'
  if ($env:MAHMAIL_FROM) { $From = $env:MAHMAIL_FROM.TrimEnd('/') }
  if ($env:MAHMAIL_DIR) { $Dir = $env:MAHMAIL_DIR } else { $Dir = Join-Path $env:LOCALAPPDATA 'mahMail' }

  function Say($text) { Write-Host "mahMail: $text" }
  function Stop-With($text) { Write-Host "mahMail: $text" -ForegroundColor Red }

  # Node.js 18+ (it runs the app; nothing else is installed).
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) {
    Stop-With 'Node.js is not installed. Get it from https://nodejs.org (the .zip needs no administrator), then run this line again.'
    return
  }
  $major = 0
  [void][int]::TryParse(((& $node.Source -p 'process.versions.node.split(".")[0]') | Out-String).Trim(), [ref]$major)
  if ($major -lt 18) {
    Stop-With "Node.js $major is too old: mahMail needs 18 or newer (https://nodejs.org)."
    return
  }

  if (Test-Path -LiteralPath (Join-Path $Dir 'update.js')) {
    # Already installed: the same updater as the app's menu.
    Say "updating $Dir"
    Push-Location -LiteralPath $Dir
    try { & $node.Source update.js --from $From } finally { Pop-Location }
    Say 'mahMail already open? Close its window first (or use Check for updates in its menu).'
  } else {
    # The office network: the PC's proxy and your Windows sign-in, TLS 1.2.
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072 } catch { }
    $web = New-Object Net.WebClient
    $web.Proxy = [Net.WebRequest]::GetSystemWebProxy()
    $web.Proxy.Credentials = [Net.CredentialCache]::DefaultCredentials
    $web.Headers['User-Agent'] = 'mahMail-installer'

    $latest = $web.DownloadString("$From/api/update/latest.json") | ConvertFrom-Json
    $name = [IO.Path]::GetFileName([string]$latest.file)
    $zip = Join-Path $env:TEMP ("mahmail-" + [guid]::NewGuid().ToString('n') + '.zip')
    $unpacked = $zip + '.d'
    try {
      Say ("downloading mahMail {0} ({1}, {2:N1} MB)" -f $latest.version, $latest.commit, ($latest.size / 1MB))
      $web.DownloadFile("$From/api/update/$name", $zip)
      $sum = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($sum -ne ([string]$latest.sha256).ToLowerInvariant()) { throw 'the download is damaged (checksum mismatch); run the line again.' }

      Add-Type -AssemblyName System.IO.Compression.FileSystem
      [IO.Compression.ZipFile]::ExtractToDirectory($zip, $unpacked)
      $src = Join-Path $unpacked 'mahmail'
      if (-not (Test-Path -LiteralPath (Join-Path $src 'serve.js'))) { throw 'the download is not a mahMail package.' }
      New-Item -ItemType Directory -Path $Dir -Force | Out-Null
      Copy-Item -Path (Join-Path $src '*') -Destination $Dir -Recurse -Force
      Say "installed in $Dir"
    } catch {
      Stop-With "the install failed: $($_.Exception.Message)"
      return
    } finally {
      Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue
      Remove-Item -LiteralPath $unpacked -Recurse -Force -ErrorAction SilentlyContinue
    }
  }

  # The launcher (packages before it came without one; the same as package-app.js writes).
  $launcher = Join-Path $Dir 'mahMail.cmd'
  if (-not (Test-Path -LiteralPath $launcher)) {
    $cmd = "@echo off`r`ncd /d `"%~dp0`"`r`ntitle mahMail`r`nnode serve.js --open %*`r`nif errorlevel 1 pause`r`n"
    [IO.File]::WriteAllText($launcher, $cmd, (New-Object Text.ASCIIEncoding))
  }

  # Start menu and desktop shortcuts (your own profile: no administrator).
  if (Test-Path -LiteralPath $launcher) {
    try {
      $shell = New-Object -ComObject WScript.Shell
      $places = @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))
      foreach ($place in $places) {
        if (-not $place) { continue }
        $link = $shell.CreateShortcut((Join-Path $place 'mahMail.lnk'))
        $link.TargetPath = $launcher
        $link.WorkingDirectory = $Dir
        $link.Description = 'mahMail (opens it in the browser)'
        $link.IconLocation = "$($node.Source),0"
        $link.Save()
      }
      Say 'added mahMail to the Start menu and the desktop'
    } catch {
      Say "no shortcuts ($($_.Exception.Message)); start it with $launcher"
    }
  }

  if ($env:MAHMAIL_NO_START -eq '1') {
    Say "done. Start it from the Start menu (mahMail) or with $launcher"
    return
  }
  if (Test-Path -LiteralPath $launcher) {
    Start-Process -FilePath $launcher -WorkingDirectory $Dir
    Say 'starting: the browser opens at http://127.0.0.1:24817/'
  } else {
    Say "done. Start it with: cd `"$Dir`"; node serve.js"
  }
}
