// handlers/message.js — ответ бота в личке: на /start и на любое сообщение — кнопка, открывающая плеер.
// Плеер живёт на Cloudflare (vinyl-player.vinylmusic.workers.dev); бот сам ничего не хранит.

import { api } from 'sdk';

const APP = 'https://vinyl-player.vinylmusic.workers.dev/';
const openBtn = { reply_markup: { inline_keyboard: [[{ text: '▶️ Открыть плеер', web_app: { url: APP } }]] } };

export default async function (message) {
  if (!message.chat || message.chat.type !== 'private') return; // в группе молчим
  const text = (message.text || '').trim();

  // Ссылка «поделиться» из плеера: t.me/<бот>?start=t_<трек> | al_<альбом> | a_<трек артиста>.
  // Отвечаем кнопкой, которая открывает плеер сразу на этом (плеер читает ?share=).
  const sh = /^\/start\s+((?:t|al|a)_[A-Za-z0-9_-]{1,62})$/.exec(text);
  if (sh) {
    const what = sh[1].startsWith('al_') ? 'альбом' : sh[1].startsWith('a_') ? 'артиста' : 'трек';
    await api.sendMessage({
      chat_id: message.chat.id,
      text: '🎧 Вам прислали ' + what + '. Нажмите кнопку — откроется прямо в плеере.',
      reply_markup: { inline_keyboard: [[{ text: '▶️ Открыть ' + what, web_app: { url: APP + '?share=' + sh[1] } }]] },
    });
    return;
  }

  if (/^\/start\b/.test(text)) {
    // кнопка «Плеер» рядом с полем ввода — чтобы не искать это сообщение
    try {
      await api.setChatMenuButton({ chat_id: message.chat.id, menu_button: { type: 'web_app', text: 'Плеер', web_app: { url: APP } } });
    } catch (e) {}
    const name = (message.from && message.from.first_name) || '';
    await api.sendMessage({
      chat_id: message.chat.id,
      text: `Привет${name ? ', ' + name : ''}! 🎧\n\nЭто музыкальный плеер: FLAC из «Моей музыки» и @clubfanlossless, поиск, перемешка, миксы, офлайн.\n\nОткрыть — кнопкой ниже или «Плеер» слева от поля ввода. Если ты из семьи — открой ссылку-приглашение, которую тебе прислали.`,
      ...openBtn,
    });
    return;
  }

  await api.sendMessage({ chat_id: message.chat.id, text: 'Музыка — в плеере 👇', ...openBtn });
}
