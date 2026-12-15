# Contributing to RayFlow

Thanks for your interest in improving RayFlow! Bug reports, feature ideas, docs
fixes and pull requests are all welcome.

## Getting started

You need **Node.js 22 or newer** (developed on Node 24) and npm.

```bash
git clone https://github.com/ReyanshBarmeda/RayFlow.git
cd RayFlow
npm install
npm run dev          # browser editor at http://localhost:5173
npm run dev:desktop  # Vite + Electron with the native capture path
```

Before opening a pull request, make sure the checks pass:

```bash
npm run typecheck      # TypeScript, including the Electron sources
npm run build          # production web bundle
npm run build:electron # Electron main/preload bundles
```

## Project layout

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

## Guidelines

- **Keep preview and export in sync.** Both must go through the shared
  `CanvasRenderer`; never add a visual effect to only one of them.
- **Keep 60 fps state out of React.** Per-frame values (time, spring velocity,
  zoom, cursor) live in refs / the renderer. React should only re-render on
  discrete state changes.
- **Respect `strict` TypeScript.** No `any` unless it is unavoidable and
  commented.
- **Match the existing style.** Two-space indentation, single quotes,
  semicolons, named exports, small focused components.
- **Keep pull requests focused.** One feature or fix per PR makes review much
  easier.
- **Describe your change.** Explain what changed, why, and how you tested it
  (browser, OS, Electron/web). Include screenshots or a short clip for UI
  changes.

## Reporting bugs

Open an issue using the **Bug report** template and include:

- RayFlow version and how you run it (browser, `npm run dev:desktop`, installed
  build)
- Operating system and version
- Steps to reproduce, expected behavior, and what actually happened
- Console / terminal errors and, if possible, a screen recording or screenshot

Please **do not** report security vulnerabilities in public issues — see
[SECURITY.md](SECURITY.md).

## Commit messages

Short, imperative summaries are preferred, e.g. `Fix zoom pill resize handle`
or `Add 1:1 safe-area guides`.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE).
