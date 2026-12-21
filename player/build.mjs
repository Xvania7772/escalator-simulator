import { build } from 'esbuild';
const stub = { name: 'stub-node', setup(b) {
  const names = ['os','path','net','tls','fs','util','http','https','zlib','stream','dns','child_process','readline','assert','url','constants','node:constants','node:os','node:path','node:fs','node:util'];
  b.onResolve({ filter: new RegExp('^(' + names.join('|') + ')$') }, a => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'util' || a.path === 'node:util' ? 'export function promisify(f){return f}; export const inspect=()=>""; export default {promisify,inspect}' : 'export default {}; export const platform=()=>"browser"; export const homedir=()=>"/"; export const type=()=>"browser"; export const release=()=>"";', loader: 'js' }));
  b.onResolve({ filter: /^(node:)?crypto$/ }, () => ({ path: process.cwd() + '/node_modules/telegram/crypto/crypto.js' }));
}};
const ver = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
const entry = process.argv[2] || 'src/main.js';
const out = process.argv[3] || '../docs/player.js';
await build({ entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', target: 'es2020',
  outfile: out, inject: ['src/shim.js'], plugins: [stub], minify: !process.env.NOMIN, // NOMIN=1 — несжатая сборка для профилирования
  sourcemap: false, logLevel: 'info',
  define: { 'process.env.NODE_ENV': '"production"', __BUILD_VER__: process.argv[2] ? '""' : JSON.stringify(ver) } });
// фоновый поток выравнивания громкости — отдельный файл
if (!process.argv[2]) await build({ entryPoints: ['src/catw.js'], bundle: true, format: 'iife', platform: 'browser', target: 'es2020',
  outfile: '../docs/catw.js', minify: true, logLevel: 'warning' });
if (!process.argv[2]) await build({ entryPoints: ['src/flacw.js'], bundle: true, format: 'iife', platform: 'browser', target: 'es2020',
  outfile: '../docs/flacw.js', minify: true, logLevel: 'warning' });
// страница: подставляем версию
import { readFileSync, writeFileSync } from 'fs';
if (!process.argv[2]) {
  // заставка (logo/) — одна и та же в загрузчике и на странице
  const rd = (f) => readFileSync('logo/' + f, 'utf8').trim();
  const spl = rd('splash.html').replace('__DISC__', () => 'data:image/webp;base64,' + readFileSync('logo/disc.webp').toString('base64')).replace('__LABEL__', () => rd('label.svg'));
  const withSpl = (s) => s.replace(/\/\*spl\*\/[\s\S]*?\/\*\/spl\*\//, () => '/*spl*/\n' + rd('splash.css') + '\n/*/spl*/').replace(/<!--spl-->[\s\S]*?<!--\/spl-->/, () => '<!--spl-->' + spl + '<!--/spl-->');
  writeFileSync('../docs/app.html', withSpl(readFileSync('app.html', 'utf8')).replaceAll('__VER__', ver));
  writeFileSync('../docs/index.html', withSpl(readFileSync('../docs/index.html', 'utf8')));
  console.log('app.html версия', ver);
}
