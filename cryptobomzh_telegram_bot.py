"""
Телеграм-бот для запуска Mini App «КриптоБомж: Путь на Туземун».

Архитектура и логика:
- Читает BOT_TOKEN и WEB_APP_URL из переменных окружения (с безопасными значениями по умолчанию).
- Поднимает лёгкий фоновый HTTP keep-alive сервер на порту PORT (для бесплатных Web-хостингов типа Render).
- Настраивает системное меню команд и кнопку Mini App слева от поля ввода (MenuButtonWebApp).
- Обрабатывает /start, /play, /rules, /help, инлайн-кнопки и нижнюю Reply-клавиатуру с защитой от ошибок сети.
"""

import os
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
import telebot
from telebot import types

# Токен бота из @BotFather (задаётся в Environment Variables на хостинге)
BOT_TOKEN = os.getenv("BOT_TOKEN", "ВСТАВЬ_СЮДА_ТОКЕН_ОТ_BOTFATHER")

# Прямая https:// ссылка на задеплоенный сайт с игрой (например, https://твой-сайт.netlify.app)
WEB_APP_URL = os.getenv("WEB_APP_URL", "https://твой-сайт.netlify.app")

# Порт для фонового keep-alive сервера
PORT = int(os.getenv("PORT", "8080"))

# Инициализация клиента Telegram Bot API
bot = telebot.TeleBot(BOT_TOKEN, parse_mode="HTML")


class HealthCheckHandler(BaseHTTPRequestHandler):
    """HTTP-обработчик для проверки статуса работы сервиса."""

    def do_GET(self):
        try:
            self.send_response(200)
            self.send_header("Content-type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"CryptoBomzh bot is online")
        except Exception as err:
            print(f"Ошибка при ответе на health-check: {err}")

    def log_message(self, format, *args):
        # Отключаем лишний шум в логах HTTP-сервера
        return


def start_keep_alive_server():
    """Запускает фоновый HTTP-сервер в отдельном daemon-потоке."""
    try:
        server = HTTPServer(("0.0.0.0", PORT), HealthCheckHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        print(f"Keep-alive сервер запущен на порту {PORT}")
    except Exception as err:
        print(f"Не удалось запустить keep-alive сервер: {err}")


def setup_bot_menu():
    """Настраивает список команд бота и кнопку запуска Mini App в интерфейсе Telegram."""
    try:
        commands = [
            types.BotCommand("start", "🏠 Главное меню и вход в игру"),
            types.BotCommand("play", "🎮 Запустить КриптоБомж"),
            types.BotCommand("rules", "📖 Правила и механики"),
            types.BotCommand("help", "🆘 Помощь по входу"),
        ]
        bot.set_my_commands(commands)

        if WEB_APP_URL.startswith("https://"):
            bot.set_chat_menu_button(
                menu_button=types.MenuButtonWebApp(
                    type="web_app",
                    text="🎮 Играть",
                    web_app=types.WebAppInfo(url=WEB_APP_URL),
                )
            )
    except Exception as err:
        print(f"Ошибка настройки меню бота: {err}")


def build_inline_menu() -> types.InlineKeyboardMarkup:
    """Создаёт инлайн-клавиатуру быстрого доступа."""
    markup = types.InlineKeyboardMarkup(row_width=2)
    play_btn = types.InlineKeyboardButton(
        text="🚀 Открыть КриптоБомж",
        web_app=types.WebAppInfo(url=WEB_APP_URL),
    )
    rules_btn = types.InlineKeyboardButton(text="📖 Правила", callback_data="cb_rules")
    online_btn = types.InlineKeyboardButton(text="🌐 Онлайн-режим", callback_data="cb_online")
    help_btn = types.InlineKeyboardButton(text="🆘 Помощь", callback_data="cb_help")

    markup.add(play_btn)
    markup.add(rules_btn, online_btn)
    markup.add(help_btn)
    return markup


def build_reply_menu() -> types.ReplyKeyboardMarkup:
    """Создаёт постоянную нижнюю клавиатуру с кнопкой входа в Mini App."""
    kb = types.ReplyKeyboardMarkup(resize_keyboard=True)
    play_btn = types.KeyboardButton(
        text="🎮 Войти в игру",
        web_app=types.WebAppInfo(url=WEB_APP_URL),
    )
    kb.row(play_btn)
    kb.row(types.KeyboardButton("📖 Правила"), types.KeyboardButton("🌐 Онлайн-режим"))
    kb.row(types.KeyboardButton("🔄 Обновить меню"))
    return kb


def get_rules_message() -> str:
    """Возвращает краткие правила игры."""
    return (
        "📖 <b>Правила игры КриптоБомж:</b>\n\n"
        "• <b>20 монет на бирже:</b> спот и фьючерсы (<code>x5–x100</code>) с Take-Profit и Stop-Loss.\n"
        "• <b>Фокус ⚡ и Стресс 🧠:</b> 1 раз в день доступен сон (10 сек отдыха, +40% ⚡ и -30% 🧠), плюс еда в магазине.\n"
        "• <b>Аренда и займы:</b> каждые 7 дней списывается аренда; долг у Ашота не держи дольше 3 дней.\n"
        "• <b>Подработка и казино:</b> при нулевом банке выручит курьер/грузчик, а в казино высокие риски."
    )


def get_online_message() -> str:
    """Возвращает описание онлайн-функций."""
    return (
        "🌐 <b>Что работает в онлайне:</b>\n\n"
        "• <b>Единый мировой курс:</b> цены монет, новости и таймер дня синхронизированы у всех игроков.\n"
        "• <b>Онлайн P2P:</b> лоты игроков с гарант-эскроу и защитой от перелива.\n"
        "• <b>Общий и личный чат:</b> общайся с трейдерами в общем зале или пиши в личку.\n"
        "• <b>Топ трейдеров:</b> рейтинг по текущему капиталу и выжитым дням."
    )


def send_start_menu(chat_id: int, first_name: str = "Трейдер"):
    """Отправляет приветствие и меню с кнопкой запуска Mini App."""
    try:
        welcome_text = (
            f"Привет, <b>{first_name}</b>! 👋\n\n"
            "Добро пожаловать в <b>КриптоБомж: Путь на Туземун</b> 📉🚀\n\n"
            "• Стартовый капитал: <b>$500</b>\n"
            "• Единый живой рынок, P2P, чаты и рейтинг игроков\n\n"
            "👇 <b>Нажми кнопку ниже, чтобы запустить игру:</b>"
        )
        bot.send_message(chat_id, welcome_text, reply_markup=build_reply_menu())
        bot.send_message(chat_id, "⚡ <b>Быстрые действия:</b>", reply_markup=build_inline_menu())
    except Exception as err:
        print(f"Ошибка отправки стартового меню пользователю {chat_id}: {err}")


@bot.message_handler(commands=["start"])
def on_start(message):
    """Обработчик команды /start."""
    first_name = (
        message.from_user.first_name
        if message.from_user and message.from_user.first_name
        else "Трейдер"
    )
    send_start_menu(message.chat.id, first_name)


@bot.message_handler(commands=["play"])
def on_play(message):
    """Обработчик команды /play."""
    try:
        markup = types.InlineKeyboardMarkup()
        markup.add(
            types.InlineKeyboardButton(
                text="🎮 Запустить игру",
                web_app=types.WebAppInfo(url=WEB_APP_URL),
            )
        )
        bot.send_message(
            message.chat.id,
            "🚀 Открывай <b>КриптоБомж</b> по кнопке ниже:",
            reply_markup=markup,
        )
    except Exception as err:
        print(f"Ошибка в /play: {err}")


@bot.message_handler(commands=["rules"])
def on_rules(message):
    """Обработчик команды /rules."""
    try:
        bot.send_message(message.chat.id, get_rules_message(), reply_markup=build_inline_menu())
    except Exception as err:
        print(f"Ошибка в /rules: {err}")


@bot.message_handler(commands=["help"])
def on_help(message):
    """Обработчик команды /help."""
    try:
        help_text = (
            "🆘 <b>Помощь:</b>\n\n"
            "• Для входа используй кнопку <b>«🎮 Войти в игру»</b> внизу или <b>«🎮 Играть»</b> слева от строки ввода.\n"
            "• Если после обновления игры старый экран всё ещё виден — полностью закрой окно Mini App и открой снова."
        )
        bot.send_message(message.chat.id, help_text, reply_markup=build_inline_menu())
    except Exception as err:
        print(f"Ошибка в /help: {err}")


@bot.callback_query_handler(func=lambda call: call.data.startswith("cb_"))
def on_callback_menu(call):
    """Обработчик нажатий на инлайн-кнопки меню."""
    try:
        bot.answer_callback_query(call.id)
        if call.data == "cb_rules":
            bot.send_message(call.message.chat.id, get_rules_message(), reply_markup=build_inline_menu())
        elif call.data == "cb_online":
            bot.send_message(call.message.chat.id, get_online_message(), reply_markup=build_inline_menu())
        elif call.data == "cb_help":
            on_help(call.message)
    except Exception as err:
        print(f"Ошибка обработки callback {call.data}: {err}")


@bot.message_handler(func=lambda m: True)
def on_text(message):
    """Обработчик текстовых кнопок нижней клавиатуры и произвольных сообщений."""
    try:
        txt = (message.text or "").strip()
        if txt == "📖 Правила":
            bot.send_message(message.chat.id, get_rules_message(), reply_markup=build_inline_menu())
        elif txt == "🌐 Онлайн-режим":
            bot.send_message(message.chat.id, get_online_message(), reply_markup=build_inline_menu())
        else:
            first_name = (
                message.from_user.first_name
                if message.from_user and message.from_user.first_name
                else "Трейдер"
            )
            send_start_menu(message.chat.id, first_name)
    except Exception as err:
        print(f"Ошибка обработки текстового сообщения: {err}")


def main():
    """Главная точка входа: запускает keep-alive сервер, меню и polling бота."""
    if not BOT_TOKEN or BOT_TOKEN == "ВСТАВЬ_СЮДА_ТОКЕН_ОТ_BOTFATHER":
        print("ВНИМАНИЕ: Не задан BOT_TOKEN! Укажите его в Environment Variables.")
    if not WEB_APP_URL.startswith("https://"):
        print("ВНИМАНИЕ: WEB_APP_URL должен начинаться с https://.")

    start_keep_alive_server()
    setup_bot_menu()
    print("Бот cryptobomzh_bot.py запущен и готов к работе.")

    while True:
        try:
            bot.infinity_polling(skip_pending=True, timeout=20, long_polling_timeout=20)
        except Exception as err:
            print(f"Временная ошибка polling ({err}). Повтор через 5 секунд...")
            time.sleep(5)


if __name__ == "__main__":
    main()