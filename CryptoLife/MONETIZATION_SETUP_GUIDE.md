# КриптоБомж — Полная пошаговая инструкция по запуску монетизации, рекламы, промокодов и публикациям

Эта инструкция покрывает **все шаги с нуля**: обновление серверов (EU Supabase + RU VPS), настройку официального Telegram-канала и промокодов, подключение рекламы (Adsgram для Telegram + Яндекс/AppLovin для Android), рублёвые оплаты через ЮKassa (для RuStore и сайта), а также публикацию в **Google Play** (`.aab`) и **RuStore** (`.apk`) **без риска блокировки**.

---

## 0. Как устроена архитектура (в 1 абзаце)

| Площадка | Сборка | Оплаты | Реклама | Промокоды | Рейтинг |
|---|---|---|---|---|---|
| **Google Play** | `CryptoHobo-GooglePlay.aab` (`VITE_STORE_CHANNEL=google_play`) | **Нет внешних оплат** (100% легально для РФ-аккаунта разработчика). Покупки в магазине — только за накопленные ⭐ звёзды. | До **5/день** (+5 ⭐ и +10 ⚡, кулдаун 60 сек) | Да + кнопка ТГ-канала (новости и промокоды) | Общий |
| **RuStore / Прямой APK** | `CryptoHobo.apk` (`VITE_STORE_CHANNEL=rustore`) | Тратить ⭐ **или** оплата в ₽ через **ЮKassa (СБП / МИР / карты РФ)** | До **5/день** (+5 ⭐ и +10 ⚡, кулдаун 60 сек) | Да + кнопка ТГ-канала | Общий |
| **Сайт (`cryptohobo.ru`)** | Vercel (хостинг сайта) (`VITE_STORE_CHANNEL=web`) | Тратить ⭐ **или** ЮKassa (СБП / МИР) | До **5/день** | Да + кнопка ТГ-канала | Общий |
| **Telegram Mini App** | Тот же сайт внутри TG | Тратить ⭐ **или** **Telegram Stars (XTR)** | **Adsgram** (до **5/день**) | Да + кнопка ТГ-канала | Общий |

- **Честный баланс рейтинга:** реклама даёт только `⭐` (внутриигровые звёзды на аватарки/рамки/бусты) и `+10 ⚡` фокуса, максимум **5 раз в сутки** (проверяется строго на сервере). Прямых долларов и очков рейтинга за рекламу нет — накрутить лидерборд невозможно.
- **Кроссплатформенный аккаунт:** игрок, который вошёл в один и тот же аккаунт (Email / Google / Telegram) на Google Play и в Telegram/сайте, видит все свои покупки, аватарки, рамки и баланс ⭐ на всех устройствах.

---

## Шаг 1. Обновление базы данных и серверов

### 1.1. База данных PostgreSQL (EU и RU VPS)
1. Примени SQL-миграцию на обоих VPS (или через `psql` / автоматический старт сервера).
2. SQL-файл миграции находится в `server/migrations/202612100022_stars_promos_and_ads.sql`:

```sql
alter table public.players
  add column if not exists stars_balance integer not null default 0 check (stars_balance >= 0),
  add column if not exists daily_ads_date text not null default '',
  add column if not exists daily_ads_count integer not null default 0 check (daily_ads_count >= 0),
  add column if not exists last_ad_reward_at timestamptz;

create table if not exists public.promo_codes (
  code text primary key,
  reward_stars integer not null default 0 check (reward_stars >= 0 and reward_stars <= 5000),
  reward_cash double precision not null default 0 check (reward_cash >= 0 and reward_cash <= 100000),
  max_uses integer not null default 100 check (max_uses >= 1 and max_uses <= 1000000),
  used_count integer not null default 0 check (used_count >= 0),
  active boolean not null default true,
  note text not null default '',
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists promo_codes_active_idx
  on public.promo_codes (active, created_at desc);

create table if not exists public.promo_redemptions (
  code text not null references public.promo_codes(code) on delete cascade,
  user_id bigint not null references public.players(user_id) on delete cascade,
  reward_stars integer not null default 0,
  reward_cash double precision not null default 0,
  redeemed_at timestamptz not null default now(),
  primary key (code, user_id)
);

create index if not exists promo_redemptions_user_idx
  on public.promo_redemptions (user_id, redeemed_at desc);

alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
revoke all on public.promo_codes from anon, authenticated;
revoke all on public.promo_redemptions from anon, authenticated;
grant select, insert, update, delete on public.promo_codes to service_role;
grant select, insert, update, delete on public.promo_redemptions to service_role;
```

3. Обнови Edge Function `game-api`:
   - Зайди в **Supabase → Edge Functions → `game-api`** и обнови код из файла `supabase/functions/game-api/index.ts` (либо через CLI: `supabase functions deploy game-api --no-verify-jwt`).

### 1.2. RU-сервер (Московский VPS)
1. Залей свежий архив/коммит из GitHub на VPS.
2. Перезапусти сервис (`pm2 restart ...` или `systemctl restart ...`).
3. Таблицы `promo_codes`, `promo_redemptions` и колонки `stars_balance`, `daily_ads_*` создадутся **автоматически** при старте сервера (`server/db.ts → initSchema()`).

---

## Шаг 2. Telegram-канал и промокоды (100% легально для Google Play)

Зачем это нужно: в Google Play нельзя писать «Купи в Telegram», но **абсолютно легально** давать ссылку на официальное сообщество с новостями и промокодами. Игроки из Европы и РФ сами перейдут в канал, где увидят анонсы, конкурсы и ссылку на Telegram Mini App.

1. Создай публичный Telegram-канал, например `@cryptobomzh_news` (ссылка `https://t.me/cryptobomzh_news`).
2. Добавь переменную **`VITE_TELEGRAM_CHANNEL_URL`** = `https://t.me/cryptobomzh_news`:
   - В **Vercel (хостинг сайта)** → Settings → Environment variables (Production + Preview).
   - В **GitHub Repository** → Settings → Secrets and variables → Actions → Variables.
3. **Как создавать промокоды (прямо в игре):**
   - Открой игру под своим админ-аккаунтом (`ADMIN_USER_IDS`).
   - Зайди в **Админ-панель → вкладка «Промо»**.
   - Введи код (например, `START2026` или `WEEKEND50`), количество ⭐ звёзд (например, `25`), макс. активаций (например, `500`), срок действия в днях (например, `7`) и нажми **«Создать / Обновить промокод»**.
   - Нажми **«Коп.»** и опубликуй пост в Telegram-канале.
   - **Важно:** если у тебя два отдельных сервера (RU VPS и EU Supabase) с разными БД, создай один и тот же промокод на обоих серверах (переключив регион в настройках), чтобы его могли активировать и RU-, и EU-игроки!

---

## Шаг 3. Реклама в Telegram Mini App — Adsgram

**Adsgram** — главная рекламная сеть для Telegram Mini Apps (выплаты в TON / USDT, высокий eCPM, работает с аудиторией РФ и мира).

1. Зарегистрируйся на сайте **[partner.adsgram.ai](https://partner.adsgram.ai/)** (вход через Telegram).
2. Нажми **Add Platform / Добавить площадку**:
   - Выбери тип: **Telegram Mini App**.
   - Укажи имя бота (`@твой_бот`) и домен приложения (`https://cryptohobo.ru`).
3. Создай рекламный блок (**Add Ad Block**):
   - Формат: **Rewarded Video (Видео с вознаграждением)** — обязательно именно Rewarded!
   - После создания скопируй **Block ID** (обычно число вида `1234` или `int-1234`).
4. Дождись модерации площадки (обычно 1–24 часа).
5. Вставь полученный ID в переменную окружения **`VITE_ADSGRAM_BLOCK_ID`**:
   - В **Vercel (хостинг сайта)** → Environment variables → `VITE_ADSGRAM_BLOCK_ID=<твой_block_id>` → сделай Redeploy.
   - В **GitHub Actions** → Variables → `VITE_ADSGRAM_BLOCK_ID=<твой_block_id>`.
6. **Как это работает в коде (уже встроено!):**
   - В `src/utils/ads.ts` функция `runRewardedAd()` сама динамически подгружает SDK `https://sad.adsgram.ai/js/sad.min.js`, вызывает `window.Adsgram.init({ blockId }).show()` и после полного просмотра (`result.done === true`) вызывает `POST /api/ads/reward` на сервере, который начисляет `+5 ⭐` и `+10 ⚡` (не более **5 раз в день**).
   - Пока `VITE_ADSGRAM_BLOCK_ID` не задан, работает встроенная 5-секундная карточка-заглушка — удобно для тестирования лимитов до прохождения модерации.

---

## Шаг 4. Реклама в Android (Google Play + RuStore)

В Android WebView (Capacitor) рекламные SDK подключаются нативно через Java/Kotlin плагин. Лучшие варианты для разработчика из РФ:
- **Для RuStore и РФ-трафика:** **Яндекс Рекламная сеть (Yandex Mobile Ads)** — выплаты в рублях на карту/ИП/самозанятого, стабильный высокий eCPM по РФ/СНГ.
- **Для Европы/США в Google Play:** **Yandex Mobile Ads Mediation** (подключает внутри себя международные сети вроде Mintegral, Unity Ads, IronSource, Bigo, Chartboost с выплатой через Яндекс или напрямую в USDT/банк) **либо** **AppLovin MAX / Unity LevelPlay**.

### Как зарегистрировать и получить ключи (на примере Yandex Mobile Ads)
1. Зарегистрируйся в **[partner.yandex.ru](https://partner.yandex.ru/)** (Рекламная сеть Яндекса — РСЯ) как физлицо/самозанятый/ИП.
2. Перейди в **Реклама в приложениях → Добавить приложение**.
   - Добавь `com.cryptobomzh.game` (можно сначала добавить как «приложение ещё не опубликовано», а после публикации в Google Play/RuStore привязать ссылки на оба стора).
3. Создай рекламный блок:
   - Тип: **Реклама с вознаграждением (Rewarded)**.
   - Скопируй **Ad Unit ID** (формат `R-M-XXXXXX-1`).
4. Для монетизации Европы подключи **Медиацию Яндекса** в том же кабинете (вкладка «Медиация» → добавь адаптеры Unity Ads / Mintegral / Bigo Ads).

### Как уже настроено в проекте (`R-M-20643736-1`)
Нативный **Yandex Mobile Ads SDK (`com.yandex.android:mobileads:7.18.7`)** уже встроен в `.github/workflows/build-android-apk.yml` и подключён к мосту в `src/utils/ads.ts`:
- По умолчанию в обе Android-сборки (`CryptoHobo.apk` и `CryptoHobo-GooglePlay.aab`) вшит твой блок **`R-M-20643736-1`** (при желании его можно переопределить в GitHub Actions переменной `YANDEX_REWARDED_AD_UNIT_ID`).
- `MainActivity.java` автоматически инициализирует SDK при запуске игры, заранее предзагружает ролик и связывает его с игрой через `@JavascriptInterface` (`CryptoBomzhAndroidAds.requestRewardedAd`).
- Награда `+5 ⭐` и `+10 ⚡` начисляется на сервере только после реального события `onRewarded()` и закрытия ролика (лимит 5/день, защита от накрутки).
- **Важно для Google Play Console:** в разделе **Контент приложения → Рекламный идентификатор (Advertising ID)** выбери **«Да»** и отметь галочку **«Реклама или маркетинг»** — это требуется для Yandex Mobile Ads SDK.

---

## Шаг 5. Рублёвые оплаты в RuStore и на сайте — ЮKassa (СБП / МИР)

ЮKassa нужна **только** для RuStore APK и веб-версии (`cryptohobo.ru`). В сборке для Google Play (`CryptoHobo-GooglePlay.aab`) ЮKassa полностью отключена на уровне кода (`VITE_STORE_CHANNEL=google_play`).

### Пошаговая настройка ЮKassa
1. Зарегистрируйся в **[yookassa.ru](https://yookassa.ru/)**:
   - Работает для **Самозанятых**, **ИП** и **ООО** (для самозанятого подключение бесплатное, комиссия ~3.5%, СБП ~0.7%).
   - При регистрации укажи свой сайт `https://cryptohobo.ru` (на сайте должны быть видны контакты поддержки и описание цифровых товаров — аватарок/бустов).
2. После активации магазина зайди в **Личный кабинет ЮKassa**:
   - Скопируй **Shop ID** (вкладка «Настройки» → «Магазин», число из 6–7 цифр).
   - Перейди в **Интеграция → Ключи API** → нажми **«Выпустить секретный ключ»** и сохрани его (начинается на `live_...` для боевого или `test_...` для тестового магазина).
3. Настрой **HTTP-уведомления (Вебхук)**:
   - В личном кабинете ЮKassa перейди в **Интеграция → HTTP-уведомления**.
   - Укажи URL для уведомлений:
     ```
     https://ru.cryptohobo.ru/api/yookassa/webhook
     ```
   - Поставь галочку на событие **`payment.succeeded`**.
   - Сохрани.
4. Добавь 2 переменные в файл `.env` на **московском RU-сервере**:
   ```env
   YOOKASSA_SHOP_ID=123456
   YOOKASSA_SECRET_KEY=live_xxxxxxxxxxxxxxxxxxxxxxxx
   ```
5. Перезапусти RU-сервер (`pm2 restart ...`).
6. **Как это заработает автоматически:**
   - RU-сервер увидит ключи и начнёт возвращать `rubPaymentsEnabled: true` в `/api/stars/wallet`.
   - У игроков в **RuStore APK** и на **сайте** (если у них не хватает ⭐ на балансе) на кнопках в Премиум-магазине автоматически появятся цены в рублях (например, `99 ₽`, `199 ₽`).
   - При нажатии откроется официальная страница оплаты ЮKassa (СБП QR / МИР / SberPay / T-Pay).
   - После оплаты ЮKassa пришлёт вебхук на `/api/yookassa/webhook`, сервер **перепроверит** платёж напрямую в API ЮKassa по `paymentId`, сверит сумму в рублях и мгновенно начислит купленный предмет на аккаунт игрока!

---

## Шаг 6. Сборка и публикация в Google Play и RuStore

### 6.1. Какие переменные проверить в GitHub (Settings → Secrets and variables → Actions)
- **Variables (или Secrets):**
  - `VITE_RU_SERVER_URL` = `https://ru.cryptohobo.ru`
  - `VITE_SUPABASE_URL` = твой URL Supabase
  - `VITE_SUPABASE_ANON_KEY` = твой Anon Key Supabase
  - `VITE_TELEGRAM_BOT_USERNAME` = юзернейм бота (без `@`)
  - `VITE_TELEGRAM_CHANNEL_URL` = `https://t.me/твой_канал`
  - `VITE_ADSGRAM_BLOCK_ID` = ID блока Adsgram (когда пройдёшь модерацию)
  - `VITE_WEB_APP_URL` = `https://cryptohobo.ru`
- **Secrets (уже настроены у тебя):**
  - `ANDROID_KEYSTORE_BASE64`
  - `ANDROID_KEYSTORE_PASS`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASS`

### 6.2. Получение обоих файлов одной кнопкой
После `git push` в ветку `main` (или ручного запуска в GitHub → Actions → **Build Android APK** → **Run workflow**) GitHub Actions автоматически соберёт и прикрепит к релизу **два подписанных файла**:
1. **`CryptoHobo.apk`** — сборка для **RuStore** и прямой загрузки с сайта (`VITE_STORE_CHANNEL=rustore`).
2. **`CryptoHobo-GooglePlay.aab`** — полностью «чистая» сборка для **Google Play Console** (`VITE_STORE_CHANNEL=google_play`).

### 6.3. Загрузка в Google Play Console (анкета без рисков)
1. Зайди в **Google Play Console → Создать приложение**.
2. В разделе **Контент приложения (App Content)** укажи честно:
   - **Цена:** Бесплатное приложение (Free).
   - **Реклама (Ads):** **Да, приложение содержит рекламу** (важно указать «Да», если показываешь рекламу!).
   - **Покупки в приложении (In-app purchases):** **Нет** (в сборке `CryptoHobo-GooglePlay.aab` нет биллинга и нет внешних платёжных кнопок).
   - **Удаление аккаунта / Политика конфиденциальности:** укажи ссылку на политику конфиденциальности на твоём домене `https://cryptohobo.ru`.
3. В разделе **Иконка приложения** загрузи файл `public/icon-512.png` (512×512 PNG).
4. В разделе **Тестирование / Рабочая версия → Создать новый выпуск** загрузи **`CryptoHobo-GooglePlay.aab`**.
5. При первом запуске для личных аккаунтов Google Play потребует **закрытое тестирование** (12 тестировщиков в течение 14 дней) — это стандартное правило Google Play для новых аккаунтов.

### 6.4. Загрузка в RuStore Console
1. Зайди в **[console.rustore.ru](https://console.rustore.ru/)** (вход через VK ID / Госуслуги).
2. Создай приложение с тем же `applicationId` (`com.cryptobomzh.game`).
3. Загрузи **`CryptoHobo.apk`** (подписанный тем же ключом).
4. В RuStore разрешены внешние платежи через ЮKassa/СБП — модерация обычно занимает 1–3 дня.

---

## Шаг 7. Финальный чек-лист проверки перед запуском

- [ ] Выполнена SQL-миграция `0022` в Supabase SQL Editor.
- [ ] Обновлён `game-api` в Supabase Edge Functions.
- [ ] Обновлён и перезапущен RU-сервер в Москве.
- [ ] Проверена кнопка **«Реклама за звёзды»**: начисляет `+5 ⭐` и `+10 ⚡`, счётчик растёт `1/5 → 5/5`, срабатывает кулдаун 60 сек, на 6-й раз сервер возвращает лимит.
- [ ] Создан тестовый промокод в **Админ-панель → Промо** и проверена его активация в Магазине (второй раз тот же аккаунт активировать не может).
- [ ] Проверена покупка аватарки/рамки за накопленные ⭐ звёзды.
- [ ] В сборке `CryptoHobo-GooglePlay.aab` при нехватке ⭐ НЕ показываются рубли, СБП или ссылки на оплату — только `Нужно X ⭐`.
- [ ] В сборке `CryptoHobo.apk` (после добавления ключей ЮKassa на RU-сервер) при нехватке ⭐ показывается кнопка оплаты в `₽` и успешно начисляется предмет после тестового платежа.
