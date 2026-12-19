// One CommonJS file for VS Code; the engine and its data are bundled, so the extension needs nothing at run time.
import { build } from 'esbuild';
await build({ entryPoints: ['src/extension.js'], bundle: true, platform: 'node', format: 'cjs', target: 'node18', outfile: 'dist/extension.js', external: ['vscode'], loader: { '.json': 'json' }, minify: false, legalComments: 'none', logLevel: 'warning' });
console.log('dist/extension.js built');
// The same analysis as an ES module for the unit tests (test/unit), never shipped.
await build({ entryPoints: ['src/analyze.js'], bundle: true, platform: 'node', format: 'esm', target: 'node18', outfile: 'dist/analyze.mjs', loader: { '.json': 'json' }, logLevel: 'warning' });
