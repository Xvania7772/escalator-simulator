// handlers/message.js — ответ бота в личке: на /start и на любое сообщение — кнопка, открывающая плеер.
// Плеер живёт на GitHub Pages. Бот хранит только короткие семейные ссылки (таблица invites).

import { api, db } from 'sdk';
import { eq } from 'sdk/db';
import { invites } from '../schema.js';

const APP = 'https://xvania7772.github.io/escalator-simulator/';
const BOT = 'vinyl_tg_bot';
const openBtn = { reply_markup: { inline_keyboard: [[{ text: '▶️ Открыть плеер', web_app: { url: APP } }]] } };

export default async function (message) {
  if (!message.chat || message.chat.type !== 'private') return; // в группе молчим
  const text = (message.text || '').trim();
  const chat_id = message.chat.id;
  const from = (message.from && message.from.id) || chat_id;

  // плеер владельца регистрирует короткую ссылку: /famset <code> <payload>
  let m = /^\/famset ([A-Za-z0-9]{8,16}) ([A-Za-z0-9_-]{300,700})$/.exec(text);
  if (m) {
    const [, code, payload] = m;
    await db.delete(invites).where(eq(invites.owner, from)).run();
    const taken = await db.select().from(invites).where(eq(invites.code, code)).get();
    if (taken) { await api.sendMessage({ chat_id, text: '✗ ' + code }); return; }
    await db.insert(invites).values({ code, payload, owner: from, created: Math.floor(Date.now() / 1000) }).run();
    await api.sendMessage({ chat_id, text: '✓ ' + code });
    return;
  }

  // родственник открыл короткую ссылку: /start f<code>
  m = /^\/start f([A-Za-z0-9]{8,16})$/.exec(text);
  if (m) {
    const row = await db.select().from(invites).where(eq(invites.code, m[1])).get();
    if (!row) {
      await api.sendMessage({ chat_id, text: 'Эта ссылка больше не работает. Попроси у того, кто прислал, новую (⚙ → Семья → Пригласить).' });
      return;
    }
    await api.sendMessage({
      chat_id,
      text: '🎧 Тебя пригласили в семейный плеер. Нажми кнопку — он откроется и сразу заработает.',
      reply_markup: { inline_keyboard: [[{ text: '▶️ Подключиться', url: 'https://t.me/' + BOT + '?startapp=' + row.payload }]] },
    });
    return;
  }

  if (/^\/start\b/.test(text)) {
    // кнопка «Плеер» рядом с полем ввода — чтобы не искать это сообщение
    try {
      await api.setChatMenuButton({ chat_id, menu_button: { type: 'web_app', text: 'Плеер', web_app: { url: APP } } });
    } catch (e) {}
    const name = (message.from && message.from.first_name) || '';
    await api.sendMessage({
      chat_id,
      text: `Привет${name ? ', ' + name : ''}! 🎧\n\nЭто музыкальный плеер: FLAC из «Моей музыки» и @clubfanlossless, поиск, перемешка, миксы, офлайн.\n\nОткрыть — кнопкой ниже или «Плеер» слева от поля ввода. Если ты из семьи — открой ссылку-приглашение, которую тебе прислали.`,
      ...openBtn,
    });
    return;
  }

  await api.sendMessage({ chat_id, text: 'Музыка — в плеере 👇', ...openBtn });
}
