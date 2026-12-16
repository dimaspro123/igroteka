import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png'
};
const assets = {};
for (const entry of readdirSync('public', { recursive: true })) {
  const file = entry.replaceAll('\\', '/');
  const type = types[extname(file)];
  if (!type) continue;
  const bytes = readFileSync('public/' + file);
  const binary = type.startsWith('image/');
  assets['/' + file] = [type, bytes.toString(binary ? 'base64' : 'utf8'), binary];
}
const games = JSON.parse(readFileSync('games.json', 'utf8'));
const source = readFileSync('worker.js', 'utf8').replace(/^import .*from '.\/bundle\.js';\n/,
  () => 'const assets = ' + JSON.stringify(assets) + ';\nconst seedGames = ' + JSON.stringify(games) + ';\n');
mkdirSync('dist/server', { recursive: true });
writeFileSync('dist/server/index.js', source);
for (const file of ['rate-limit.js', 'public/comparison-list.js']) {
  writeFileSync('dist/server/' + file.split('/').at(-1), readFileSync(file));
}
