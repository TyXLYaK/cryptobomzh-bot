import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  Clock,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import { SwipeSheet } from '../SwipeSheet';
import type { SoundKind } from '../../utils/soundFx';

export type FeatureGuideMode = 'grid' | 'staking';

interface FeatureGuideModalProps {
  open: boolean;
  mode: FeatureGuideMode;
  lang: 'ru' | 'en';
  onClose: () => void;
  playSfx?: (kind: SoundKind) => void;
}

interface TermItem {
  term: string;
  desc: string;
}

export const FeatureGuideModal: React.FC<FeatureGuideModalProps> = ({
  open,
  mode,
  lang,
  onClose,
  playSfx,
}) => {
  if (!open) return null;
  const en = lang === 'en';
  const isGrid = mode === 'grid';

  const gridTerms: TermItem[] = en
    ? [
        { term: 'Price range', desc: 'Min and max price where the bot trades.' },
        { term: 'Lines (4 / 6 / 8)', desc: 'More lines = more frequent trades, smaller profit each.' },
        { term: 'Fee 0.04%', desc: 'Low bot fee per trade and when closing to USD.' },
        { term: 'Earned profit', desc: 'Money already made from buy/sell swings — claim anytime.' },
        { term: 'Stop-Loss (-8%)', desc: 'Auto-sells all coins into USD if price drops 8% below the range.' },
        { term: 'Whale Wave (:50–:59)', desc: 'Bonus +10% extra profit on sales of the active hour coin.' },
        { term: 'Offline 12h', desc: 'Bot keeps trading and checking Stop-Loss up to 12 hours while you are away.' },
      ]
    : [
        { term: 'Коридор цен', desc: 'От какой до какой цены работает бот.' },
        { term: 'Линии (4 / 6 / 8)', desc: 'Больше линий — сделки чаще, но прибыль с каждой меньше.' },
        { term: 'Комиссия 0.04%', desc: 'Льготная комиссия бота (в 10 раз ниже обычной).' },
        { term: 'Заработано', desc: 'Чистый плюс со сделок — можно забрать в $, не выключая бота.' },
        { term: 'Стоп-лосс (-8%)', desc: 'Авто-продажа всего в $, если цена упала на 8% ниже коридора.' },
        { term: 'Волна китов (:50–:59)', desc: '+10% к прибыли с продаж по активной монете часа.' },
        { term: 'Офлайн 12ч', desc: 'Бот торгует и следит за стоп-лоссом до 12 часов без тебя.' },
      ];

  const stakingTerms: TermItem[] = en
    ? [
        { term: 'Stake', desc: 'Coins placed on deposit. Interest is paid in the same coin.' },
        { term: 'No lock', desc: 'Lower rate, withdraw anytime with 0% fee.' },
        { term: '24h / 72h lock', desc: '1.4× / 1.85× higher rate, but coins are locked for the term.' },
        { term: 'Reward cap (24h / 36h)', desc: 'Rewards pause once full — claim or add to stake to keep earning.' },
        { term: 'Withdraw wait (1h / 3h)', desc: 'After a 24h / 72h lock ends, withdrawal takes 1h / 3h at 0% interest.' },
        { term: 'Instant exit fee (2% / 4%)', desc: 'Skip the lock or wait for a 2% (24h) or 4% (72h) fee.' },
        { term: 'Add to stake', desc: 'Adds earned coins to your deposit and updates the rate to today’s pool.' },
        { term: 'Price +/-', desc: 'Dollar gain or loss from the coin’s market price moving.' },
        { term: 'Hot pool', desc: 'Every 6 hours some coins get a rate boost (up to +0.45%/day).' },
      ]
    : [
        { term: 'Вклад', desc: 'Монеты на депозите. Проценты капают в этой же монете, не в $.' },
        { term: 'Без срока', desc: 'Обычная ставка, забрать можно сразу и без штрафа.' },
        { term: 'На 24ч / 72ч', desc: 'Ставка выше в 1.4 и 1.85 раза, но монеты заморожены на срок.' },
        { term: 'Копилка (24ч / 36ч)', desc: 'Когда заполнится — начисления встают на паузу. Забери, чтобы шли дальше.' },
        { term: 'Ожидание вывода (1ч / 3ч)', desc: 'После вклада на 24ч/72ч монеты выводятся 1ч/3ч без процентов.' },
        { term: 'Штраф 2% / 4%', desc: 'Плата, если хочешь забрать срочный вклад мгновенно, не дожидаясь.' },
        { term: 'Добавить в вклад', desc: 'Прибавляет накопленные проценты к вкладу и обновляет ставку под текущую.' },
        { term: 'От цены', desc: 'Сколько ты выиграл или потерял в $ из-за роста или падения курса монеты.' },
        { term: 'Топ пулы', desc: 'Каждые 6 часов у части монет ставка повышается (до +0.45%/день).' },
      ];

  const terms = isGrid ? gridTerms : stakingTerms;

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[85vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                isGrid
                  ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                  : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              }`}
            >
              {isGrid ? <Bot className="w-3.5 h-3.5" /> : <TrendingUp className="w-3.5 h-3.5" />}
            </span>
            <div className="min-w-0">
              <div className="font-extrabold text-sm text-white truncate">
                {isGrid
                  ? en
                    ? 'Grid Bot — Quick Guide'
                    : 'Грид-бот: коротко и по делу'
                  : en
                    ? 'Staking — Quick Guide'
                    : 'Стейкинг: коротко и по делу'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {en
                  ? 'How it works, risks & plain terms'
                  : 'Как работает, риски и что значат слова'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playSfx?.('click');
              onClose();
            }}
            aria-label={en ? 'Close' : 'Закрыть'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 space-y-2.5 overflow-y-auto custom-scroll text-xs leading-relaxed text-slate-200">
          {/* 1. How it works */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span
                className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                  isGrid
                    ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300'
                    : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-white flex-1">
                {en ? '1. How it works' : '1. Как работает'}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded border text-[11px] font-mono-num font-bold shrink-0 ${
                  isGrid
                    ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
                    : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                }`}
              >
                {isGrid ? (en ? '0.04% · 12h' : '0.04% · 12ч') : en ? '0.8–2.4%+/d' : '0.8–2.4%+/д'}
              </span>
            </div>

            {isGrid ? (
              <ul className="text-[11px] text-slate-300 space-y-1 leading-snug list-disc pl-4">
                <li>
                  {en
                    ? 'Splits your budget 50/50: half buys the coin, half stays in USD.'
                    : 'Делит твои деньги пополам: на половину берёт монету, вторая остаётся в $.'}
                </li>
                <li>
                  {en
                    ? 'Inside your price range it buys on dips and sells on bounces (0.04% fee).'
                    : 'Внутри коридора сам покупает дешевле и продаёт дороже (комиссия всего 0.04%).'}
                </li>
                <li>
                  {en
                    ? 'Trades offline up to 12 hours and earns +10% extra profit during Whale Waves (:50–:59).'
                    : 'Работает в офлайне до 12ч. В Волну китов (:50–:59) даёт +10% к прибыли.'}
                </li>
                <li>
                  {en
                    ? 'Claim earned USD anytime without stopping, or close into USD / coins.'
                    : 'Заработанные $ можно снимать сразу. При остановке — вывести в $ или оставить монеты.'}
                </li>
              </ul>
            ) : (
              <ul className="text-[11px] text-slate-300 space-y-1 leading-snug list-disc pl-4">
                <li>
                  {en
                    ? 'Deposit coins you already own ($5 min). Interest accrues every second in the same coin.'
                    : 'Вклад в уже купленных монетах (от $5). Проценты капают каждую секунду в этой же монете.'}
                </li>
                <li>
                  {en
                    ? 'Base rate: calm coins 0.8%/d, mid 1.5%/d, memes 2.4%/d. 24h / 72h locks boost it ×1.4 / ×1.85.'
                    : 'База: спокойные 0.8%/д, средние 1.5%/д, мемы 2.4%/д. Вклад 24ч/72ч даёт ×1.4 и ×1.85.'}
                </li>
                <li>
                  {en
                    ? 'Hot pools, daily claim streak, and clan perks raise the rate up to 6%/day.'
                    : 'Топ пулы (раз в 6ч), серия сборов и клан поднимают ставку до 6%/день.'}
                </li>
                <li>
                  {en
                    ? 'Rewards pause after 24h (36h for 72h lock) until you claim. Better housing = more slots & higher cap.'
                    : 'Проценты копятся до 24ч (36ч для 72ч), потом пауза — заходи забирать. Жильё расширяет лимит.'}
                </li>
              </ul>
            )}
          </div>

          {/* 2. Real Risks */}
          <div className="rounded-xl bg-rose-950/25 border border-rose-500/35 p-3 space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-rose-200 flex-1">
                {en ? '2. Where you can lose' : '2. Какие есть риски'}
              </span>
            </div>

            {isGrid ? (
              <div className="space-y-1.5 text-[11px] leading-snug text-rose-100/95">
                <div className="rounded-lg bg-[#070a12]/80 border border-rose-500/25 px-2.5 py-1.5">
                  <strong className="text-rose-200">
                    {en ? 'Price keeps falling:' : 'Цена ушла вниз:'}
                  </strong>{' '}
                  {en
                    ? 'Bot spends all USD buying on the way down. Below the range you hold only falling coins.'
                    : 'Бот потратит все $ на докупки. Ниже коридора останутся только монеты в минусе.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-amber-500/25 px-2.5 py-1.5 text-amber-100/95">
                  <strong className="text-amber-200">
                    {en ? 'Stop-Loss (-8%):' : 'Стоп-лосс (-8%):'}
                  </strong>{' '}
                  {en
                    ? 'Saves you from a crash by selling to USD, but locks in the loss. If OFF, bot just holds the dropped coin.'
                    : 'Спасёт от обвала, продав всё в $, но зафиксирует минус. Без него бот просто держит упавшую монету.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-sky-500/25 px-2.5 py-1.5 text-sky-100/95">
                  <strong className="text-sky-200">
                    {en ? 'Price shoots up:' : 'Цена улетела вверх:'}
                  </strong>{' '}
                  {en
                    ? 'Bot sells everything into USD and pauses above the range — extra pump goes past you.'
                    : 'Бот продаст всё в $ и встанет на паузу выше коридора — дальнейший рост пройдёт мимо.'}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 text-[11px] leading-snug text-rose-100/95">
                <div className="rounded-lg bg-[#070a12]/80 border border-rose-500/25 px-2.5 py-1.5">
                  <strong className="text-rose-200">
                    {en ? 'Coin price drop (main risk):' : 'Падение курса (главное):'}
                  </strong>{' '}
                  {en
                    ? 'You earn coins, not USD. If the coin drops -30%, you still lose money in dollars.'
                    : 'Проценты идут в монете, не в $. Если курс упал на -30%, в долларах всё равно будет минус.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-sky-500/25 px-2.5 py-1.5 text-sky-100/95">
                  <strong className="text-sky-200">
                    {en ? 'Withdraw wait (1h / 3h):' : 'Ожидание вывода (1ч / 3ч):'}
                  </strong>{' '}
                  {en
                    ? 'After 24h/72h ends, coins take 1h/3h to unlock at 0% interest while price still moves.'
                    : 'После 24ч/72ч монеты выводятся 1ч/3ч: проценты не капают, а курс продолжает меняться.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-amber-500/25 px-2.5 py-1.5 text-amber-100/95">
                  <strong className="text-amber-200">
                    {en ? 'Early exit fee:' : 'Штраф за спешку:'}
                  </strong>{' '}
                  {en
                    ? 'Instant exit takes 2% (24h) or 4% (72h) of your deposit, plus unclaimed interest if still locked.'
                    : 'Забрать срочный вклад сразу стоит 2% (24ч) или 4% (72ч). Если срок не вышел — сгорят и незабранные %.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-slate-700/80 px-2.5 py-1.5 text-slate-200">
                  <strong className="text-white">
                    {en ? 'Rate refresh:' : 'Смена ставки:'}
                  </strong>{' '}
                  {en
                    ? 'Adding rewards to stake updates your rate to the current 6h pool (it can go up or down).'
                    : 'Кнопка «Добавить» обновляет ставку под текущую — если пул остыл, процент станет ниже.'}
                </div>
              </div>
            )}
          </div>

          {/* 3. Glossary */}
          <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
                {isGrid ? <ShieldCheck className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
              </span>
              <span className="font-bold text-white flex-1">
                {en ? '3. Plain terms' : '3. Простыми словами'}
              </span>
            </div>
            <div className="divide-y divide-slate-800/75">
              {terms.map((item) => (
                <div key={item.term} className="py-1.5 first:pt-0 last:pb-0 text-[11px] leading-snug">
                  <span className="font-bold text-slate-100">{item.term}:</span>{' '}
                  <span className="text-slate-400">{item.desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-[#070a12] border-t border-slate-800">
          <button
            type="button"
            onClick={() => {
              playSfx?.('click');
              onClose();
            }}
            className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400/70 text-xs font-extrabold text-white transition active:scale-[0.99]"
          >
            {en ? 'Got it' : 'Понятно'}
          </button>
        </div>
      </SwipeSheet>
    </div>
  );
};
