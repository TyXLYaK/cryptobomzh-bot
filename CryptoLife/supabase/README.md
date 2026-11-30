# Запуск «КриптоБомж» в Telegram + Supabase

В этой папке лежит готовый продакшн-бэкенд для Telegram Mini App:
- **SQL-миграции (`supabase/migrations/`)** — таблицы `players`, `saves`, `star_purchases`, `referrals`, `market_prices`, `game_commands`, `game_event_log` со строгим RLS (прямой доступ из браузера закрыт, пишет и читает только Edge Function через `service_role`).
- **Edge Function (`supabase/functions/game-api/`)** — проверка подписи `Telegram.WebApp.initData`, 30-дневные HMAC-сессии, облачные сейвы, лидерборд, серверные рефералы, создание инвойсов **Telegram Stars (XTR)** и вебхук бота (`/start` с кнопкой WebApp, `pre_checkout_query`, `successful_payment`).

---

## Шаг 1. Создай бота в `@BotFather`

1. Открой `@BotFather` → `/newbot`, задай имя и `username` (например, `cryptobomzh_bot`).
2. Сохрани выданный `TELEGRAM_BOT_TOKEN`.
3. Настрой кнопку меню / Mini App: `/setmenubutton` (или `/newapp`) и укажи HTTPS-домен, на котором будет хоститься фронтенд (например, `https://cryptobomzh.vercel.app`).

---

## Шаг 2. Создай проект в Supabase и накати SQL-миграции

1. Зайди на [supabase.com](https://supabase.com) → **New Project**.
2. В настройках проекта (`Settings → API`) скопируй:
   - `Project URL` (`https://<project-ref>.supabase.co`)
   - `anon public` ключ
   - `Reference ID` (`<project-ref>`)
3. Примени миграции одним из двух способов:
   - **Через Supabase CLI (рекомендуется):**
     ```sh
     supabase login
     supabase link --project-ref <project-ref>
     supabase db push
     ```
   - **Или вручную в Supabase Dashboard → SQL Editor:** последовательно выполни содержимое файлов:
     1. `supabase/migrations/202611290001_online_game_core.sql`
     2. `supabase/migrations/202611300002_telegram_stars_and_referrals.sql`

---

## Шаг 3. Задай секреты Edge Function и задеплой `game-api`

Сгенерируй два случайных секрета (например, через `openssl rand -hex 32`) для `SESSION_SECRET` и `TELEGRAM_WEBHOOK_SECRET`, затем выполни:

```sh
supabase secrets set TELEGRAM_BOT_TOKEN="<токен_от_BotFather>"
supabase secrets set TELEGRAM_WEBHOOK_SECRET="<случайный_секрет_вебхука>"
supabase secrets set SESSION_SECRET="<случайный_секрет_от_32_символов>"
supabase secrets set ALLOWED_ORIGINS="https://<твой-домен-мини-аппа>"
supabase secrets set MINI_APP_URL="https://<твой-домен-мини-аппа>"
```

Деплой функции (`--no-verify-jwt` обязателен, так как сессии проверяются нашей HMAC-подписью, а вебхук — заголовком Telegram):

```sh
supabase functions deploy game-api --no-verify-jwt
```

Проверка здоровья после деплоя:
```sh
curl "https://<project-ref>.supabase.co/functions/v1/game-api?action=health"
```
Ожидаемый ответ: `{"ok":true,"mode":"prod","paymentsEnabled":true}`.

---

## Шаг 4. Привяжи Telegram Webhook (для `/start` и оплаты Stars)

Выполни один запрос (подставь свой `TELEGRAM_BOT_TOKEN`, `<project-ref>` и `TELEGRAM_WEBHOOK_SECRET`):

```sh
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<project-ref>.supabase.co/functions/v1/game-api?action=telegram/webhook",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["message", "pre_checkout_query"]
  }'
```

После этого:
- Команда `/start` в боте будет отправлять кнопку **«🚀 Играть в КриптоБомж»** (и автоматически передавать реферальный код при `/start ref_CB-XXXXXX`).
- Все оплаты **Telegram Stars** будут проверяться сервером в `pre_checkout_query` и идемпотентно начисляться в `successful_payment`.

---

## Шаг 5. Сборка и деплой фронтенда (Vercel / Cloudflare Pages / Netlify)

Задай публичные переменные окружения для сборки Vite:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon_public_key>
VITE_TELEGRAM_BOT_USERNAME=<username_бота_без_собачки>
```

> **Важно:** никогда не добавляй `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `SESSION_SECRET` или `SUPABASE_SERVICE_ROLE_KEY` в переменные с префиксом `VITE_`. Они живут только в секретах Supabase Edge Function.

Собери (`npm run build`) и выложи `dist/` на хостинг с HTTPS, затем проверь, что этот же HTTPS-адрес указан в `ALLOWED_ORIGINS`, `MINI_APP_URL` и в `@BotFather`.
