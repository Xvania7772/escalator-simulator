// Выкладывает ответы бота (tgcloud/handlers/message.js) в Telegram Serverless с компьютера — вместо GitHub Actions.
//   node bot-push.mjs   (или двойной щелчок по bot-push.cmd)
// Токен: @BotFather → бот → Serverless → CLI Access → Access token. Скрипт спросит его скрыто, никуда не сохраняет.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
process.chdir(DIR);
const win = process.platform === 'win32';
const run = (cmd, args, env) => spawnSync(cmd, args, { stdio: 'inherit', shell: win, env: { ...process.env, ...env } }).status;

function ask(q) {
  return new Promise((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(q)) process.stdout.write(s); };
    rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); res(a.trim()); });
  });
}

const token = process.env.TGCLOUD_TOKEN || (await ask('Вставьте токен CLI Access (его не видно при вводе) и нажмите Enter: '));
if (!token) { console.log('Токена нет — выхожу.'); process.exit(1); }
if (!fs.existsSync(path.join(DIR, 'node_modules', '@tgcloud', 'cli'))) {
  console.log('Ставлю tgcloud…');
  if (run('npm', ['ci'])) { console.log('npm ci не прошёл'); process.exit(1); }
}
const code = run('npx', ['tgcloud', 'push', 'tgcloud/handlers/message.js', '--force'], { TGCLOUD_TOKEN: token });
console.log(code ? '\nНе вышло (см. выше).' : '\nГотово: бот обновлён. Отправьте боту /start, чтобы обновилась кнопка «Плеер».');
process.exit(code ? 1 : 0);
