import React from 'react';
import { ArrowRightLeft, Briefcase, GraduationCap, HelpCircle, LayoutGrid, Package, Trophy, X } from 'lucide-react';
import { I18N } from '../../data/gameData';
import { GLOSSARY } from '../../data/glossaryData';
import { SwipeSheet } from '../SwipeSheet';
import { EnergyIcon, MentalIcon } from '../HudIcons';

interface HelpModalProps {
  open: boolean;
  lang: 'ru' | 'en';
  onClose: () => void;
  onReplayTutorial?: () => void;
  onOpenTourHub?: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, lang, onClose, onReplayTutorial, onOpenTourHub }) => {
  if (!open) return null;
  const t = I18N[lang];
  const en = lang === 'en';

  const sections = en
    ? [
        {
          icon: <GraduationCap className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'How the game opens up (10 stages)',
          tone: 'text-emerald-300',
          body: 'Start with Spot trading, Shop & Side Jobs. As you trade and upgrade housing, you unlock Bank, Limit Orders, Clans, Staking, P2P, Options, Grid Bot, Listings & Futures.',
        },
        {
          icon: <Package className="w-3.5 h-3.5 text-amber-300" />,
          badgeBg: 'bg-amber-500/15 border-amber-400/35',
          title: 'Boost Vault (saved Energy, Calm & 24h tickets)',
          tone: 'text-amber-300',
          body: 'Extra Energy & Calm from quests go to the Vault instead of being lost (spend up to +100 / +80 per day). 24h tickets stay paused until you tap Activate.',
          chips: ['Tap Energy / 🧠 up top', 'More → Portfolio → Boosts'],
        },
        {
          icon: <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Exchange & Tools',
          tone: 'text-emerald-300',
          body: 'Spot — simple buy & sell. Limits — auto-trade at your price. Staking — earn coin interest. Grid Bot — auto-trades inside a price range (up to 12h offline). Plus Options, Listings, P2P & Futures.',
        },
        {
          icon: <Briefcase className="w-3.5 h-3.5 text-sky-300" />,
          badgeBg: 'bg-sky-500/15 border-sky-400/35',
          title: 'City: Shop, Bank & Jobs',
          tone: 'text-sky-300',
          body: 'Better housing, cars & items lower fees and unlock bigger limits. Side jobs give safe cash early on (assets ≤ $400). Bank debt grows +5%/day; at $1,800 you go bankrupt.',
        },
        {
          icon: <Trophy className="w-3.5 h-3.5 text-indigo-300" />,
          badgeBg: 'bg-indigo-500/15 border-indigo-400/35',
          title: 'Seasons, Clans & Whale Wave 🐋',
          tone: 'text-indigo-300',
          body: '21-day seasons reward top players & clans with permanent medals and frames. Every hour :50–:59 one coin gets +10% profit bonus, but jumps harder with fake spikes.',
        },
      ]
    : [
        {
          icon: <GraduationCap className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Как открывается игра (10 этапов)',
          tone: 'text-emerald-300',
          body: 'Начинаешь со Спота, Магазина и Подработок. По мере сделок и покупок откроются Банк, Лимитки, Кланы, Стейкинг, P2P, Опционы, Грид-бот, Листинг и Фьючерсы.',
        },
        {
          icon: <Package className="w-3.5 h-3.5 text-amber-300" />,
          badgeBg: 'bg-amber-500/15 border-amber-400/35',
          title: 'Склад бустов (запас ⚡, 🧠 и билеты 24ч)',
          tone: 'text-amber-300',
          body: 'Награды ⚡ и 🧠 не сгорают, а копятся на Складе (тратить можно до +100⚡ и +80🧠 в день). Суточные билеты ждут на паузе, пока сам не включишь.',
          chips: ['Тап по ⚡ / 🧠 сверху', 'Ещё → Портфель → Склад'],
        },
        {
          icon: <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Биржа и инструменты',
          tone: 'text-emerald-300',
          body: 'Спот — обычная покупка и продажа. Лимитки — авто-сделка по твоей цене. Стейкинг — вклад в монете под %. Грид-бот — сам торгует в коридоре до 12ч в офлайне. Плюс P2P, Опционы, Листинг и Фьючерсы.',
        },
        {
          icon: <Briefcase className="w-3.5 h-3.5 text-sky-300" />,
          badgeBg: 'bg-sky-500/15 border-sky-400/35',
          title: 'Город: Магазин, Банк и Подработки',
          tone: 'text-sky-300',
          body: 'Жильё, авто и вещи снижают комиссии и увеличивают лимиты вкладов и ботов. Подработки дают безопасный кэш на старте (активы до $400). Долг растёт +5%/день — на $1 800 банкротство.',
        },
        {
          icon: <Trophy className="w-3.5 h-3.5 text-indigo-300" />,
          badgeBg: 'bg-indigo-500/15 border-indigo-400/35',
          title: 'Сезоны, Кланы и Волна китов 🐋',
          tone: 'text-indigo-300',
          body: 'Сезон длится 21 день и даёт вечные медали и рамки. Каждый час с :50 по :59 одна монета приносит +10% к прибыли, но скачет сильнее и делает ложные рывки.',
        },
      ];

  const glossaryIcons: Record<string, React.ReactNode> = {
    spot: '📈',
    limit_orders: '📋',
    staking: '🪙',
    grid_bot: '🤖',
    options: '⏱️',
    listing: '🚀',
    futures: <EnergyIcon className="w-3.5 h-3.5 shrink-0" />,
    leverage: '⚖️',
    focus: <EnergyIcon className="w-3.5 h-3.5 shrink-0" />,
    stress: <MentalIcon className="w-3.5 h-3.5 shrink-0" />,
    boost_vault: '📦',
    bankruptcy: '💀',
    escrow: '🛡️',
    pnl: '💹',
    slip: '📉',
    syndicate: '🏴',
    gross: '💼',
    whale: '🐳',
  };

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[84vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-sky-300" />
            <span className="font-bold text-sm text-white">{t.helpTitle}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3.5 space-y-2.5 overflow-y-auto custom-scroll text-xs">
          {(onOpenTourHub || onReplayTutorial) && (
            <div className={`grid gap-1.5 ${onOpenTourHub && onReplayTutorial ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {onOpenTourHub && (
                <button
                  type="button"
                  onClick={onOpenTourHub}
                  className="w-full min-h-[42px] px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 flex items-center justify-center gap-1.5 text-xs text-sky-200 font-bold transition"
                >
                  <LayoutGrid className="w-4 h-4 text-sky-300 shrink-0" />
                  <span className="truncate">{en ? 'All Topics' : 'Все разделы'}</span>
                </button>
              )}
              {onReplayTutorial && (
                <button
                  type="button"
                  onClick={onReplayTutorial}
                  className="w-full min-h-[42px] px-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/45 flex items-center justify-center gap-1.5 text-xs text-emerald-200 font-bold transition"
                >
                  <GraduationCap className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span className="truncate">{t.replayTutorialBtn}</span>
                </button>
              )}
            </div>
          )}

          {sections.map((s) => (
            <div key={s.title} className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${s.badgeBg}`}>
                  {s.icon}
                </span>
                <div className={`font-bold ${s.tone}`}>{s.title}</div>
              </div>
              <div className="text-slate-300 leading-relaxed">{s.body}</div>
              {'chips' in s && Array.isArray(s.chips) && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {s.chips.map((chip) => (
                    <span
                      key={chip}
                      className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-400/35 text-[10px] font-bold text-amber-200"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}

          <div className="rounded-xl bg-[#070a12] border border-sky-500/25 p-3 space-y-2">
            <div className="font-bold text-sky-300 flex items-center gap-1.5">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{t.glossaryTitle}</span>
            </div>
            <div className="space-y-1.5">
              {GLOSSARY.map((g) => (
                <div
                  key={g.id}
                  className="border-b border-slate-800/60 last:border-b-0 pb-1.5 last:pb-0 flex items-start gap-2"
                >
                  <span className="text-sm leading-none mt-0.5 shrink-0 w-4 flex items-center justify-center">
                    {glossaryIcons[g.id] ?? '•'}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100">{en ? g.enTerm : g.ruTerm}</div>
                    <div className="text-slate-300 leading-relaxed">{en ? g.enBody : g.ruBody}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </SwipeSheet>
    </div>
  );
};
