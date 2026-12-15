import { copyFile } from 'node:fs/promises';
import { build } from 'esbuild';

/**
 * Bundles the Electron main process, preload script and recording HUD preload
 * as CommonJS. Electron itself is external because it is provided by the runtime.
 */
await build({
  entryPoints: ['electron/main.ts', 'electron/preload.ts', 'electron/hud-preload.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron'],
  outdir: 'dist-electron',
  outExtension: { '.js': '.cjs' },
  sourcemap: false,
  logLevel: 'info',
});

await copyFile('electron/hud.html', 'dist-electron/hud.html');
