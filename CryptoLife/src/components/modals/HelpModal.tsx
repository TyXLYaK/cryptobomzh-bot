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
          title: '9-Stage Progression',
          tone: 'text-emerald-300',
          body: 'Start with Spot, Shop & Side Jobs. Bank, P2P, Limits, Options, Top, Listings, Futures, Copy Trade & Clans unlock as you trade.',
        },
        {
          icon: <Package className="w-3.5 h-3.5 text-amber-300" />,
          badgeBg: 'bg-amber-500/15 border-amber-400/35',
          title: 'Boost Vault (Energy, Calm & 24h Tickets)',
          tone: 'text-amber-300',
          body: 'Energy & calm from Quests & Pass store safely instead of wasting at full bars (use cap 100 / -80/day). 24h VIP & boost tickets wait paused until Activate.',
          chips: ['Tap Energy / 🧠 up top', 'Portfolio → Boosts (More tab)'],
        },
        {
          icon: <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Exchange & P2P',
          tone: 'text-emerald-300',
          body: 'Spot (0.4% base fee, dashed AVG entry line & touch crosshair), dynamic news hints ($3–$15), Limits, 30s/60s Options, Listings, Futures (x2–x50), Copy Trade & Escrow P2P (±2.2%, 0.25% fee).',
        },
        {
          icon: <Briefcase className="w-3.5 h-3.5 text-sky-300" />,
          badgeBg: 'bg-sky-500/15 border-sky-400/35',
          title: 'City: Shop, Bank & Jobs',
          tone: 'text-sky-300',
          body: 'Upgrades, housing & cars cut fees, deepen Spot liquidity (less slippage) & raise Bank credit. Side jobs pay risk-free at assets ≤ $400; debt grows 5%/day (bankrupt at $1,800).',
        },
        {
          icon: <Trophy className="w-3.5 h-3.5 text-indigo-300" />,
          badgeBg: 'bg-indigo-500/15 border-indigo-400/35',
          title: 'Seasons, Lv.20 Clans & Whale Waves 🐋',
          tone: 'text-indigo-300',
          body: '21-day seasons award eternal medals & frames. Every hour :50–:59 Whale Waves boost PnL +10% on 1 coin, but volatility jumps 1.8x with 30% fake stop-hunt spikes.',
        },
      ]
    : [
        {
          icon: <GraduationCap className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Пошаговое открытие (9 этапов)',
          tone: 'text-emerald-300',
          body: 'Старт со Спота, Магазина и Подработок. Дальше по сделкам открываются Банк, P2P, Лимитки, Опционы, Топ, Листинг, Фьючерсы, Копитрейд и Кланы.',
        },
        {
          icon: <Package className="w-3.5 h-3.5 text-amber-300" />,
          badgeBg: 'bg-amber-500/15 border-amber-400/35',
          title: 'Склад бустов (Энергия, 🧠 и билеты 24ч)',
          tone: 'text-amber-300',
          body: 'Энергия и 🧠 с квестов/пропуска не сгорают при полной шкале (лимит трат 100 и -80 в день). Суточные VIP и бусты лежат на паузе до кнопки «Включить».',
          chips: ['Тап по энергии / 🧠 сверху', 'Ещё → Портфель → Склад'],
        },
        {
          icon: <ArrowRightLeft className="w-3.5 h-3.5 text-emerald-300" />,
          badgeBg: 'bg-emerald-500/15 border-emerald-400/35',
          title: 'Биржа и P2P',
          tone: 'text-emerald-300',
          body: 'Спот (от 0.4%, пунктир «ВХОД» и прицел по касанию), анализ новостей ($3–$15 по капиталу), Лимитки, Опционы 30с/60с, Листинг, Фьючерсы до x50, Копитрейд и эскроу P2P (±2.2%, ком. 0.25%).',
        },
        {
          icon: <Briefcase className="w-3.5 h-3.5 text-sky-300" />,
          badgeBg: 'bg-sky-500/15 border-sky-400/35',
          title: 'Город: Магазин, Банк и Подработки',
          tone: 'text-sky-300',
          body: 'Жильё, авто и P2P-репутация режут комиссии и проскальзывание и повышают кредит/лимитки. Подработки без риска при активах ≤ $400; долг +5%/день, банкротство на $1,800.',
        },
        {
          icon: <Trophy className="w-3.5 h-3.5 text-indigo-300" />,
          badgeBg: 'bg-indigo-500/15 border-indigo-400/35',
          title: 'Сезоны, Кланы (20 ур.) и Волна китов 🐋',
          tone: 'text-indigo-300',
          body: 'Сезон 21 день даёт вечные медали и рамки. Каждый час с :50 по :59 идёт Волна китов (+10% PnL по целевой монете, но волатильность ×1.8 и 30% ложных шипов).',
        },
      ];

  const glossaryIcons: Record<string, React.ReactNode> = {
    spot: '📈',
    limit_orders: '📋',
    options: '⏱️',
    listing: '🚀',
    futures: <EnergyIcon className="w-3.5 h-3.5 shrink-0" />,
    copytrade: '🤝',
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
