import React from 'react';
import {
  Banknote,
  Building2,
  Car,
  CheckCircle2,
  ChevronRight,
  Compass,
  Handshake,
  Home,
  SlidersHorizontal,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { I18N, UPGRADES } from '../data/gameData';
import type { CitySubtab, Coin, GameState, SocialSubtab, TabId } from '../types/game';
import { formatUsd, getNetWorth } from '../utils/gameEngine';

interface RoadmapPanelProps {
  state: GameState;
  coins: Coin[];
  onNavigate: (tab: TabId, citySubtab?: CitySubtab, socialSubtab?: SocialSubtab) => void;
}

interface MilestoneStep {
  id: string;
  done: boolean;
  urgent?: boolean;
  icon: React.ReactNode;
  ruTitle: string;
  enTitle: string;
  ruDesc: string;
  enDesc: string;
  progressText: string;
  ruCta: string;
  enCta: string;
  tab: TabId;
  citySubtab?: CitySubtab;
  socialSubtab?: SocialSubtab;
}

export const RoadmapPanel: React.FC<RoadmapPanelProps> = ({ state, coins, onNavigate }) => {
  const t = I18N[state.lang];
  const en = state.lang === 'en';
  const netWorth = getNetWorth(state, coins);
  const hasHoldings = coins.some((c) => Number(state.holdings[c.id] || 0) > 0);
  const upgradesOwned = UPGRADES.filter((u) => Boolean(state.upgrades[u.id])).length;
  const hasJoinedSyndicate = state.syndicateId !== 'syn_moon' || Boolean(state.customSyndicate);
  const hasTradedTournament = Math.abs(state.dailyTournamentPnl) > 0.01;
  const hasLimitActivity =
    state.spotLimitOrders.length > 0 ||
    state.tradeHistory.some((entry) => entry.kind === 'limit') ||
    state.stats.tradesCount >= 8;

  const steps: MilestoneStep[] = [
    ...(state.debt > 0
      ? [
          {
            id: 'debt',
            done: false,
            urgent: true,
            icon: <Banknote className="w-4 h-4 text-rose-300" />,
            ruTitle: `Погасить долг ($${Math.round(state.debt)})`,
            enTitle: `Repay bank debt ($${Math.round(state.debt)})`,
            ruDesc: 'Долг растёт на 5% каждый день — закрой его, чтобы не копить проценты.',
            enDesc: 'Debt grows 5% every day — pay it off before interest snowballs.',
            progressText: `${formatUsd(state.debt, 0)}`,
            ruCta: 'В банк',
            enCta: 'Bank',
            tab: 'city' as TabId,
            citySubtab: 'money' as CitySubtab,
          },
        ]
      : []),
    {
      id: 'first_coin',
      done: hasHoldings || state.stats.tradesCount >= 1 || netWorth >= 130,
      icon: <TrendingUp className="w-4 h-4 text-emerald-300" />,
      ruTitle: 'Первая покупка на рынке',
      enTitle: 'Buy your first coin',
      ruDesc: 'Возьми любую монету на споте и поймай движение по графику или новостям.',
      enDesc: 'Pick a coin on Spot and catch a price swing from the chart or news.',
      progressText: `${Math.min(1, state.stats.tradesCount)}/1`,
      ruCta: 'На рынок',
      enCta: 'Market',
      tab: 'market',
    },
    {
      id: 'first_p2p',
      done: state.stats.p2pDealsCount >= 1 || state.dailyStats.p2pDealsToday >= 1,
      icon: <Handshake className="w-4 h-4 text-indigo-300" />,
      ruTitle: 'Первая сделка в P2P',
      enTitle: 'Complete a P2P deal',
      ruDesc: 'Купи монеты по выгодному курсу через эскроу или размести свой ордер.',
      enDesc: 'Grab discounted coins via escrow or post your own P2P order.',
      progressText: `${Math.min(1, state.stats.p2pDealsCount)}/1`,
      ruCta: 'В обмен',
      enCta: 'P2P',
      tab: 'p2p',
    },
    {
      id: 'first_upgrade',
      done: upgradesOwned >= 1,
      icon: <Building2 className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Первый апгрейд трейдера',
      enTitle: 'Buy first trader upgrade',
      ruDesc: 'Открой Магазин в Городе — апгрейды навсегда снижают стресс и улучшают сделки.',
      enDesc: 'Visit City Shop — permanent upgrades reduce stress and sharpen your edge.',
      progressText: `${Math.min(1, upgradesOwned)}/1`,
      ruCta: 'В магазин',
      enCta: 'Shop',
      tab: 'city',
      citySubtab: 'shop',
    },
    {
      id: 'spot_limit',
      done: hasLimitActivity,
      icon: <SlidersHorizontal className="w-4 h-4 text-sky-300" />,
      ruTitle: 'Поставь лимитный ордер',
      enTitle: 'Place a spot limit order',
      ruDesc: 'Задай целевую цену на Споте — ордер исполнится сам при касании курса.',
      enDesc: 'Set a target Spot price — it fills automatically when market hits your level.',
      progressText: hasLimitActivity ? '1/1' : '0/1',
      ruCta: 'К ордерам',
      enCta: 'Market',
      tab: 'market',
    },
    {
      id: 'housing_dorm',
      done: state.housingId !== 'home_box' || netWorth >= 600,
      icon: <Home className="w-4 h-4 text-emerald-300" />,
      ruTitle: 'Съехать от теплотрассы',
      enTitle: 'Upgrade your housing',
      ruDesc: 'Комната в общаге ($500) убирает штраф коробки, даёт +лимит ордеров и кредит.',
      enDesc: 'Dorm Room ($500) removes cardboard stress penalty and adds limit/loan slots.',
      progressText: state.housingId !== 'home_box' ? '1/1' : `${formatUsd(netWorth, 0)}/$500`,
      ruCta: 'Жильё',
      enCta: 'Housing',
      tab: 'city',
      citySubtab: 'shop',
    },
    {
      id: 'networth_1k',
      done: netWorth >= 1000 || state.peakNetWorth >= 1000,
      icon: <TrendingUp className="w-4 h-4 text-emerald-300" />,
      ruTitle: 'Первая $1,000 капитала',
      enTitle: 'Reach $1,000 Net Worth',
      ruDesc: 'Комбинируй спот, P2P-арбитраж и ежедневные бонусы без лишнего риска.',
      enDesc: 'Combine Spot swings, P2P spreads, and daily bonuses to hit $1,000.',
      progressText: `${formatUsd(Math.max(netWorth, state.peakNetWorth), 0)}/$1,000`,
      ruCta: 'Торговать',
      enCta: 'Trade',
      tab: 'market',
    },
    {
      id: 'futures_trade',
      done: state.stats.futuresOpened >= 1,
      icon: <Zap className="w-4 h-4 text-indigo-300" />,
      ruTitle: 'Попробовать фьючерсы',
      enTitle: 'Open a Futures trade',
      ruDesc: 'Выбери небольшое плечо, поставь TP/SL и поймай резкий импульс китов.',
      enDesc: 'Use modest leverage with TP/SL to catch a sharp whale impulse.',
      progressText: `${Math.min(1, state.stats.futuresOpened)}/1`,
      ruCta: 'Фьючерсы',
      enCta: 'Futures',
      tab: 'market',
    },
    {
      id: 'syndicate_play',
      done: hasJoinedSyndicate || hasTradedTournament,
      icon: <Users className="w-4 h-4 text-fuchsia-300" />,
      ruTitle: 'Синдикат и турнир дня',
      enTitle: 'Join Syndicate & Daily Tournament',
      ruDesc: 'Вступи в клан или создай свой — торгуй на часовых волнах китов за +20% PnL.',
      enDesc: 'Pick or found a clan and score +20% tournament PnL during hourly whale waves.',
      progressText: hasJoinedSyndicate || hasTradedTournament ? '1/1' : '0/1',
      ruCta: 'Синдикаты',
      enCta: 'Syndicates',
      tab: 'social',
      socialSubtab: 'syndicates',
    },
    {
      id: 'car_and_2500',
      done: state.carId !== 'car_none' && Math.max(netWorth, state.peakNetWorth) >= 2500,
      icon: <Car className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Тачка и $2,500 капитала',
      enTitle: 'Own a car & hit $2,500',
      ruDesc: 'Авто и жильё снижают стресс и проскальзывание на крупных ордерах.',
      enDesc: 'Vehicles and loft upgrades cut trading slippage and emotional stress.',
      progressText: `${formatUsd(Math.max(netWorth, state.peakNetWorth), 0)}/$2,500`,
      ruCta: 'Автосалон',
      enCta: 'Cars',
      tab: 'city',
      citySubtab: 'shop',
    },
    {
      id: 'whale_10k',
      done: Math.max(netWorth, state.peakNetWorth) >= 10000,
      icon: <Trophy className="w-4 h-4 text-amber-300" />,
      ruTitle: 'Кит района ($10,000)',
      enTitle: 'Block Whale ($10,000)',
      ruDesc: 'Прокачай все ключевые апгрейды и жильё, выйди в топ сезонной лиги.',
      enDesc: 'Max out top upgrades and studio/loft, and climb the seasonal league.',
      progressText: `${formatUsd(Math.max(netWorth, state.peakNetWorth), 0)}/$10,000`,
      ruCta: 'В топ',
      enCta: 'Top',
      tab: 'social',
      socialSubtab: 'top',
    },
    {
      id: 'moon_50k',
      done: Math.max(netWorth, state.peakNetWorth) >= 50000,
      icon: <Compass className="w-4 h-4 text-cyan-300" />,
      ruTitle: 'Туземун-легенда ($50,000)',
      enTitle: 'To-The-Moon Legend ($50,000)',
      ruDesc: 'Забери пентхаус, гиперкар и золотую/алмазную медаль сезона.',
      enDesc: 'Claim the Sky Penthouse, Apex Hypercar, and top seasonal medal.',
      progressText: `${formatUsd(Math.max(netWorth, state.peakNetWorth), 0)}/$50,000`,
      ruCta: 'Медали',
      enCta: 'Medals',
      tab: 'social',
      socialSubtab: 'medals',
    },
  ];

  const nonUrgentSteps = steps.filter((s) => !s.urgent);
  const doneCount = nonUrgentSteps.filter((s) => s.done).length;
  const totalCount = nonUrgentSteps.length;
  const pct = Math.round((doneCount / Math.max(1, totalCount)) * 100);
  const activeStepId = steps.find((s) => !s.done)?.id ?? null;

  return (
    <div className="space-y-3">
      {/* Progress Overview */}
      <div className="rounded-xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Compass className="w-4 h-4 text-emerald-400" />
            <span>{t.roadmapTitle}</span>
          </div>
          <span className="text-xs font-bold font-mono-num text-emerald-300">
            {doneCount}/{totalCount} ({pct}%)
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="text-[11px] text-slate-400">
          {t.roadmapProgressLabel}: <strong className="text-slate-200">{doneCount}</strong> {en ? 'of' : 'из'}{' '}
          {totalCount}
        </div>
      </div>

      {/* Milestone List */}
      <div className="space-y-2">
        {steps.map((step, index) => {
          const isCurrent = step.id === activeStepId;
          return (
            <div
              key={step.id}
              className={`rounded-xl border p-2.5 transition ${
                step.urgent
                  ? 'bg-rose-950/30 border-rose-500/50'
                  : isCurrent
                    ? 'bg-gradient-to-r from-emerald-950/45 to-[#070a12] border-emerald-400/60 shadow-sm'
                    : step.done
                      ? 'bg-[#070a12]/60 border-emerald-500/20 opacity-75'
                      : 'bg-[#070a12] border-slate-800/80 opacity-85'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                      step.done
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : isCurrent
                          ? 'bg-emerald-500/20 border-emerald-400/50'
                          : 'bg-slate-900 border-slate-700/80'
                    }`}
                  >
                    {step.done ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : step.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono-num text-slate-500 font-bold">
                        #{index + 1}
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          step.done ? 'text-emerald-300 line-through decoration-emerald-500/50' : 'text-white'
                        }`}
                      >
                        {en ? step.enTitle : step.ruTitle}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                      {en ? step.enDesc : step.ruDesc}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="text-[10px] font-mono-num font-bold text-slate-400">
                    {step.progressText}
                  </span>
                  {!step.done && (
                    <button
                      type="button"
                      onClick={() => onNavigate(step.tab, step.citySubtab, step.socialSubtab)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center gap-0.5 transition whitespace-nowrap ${
                        step.urgent
                          ? 'bg-rose-500 hover:bg-rose-400 text-white'
                          : isCurrent
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      <span>{en ? step.enCta : step.ruCta}</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
