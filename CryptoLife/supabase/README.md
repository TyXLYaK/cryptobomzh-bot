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

---

## Шаг 6. Международная оплата через Paddle (Web и Android APK)

Игроки в Telegram платят через Telegram Stars (`⭐`), а игроки с Web/Android APK — картой (Visa / Mastercard), Apple Pay или Google Pay в долларах (USD) через **Paddle Billing**:

1. Зарегистрируйся на [paddle.com](https://www.paddle.com) (для теста сначала можно включить **Sandbox** на [sandbox-vendors.paddle.com](https://sandbox-vendors.paddle.com)).
2. В разделе **Developer Tools → Authentication** создай:
   - **API Key** (`PADDLE_API_KEY`, для сервера — **не** добавляй префикс `VITE_`).
   - **Client-side token** (`VITE_PADDLE_CLIENT_TOKEN`, используется на фронтенде для Overlay Checkout).
3. В разделе **Developer Tools → Notifications** создай Webhook endpoint:
   - **URL:** `https://<project-ref>.supabase.co/functions/v1/game-api?action=paddle/webhook`
   - **Событие:** отметь `transaction.completed`.
   - Скопируй **Webhook Secret Key** (`PADDLE_WEBHOOK_SECRET`).
4. (По желанию) Создай в Paddle продукты/цены (`pri_...`) для каждого SKU из каталога и передай JSON-карту `{"sku_av_star_golden_bull":"pri_..."}` в `PADDLE_PRICE_MAP_JSON`. Если карта не задана, сервер передаст в Paddle inline USD-цену из каталога.
5. Задай секреты Supabase:
   ```sh
   supabase secrets set PADDLE_API_KEY="<pdl_...>"
   supabase secrets set PADDLE_WEBHOOK_SECRET="<pdl_ntfset_...>"
   supabase secrets set PADDLE_ENV="sandbox" # или "production"
   supabase secrets set PADDLE_CHECKOUT_URL="https://<твой-домен-игры>"
   ```

---

## Шаг 7. Автосборка Android APK (Capacitor + GitHub Actions)

В репозитории уже настроен Capacitor (`capacitor.config.ts`) и workflow `.github/workflows/build-android-apk.yml`.
Android APK подключается к **тому же самому** Supabase-серверу, что и Telegram Mini App (общий лидерборд, кланы, P2P и чат):

1. В настройках GitHub-репозитория (`Settings → Secrets and variables → Actions`) добавь:
   - `VITE_SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `<anon_public_key>`
   - `VITE_PADDLE_CLIENT_TOKEN` = `<paddle_client_token>` (опционально для Web/Overlay)
   - `VITE_PADDLE_ENV` = `sandbox` или `production`
   - `VITE_WEB_APP_URL` = `https://<твой-домен-игры>` (чтобы работали редиректы оплаты и проверка обновлений `version.json`)
   - *(опционально для release-подписи)* `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`
2. При каждом `git push` в `main` (или ручном запуске **Actions → Build Android APK → Run workflow**) GitHub автоматически:
   - соберёт `dist/`,
   - сгенерирует Android-проект через Capacitor и соберёт `CryptoBomzh.apk`,
   - опубликует файл в **GitHub Releases (Latest)** — игрокам внутри APK будет приходить уведомление о выходе новой версии.
