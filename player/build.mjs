import { build } from 'esbuild';
const stub = { name: 'stub-node', setup(b) {
  const names = ['os','path','net','tls','fs','crypto','util','http','https','zlib','stream','dns','child_process','readline','assert','url','constants','node:constants','node:os','node:path','node:fs','node:crypto','node:util'];
  b.onResolve({ filter: new RegExp('^(' + names.join('|') + ')$') }, a => ({ path: a.path, namespace: 'stub' }));
  b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'util' || a.path === 'node:util' ? 'export function promisify(f){return f}; export const inspect=()=>""; export default {promisify,inspect}' : 'export default {}; export const platform=()=>"browser"; export const homedir=()=>"/"; export const type=()=>"browser"; export const release=()=>"";', loader: 'js' }));
}};
const entry = process.argv[2] || 'src/main.js';
const out = process.argv[3] || '../docs/player.js';
await build({ entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', target: 'es2020',
  outfile: out, inject: ['src/shim.js'], plugins: [stub], minify: true, sourcemap: false, logLevel: 'info',
  define: { 'process.env.NODE_ENV': '"production"' } });
