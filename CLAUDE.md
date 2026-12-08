# Заметки для работы с репозиторием

- Плеер (Telegram Mini App): исходники в `player/src`. Сборка: `cd player && node build.mjs` → `docs/` (выкладывает Cloudflare Workers из этой ветки, адрес vinyl-player.vinylmusic.workers.dev; GitHub Pages больше не используется). Тестовый режим — `docs/index.html?mock=1`.
- Индексатор всего канала: `vinyl-player/indexer`, запускается в GitHub Actions (`.github/workflows/indexer.yml`). Секрет — `TG_INDEXER`.
- **Память телефона: перед любыми изменениями кеша, хранилищ или каталога прочитать `player/CACHE.md` и соблюдать его.** Ничего не хранить без предела.
- Никаких ключей, api_id/api_hash, сессий и паролей в репозитории и в чате. Каталог канала не кладётся в публичный репозиторий.
