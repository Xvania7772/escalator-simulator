import { table, integer, text } from 'sdk/db';

// Короткие семейные ссылки: t.me/<бот>?start=f<code> → бот отвечает кнопкой с полной ссылкой-приглашением.
// payload — длинный код из ⚙ → Семья (вход «Vinyl · ссылка»), owner — кто его прислал (аккаунт-твинк).
// У каждого owner одна запись: новая ссылка заменяет старую.
export const invites = table('invites', {
  code: text('code').primaryKey(),
  payload: text('payload').notNull(),
  owner: integer('owner').notNull(),
  created: integer('created').notNull(),
});
