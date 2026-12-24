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
        { term: 'Corridor (Range)', desc: 'Lower & upper price bounds where the bot places buy/sell levels.' },
        { term: 'Grid Levels', desc: '4, 6, or 8 evenly spaced lines inside the corridor. More lines = smaller, more frequent trades.' },
        { term: 'Maker Fee 0.04%', desc: 'Reduced fee per limit fill and when stopping the bot into USD.' },
        { term: 'Spread Profit', desc: 'Net difference between buying a lower line and selling the next line up after fees.' },
        { term: 'Realized Profit', desc: 'Booked spread ready to claim to USD cash without stopping the bot.' },
        { term: 'Stop-Loss (-8%)', desc: 'Auto-exit below the lower bound that sells all coin into USD to cap crashes.' },
        { term: 'Whale Wave (:50–:59)', desc: 'Active hourly coin gives +10% extra spread profit on grid sell fills.' },
        { term: 'Offline 12h', desc: 'Up to 12 hours of missed price swings and Stop-Loss replay automatically on return.' },
      ]
    : [
        { term: 'Коридор (Диапазон)', desc: 'Нижняя и верхняя границы цены, внутри которых работает сетка бота.' },
        { term: 'Уровни сетки', desc: '4, 6 или 8 линий внутри коридора. Больше линий — чаще сделки, но меньше шаг.' },
        { term: 'Мейкер-комиссия 0.04%', desc: 'Сниженная комиссия за каждую сделку сетки и при остановке в $.' },
        { term: 'Спред', desc: 'Чистая разница между покупкой на нижнем уровне и продажей на верхнем после комиссий.' },
        { term: 'Прибыль сетки', desc: 'Уже заработанный спред — его можно снять в $ без остановки бота.' },
        { term: 'Стоп-лосс (-8%)', desc: 'Авто-продажа всей монеты в $ при пробое нижней границы на заданный %, чтобы ограничить слив.' },
        { term: 'Волна китов (:50–:59)', desc: 'Активная монета часа получает +10% бонус к прибыли со спреда на продажах.' },
        { term: 'Офлайн 12ч', desc: 'Бот честно прокручивает до 12 часов торговли и Стоп-лосс, пока ты вне игры.' },
      ];

  const stakingTerms: TermItem[] = en
    ? [
        { term: 'Principal', desc: 'The coin amount locked in the pool. Rewards accrue in the same coin units.' },
        { term: 'Flexible Pool', desc: 'No lock, ×1.0 rate, instant withdrawal with 0% penalty.' },
        { term: 'Fixed Pool (24h / 72h)', desc: 'Higher yield (×1.4 / ×1.85), but requires unbonding or pays a 2% / 4% early exit fee.' },
        { term: 'Yield Buffer (24h / 36h)', desc: 'Rewards pause once the buffer fills — claim or compound to resume.' },
        { term: 'Unbonding (1h / 3h)', desc: 'Cooldown after a fixed lock ends: 0% yield while coin price still moves.' },
        { term: 'Early Exit Penalty', desc: 'Skipping lock/unbonding burns 2% (24h) or 4% (72h) of principal (+ unclaimed yield if locked).' },
        { term: 'Compound', desc: 'Adds pending yield into principal AND refreshes the rate to the current 6h pool.' },
        { term: 'Price PnL', desc: 'USD gain or loss caused solely by live coin price changes since you staked.' },
        { term: 'Hot Pool / 6h Epoch', desc: 'Pool demand shifts from -0.25% to +0.45%/day every 6 hours.' },
        { term: 'Streak Bonus', desc: 'Claiming or compounding on consecutive days adds +0.05%/day (up to +0.35%/day).' },
      ]
    : [
        { term: 'Тело вклада', desc: 'Количество монет в пуле. Проценты начисляются в этой же монете, а не в $.' },
        { term: 'Гибкий пул', desc: 'Без блокировки, ставка ×1.0, мгновенный вывод без штрафа.' },
        { term: 'Срочный пул (24ч / 72ч)', desc: 'Повышенная ставка (×1.4 / ×1.85), но выход идёт через разморозку или штраф 2% / 4%.' },
        { term: 'Буфер начислений (24ч / 36ч)', desc: 'Максимум накопления без захода. Если заполнен — проценты встают на паузу.' },
        { term: 'Разморозка (анбондинг)', desc: 'Ожидание 1ч / 3ч после конца лока: проценты = 0%, но курс монеты продолжает меняться.' },
        { term: 'Досрочный штраф', desc: 'Мгновенный выход из лока или разморозки списывает 2% (24ч) или 4% (72ч) от тела вклада.' },
        { term: 'Реинвест', desc: 'Добавляет награды в тело вклада (сложный %) и обновляет ставку под текущий 6ч-пул.' },
        { term: 'От курса (PnL)', desc: 'Изменение стоимости вложенных монет в $ из-за роста или падения самой монеты.' },
        { term: 'Горячий пул (6ч)', desc: 'Каждые 6 часов спрос меняет ставку пула от -0.25% до +0.45%/день.' },
        { term: 'Серия сборов', desc: 'Ежедневный сбор или реинвест даёт +0.05%/день к ставке (макс. +0.35%/день).' },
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
                    ? 'Spot Grid Bot Guide'
                    : 'Гайд: Спот Грид-бот'
                  : en
                    ? 'Crypto Staking Guide'
                    : 'Гайд: Крипто-стейкинг'}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {en
                  ? 'How it works, real risks & terms'
                  : 'Как работает, риски и словарь терминов'}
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
                {en ? '1. How it works' : '1. Как это работает'}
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
                    ? 'Splits your USD budget 50/50: half stays in USD to buy dips, half buys the coin to sell bounces (0.04% maker fee).'
                    : 'Бюджет делится 50/50: половина в $ для покупок на просадках, половина в монете для продаж на отскоках (комиссия мейкера 0.04%).'}
                </li>
                <li>
                  {en
                    ? 'Executes only when price crosses a full grid step (4 / 6 / 8 lines) inside your range (±2% / ±4% / ±8% presets, or 1.5–50% manually).'
                    : 'Сделки идут только при пересечении полного шага сетки (4 / 6 / 8 уровней) внутри коридора (±2% / ±4% / ±8% или вручную 1.5–50%).'}
                </li>
                <li>
                  {en
                    ? 'Keeps trading offline for up to 12 hours and sends a Telegram alert if Stop-Loss triggers.'
                    : 'Продолжает торговать в офлайне до 12 часов и присылает уведомление в Telegram, если сработал Стоп-лосс.'}
                </li>
                <li>
                  {en
                    ? 'During Whale Waves (:50–:59 UTC), grid sells on the active whale coin earn +10% extra spread profit.'
                    : 'В Волну китов (:50–:59) продажи сетки по активной монете волны дают +10% бонус к прибыли со спреда.'}
                </li>
                <li>
                  {en
                    ? 'Claim realized grid profit to USD without stopping. When closing, sell to USD (0.04% fee) or keep held coins in wallet.'
                    : 'Заработанный спред можно снимать в $ без остановки. При закрытии — продать всё в $ (0.04%) или оставить монеты на кошельке.'}
                </li>
              </ul>
            ) : (
              <ul className="text-[11px] text-slate-300 space-y-1 leading-snug list-disc pl-4">
                <li>
                  {en
                    ? 'Stake coins you already own ($5 min, 4⚡ to open). Rewards accrue every second in the coin itself.'
                    : 'Вкладываются уже купленные монеты (от $5, запуск 4⚡). Проценты капают каждую секунду в самой монете.'}
                </li>
                <li>
                  {en
                    ? 'Base daily rates: Blue chips 0.8%, mid alts 1.5%, memes 2.4%. Fixed locks multiply rate ×1.4 (24h) or ×1.85 (72h).'
                    : 'База в день: фишки 0.8%, средние альты 1.5%, мемы 2.4%. Срочные пулы умножают ставку на ×1.4 (24ч) или ×1.85 (72ч).'}
                </li>
                <li>
                  {en
                    ? 'Boost your rate via hot 6h pools (-0.25% to +0.45%/d), daily claim streak (+0.05%/d up to +0.35%), and clan perks (+0.40%/d). Hard cap: 6.0%/day.'
                    : 'Ставку усиливают горячие 6ч-пулы (-0.25%…+0.45%/д), серия сборов (+0.05%/д, макс. +0.35%) и клан (+0.40%/д). Потолок: 6.0%/день.'}
                </li>
                <li>
                  {en
                    ? 'Housing sets your limits: 2–5 active slots and $1,800 to $2.5M total staked cap.'
                    : 'Жильё задаёт лимиты: от 2 до 5 слотов и от $1 800 до $2 500 000 в работе.'}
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
                {en ? '2. Risks to understand' : '2. Какие есть риски'}
              </span>
            </div>

            {isGrid ? (
              <div className="space-y-1.5 text-[11px] leading-snug text-rose-100/95">
                <div className="rounded-lg bg-[#070a12]/80 border border-rose-500/25 px-2.5 py-1.5">
                  <strong className="text-rose-200">
                    {en ? 'Sustained drop:' : 'Затяжное падение:'}
                  </strong>{' '}
                  {en
                    ? 'On the way down, the bot buys coin with all your USD. Below the range you hold 100% coin at a loss — spread profit may not cover the drop.'
                    : 'На падении бот тратит весь $-резерв на докупку. Ниже нижней границы у тебя 100% монеты в просадке — спред может не перекрыть минус.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-amber-500/25 px-2.5 py-1.5 text-amber-100/95">
                  <strong className="text-amber-200">
                    {en ? 'Stop-Loss (-8%) locks loss:' : 'Стоп-лосс (-8%) фиксирует убыток:'}
                  </strong>{' '}
                  {en
                    ? 'Protects against crashes by selling all coin into USD (0.04% fee), locking in the drawdown. Turning it OFF leaves you holding the falling coin indefinitely.'
                    : 'Спасает от глубокого слива, продавая монету в $ (комиссия 0.04%), но фиксирует просадку. Если выключить стоп — бот просто держит упавшую монету.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-sky-500/25 px-2.5 py-1.5 text-sky-100/95">
                  <strong className="text-sky-200">
                    {en ? 'Breakout up pauses trading:' : 'Пробой вверх:'}
                  </strong>{' '}
                  {en
                    ? 'During a sharp pump the bot sells everything into USD and pauses above the range — you miss extra upside unless you relaunch higher.'
                    : 'На резком пампе бот распродаёт всю монету в $ и встаёт на паузу выше коридора — дальнейший рост проходит мимо.'}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 text-[11px] leading-snug text-rose-100/95">
                <div className="rounded-lg bg-[#070a12]/80 border border-rose-500/25 px-2.5 py-1.5">
                  <strong className="text-rose-200">
                    {en ? 'Price drop risk (main risk):' : 'Курсовой риск (главный):'}
                  </strong>{' '}
                  {en
                    ? 'Staking pays in coin, not USD. If a meme coin drops -30%, you hold more coins but still lose money in USD (tracked in "Price PnL").'
                    : 'Монета не застрахована от падения в $. Если курс упадёт на -30%, монет станет больше, но в долларах будет минус (строка «От курса»).'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-sky-500/25 px-2.5 py-1.5 text-sky-100/95">
                  <strong className="text-sky-200">
                    {en ? 'Unbonding wait (1h / 3h):' : 'Риск разморозки (1ч / 3ч):'}
                  </strong>{' '}
                  {en
                    ? 'After a 24h / 72h lock ends, unbonding freezes yield at 0% while the market keeps moving — you cannot sell without penalty until the timer hits zero.'
                    : 'После конца лока 24ч / 72ч при выходе включается ожидание 1ч / 3ч: проценты = 0%, а курс продолжает двигаться — на дампе не выйдешь без штрафа.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-amber-500/25 px-2.5 py-1.5 text-amber-100/95">
                  <strong className="text-amber-200">
                    {en ? 'Early exit penalty & buffer cap:' : 'Штрафы и пауза буфера:'}
                  </strong>{' '}
                  {en
                    ? 'Leaving early costs 2% (24h) or 4% (72h) of principal and burns unclaimed yield if still locked. Forgetting past 24h/36h pauses accrual.'
                    : 'Досрочный/мгновенный выход сжигает 2% (24ч) или 4% (72ч) от тела вклада (из лока теряются и незабранные %). Сверх буфера 24ч/36ч ничего не капает.'}
                </div>
                <div className="rounded-lg bg-[#070a12]/80 border border-slate-700/80 px-2.5 py-1.5 text-slate-200">
                  <strong className="text-white">
                    {en ? 'Compound rate refresh & cap:' : 'Пересчёт ставки и лимит:'}
                  </strong>{' '}
                  {en
                    ? 'Compounding refreshes your rate to the current 6h pool (it can drop if a hot pool cooled off) and pauses if total staked hits your housing cap.'
                    : 'При реинвесте ставка обновляется под текущий 6ч-пул (если горячий пул остыл — % снизится). При достижении лимита жилья реинвест блокируется.'}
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
                {en ? '3. Terminology & Glossary' : '3. Словарь терминов'}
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
            {en ? 'Got it, back to tab' : 'Понятно, вернуться'}
          </button>
        </div>
      </SwipeSheet>
    </div>
  );
};
