<p align="center">
  <img src="build/icon.png" width="104" height="104" alt="RayFlow logo" />
</p>

<h1 align="center">RayFlow</h1>

<p align="center">
  Canvas-native screen recorder and auto-zoom video editor for the web and desktop.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg" /></a>
  <a href="https://github.com/ReyanshBarmeda/RayFlow/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/ReyanshBarmeda/RayFlow/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/ReyanshBarmeda/RayFlow/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/ReyanshBarmeda/RayFlow?sort=semver" /></a>
  <img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white" />
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" />
</p>

RayFlow records a screen, window, or display, then composites every frame on an
HTML5 canvas: background, padding, rounded window, shadow, spring camera moves,
cursor, click ripples, webcam bubble, and motion blur. The preview and the export
share the same renderer, so the exported file matches what you see.

Everything runs locally — no account, no backend, no uploads.

## Download

Prebuilt Windows packages are published on the
[**Releases**](https://github.com/ReyanshBarmeda/RayFlow/releases/latest) page:

| Asset | Description |
| --- | --- |
| `RayFlow-Setup-<version>.exe` | **Recommended.** Windows installer with Start-menu and desktop shortcuts |
| `RayFlow-Portable-<version>.exe` | Single-file portable executable, no install needed |
| `RayFlow-Windows.zip` | Unpacked portable build — unzip and run `RayFlow.exe` |
| `SHA256SUMS.txt` | SHA-256 checksums for every asset |

Verify a download in PowerShell and compare it with `SHA256SUMS.txt`:

```powershell
Get-FileHash .\RayFlow-Setup-1.0.0.exe -Algorithm SHA256
```

> macOS and Linux installers are not published yet. You can build them from
> source on the matching OS (see [Build](#build)).

## Features

- **Recorder** — screen/window picker, system audio, microphone, webcam bubble,
  click and pointer telemetry.
- **Auto-zoom** — click clusters become editable zoom segments with damped
  spring camera moves (Slow / Smooth / Snappy).
- **Follow cursor** — any zoom segment can track the cursor instead of a fixed
  focal point.
- **Waveform audio** — decoded waveform lane, volume, fade-in/fade-out handles,
  and a one-click silent-edge trim.
- **Background music** — import a local track, loop it under the clip, set the
  offset, fade it in/out, and mix it with the recording audio.
- **Undo / redo** — 80-step project history across settings, zooms, titles and
  music, with `Ctrl/Cmd+Z` and `Ctrl/Cmd+Shift+Z`.
- **Square workspace** — a dedicated 1:1 preset with crop focus, preview-only
  safe-area guides, and 1080×1080 export.
- **Editor** — trim handles, draggable/resizable zoom pills, per-zoom scale,
  aspect ratios (16:9, 9:16, 1:1, Auto), padding, radius, shadow, inset,
  backgrounds, motion blur, volume/mute.
- **Webcam** — circular or rounded bubble, four corners, size, mirror.
- **Export** — 60 fps MP4 (H.264 + AAC) at 4K, 2K, or 1080p, rendered from the
  same canvas as the preview, with a progress dialog and download.
- **Desktop shell** — Electron capture with real OS cursor tracking, system
  audio loopback on Windows/macOS, native save dialog, and installers for
  Windows, macOS, and Linux.
- **Self-capture guard** — when recording an entire screen, RayFlow hides its own
  window and shows a floating, capture-excluded control bar with a live timer and
  Stop button. Its own window is also removed from the window picker.

## Interface

- **Top bar** — renameable project title, undo/redo, a centered 16:9 / 9:16 / 1:1 /
  Auto control, New recording, and the Export CTA.
- **Stage** — the live canvas preview with a floating glass playback bar, speed
  control, click-to-focus hint, and a subtle stage glow. Preview and export share
  the same renderer.
- **Inspector** — collapsible, icon-led sections for Format, Window, Square crop,
  Background, Camera, Webcam, Recording audio, Music, and Trim.
- **Timeline** — video, recorded-audio, zoom, and music lanes with trim handles,
  draggable zoom pills, "Auto from clicks", "Follow cursor", and a zoom dial.
- **Recorder** — source thumbnails with a selected-source preview, microphone,
  webcam, and system-audio toggles, plus a sample recording for a quick tour.
- **Export dialog** — 4K / 2K / 1080p tier picker, output summary, progress, and
  download.

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · lucide-react · Electron ·
esbuild · electron-builder.

## Getting started

You need **Node.js 22 or newer** (developed on Node 24) and npm.

```bash
git clone https://github.com/ReyanshBarmeda/RayFlow.git
cd RayFlow
npm install

npm run dev          # browser editor at http://localhost:5173
npm run dev:desktop  # Vite + Electron with the native capture path
```

The browser editor works in Chromium-based browsers. The desktop shell adds
native source thumbnails, system-audio loopback, global cursor/click tracking,
the floating recording HUD, and a native save dialog.

## Build

```bash
npm run typecheck      # TypeScript check for src/ and electron/
npm run build          # typecheck + production web bundle in dist/
npm run build:electron # bundle main/preload into dist-electron/
npm run build:desktop  # web + electron + installers in release/
```

`npm run build:desktop` produces platform installers for the host OS. Build
macOS artifacts on macOS and Linux artifacts on Linux; cross-compiling signed
desktop bundles is not supported by electron-builder.

Pushing a `v*` tag (for example `v1.0.0`) runs the
[Release workflow](.github/workflows/release.yml), which builds the Windows
installer, portable executable, and `RayFlow-Windows.zip` and attaches them to
a GitHub Release.

## Architecture

```
src/
  components/   Recorder and editor UI
  context/      Central useReducer store + playback context
  engine/       Canvas renderer, recorder, exporter, springs, demo
  hooks/        rAF render loop and recorder lifecycle
  types/        Shared types
electron/
  main.ts       Window, display capture, cursor tracking, IPC
  preload.ts    contextBridge API
```

The 60fps state (`currentTime`, spring velocity, scale, pan, cursor) lives in
refs and inside `CanvasRenderer`. React only receives a throttled time value for
the scrubber, so playback never re-renders the tree per frame.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` | Play / pause |
| `←` / `→` | Seek 1s (`Shift` = 5s) |
| `Ctrl/Cmd+Z` | Undo |
| `Ctrl/Cmd+Shift+Z` or `Ctrl+Y` | Redo |
| `Delete` / `Backspace` | Delete the selected zoom |
| `Esc` | Deselect zoom |
| `F9` | Mark a click while recording (desktop) |

## Notes and limitations

- Browser capture uses `getDisplayMedia`; system audio depends on the browser and
  OS. Electron uses a native display-media handler instead.
- Linux system-audio loopback is not exposed by Electron's display-media API, so
  Linux desktop capture is video-only unless a virtual audio device is used.
- Code signing is not configured; Windows SmartScreen may warn about the
  unsigned installers until certificates are added.
- Export encodes MP4 (H.264 + AAC) through `MediaRecorder`, which currently
  requires a Chromium-based browser or the Electron desktop build. Browsers that
  cannot encode MP4 show an "MP4 export is not supported" error instead of
  falling back to another format.

## Contributing

Contributions are welcome! Read [CONTRIBUTING.md](CONTRIBUTING.md) for the
development workflow and guidelines, and please follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

- [Report a bug](https://github.com/ReyanshBarmeda/RayFlow/issues/new?template=bug_report.yml)
- [Request a feature](https://github.com/ReyanshBarmeda/RayFlow/issues/new?template=feature_request.yml)
- [Report a security issue privately](SECURITY.md)

## License

RayFlow is open source under the [MIT License](LICENSE).
