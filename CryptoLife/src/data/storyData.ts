import type { GameState } from '../types/game';
import { CARS, CLOTHES, HOUSING } from './gameData';

export type StoryMood = 'sad' | 'determined' | 'happy' | 'proud' | 'wealthy';

export interface StoryChoice {
  id: string;
  labelRu: string;
  labelEn: string;
  replySpeakerRu: string;
  replySpeakerEn: string;
  replyAvatar: string;
  replyTextRu: string;
  replyTextEn: string;
}

export interface StorySlide {
  speakerRu: string;
  speakerEn: string;
  speakerAvatar: string;
  mood: StoryMood;
  locationRu?: string;
  locationEn?: string;
  sfxRu?: string;
  sfxEn?: string;
  textRu: string;
  textEn: string;
  choices?: StoryChoice[];
}

export interface StoryChapter {
  id: string;
  order: number;
  triggerKind: 'intro' | 'housing' | 'car' | 'clothing' | 'upgrade';
  triggerId: string;
  backdropHomeId: string;
  badgeRu: string;
  badgeEn: string;
  titleRu: string;
  titleEn: string;
  summaryRu: string;
  summaryEn: string;
  slides: StorySlide[];
}

/**
 * Coherent narrative chapters along the social ladder.
 * ZERO economy effects — pure visual & story progression so online rankings stay 100% fair.
 */
export const STORY_CHAPTERS: StoryChapter[] = [
  {
    id: 'story_intro',
    order: 1,
    triggerKind: 'intro',
    triggerId: 'home_box',
    backdropHomeId: 'home_box',
    badgeRu: 'Глава 1 · Начало пути',
    badgeEn: 'Chapter 1 · Day One',
    titleRu: 'Коробка, дождь и $100 в кармане',
    titleEn: 'Alley Box, Rain & $100 Left',
    summaryRu: 'Лёха остаётся один у теплотрассы со старым смартфоном и рыжим котом Сатоши.',
    summaryEn: 'Alex starts in a cold alley with an old cracked phone and a stray ginger cat named Satoshi.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '📦',
        mood: 'sad',
        locationRu: 'Подворотня · Теплотрасса №4',
        locationEn: 'Back Alley · Heat Pipe #4',
        sfxRu: '🌧️ Ш-ш-ш… ливень',
        sfxEn: '🌧️ Shhh… pouring rain',
        textRu: 'Ну здравствуй, элитная недвижимость из картона. Полгода назад был офис с капучино, а сегодня — мокрый асфальт и ровно $100 в кармане.',
        textEn: 'Well hello, luxury cardboard estate. Six months ago I had an office latte; tonight it is wet asphalt and $100 flat.',
      },
      {
        speakerRu: 'Кот Сатоши',
        speakerEn: 'Satoshi the Cat',
        speakerAvatar: '🐈',
        mood: 'sad',
        locationRu: 'Подворотня · У коробки',
        locationEn: 'Back Alley · By the Box',
        sfxRu: '🐾 МЯУ-У!',
        sfxEn: '🐾 MEOW!',
        textRu: 'Мяу! (С уличного: «Хватит драматизировать, двуногий. Ты на моём сухом угле сидишь! Лучше доставай телефон — вон из кофейни Wi‑Fi добивает!»)',
        textEn: 'Meow! (Street translation: "Quit moping, roommate — you are sitting on my dry corner! Grab your phone, that café Wi‑Fi reaches here!")',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '📱',
        mood: 'determined',
        locationRu: 'Экран смартфона · 1 палка Wi‑Fi',
        locationEn: 'Cracked Phone · 1 Bar Wi‑Fi',
        sfxRu: '📶 Дзынь! Сеть поймана',
        sfxEn: '📶 Ding! Signal locked',
        textRu: 'Поймал! Биржа грузится, свечи живые… Только с чего начать, чтобы не слить последние сто баксов за пять минут?',
        textEn: 'Got signal! Live candles are moving… Question is, what is our plan so we do not blow our last hundred bucks in five minutes?',
        choices: [
          {
            id: 'calm',
            labelRu: '🧊 Спокойно и по уму: заберу первый плюс на споте',
            labelEn: '🧊 Stay calm: grab a clean spot trade first',
            replySpeakerRu: 'Кот Сатоши',
            replySpeakerEn: 'Satoshi the Cat',
            replyAvatar: '🐈',
            replyTextRu: 'Вот это разговор! Холодная голова кормит рыбой лучше любого шального икса. Жми на график!',
            replyTextEn: 'Now we are talking! A cool head buys way more salmon than blind gambling. Hit the chart!',
          },
          {
            id: 'bold',
            labelRu: '🔥 Залетаем дерзко — району нужен новый крипто-король!',
            labelEn: '🔥 Go bold — this alley needs a new crypto king!',
            replySpeakerRu: 'Кот Сатоши',
            replySpeakerEn: 'Satoshi the Cat',
            replyAvatar: '😼',
            replyTextRu: 'Огонь в глазах одобряю, но давай сначала купим на 25% — мне ещё на сухой подвал копить!',
            replyTextEn: 'Love the fire, boss—just start with 25% so we still have lunch money!',
          },
        ],
      },
      {
        speakerRu: 'Бариста Катя',
        speakerEn: 'Katya (Barista)',
        speakerAvatar: '☕',
        mood: 'happy',
        locationRu: 'Чат кофейни · За стеной',
        locationEn: 'Café Chat · Next Door',
        sfxRu: '💬 Новое сообщение',
        sfxEn: '💬 New ping',
        textRu: 'Эй, сосед с теплотрассы! Вижу, ты снова на нашем Wi‑Fi. Если поднимешься — с тебя нормальный кофе. А пароль я пока не меняю 😉',
        textEn: 'Hey alley neighbor! Saw you hop on our Wi‑Fi again. If you make it big, you owe me a real espresso. Keeping the password open for now 😉',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '📈',
        mood: 'determined',
        locationRu: 'Вход на Биржу · Старт',
        locationEn: 'Exchange Terminal · Ready',
        sfxRu: '⚡ ПОГНАЛИ!',
        sfxEn: '⚡ LET US ROLL!',
        textRu: 'Договорились! Никаких отговорок — открываем Биржу, делаем первую сделку и шаг за шагом выбираемся из коробки до пентхауса!',
        textEn: 'Deal! No excuses — open the Exchange, nail our first trade, and climb all the way from cardboard to the penthouse!',
      },
    ],
  },
  {
    id: 'story_cloth_hoodie',
    order: 2,
    triggerKind: 'clothing',
    triggerId: 'cloth_hoodie',
    backdropHomeId: 'home_box',
    badgeRu: 'Стиль · Перемены',
    badgeEn: 'Style · First Upgrade',
    titleRu: 'Долой рваный пуховик',
    titleEn: 'Out of Alley Rags',
    summaryRu: 'Лёха меняет старую куртку на чистое крипто-худи — впервые не стыдно зайти в кофейню.',
    summaryEn: 'Alex swaps torn rags for a fresh crypto hoodie — warm enough to step into cafés again.',
    slides: [
      {
        speakerRu: 'Бариста Катя',
        speakerEn: 'Katya (Barista)',
        speakerAvatar: '☕',
        mood: 'happy',
        locationRu: 'У кофейни «Ростер»',
        locationEn: 'Outside Roaster Café',
        sfxRu: '✨ ОГО!',
        sfxEn: '✨ WHOA!',
        textRu: 'Ого, да тебя не узнать! В новом худи уже не похож на человека, который прячется за мусорным баком.',
        textEn: 'Look at you! In that fresh hoodie you actually look like a trader, not someone hiding behind the dumpster.',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '👕',
        mood: 'determined',
        locationRu: 'Витрина магазина',
        locationEn: 'Shop Window Reflection',
        sfxRu: '🧥 Вжик — молния',
        sfxEn: '🧥 Zip — clean fit',
        textRu: 'Маленький шаг, но спина сразу выпрямилась. Когда в зеркале видишь не бомжа, а бойца — даже свечи на графике читаются спокойнее.',
        textEn: 'Small step, big mindset shift. When you stop dressing defeated, the market charts look a lot clearer.',
      },
      {
        speakerRu: 'Кот Сатоши',
        speakerEn: 'Satoshi the Cat',
        speakerAvatar: '🐈',
        mood: 'happy',
        locationRu: 'В капюшоне Лёхи',
        locationEn: 'Inside Alex’s Hood',
        sfxRu: '💤 Мур-р-р…',
        sfxEn: '💤 Purrr…',
        textRu: 'Мур-р! И капюшон тёплый — я уже проверил. Пора копить на нормальный угол без сквозняков!',
        textEn: 'Purr! Nice warm hood too — I already claimed it. Now let us earn a dry room!',
      },
    ],
  },
  {
    id: 'story_car_moped',
    order: 3,
    triggerKind: 'car',
    triggerId: 'car_moped',
    backdropHomeId: 'home_box',
    badgeRu: 'Транспорт · Шаг 1',
    badgeEn: 'Wheels · Step 1',
    titleRu: 'Первый мотор: старый мопед',
    titleEn: 'First Engine: Rusty Moped',
    summaryRu: 'После недель пеших смен появляется двухколёсный конь — подработки ускоряются.',
    summaryEn: 'After weeks on foot, a rattling moped doubles delivery speed across the district.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🛵',
        mood: 'happy',
        textRu: 'Дымит как паровоз, зато завёлся с пол-оборота! Наконец-то не стираю кроссовки на каждой доставке.',
        textEn: 'Smokes like an old kettle, yet started on the first kick! No more wearing out my sneakers on deliveries.',
      },
      {
        speakerRu: 'Дядя Коля (механик)',
        speakerEn: 'Uncle Nick (Mechanic)',
        speakerAvatar: '🔧',
        mood: 'determined',
        textRu: 'Слушай сюда, биржевик: масло меняй вовремя и не гони в дождь. Свой транспорт — это уже свобода от автобусов!',
        textEn: 'Listen up, chart-kid: check the oil and respect the rain. Having your own wheels is real freedom.',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '⚡',
        mood: 'happy',
        textRu: 'Свежий ветер в лицо! Теперь успеваю закрывать смены быстрее и возвращаться к вечерним торгам со свежей головой.',
        textEn: 'Wind in my face! Faster shifts mean more time to catch evening setups with a fresh mind.',
      },
    ],
  },
  {
    id: 'story_home_basement',
    order: 4,
    triggerKind: 'housing',
    triggerId: 'home_basement',
    backdropHomeId: 'home_basement',
    badgeRu: 'Жильё · Уровень 2',
    badgeEn: 'Housing · Tier 2',
    titleRu: 'Прощай, улица! Сухой подвал',
    titleEn: 'Goodbye Rain: Dry Basement',
    summaryRu: 'Первый переезд с улицы: пусть сыровато, зато есть дверь на замке и своя розетка.',
    summaryEn: 'First move off the street: a humble basement with a locked door and a real power outlet.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🪜',
        mood: 'happy',
        locationRu: 'Сухой подвал · Дверь №2',
        locationEn: 'Dry Basement · Door #2',
        sfxRu: '🔑 Щёлк! Свой замок',
        sfxEn: '🔑 Click! Own lock',
        textRu: 'Четыре стены, старый матрас и настоящая розетка! Больше не нужно выпрашивать зарядку у охранника в ТЦ.',
        textEn: 'Four real walls, a dry mattress, and a working wall outlet! No more begging mall security to charge my phone.',
        choices: [
          {
            id: 'desk',
            labelRu: '🛋️ Обустроим тут первый торговый штаб!',
            labelEn: '🛋️ Turn this into our first trading HQ!',
            replySpeakerRu: 'Кот Сатоши',
            replySpeakerEn: 'Satoshi the Cat',
            replyAvatar: '🐈',
            replyTextRu: 'Поддерживаю! Ящик вместо стола, я на трубе — и мы уже солиднее половины инфоцыган!',
            replyTextEn: 'Approved! Crate for a desk, me on the warm pipe — already classier than half of Crypto Twitter!',
          },
          {
            id: 'sleep',
            labelRu: '😴 Сначала высплюсь по-человечески, потом в бой',
            labelEn: '😴 Catch one real night of sleep first',
            replySpeakerRu: 'Кот Сатоши',
            replySpeakerEn: 'Satoshi the Cat',
            replyAvatar: '😸',
            replyTextRu: 'Мудро! Отдохнувший трейдер не путает «Купить» и «Продать». Спокойной ночи, шеф!',
            replyTextEn: 'Smart call! Rested traders do not fat-finger Buy and Sell. Sweet dreams, boss!',
          },
        ],
      },
      {
        speakerRu: 'Кот Сатоши',
        speakerEn: 'Satoshi the Cat',
        speakerAvatar: '🐈',
        mood: 'happy',
        locationRu: 'Подвал · У тёплой трубы',
        locationEn: 'Basement · Warm Pipe',
        sfxRu: '🔥 Тепло!',
        sfxEn: '🔥 Cozy!',
        textRu: 'Никаких бродячих псов, зато тёплая труба прямо под боком. Официально объявляю это нашим первым «офисом»!',
        textEn: 'Zero stray dogs and a warm pipe right next to the mat. Officially declaring this our first headquarters!',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '📈',
        mood: 'determined',
        locationRu: 'План на следующую ступень',
        locationEn: 'Next Goal',
        sfxRu: '🎯 Цель поставлена',
        sfxEn: '🎯 Target locked',
        textRu: 'Коробка осталась в прошлом. Следующая цель — отдельная комната в общаге и нормальное окно с солнцем.',
        textEn: 'The cardboard box is history. Next stop: a real dorm room with an actual sunlit window.',
      },
    ],
  },
  {
    id: 'story_car_beater',
    order: 5,
    triggerKind: 'car',
    triggerId: 'car_beater',
    backdropHomeId: 'home_basement',
    badgeRu: 'Транспорт · Шаг 2',
    badgeEn: 'Wheels · Step 2',
    titleRu: 'Четыре колеса и печка: хэтчбек',
    titleEn: 'Four Wheels & a Heater',
    summaryRu: 'Свой старенький хэтчбек даёт крышу над головой даже в ливень.',
    summaryEn: 'A dented hatchback keeps the rain out and expands hustle range.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🚙',
        mood: 'happy',
        textRu: 'Правое крыло другого цвета и магнитола шипит, но у неё есть ПЕЧКА и багажник! Мопед можно смело продавать.',
        textEn: 'Mismatched fender and static radio, sure—but it has a real HEATER and trunk!',
      },
      {
        speakerRu: 'Сосед Макс',
        speakerEn: 'Max (Neighbor)',
        speakerAvatar: '😎',
        mood: 'happy',
        textRu: 'Брат, да ты на колёсах! Когда человек пересаживается с мопеда в свой хэтч — это уже заявка на серьёзную игру.',
        textEn: 'Bro, four wheels! Moving from a scooter to your own hatchback means you are actually climbing.',
      },
    ],
  },
  {
    id: 'story_home_dorm',
    order: 6,
    triggerKind: 'housing',
    triggerId: 'home_dorm',
    backdropHomeId: 'home_dorm',
    badgeRu: 'Жильё · Уровень 3',
    badgeEn: 'Housing · Tier 3',
    titleRu: 'Комната в общаге: свой ключ',
    titleEn: 'Dorm Room: Own Key',
    summaryRu: 'Переезд в студенческую общагу: появляется письменный стол и знакомый Макс.',
    summaryEn: 'Moving into a real dorm room: a wooden desk, bright window, and neighbor Max.',
    slides: [
      {
        speakerRu: 'Сосед Макс',
        speakerEn: 'Max (Neighbor)',
        speakerAvatar: '😎',
        mood: 'happy',
        textRu: 'Добро пожаловать на четвёртый этаж! Здесь иногда пахнет пельменями на весь коридор, зато интернет тянет шустро.',
        textEn: 'Welcome to floor 4! Hallway smells like midnight noodles, but the fiber internet barely drops.',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🛏️',
        mood: 'happy',
        textRu: 'Моё собственное окно! Впервые за месяцы проснулся от солнечного света, а не от шума мусоровоза.',
        textEn: 'My own sunlit window! First morning in months waking up to daylight instead of alley garbage trucks.',
      },
      {
        speakerRu: 'Кот Сатоши',
        speakerEn: 'Satoshi the Cat',
        speakerAvatar: '🐈',
        mood: 'proud',
        textRu: 'Подоконник одобрен. Теперь ставь лимитные ордера и не суетись по мелочам — мы уже выше половины района!',
        textEn: 'Windowsill approved. Keep placing smart limit orders — we have outgrown the streets for good!',
      },
    ],
  },
  {
    id: 'story_upg_terminal',
    order: 7,
    triggerKind: 'upgrade',
    triggerId: 'terminal_pro',
    backdropHomeId: 'home_dorm',
    badgeRu: 'Снаряжение · Апгрейд',
    badgeEn: 'Gear · Pro Setup',
    titleRu: 'Второй монитор и холодный расчёт',
    titleEn: 'Dual Monitors & Cold Precision',
    summaryRu: 'Покупка PRO-терминала превращает комнату в настоящий торговый пост.',
    summaryEn: 'Buying the Pro Terminal turns the desk into a genuine trading station.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🖥️',
        mood: 'proud',
        textRu: 'На одном экране — свечи и стакан, на втором — новости и лимитки. Больше не нужно щуриться в треснувший телефон!',
        textEn: 'Live candles on one monitor, news & limit book on the second. No more squinting at a cracked phone screen!',
      },
      {
        speakerRu: 'Бариста Катя',
        speakerEn: 'Katya (Barista)',
        speakerAvatar: '☕',
        mood: 'happy',
        textRu: 'Заходила занести термос, а тут уже целый штаб с биржи. Главное — не забывай выходить на воздух!',
        textEn: 'Stopped by with coffee and found a full Wall Street command center. Just remember to take breaks!',
      },
    ],
  },
  {
    id: 'story_car_sedan_old',
    order: 8,
    triggerKind: 'car',
    triggerId: 'car_sedan_old',
    backdropHomeId: 'home_dorm',
    badgeRu: 'Транспорт · Шаг 3',
    badgeEn: 'Wheels · Step 3',
    titleRu: 'Крепкий праворульный японец',
    titleEn: 'Bulletproof Import Sedan',
    summaryRu: 'Надёжная классика, которая не глохнет в пробках и экономит нервы.',
    summaryEn: 'A sturdy import sedan that handles highway runs without drama.',
    slides: [
      {
        speakerRu: 'Дядя Коля (механик)',
        speakerEn: 'Uncle Nick (Mechanic)',
        speakerAvatar: '🔧',
        mood: 'proud',
        textRu: 'Вот это я понимаю — движок миллионник! Такого японца перегреть сложнее, чем биткоин остановить.',
        textEn: 'Now THAT is a million-mile engine! Harder to stall than a bull run.',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🚘',
        mood: 'happy',
        textRu: 'Тишина в салоне и кондей работает! В дороге теперь не устаю, а наоборот — собираюсь с мыслями.',
        textEn: 'Quiet cabin and ice-cold AC! Commuting feels relaxing instead of exhausting.',
      },
    ],
  },
  {
    id: 'story_home_pod',
    order: 9,
    triggerKind: 'housing',
    triggerId: 'home_pod',
    backdropHomeId: 'home_pod',
    badgeRu: 'Жильё · Уровень 4',
    badgeEn: 'Housing · Tier 4',
    titleRu: 'Своя капсула-студия без соседей',
    titleEn: 'Micro Pod: Zero Roommates',
    summaryRu: 'Маленькая, но полностью своя квартира: идеальная чистота, тишина и контроль.',
    summaryEn: 'Compact yet completely private: pure silence, clean lines, and total focus.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🚪',
        mood: 'proud',
        textRu: 'Пусть всего пятнадцать квадратов, но каждый метр — мой! Никто не гремит посудой в три ночи и не спорит за розетку.',
        textEn: 'Only 160 square feet, yet every inch is mine! Zero noise at 3 AM and full control over my routine.',
      },
      {
        speakerRu: 'Кот Сатоши',
        speakerEn: 'Satoshi the Cat',
        speakerAvatar: '🐈',
        mood: 'happy',
        textRu: 'И автоматическая кормушка есть? Уважаю. Здесь спокойно рождаются миллионеры!',
        textEn: 'Wait—is that an automatic feeder? Now we are talking. Quiet focus builds fortunes!',
      },
    ],
  },
  {
    id: 'story_car_sedan',
    order: 10,
    triggerKind: 'car',
    triggerId: 'car_sedan',
    backdropHomeId: 'home_studio',
    badgeRu: 'Транспорт · Шаг 4',
    badgeEn: 'Wheels · Step 4',
    titleRu: 'Свежий седан бизнес-класса',
    titleEn: 'Crisp Daily Sedan',
    summaryRu: 'На деловых встречах в центре к Лёхе начинают относиться на равных.',
    summaryEn: 'Arriving downtown in a crisp modern sedan changes how brokers treat you.',
    slides: [
      {
        speakerRu: 'Брокер Виктор',
        speakerEn: 'Victor (Broker)',
        speakerAvatar: '💼',
        mood: 'proud',
        textRu: 'Приятно видеть человека, который вырос буквально с нуля. Подъезжай завтра в деловой квартал — обсудим крупные ордера.',
        textEn: 'Impressive climb from literally zero. Swing by the financial district tomorrow — let us talk real volume.',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🚗',
        mood: 'proud',
        textRu: 'Запах нового салона… Всего недавно я считал мелочь на проезд, а теперь сам паркуюсь у стеклянных башен.',
        textEn: 'That clean cabin scent… Not long ago I counted bus coins, and now I valet downtown.',
      },
    ],
  },
  {
    id: 'story_home_studio',
    order: 11,
    triggerKind: 'housing',
    triggerId: 'home_studio',
    backdropHomeId: 'home_studio',
    badgeRu: 'Жильё · Уровень 5',
    badgeEn: 'Housing · Tier 5',
    titleRu: 'Студия у метро: полная независимость',
    titleEn: 'Subway Studio: True Freedom',
    summaryRu: 'Просторная светлая студия, своя кухня и стабильный режим дня.',
    summaryEn: 'Bright open studio with real coffee gear and balanced daily discipline.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🏢',
        mood: 'proud',
        textRu: 'Своя кухня, быстрый канал и рабочее кресло, от которого не ноет спина. Это уже не выживание — это карьера!',
        textEn: 'Real kitchen, fiber link, and an ergonomic chair. This is no longer survival — this is a trading career!',
      },
      {
        speakerRu: 'Бариста Катя',
        speakerEn: 'Katya (Barista)',
        speakerAvatar: '☕',
        mood: 'happy',
        textRu: 'Я даже принесла правильную арабику для твоей новой кофеварки. Невероятный подъём, Лёх!',
        textEn: 'Brought proper single-origin beans for your espresso setup. Unreal glow-up, Alex!',
      },
    ],
  },
  {
    id: 'story_cloth_founder',
    order: 12,
    triggerKind: 'clothing',
    triggerId: 'cloth_founder',
    backdropHomeId: 'home_studio',
    badgeRu: 'Стиль · Имидж',
    badgeEn: 'Style · Founder Look',
    titleRu: 'Минимал-лук фаундера',
    titleEn: 'Founder Minimalist Style',
    summaryRu: 'Уверенный лаконичный стиль — без лишнего пафоса, но со вкусом.',
    summaryEn: 'Quiet luxury and razor-sharp discipline — you look like you run the desk.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '💻',
        mood: 'proud',
        textRu: 'Никаких кричащих логотипов — идеальный крой, часы на запястье и спокойный взгляд на графики.',
        textEn: 'No loud logos—just tailored simplicity, quiet confidence, and ice-cold risk management.',
      },
      {
        speakerRu: 'Сосед Макс',
        speakerEn: 'Max (Neighbor)',
        speakerAvatar: '😎',
        mood: 'proud',
        textRu: 'Зашёл к тебе с флешкой и растерялся: будто на презентацию крупного фонда попал! Респект, брат.',
        textEn: 'Walked in and thought I stepped into a hedge fund keynote. Respect, brother!',
      },
    ],
  },
  {
    id: 'story_car_crossover',
    order: 13,
    triggerKind: 'car',
    triggerId: 'car_crossover',
    backdropHomeId: 'home_loft',
    badgeRu: 'Транспорт · Шаг 5',
    badgeEn: 'Wheels · Step 5',
    titleRu: 'Мощный городской кроссовер',
    titleEn: 'Executive City Crossover',
    summaryRu: 'Высокая посадка, полный привод и ощущение уверенности в любую погоду.',
    summaryEn: 'Commanding view of the avenue, quiet cabin, and all-weather control.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🛻',
        mood: 'proud',
        textRu: 'Сидишь высоко, едешь мягко — и даже пробки в центре больше не бесят. Отличный шаг перед переездом в лофт!',
        textEn: 'High seating, silk suspension, zero rattles. Feels effortless gliding down the avenue!',
      },
      {
        speakerRu: 'Кот Сатоши',
        speakerEn: 'Satoshi the Cat',
        speakerAvatar: '🐈',
        mood: 'wealthy',
        textRu: 'С заднего кожаного сиденья весь город как на ладони. Не забудь прихватить креветки по пути домой!',
        textEn: 'From the heated leather rear seat the whole district looks tiny. Grab extra salmon on the way!',
      },
    ],
  },
  {
    id: 'story_home_loft',
    order: 14,
    triggerKind: 'housing',
    triggerId: 'home_loft',
    backdropHomeId: 'home_loft',
    badgeRu: 'Жильё · Уровень 6',
    badgeEn: 'Housing · Tier 6',
    titleRu: 'Панорамный лофт в центре сити',
    titleEn: 'Downtown Panorama Loft',
    summaryRu: 'Кирпич, панорамные окна в пол и вид на деловой квартал.',
    summaryEn: 'Floor-to-ceiling glass overlooking the skyline — the alley seems like another lifetime.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🏙️',
        mood: 'wealthy',
        textRu: 'Окна в пол и вечерний город прямо под ногами. Где-то там внизу осталась та самая теплотрасса… А сегодня я строю свой путь с высоты.',
        textEn: 'Glass skyline below, warm brick inside. Somewhere down there is that old rainy alley… Today the whole city glows for us.',
      },
      {
        speakerRu: 'Брокер Виктор',
        speakerEn: 'Victor (Broker)',
        speakerAvatar: '💼',
        mood: 'wealthy',
        textRu: 'Твоя дисциплина — редкость на этом рынке. Многие сорвались на первом же плече, а ты методично собрал капитал.',
        textEn: 'Your discipline is rare in crypto. Most blow up chasing hype — you built real equity step by step.',
      },
    ],
  },
  {
    id: 'story_car_coupe',
    order: 15,
    triggerKind: 'car',
    triggerId: 'car_coupe',
    backdropHomeId: 'home_loft',
    badgeRu: 'Транспорт · Шаг 6',
    badgeEn: 'Wheels · Step 6',
    titleRu: 'Заряженное спорт-купе',
    titleEn: 'Twin-Turbo Sport Coupe',
    summaryRu: 'Рёв мотора и взгляды прохожих — путь от подошвы до спорткара пройден.',
    summaryEn: 'Crisp exhaust note turning heads across the financial district.',
    slides: [
      {
        speakerRu: 'Дядя Коля (механик)',
        speakerEn: 'Uncle Nick (Mechanic)',
        speakerAvatar: '🔧',
        mood: 'wealthy',
        textRu: 'Вот это аппарат! Когда-то я тебе цепь на ржавом мопеде подтягивал, а сегодня любуюсь карбоновыми лепестками!',
        textEn: 'What a machine! Back then we tightened chains on your rusty moped — now look at that carbon trim!',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🏎️',
        mood: 'wealthy',
        textRu: 'Никогда не забываю, с чего начинал, дядя Коля. Прокатишься первым на пассажирском!',
        textEn: 'Never forgetting where we started, Uncle Nick. You get the first ride in the passenger seat!',
      },
    ],
  },
  {
    id: 'story_home_villa',
    order: 16,
    triggerKind: 'housing',
    triggerId: 'home_villa',
    backdropHomeId: 'home_villa',
    badgeRu: 'Жильё · Уровень 7',
    badgeEn: 'Housing · Tier 7',
    titleRu: 'Собственный таунхаус и тихий сад',
    titleEn: 'Private Townhouse & Terrace',
    summaryRu: 'Свой закрытый двор, зелень и абсолютное спокойствие для крупных решений.',
    summaryEn: 'Your own garden courtyard, fresh pine air, and serene focus before major trades.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🏡',
        mood: 'wealthy',
        textRu: 'Тишина своего двора после шума мегаполиса. Можно спокойно пить утренний кофе на террасе и разбирать рыночные циклы без паники.',
        textEn: 'Peaceful courtyard away from city sirens. Morning espresso on the patio, reviewing macro cycles in total calm.',
      },
      {
        speakerRu: 'Кот Сатоши',
        speakerEn: 'Satoshi the Cat',
        speakerAvatar: '🐈',
        mood: 'wealthy',
        textRu: 'Своя лужайка для прогулок! Осталась ровно одна ступень до неба — главный пентхаус на вершине сити!',
        textEn: 'My own sunny lawn! Only one final rung left to reach the top — the sky penthouse!',
      },
    ],
  },
  {
    id: 'story_car_hyper',
    order: 17,
    triggerKind: 'car',
    triggerId: 'car_hyper',
    backdropHomeId: 'home_villa',
    badgeRu: 'Транспорт · Вершина',
    badgeEn: 'Wheels · Pinnacle',
    titleRu: 'Флагман сити: Суперкар «Apex»',
    titleEn: 'City Flagship: Apex Supercar',
    summaryRu: 'Карбоновый суперкар, в который садится легенда района.',
    summaryEn: 'Carbon-fiber perfection parked outside — an unmistakable symbol of mastery.',
    slides: [
      {
        speakerRu: 'Инвестор Артём',
        speakerEn: 'Artem (Syndicate Lead)',
        speakerAvatar: '👑',
        mood: 'wealthy',
        textRu: 'Легендарный «Apex» у подъезда! В нашем клане о твоём подъёме с коробки ходят уже настоящие байки.',
        textEn: 'The Apex Supercar out front! The whole clan talks about how you climbed from an alley box to this.',
      },
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🏎️',
        mood: 'wealthy',
        textRu: 'Секрет оказался простым: не сдаваться на просадках, не лезть в долги и уважать каждый шаг наверх.',
        textEn: 'The secret was simple: survive drawdowns, respect risk, and honor every single step up.',
      },
    ],
  },
  {
    id: 'story_home_penthouse',
    order: 18,
    triggerKind: 'housing',
    triggerId: 'home_penthouse',
    backdropHomeId: 'home_penthouse',
    badgeRu: 'Финал арки · Вершина',
    badgeEn: 'Season Arc · The Summit',
    titleRu: 'Пентхаус над облаками',
    titleEn: 'Sky Penthouse Above It All',
    summaryRu: 'От мокрой коробки у теплотрассы до террасы на верхнем этаже — полный круг почёта!',
    summaryEn: 'From wet cardboard by a heat pipe to the top floor terrace — the full climb complete!',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🏛️',
        mood: 'wealthy',
        locationRu: 'Пентхаус · 48-й этаж',
        locationEn: 'Sky Penthouse · Floor 48',
        sfxRu: '🌃 Весь город у ног',
        sfxEn: '🌃 City skyline below',
        textRu: 'Терраса над облаками… Помню каждую ночь в той подворотне, первый мопед, общагу и последние $100. И каждый шаг был не зря!',
        textEn: 'A terrace above the clouds… I still remember every freezing alley night, that rusty moped, and my last $100.',
        choices: [
          {
            id: 'toast_friends',
            labelRu: '🥂 Позвать Катю, Макса и дядю Колю — без них не дошёл бы',
            labelEn: '🥂 Invite Katya, Max & Uncle Nick — could not do it alone',
            replySpeakerRu: 'Бариста Катя',
            replySpeakerEn: 'Katya (Barista)',
            replyAvatar: '☕',
            replyTextRu: 'Мы уже на лифте поднимаемся! И да, с тебя обещанный кофе — теперь самый лучший в городе!',
            replyTextEn: 'Already in the elevator! And yes, you still owe us the best espresso in the city!',
          },
          {
            id: 'top_rank',
            labelRu: '🏆 Это только разминка — забираем Топ-1 сезона!',
            labelEn: '🏆 Just getting warmed up — Season #1 is next!',
            replySpeakerRu: 'Кот Сатоши',
            replySpeakerEn: 'Satoshi the Cat',
            replyAvatar: '👑',
            replyTextRu: 'Вот это аппетит кита! Портфель зелёный, внизу суперкар — покажи всему серверу, кто здесь легенда!',
            replyTextEn: 'True whale appetite! Green portfolio, supercar downstairs — show the whole leaderboard who runs this!',
          },
        ],
      },
      {
        speakerRu: 'Бариста Катя, Макс и Виктор',
        speakerEn: 'Katya, Max & Victor',
        speakerAvatar: '🥂',
        mood: 'wealthy',
        locationRu: 'Терраса пентхауса',
        locationEn: 'Penthouse Terrace',
        sfxRu: '✨ Дзинь! Тост',
        sfxEn: '✨ Clink! Cheers',
        textRu: 'За тех, кто не опускает руки даже на самом дне! Ты доказал всему городу, что подняться с колен реально!',
        textEn: 'To everyone who refuses to quit at rock bottom! You proved to the whole city that climbing back is real!',
      },
      {
        speakerRu: 'Кот Сатоши',
        speakerEn: 'Satoshi the Cat',
        speakerAvatar: '👑',
        mood: 'wealthy',
        locationRu: 'Трон Сатоши у панорамного окна',
        locationEn: 'Satoshi’s Throne by the Glass',
        sfxRu: '👑 МУР-Р-Р!',
        sfxEn: '👑 ROYAL PURR!',
        textRu: 'Мяу, босс! Кровать мягкая, портфель зелёный, внизу суперкар. Теперь покоряй Топ сезона и турниры кланов!',
        textEn: 'Meow, boss! Soft cushions, green portfolio, supercar below. Now go dominate the Season Top & Clan Wars!',
      },
    ],
  },
  {
    id: 'story_cloth_tux',
    order: 19,
    triggerKind: 'clothing',
    triggerId: 'cloth_tux',
    backdropHomeId: 'home_penthouse',
    badgeRu: 'Дресс-код · Легенда',
    badgeEn: 'Dress Code · Legend',
    titleRu: 'Смокинг крипто-кита',
    titleEn: 'Whale Tuxedo Gala',
    summaryRu: 'Высший дресс-код: в таком костюме открываются любые двери и приёмы.',
    summaryEn: 'Black-tie mastery: every VIP lounge and private gala opens without hesitation.',
    slides: [
      {
        speakerRu: 'Лёха',
        speakerEn: 'Alex',
        speakerAvatar: '🎩',
        mood: 'wealthy',
        textRu: 'Смокинг сидит идеально. И самое приятное — помнить, что ценность даёт не ткань, а характер, который ты закалил по пути наверх.',
        textEn: 'Tailored to perfection. And the best part is knowing the real value came from the grit built along the climb.',
      },
    ],
  },
];

export function isStoryChapterUnlocked(state: GameState, ch: StoryChapter): boolean {
  if (ch.triggerKind === 'intro') return true;
  if (ch.triggerKind === 'housing') {
    const ownedIdx = HOUSING.findIndex((h) => h.id === state.housingId);
    const reqIdx = HOUSING.findIndex((h) => h.id === ch.triggerId);
    return ownedIdx >= reqIdx && reqIdx > 0;
  }
  if (ch.triggerKind === 'car') {
    const ownedIdx = CARS.findIndex((c) => c.id === state.carId);
    const reqIdx = CARS.findIndex((c) => c.id === ch.triggerId);
    return ownedIdx >= reqIdx && reqIdx > 0;
  }
  if (ch.triggerKind === 'clothing') {
    const ownedSet = new Set([...(state.ownedClothingIds || []), state.clothingId]);
    const reqIdx = CLOTHES.findIndex((c) => c.id === ch.triggerId);
    let maxIdx = 0;
    CLOTHES.forEach((c, idx) => {
      if (ownedSet.has(c.id)) maxIdx = Math.max(maxIdx, idx);
    });
    return maxIdx >= reqIdx && reqIdx > 0;
  }
  if (ch.triggerKind === 'upgrade') {
    return Boolean(state.upgrades?.[ch.triggerId]);
  }
  return false;
}

export function getUnlockedStoryChapters(state: GameState): StoryChapter[] {
  return STORY_CHAPTERS.filter((ch) => isStoryChapterUnlocked(state, ch)).sort(
    (a, b) => a.order - b.order
  );
}

export function getNextUnseenStoryChapter(state: GameState): StoryChapter | null {
  const seen = new Set(state.storySeenIds || []);
  const unlocked = getUnlockedStoryChapters(state);
  return unlocked.find((ch) => !seen.has(ch.id)) || null;
}
