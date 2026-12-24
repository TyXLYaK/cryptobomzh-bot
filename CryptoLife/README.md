# CryptoHobo

Симулятор уличного криптотрейдера с выживанием, рынком (спот, лимитные ордера, фьючерсы, опционы, P2P-эскроу, грид-бот, стейкинг и листинг токенов), кланами, сезонными лигами и мультиплеерными мини-играми.

> Виртуальный игровой симулятор: все котировки, активы и сделки являются вымышленными и не связаны с реальными криптовалютами или финансовыми операциями.

---

## Стек и архитектура

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite 8 (SPA + PWA)
- **Mobile (Android / RuStore / Google Play):** Capacitor 9 (`com.cryptobomzh.game`), интеграция Yandex Mobile Ads (rewarded) и глубоких ссылок возврата оплаты (`pay-return.html`)
- **Backend (`server/`):** Bun + Node-совместимый HTTP/WebSocket-сервер (`server/index.ts` и `server/routes/*`), PostgreSQL (EU + RU Dual-VPS), анти-чит верификация снапшотов (`src/core/antiCheat.ts`)
- **Авторизация и биллинг:** Telegram Mini App (`initData`), Email + OTP, Google OAuth, Telegram Stars и Robokassa (СБП / карты МИР) с опциональными чеками 54-ФЗ

---

## Быстрый старт

### Требования
- Node.js 20+ (или 24+)
- [Bun](https://bun.sh/) 1.x (для сервера и тестов)
- PostgreSQL 15+ (опционально — клиент умеет работать и в автономном локальном режиме без `DATABASE_URL`)

### 1. Установка зависимостей и настройка окружения
```bash
bun install
cp .env.example .env
```

Основные переменные окружения (полный перечень см. в `.env.example`):
- Клиент (`VITE_*`): `VITE_RU_SERVER_URL`, `VITE_EU_SERVER_URL`, `VITE_STORE_CHANNEL` (`web` | `rustore` | `google_play`), `VITE_TELEGRAM_BOT_USERNAME`, `VITE_APP_VERSION`
- Сервер (только backend, **без** префикса `VITE_`): `DATABASE_URL`, `SESSION_SECRET`, `MARKET_SECRET`, `TELEGRAM_BOT_TOKEN`, `GOOGLE_CLIENT_ID`, `ROBOKASSA_MERCHANT_LOGIN`, `ROBOKASSA_PASSWORD_1`, `ROBOKASSA_PASSWORD_2`

### 2. Запуск в режиме разработки
```bash
# Клиент (Vite dev server на порту 3000)
npm run dev

# Бэкенд-сервер (по умолчанию порт 8787)
npm run server
```

### 3. Проверка типов, тесты и продакшн-сборка
```bash
# Строгая проверка TypeScript (клиент + сервер)
npm run lint

# Серверные тесты, SQL-миграции (PGlite), баланс и анти-чит
npm test

# Продакшн-сборка
npm run build
```

---

## Структура проекта

```text
src/
  App.tsx                  # Корневой каркас приложения
  components/              # UI-экраны, панели рынка/города/кланов, модалки и мини-игры
  core/                    # Игровые правила, команды, сохранения, анти-чит, движки мини-игр
  data/                    # Конфиги прогрессии, рынка, сюжета, туров и локализации (RU/EN)
  hooks/                   # Синхронизация с сервером, игровой цикл, биллинг, роутинг
  utils/                   # Игровой движок, API-клиент, WebSocket, звук, PWA/APK-мост
server/
  index.ts                 # HTTP/WS-сервер, кроны, маркет-сид, алерты
  routes/                  # Модульные роуты (auth, billing, clans, social, p2p, minigames, admin)
  migrations/              # SQL-миграции PostgreSQL с RLS и индексами
  *.test.ts                # Набор unit, балансовых, миграционных и анти-чит тестов
public/
  privacy.html             # Политика конфиденциальности
  offer.html               # Публичная оферта (Robokassa / цифровые услуги)
  delete-account.html      # Страница удаления аккаунта и данных
  pay-return.html          # Диплинк-возврат после оплаты в Android APK
```

---

## Сборка Android APK / AAB и деплой

- **Android (RuStore APK + Google Play AAB):** автоматизирована в `.github/workflows/build-android-apk.yml` (разные каналы `VITE_STORE_CHANNEL=rustore` и `VITE_STORE_CHANNEL=google_play`, подпись release keystore, Yandex Mobile Ads).
- **Dual-VPS (EU + Moscow):** деплой настроен через `.github/workflows/deploy-eu-vps.yml` и `.github/workflows/deploy-moscow-vps.yml`.
- **Платёжная и стор-инфраструктура:** подробная инструкция находится в [MONETIZATION_SETUP_GUIDE.md](./MONETIZATION_SETUP_GUIDE.md).
