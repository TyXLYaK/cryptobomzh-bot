# CryptoHobo — Актуальная инструкция по монетизации, рекламе, промокодам и публикациям

Эта инструкция описывает актуальную архитектуру проекта на **двух VPS (RU Москва + EU Амстердам)**: оплаты через **Robokassa (СБП / МИР / карты РФ)** и **Telegram Stars (XTR)**, нативную рекламу **Yandex Mobile Ads** в Android, промокоды и сборку для **Google Play (`.aab`)** и **RuStore (`.apk`)**.

---

## 0. Как устроена архитектура

| Площадка | Сборка / Канал | Оплаты | Реклама | Промокоды |
|---|---|---|---|---|
| **Google Play** | `CryptoHobo-GooglePlay.aab` (`VITE_STORE_CHANNEL=google_play`) | **Нет внешних оплат** — покупки только за внутриигровые ⭐ звёзды | **Yandex Mobile Ads** (до 5/день: `+5 ⭐` и `+10 ⚡`) | Да + ссылка на ТГ-канал |
| **RuStore / Прямой APK** | `CryptoHobo.apk` (`VITE_STORE_CHANNEL=rustore`) | ⭐ звёзды **или** рубли через **Robokassa (СБП / МИР)** | **Yandex Mobile Ads** (до 5/день: `+5 ⭐` и `+10 ⚡`) | Да + ссылка на ТГ-канал |
| **Веб (`cryptohobo.ru`)** | Dual-VPS (`VITE_STORE_CHANNEL=web`) | ⭐ звёзды **или** рубли через **Robokassa (СБП / МИР)** | Нет (только нативные Android-сборки) | Да + ссылка на ТГ-канал |
| **Telegram Mini App** | Тот же сайт внутри Telegram | ⭐ звёзды **или** **Telegram Stars (XTR)** | Отключена в Telegram | Да + ссылка на ТГ-канал |

- **Честный баланс рейтинга:** реклама даёт только `⭐` (косметика, аватарки, рамки, бусты) и `+10 ⚡` фокуса, максимум **5 раз в сутки** с проверкой на сервере (`AD_SSV_SECRET` / лимит по UTC-дате).
- **Единый аккаунт:** при входе по Email / Google / Telegram баланс `⭐`, купленные предметы и прогресс доступны на всех платформах выбранного региона.

---

## Шаг 1. База данных и серверы (EU + RU VPS)

1. При старте сервера (`server/index.ts` → `server/db.ts`) все таблицы (`players`, `saves`, `star_purchases`, `robokassa_orders`, `promo_codes`, `promo_redemptions`, `ad_reward_receipts` и др.) создаются и обновляются **автоматически**.
2. Деплой обоих серверов автоматизирован через GitHub Actions:
   - `.github/workflows/deploy-moscow-vps.yml` → `ru.cryptohobo.ru`
   - `.github/workflows/deploy-eu-vps.yml` → `eu.cryptohobo.ru`
3. Важно: переменная `MARKET_SECRET` в `/opt/cryptohobo/.env` должна быть **одинаковой** на RU и EU VPS, чтобы котировки монет совпадали бит-в-бит.

---

## Шаг 2. Telegram-канал и промокоды

1. Укажи ссылку на официальный Telegram-канал в переменной **`VITE_TELEGRAM_CHANNEL_URL`** (в GitHub Actions → Variables).
2. Создавать промокоды можно прямо в игре под админ-аккаунтом (`ADMIN_USER_IDS`):
   - **Админ-панель → вкладка «Промо»** → задай код, награду в `⭐`, лимит активаций и срок действия.
   - Если используешь оба региона (RU и EU VPS), создай промокод на обоих серверах.

---

## Шаг 3. Реклама в Android — Yandex Mobile Ads

Нативный **Yandex Mobile Ads SDK** встроен в `.github/workflows/build-android-apk.yml` и подключён через мост в `src/utils/ads.ts`:
- По умолчанию используется блок **`R-M-20643736-1`** (переопределяется переменной `YANDEX_REWARDED_AD_UNIT_ID` в GitHub Actions).
- `MainActivity.java` предзагружает ролик и связывает его с игрой через `CryptoBomzhAndroidAds.requestRewardedAd`.
- Награда `+5 ⭐` и `+10 ⚡` начисляется на сервере только после события `onRewarded()` и закрытия ролика (не более 5 раз в сутки).
- В **Google Play Console → Контент приложения → Рекламный идентификатор** должно быть отмечено **«Да» → «Реклама или маркетинг»**.

---

## Шаг 4. Рублёвые оплаты (RuStore APK и веб) — Robokassa

В сборке для Google Play (`VITE_STORE_CHANNEL=google_play`) любые внешние оплаты полностью отключены на уровне кода.

1. В личном кабинете **Robokassa** настрой магазин:
   - **Result URL (POST/GET):** `https://ru.cryptohobo.ru/api/robokassa/result`
   - **Success URL:** `https://cryptohobo.ru/pay-return.html?status=success`
   - **Fail URL:** `https://cryptohobo.ru/pay-return.html?status=fail`
   - **Алгоритм расчёта хеша:** `SHA256`
2. Добавь переменные в `/opt/cryptohobo/.env` на сервере (см. `.env.example`):
   ```env
   ROBOKASSA_MERCHANT_LOGIN=your_shop_login
   ROBOKASSA_PASSWORD_1=your_password_1
   ROBOKASSA_PASSWORD_2=your_password_2
   ROBOKASSA_TEST_MODE=0
   ROBOKASSA_RECEIPT_ENABLED=0
   ROBOKASSA_TAX=none
   ROBOKASSA_SNO=
   ```
   - Если выдаёшь чеки сам через «Мой налог» (НПД), оставь `ROBOKASSA_RECEIPT_ENABLED=0`.
   - Если подключены Робочеки / облачная касса — поставь `ROBOKASSA_RECEIPT_ENABLED=1` и заполни `ROBOKASSA_TAX` / `ROBOKASSA_SNO`.
3. После оплаты Robokassa присылает подписанный запрос на `/api/robokassa/result`, сервер проверяет SHA-256 подпись, сверяет сумму и атомарно начисляет `⭐` или предмет на аккаунт (с поддержкой ручной допроверки через кнопку «Проверить оплату»).

---

## Шаг 5. Сборка Android APK и AAB в GitHub Actions

В GitHub → **Settings → Secrets and variables → Actions** должны быть заданы:
- **Variables:** `VITE_RU_SERVER_URL`, `VITE_EU_SERVER_URL`, `VITE_TELEGRAM_BOT_USERNAME`, `VITE_TELEGRAM_CHANNEL_URL`, `VITE_WEB_APP_URL`, `YANDEX_REWARDED_AD_UNIT_ID`.
- **Secrets:** `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASS`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASS`.

Воркфлоу `.github/workflows/build-android-apk.yml` собирает два подписанных файла:
1. **`CryptoHobo.apk`** — для **RuStore** и сайта (`VITE_STORE_CHANNEL=rustore`).
2. **`CryptoHobo-GooglePlay.aab`** — для **Google Play Console** (`VITE_STORE_CHANNEL=google_play`).
