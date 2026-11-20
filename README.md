<div align="center">

<!-- A picture and not a heading: GitHub draws a rule under a heading, and the banner carries the name itself -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png">
  <img src="docs/banner-light.png" width="100%" alt="Sonicache. Your personal music archive.">
</picture>

Paste a link or type an album's name, and it lands in your folder tagged,<br>
with the cover, the genre and the lyrics.

[![Build](https://img.shields.io/github/actions/workflow/status/mojave333/sonicache/ci.yml?label=build)](https://github.com/mojave333/sonicache/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/mojave333/sonicache?color=brightgreen)](https://github.com/mojave333/sonicache/releases/latest)
[![Licence](https://img.shields.io/badge/licence-GPL--2.0--or--later-brightgreen)](LICENSE)

[Download](#download) &nbsp;·&nbsp; [Player](#player) &nbsp;·&nbsp; [iPods](#ipods) &nbsp;·&nbsp; [When something breaks](#when-something-breaks)

</div>

---

Sonicache runs on your own computer, with no accounts and no API keys. It works on Windows, macOS and Linux,
in Russian or English. The window follows the classic iTunes layout: an LCD bar at the top, Cover Flow over
the album list, a sidebar for your library and playlists, and a floating preferences window that opens over
whatever page you are on.

<br>

<p align="center">
  <a href="docs/home.jpg"><img src="docs/home.jpg" width="100%" alt="Sonicache Home screen with Cover Flow showing Rumspringa by ear above a sortable album table, sidebar with Library and Playlists on the left, Now Playing cover at the bottom left, and Bros by Panda Bear in the top LCD bar"></a>
  <br>
  <sub><b>Home</b> &nbsp;·&nbsp; Cover Flow above your album list; click the front cover to flip it and see the tracklist right inside the carousel</sub>
</p>

<br>

<p align="center">
  <a href="docs/downloads.jpg"><img src="docs/downloads.jpg" width="100%" alt="Downloads screen showing Washing Machine by Sonic Youth expanded with all eleven tracks marked Done, two more completed releases below it, and the folder and Download controls at the top"></a>
  <br>
  <sub><b>Downloads</b> &nbsp;·&nbsp; paste a link or type "Artist - Album", pick a folder or profile, and watch tracks finish one by one</sub>
</p>

<br>

<p align="center">
  <a href="docs/catalogue-search.jpg"><img src="docs/catalogue-search.jpg" width="100%" alt="Catalogue search for Sonic Youth on Deezer with Top Result at the top, album grid showing IN LIBRARY badges on owned albums and DOWNLOAD buttons on the rest, plus Artists and Popular tracks on the right"></a>
  <br>
  <sub><b>Catalogue</b> &nbsp;·&nbsp; search Deezer for artists, albums and tracks; releases you already own are marked IN LIBRARY</sub>
</p>

<br>

## What it does

- Takes links from Spotify, Apple Music, Deezer, Last.fm, YouTube, SoundCloud and Bandcamp, or a plain name
  such as "Daft Punk - Discovery". Whole playlists work too, up to 1000 tracks.
- Looks each track up by its recording code (ISRC) when one exists, so the saved file matches the recording
  listed on the service. If a track cannot be found, it is marked as missing and nothing else is saved in its place.
- Saves MP3 at 320 kbit/s by default, or M4A, or Opus as YouTube streams it.
- Indexes every music folder you add, including albums downloaded elsewhere, and fills in missing covers,
  genres and lyrics on demand.
- Organizes the library with Cover Flow (including a fullscreen view and in-carousel album flip), a column
  browser, album and artist views, a Music tab where tracks play on click, and playlists with separate columns
  for track, artist, album, play count and time.
- Plays everything in a built-in [player](#player), and can show the current track on your Discord profile.
- Searches the Deezer catalogue, surfaces new releases from artists in your library, and checks watched
  playlists, albums and artists every 12 hours for new tracks.
- Works alongside iTunes: in Settings → iTunes you can keep downloads only in your music folder, keep them in
  your folder while sending a copy to iTunes, or save straight into iTunes.
- Syncs music to a classic iPod, an SD card, an Android phone or another player (the Devices section opens
  when a device is connected), and lets a phone stream your library over Wi-Fi in a Subsonic app such as
  Amperfy or Ultrasonic.

## Player

The library plays inside Sonicache, with transport controls and an LCD display across the top of the window.

- Albums play without gaps, the way they sound on the record. Separate tracks can crossfade into each other.
- Tracks with ReplayGain tags play at even volume, while an album played in order keeps its own quiet and
  loud parts.
- Built-in equalizer with presets, a playback queue (press Q), Recently played and Most played lists, and
  `.m3u8` playlist import and export.
- Now playing fills the window with the album cover and lyrics from LRCLIB, scrolling line by line when
  synced lyrics are available.
- Listening history can scrobble to Last.fm or ListenBrainz.
- On Windows, keyboard media keys work, the current track appears in Windows media controls and on the lock
  screen, and the taskbar thumbnail has previous, play/pause and next buttons.

### Discord

Turn on Settings → Player → "Show on Discord what plays", and your Discord profile shows "Listening to"
with the track, the artist, the album cover and your progress through the song. When playback pauses,
the status disappears. The Discord desktop app has to be running on the same computer; no account or token
is needed.

## Download

Get the latest version from [Releases](https://github.com/mojave333/sonicache/releases/latest). Everything
the program needs is bundled inside, so there is nothing else to install.

| System | File | Or |
|---|---|---|
| Windows 10 and 11 | `…-windows-x64-setup.exe`, or the `.zip` to run without installing | `scoop bucket add sonicache https://github.com/mojave333/sonicache`<br>`scoop install sonicache/sonicache` |
| macOS, Apple Silicon | `…-macos-arm64.dmg` | `brew tap mojave333/sonicache https://github.com/mojave333/sonicache`<br>`brew install --cask mojave333/sonicache/sonicache` |
| macOS, Intel | `…-macos-x64.dmg` | the same Homebrew commands |
| Linux, 64-bit | `…-linux-x64.tar.xz`: unpack it and start `Sonicache` | |

On Windows the program updates itself. On macOS and Linux the settings window notifies you when a new version is out.

<details>
<summary><b>Windows says it protected your PC, or the antivirus took the file</b></summary>
<br>

The program isn't signed with a paid certificate. In the blue SmartScreen window click "More info", then
"Run anyway".

Windows Defender sometimes flags `Sonicache.exe` as `Trojan:Win32/Sabsik.EN.D!ml`. That is a false alarm it
raises for many programs packed the same way. Open Windows Security → Protection history, pick the
Sonicache entry, choose "Allow on device", and unpack the archive again.

</details>

<details>
<summary><b>macOS won't open the app</b></summary>
<br>

The app isn't signed by Apple, so the first launch is blocked. Open System Settings → Privacy & Security,
scroll down to Sonicache and click "Open Anyway". Or run this once in Terminal:

```sh
xattr -dr com.apple.quarantine /Applications/Sonicache.app
```

</details>

<details>
<summary><b>Linux: the window doesn't open</b></summary>
<br>

You need glibc 2.35 or newer (Ubuntu 22.04, Debian 12, Fedora 36 or later). Start `./Sonicache/Sonicache`
from a terminal, and it will name the library it is missing.

</details>

## iPods

Turn on disk mode, plug the iPod in, and it appears under Devices. Sonicache writes the iPod's own database,
so songs show up under Music → Artists, Albums and Playlists, and whatever iTunes put there stays intact.
Opus and FLAC files are converted to MP3 on the way.

| iPod | Works | Covers |
|---|---|---|
| iPod 1st to 4th generation, iPod mini | yes | no, the screen has no colour |
| iPod photo / color | yes | yes |
| iPod video (5th and 5.5th generation) | yes | yes |
| iPod nano 1st and 2nd generation | yes | yes |
| iPod nano 3rd and 4th generation | yes | yes |
| iPod Classic (6th, 6.5th and 7th generation) | yes | yes |
| iPod nano 5th, 6th and 7th generation | no, only iTunes can sign their database | |
| iPod shuffle | no | |
| iPod touch | no, use the library over Wi-Fi instead | |

An iPod running Rockbox syncs like any other player, as plain folders.

> [!NOTE]
> The iPod Classic and the covers haven't been tried on a real iPod yet. If something looks wrong after a
> sync, please [open an issue](https://github.com/mojave333/sonicache/issues) and say which model it is.

## If a service is blocked

Sonicache connects directly from your computer, so it sees what your network lets through. Open
Settings → Advanced → "Check" to test which services respond.

In Russia, where YouTube is slowed down and Spotify does not open, run [Zapret](https://github.com/bol-van/zapret)
or a VPN. Zapret applies to the whole computer, so Sonicache needs no extra setup for it. The same holds for
a VPN in TUN or system proxy mode. If your VPN client only exposes a local proxy (v2rayN, Clash, Hiddify and
similar apps), "Check" detects it and lets you enable it in one click.

When Spotify hides a release from your region, Sonicache reads the release metadata through its own relay
abroad without extra setup.

## When something breaks

Open Settings → Advanced → "Copy the report" and paste it into an
[issue](https://github.com/mojave333/sonicache/issues). Errors from YouTube usually go away after updating
to the newest version.

## Licence

[GPL-2.0-or-later](LICENSE). The Linux build includes Qt and PyQt6, so that build as a whole is GPL-3.0.

Please use Sonicache only for music you have the rights to, and respect the terms of the services involved.
