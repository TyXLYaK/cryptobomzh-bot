import os
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
import telebot
from telebot import types

# Токен бота из @BotFather (задаётся через переменные окружения хостинга или вписывается строкой)
BOT_TOKEN = os.getenv("BOT_TOKEN", "ВСТАВЬ_СЮДА_ТОКЕН_ОТ_BOTFATHER")

# Прямая ссылка на твоё Mini App (например, https://твой-сайт.netlify.app)
WEB_APP_URL = os.getenv("WEB_APP_URL", "https://твой-сайт.netlify.app")

# Порт для фонового keep-alive сервера (нужен некоторым бесплатным хостингам)
PORT = int(os.getenv("PORT", "8080"))

bot = telebot.TeleBot(BOT_TOKEN, parse_mode="HTML")


class HealthCheckHandler(BaseHTTPRequestHandler):
    """Простейший HTTP-обработчик для проверки живости бота."""

    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(b"CryptoBomzh bot is running")

    def log_message(self, format, *args):
        return


def start_keep_alive_server():
    """Запускает фоновый HTTP-сервер на отдельном потоке."""
    try:
        server = HTTPServer(("0.0.0.0", PORT), HealthCheckHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        print(f"Keep-alive сервер запущен на порту {PORT}")
    except Exception as e:
        print(f"Не удалось запустить keep-alive сервер: {e}")


def setup_bot_menu():
    """Настраивает системное меню команд и кнопку запуска Mini App слева от поля ввода."""
    try:
        commands = [
            types.BotCommand("start", "🏠 Главное меню и вход в игру"),
            types.BotCommand("play", "🎮 Открыть КриптоБомж Онлайн"),
            types.BotCommand("rules", "📖 Как играть и правила"),
            types.BotCommand("help", "🆘 Помощь и поддержка"),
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
    except Exception as e:
        print(f"Не удалось настроить меню бота: {e}")


def build_inline_main_menu() -> types.InlineKeyboardMarkup:
    """Главное инлайн-меню под приветственным сообщением."""
    markup = types.InlineKeyboardMarkup(row_width=2)
    play_btn = types.InlineKeyboardButton(
        text="🚀 Запустить КриптоБомж",
        web_app=types.WebAppInfo(url=WEB_APP_URL),
    )
    rules_btn = types.InlineKeyboardButton(text="📖 Правила игры", callback_data="menu_rules")
    online_btn = types.InlineKeyboardButton(text="🌐 Что в онлайне", callback_data="menu_online")
    help_btn = types.InlineKeyboardButton(text="🆘 Помощь", callback_data="menu_help")

    markup.add(play_btn)
    markup.add(rules_btn, online_btn)
    markup.add(help_btn)
    return markup


def build_reply_keyboard() -> types.ReplyKeyboardMarkup:
    """Постоянная удобная клавиатура внизу экрана."""
    kb = types.ReplyKeyboardMarkup(resize_keyboard=True)
    play_btn = types.KeyboardButton(
        text="🎮 Войти в игру",
        web_app=types.WebAppInfo(url=WEB_APP_URL),
    )
    kb.row(play_btn)
    kb.row(types.KeyboardButton("📖 Правила"), types.KeyboardButton("🌐 Онлайн-фишки"))
    kb.row(types.KeyboardButton("🔄 Перезапустить меню"))
    return kb


def send_main_menu(chat_id: int, user_name: str = "Трейдер"):
    """Отправляет главное меню с обоими вариантами кнопок входа."""
    text = (
        f"Привет, <b>{user_name}</b>! 👋\n\n"
        "Добро пожаловать в <b>КриптоБомж: Путь на Туземун</b> 📉🚀\n\n"
        "• Стартовый банк: <b>$500</b>\n"
        "• Каждые <b>7 дней</b> нужно платить за аренду\n"
        "• Торгуй 20 монетами, общайся в чате и выходи в топ игроков!\n\n"
        "👇 <b>Нажми зелёную/синюю кнопку ниже, чтобы сразу зайти в игру:</b>"
    )
    bot.send_message(
        chat_id,
        text,
        reply_markup=build_reply_keyboard(),
    )
    bot.send_message(
        chat_id,
        "⚡ <b>Быстрый вход и разделы:</b>",
        reply_markup=build_inline_main_menu(),
    )


def get_rules_text() -> str:
    return (
        "📖 <b>Как играть в КриптоБомж:</b>\n\n"
        "1️⃣ <b>Биржа (20 монет):</b> торгуй на споте или открывай фьючерсы с плечом <code>x5–x100</code>, ставь Take-Profit и Stop-Loss.\n"
        "2️⃣ <b>Фокус ⚡ и Стресс 🧠:</b> следи за состоянием. Нажимай <b>«💤 Сон (10с)»</b> раз в день, покупай еду в магазине.\n"
        "3️⃣ <b>Аренда и МФО:</b> каждые 7 дней списывается аренда. Не загоняй долг у Ашота выше 3 дней.\n"
        "4️⃣ <b>Подработка и Казино:</b> если кончились деньги — выручит курьерка/грузчик, а в казино можно рискнуть ради крупного куша."
    )


def get_online_text() -> str:
    return (
        "🌐 <b>Онлайн-возможности:</b>\n\n"
        "• <b>Единый мировой курс:</b> цены всех 20 монет и новости одинаковы для всех игроков в реальном времени.\n"
        "• <b>Онлайн P2P:</b> выставляй лоты другим игрокам через гарант-эскроу.\n"
        "• <b>Общий и личный чат:</b> обсуждай рынок в общем зале или пиши трейдерам в личку прямо внутри игры.\n"
        "• <b>Топ трейдеров:</b> соревнуйся по капиталу и выжитым дням."
    )


@bot.message_handler(commands=["start"])
def handle_start(message):
    user_name = (
        message.from_user.first_name
        if message.from_user and message.from_user.first_name
        else "Трейдер"
    )
    send_main_menu(message.chat.id, user_name)


@bot.message_handler(commands=["play"])
def handle_play(message):
    markup = types.InlineKeyboardMarkup()
    markup.add(
        types.InlineKeyboardButton(
            text="🎮 Открыть игру сейчас",
            web_app=types.WebAppInfo(url=WEB_APP_URL),
        )
    )
    bot.send_message(
        message.chat.id,
        "🚀 Жми на кнопку ниже, чтобы запустить <b>КриптоБомж Онлайн</b>:",
        reply_markup=markup,
    )


@bot.message_handler(commands=["rules"])
def handle_rules(message):
    bot.send_message(message.chat.id, get_rules_text(), reply_markup=build_inline_main_menu())


@bot.message_handler(commands=["help"])
def handle_help(message):
    text = (
        "🆘 <b>Помощь по входу:</b>\n\n"
        "• Нажми кнопку <b>«🎮 Войти в игру»</b> внизу клавиатуры или кнопку <b>«🎮 Играть»</b> слева от поля ввода.\n"
        "• Если после обновления игры интерфейс выглядит старым — полностью закрой окно мини-приложения и открой его заново.\n"
        "• Твой прогресс сохраняется автоматически!"
    )
    bot.send_message(message.chat.id, text, reply_markup=build_inline_main_menu())


@bot.callback_query_handler(func=lambda call: call.data.startswith("menu_"))
def handle_menu_callbacks(call):
    bot.answer_callback_query(call.id)
    if call.data == "menu_rules":
        bot.send_message(call.message.chat.id, get_rules_text(), reply_markup=build_inline_main_menu())
    elif call.data == "menu_online":
        bot.send_message(call.message.chat.id, get_online_text(), reply_markup=build_inline_main_menu())
    elif call.data == "menu_help":
        handle_help(call.message)


@bot.message_handler(func=lambda m: True)
def handle_text_buttons(message):
    txt = (message.text or "").strip()
    if txt == "📖 Правила":
        bot.send_message(message.chat.id, get_rules_text(), reply_markup=build_inline_main_menu())
    elif txt == "🌐 Онлайн-фишки":
        bot.send_message(message.chat.id, get_online_text(), reply_markup=build_inline_main_menu())
    else:
        user_name = (
            message.from_user.first_name
            if message.from_user and message.from_user.first_name
            else "Трейдер"
        )
        send_main_menu(message.chat.id, user_name)


def run_bot():
    """Запускает polling с защитой от временных сетевых сбоев."""
    if not BOT_TOKEN or BOT_TOKEN == "ВСТАВЬ_СЮДА_ТОКЕН_ОТ_BOTFATHER":
        print("ВНИМАНИЕ: Укажите реальный BOT_TOKEN перед запуском!")
    if not WEB_APP_URL.startswith("https://"):
        print("ВНИМАНИЕ: WEB_APP_URL должен начинаться с https:// для работы Telegram WebApp!")

    start_keep_alive_server()
    setup_bot_menu()
    print("Бот КриптоБомж запущен...")
    while True:
        try:
            bot.infinity_polling(skip_pending=True, timeout=20, long_polling_timeout=20)
        except Exception as e:
            print(f"Сбой polling, повтор через 5 сек: {e}")
            time.sleep(5)


if __name__ == "__main__":
    run_bot()