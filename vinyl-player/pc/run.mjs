// Архивы с ПК: качает архив из чата → распаковывает → заливает в «Vinyl · архивы» → удаляет. Пока заливается
// текущий, уже качается следующий: на диске одновременно не больше двух архивов. Раз в ~2 часа и в конце обновляет каталог плеера (как индексатор на GitHub).
//   node run.mjs          — работать, пока все архивы не будут залиты
//   node run.mjs --check  — только проверить программы, ключи и место
//   node run.mjs --pause  — пауза: дозалить текущий архив и выйти (или просто закрыть окно — тоже безопасно)
//   node run.mjs --login2 — войти во второй аккаунт (login2.cmd): архивы и каталог пойдут с него, плеер семьи — на твинке
// Ключи — в keys.txt рядом (TG_INDEXER=… и ARCH_BOT=…). Их никому не показывать и никуда не отправлять.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
process.chdir(DIR);
const PAUSE = path.join(DIR, 'PAUSE.flag');
const LOGS = path.join(DIR, 'logs');
const say = (m) => { const l = new Date().toLocaleString('ru-RU') + '  ' + m; console.log(l); log(l); };
fs.mkdirSync(LOGS, { recursive: true });
const logFile = path.join(LOGS, new Date().toISOString().slice(0, 10) + '.log');
const log = (l) => { try { fs.appendFileSync(logFile, l + '\n'); } catch (e) {} };
// логи — не больше 14 файлов
try { fs.readdirSync(LOGS).sort().slice(0, -14).forEach((f) => fs.rmSync(path.join(LOGS, f))); } catch (e) {}

if (process.argv.includes('--pause')) {
  fs.writeFileSync(PAUSE, 'пауза');
  console.log('Пауза поставлена: текущий архив дольётся, и скрипт остановится. Продолжить — снова запуск.');
  process.exit(0);
}

// ---------- настройки и ключи ----------
const env = { ...process.env, ARCH_PIPELINE: '1', ARCH_LIMIT: '400', ARCH_MINUTES: '120', ARCH_KEEP_GB: '10', ARCH_DIR: path.join(DIR, 'work'), ARCH_PAUSE_FILE: PAUSE, ARCH_SKIP_FILE: path.join(DIR, 'skip.txt'), MAX_MINUTES: '45' };
const keysPath = path.join(DIR, 'keys.txt');
if (fs.existsSync(keysPath)) {
  for (const line of fs.readFileSync(keysPath, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && m[2]) env[m[1]] = m[2];
  }
}
const keysOk = /\S{100,}/.test(env.TG_INDEXER || '') && /^\d+:[\w-]{30,}$/.test(env.ARCH_BOT || '');
const workOn = /\S{100,}/.test(env.TG_WORK || '');
if (!workOn) delete env.TG_WORK;

// ---------- вход во второй аккаунт ----------
if (process.argv.includes('--login2')) {
  if (!keysOk) { console.log('Сначала заполните keys.txt (TG_INDEXER и ARCH_BOT).'); process.exit(1); }
  const step = (args) => new Promise((res) => { const ch = spawn(process.execPath, args, { env: { ...env, KEYS_FILE: keysPath }, cwd: DIR, stdio: 'inherit' }); ch.on('close', res); ch.on('error', () => res(-1)); });
  if ((await step(['work.mjs', '--login'])) !== 0) process.exit(1);
  // ключ уже в keys.txt — перечитываем и привязываем к каналам
  for (const line of fs.readFileSync(keysPath, 'utf8').split(/\r?\n/)) { const m = /^\s*TG_WORK\s*=\s*(.*?)\s*$/.exec(line); if (m && m[1]) env.TG_WORK = m[1]; }
  process.exit((await step(['work.mjs'])) === 0 ? 0 : 1);
}

// ---------- проверка ----------
const has = (cmd) => { try { execFileSync(cmd, [], { stdio: 'ignore', timeout: 15000 }); return true; } catch (e) { return e.code !== 'ENOENT'; } };
const seven = env.ARCH_7Z || ['7z', '7zz', 'C:\\Program Files\\7-Zip\\7z.exe', 'C:\\Program Files (x86)\\7-Zip\\7z.exe'].find((c) => (c.includes('\\') ? fs.existsSync(c) : has(c)));
function check() {
  const st = fs.statfsSync(DIR);
  const free = Math.round((st.bavail * st.bsize) / 1073741824);
  const rows = [
    ['Node.js 20+', +process.versions.node.split('.')[0] >= 20],
    ['7-Zip', !!seven],
    ['ffmpeg', has('ffmpeg')],
    ['ffprobe', has('ffprobe')],
    ['библиотека telegram (npm install)', fs.existsSync(path.join(DIR, 'node_modules', 'telegram'))],
    ['ключи в keys.txt', keysOk],
    ['файл work.mjs (второй аккаунт)', fs.existsSync(path.join(DIR, 'work.mjs'))],
    ['свободно ' + free + ' ГБ (нужно от 20)', free >= 20],
  ];
  for (const [n, ok] of rows) console.log((ok ? '  ок   ' : '  НЕТ  ') + n);
  console.log('  ' + (has('unrar') ? 'ок   unrar' : '—    unrar нет: RAR распакует 7-Zip'));
  console.log('  ' + (workOn ? 'ок   второй аккаунт (TG_WORK): архивы и каталог идут с него' : '—    второго аккаунта нет: всё идёт с твинка (login2.cmd — подключить)'));
  return rows.every((r) => r[1]);
}
if (process.argv.includes('--check')) process.exit(check() ? 0 : 1);
if (!check()) { console.log('\nНе всё готово — см. строки «НЕТ» выше (и README.md).'); process.exit(1); }
if (seven) env.ARCH_7Z = seven;

// ---------- только одна копия ----------
// Две копии сразу качают один и тот же архив в одну папку и портят друг другу файлы («не распаковался» подряд).
// И новая копия стирала флаг паузы, поэтому старая не останавливалась.
const LOCK = path.join(DIR, 'RUN.lock');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
try {
  const old = parseInt(fs.readFileSync(LOCK, 'utf8'), 10);
  if (old && old !== process.pid && alive(old)) {
    console.log('\nУже запущено в другом окне (процесс ' + old + '). Вторую копию не запускаю.');
    console.log('Остановить ту — pause.cmd (дольёт архив и выйдет). Если окна точно нет, а это сообщение не уходит — удалите файл RUN.lock.');
    process.exit(1);
  }
} catch (e) {}
fs.writeFileSync(LOCK, String(process.pid));
process.on('exit', () => { try { if (fs.readFileSync(LOCK, 'utf8') === String(process.pid)) fs.rmSync(LOCK); } catch (e) {} });
try { fs.rmSync(PAUSE, { force: true }); } catch (e) {}

// ---------- не давать компьютеру уснуть, пока работаем ----------
let awake = null;
try {
  if (process.platform === 'win32') {
    const ps = "$t=Add-Type -PassThru -Name P -Namespace W -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint f);'; [void]$t::SetThreadExecutionState([uint32]2147483649); while($true){Start-Sleep 30}";
    awake = spawn('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')], { stdio: 'ignore', windowsHide: true });
  } else if (process.platform === 'darwin') awake = spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
  if (awake) awake.on('error', () => {});
} catch (e) {}
const bye = (code) => { try { awake && awake.kill(); } catch (e) {} process.exit(code); };
for (const sig of ['SIGINT', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => { say('остановлено (Ctrl+C). Недолитый альбом при следующем запуске перезальётся сам.'); bye(0); });

// ---------- запуск одного скрипта с выводом в окно и лог ----------
function runScript(file, extra = {}) {
  return new Promise((resolve) => {
    let out = '';
    const ch = spawn(process.execPath, [file], { env: { ...env, ...extra }, cwd: DIR, stdio: ['ignore', 'pipe', 'pipe'] });
    const onData = (d) => { const s = d.toString(); out += s; if (out.length > 1e6) out = out.slice(-5e5); process.stdout.write(s); log(s.trimEnd()); };
    ch.stdout.on('data', onData); ch.stderr.on('data', onData);
    ch.on('close', (code) => resolve({ code, out }));
    ch.on('error', () => resolve({ code: -1, out }));
  });
}

// ---------- главный цикл ----------
say('Старт. Пауза — pause.cmd (или node run.mjs --pause), либо просто закрыть окно.');
// второй аккаунт: проверить, что он в служебных каналах (быстро, если уже всё сделано). Не вышло — не работаем:
// с него не создаются каналы, а молча уходить на твинк — значит снова отнимать скорость у семьи
if (workOn) {
  say('Второй аккаунт: проверяю привязку к каналам');
  const w = await runScript('work.mjs');
  if (w.code !== 0) { say('Второй аккаунт не привязан (см. выше). Исправьте или уберите строку TG_WORK из keys.txt — тогда всё пойдёт с твинка.'); bye(1); }
} else say('Второго аккаунта нет — качаю с твинка (тот же лимит Telegram, что у плеера семьи). Подключить — login2.cmd');
let fails = 0;
for (let pass = 1; ; pass++) {
  say('Проход ' + pass + ': архивы');
  const r = await runScript('archives.mjs');
  const left = /к заливке (\d+) архивов/.exec(r.out);
  const paused = fs.existsSync(PAUSE);
  if (r.code === 0 && left && !paused) {
    fails = 0;
    say('Обновляю каталог плеера (новое появится в «Vinyl» после этого)');
    const ix = await runScript('index.mjs');
    if (ix.code !== 0) say('каталог обновить не вышло — попробую после следующего прохода');
  } else fails++;
  if (paused) { try { fs.rmSync(PAUSE, { force: true }); } catch (e) {} say('Пауза. Можно выключать компьютер. Продолжить — снова start.cmd (залитое за этот проход появится в плеере после следующего прохода).'); bye(0); }
  if (r.code === 0 && left && left[1] === '0') { say('ГОТОВО: все архивы залиты.'); bye(0); }
  if (fails) {
    if (fails >= 10) { say('10 сбоев подряд — останавливаюсь. Посмотрите последний лог в папке logs.'); bye(1); }
    const wait = Math.min(15, 2 * fails);
    say('сбой (код ' + r.code + '), повтор через ' + wait + ' мин');
    await new Promise((res) => setTimeout(res, wait * 60000));
  }
}
