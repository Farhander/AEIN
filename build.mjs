// Build: bundle src/ -> docs/app.js dan salin public/ -> docs/ (siap untuk GitHub Pages / Firebase Hosting)
import { build } from 'esbuild';
import { cpSync, readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';

const out = 'docs';
const keepConfig = existsSync(`${out}/config.js`) ? readFileSync(`${out}/config.js`, 'utf8') : null;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync('public', out, { recursive: true });
// config.js yang sudah diisi di docs/ tidak ditimpa template
if (keepConfig && !keepConfig.includes('ISI_')) writeFileSync(`${out}/config.js`, keepConfig);
const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
writeFileSync(`${out}/sw.js`, readFileSync(`${out}/sw.js`, 'utf8').replace('__BUILD__', stamp));
const cfg = readFileSync(`${out}/config.js`, 'utf8').replace(/version:\s*'[^']*'/, `version: '${stamp}'`);
writeFileSync(`${out}/config.js`, cfg);
writeFileSync(`${out}/.nojekyll`, '');
await build({
  entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'esm', target: ['safari15'],
  outfile: `${out}/app.js`, legalComments: 'none',
  alias: { re2js: './src/re2js-stub.js' },
});
console.log('Build selesai ->', out, stamp);
