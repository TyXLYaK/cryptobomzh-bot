import type { DonateBoostId, ShopBonus } from '../types/game';

export type StatChipTone = 'emerald' | 'sky' | 'indigo' | 'amber' | 'rose' | 'slate';

export interface StatChip {
  text: string;
  tone: StatChipTone;
}

export const STAT_TEXT_CLASS: Record<StatChipTone, string> = {
  emerald: 'text-emerald-300',
  sky: 'text-sky-300',
  indigo: 'text-indigo-300',
  amber: 'text-amber-300',
  rose: 'text-rose-400',
  slate: 'text-slate-400',
};

export const STAT_CHIP_CLASS: Record<StatChipTone, string> = {
  emerald: 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300',
  sky: 'bg-sky-500/12 border-sky-400/30 text-sky-300',
  indigo: 'bg-indigo-500/12 border-indigo-400/30 text-indigo-300',
  amber: 'bg-amber-500/12 border-amber-400/30 text-amber-300',
  rose: 'bg-rose-500/12 border-rose-400/30 text-rose-300',
  slate: 'bg-slate-800/70 border-slate-700/80 text-slate-300',
};

export function formatShopBonusChips(bonus: ShopBonus, lang: 'ru' | 'en'): StatChip[] {
  const en = lang === 'en';
  const chips: StatChip[] = [];

  if (bonus.maxFocusBonus) {
    chips.push({ text: `+${bonus.maxFocusBonus}⚡/max`, tone: 'emerald' });
  }
  if (bonus.maxStressBonus) {
    chips.push({ text: `+${bonus.maxStressBonus}🧠/max`, tone: 'sky' });
  }
  if (bonus.focusRegenSecCut) {
    chips.push({
      text: en ? `⏱️-${bonus.focusRegenSecCut}s ⚡` : `⏱️-${bonus.focusRegenSecCut}с ⚡`,
      tone: 'emerald',
    });
  }
  if (bonus.focusRegenAmountBonus) {
    chips.push({
      text: en
        ? `+${bonus.focusRegenAmountBonus}⚡/regen`
        : `+${bonus.focusRegenAmountBonus}⚡/пассив`,
      tone: 'emerald',
    });
  }
  if (bonus.stressReliefSecCut) {
    chips.push({
      text: en ? `⏱️-${bonus.stressReliefSecCut}s 🧠` : `⏱️-${bonus.stressReliefSecCut}с 🧠`,
      tone: 'sky',
    });
  }
  if (bonus.stressReliefAmountBonus) {
    chips.push({
      text: en
        ? `-${bonus.stressReliefAmountBonus}🧠/regen`
        : `-${bonus.stressReliefAmountBonus}🧠/пассив`,
      tone: 'sky',
    });
  }
  if (bonus.sleepFocusBonus) {
    chips.push({
      text: en ? `+${bonus.sleepFocusBonus}⚡/sleep` : `+${bonus.sleepFocusBonus}⚡/сон`,
      tone: 'emerald',
    });
  }
  if (bonus.sleepStressRelief) {
    chips.push({
      text: en ? `-${bonus.sleepStressRelief}🧠/sleep` : `-${bonus.sleepStressRelief}🧠/сон`,
      tone: 'sky',
    });
  }
  if (bonus.foodFocusBonus) {
    chips.push({
      text: en ? `+${bonus.foodFocusBonus}⚡/food` : `+${bonus.foodFocusBonus}⚡/еда`,
      tone: 'emerald',
    });
  }
  if (bonus.foodStressRelief) {
    chips.push({
      text: en ? `-${bonus.foodStressRelief}🧠/food` : `-${bonus.foodStressRelief}🧠/еда`,
      tone: 'sky',
    });
  }
  if (bonus.dayFocusBonus) {
    chips.push({
      text: en ? `+${bonus.dayFocusBonus}⚡/day` : `+${bonus.dayFocusBonus}⚡/утро`,
      tone: 'emerald',
    });
  }
  if (bonus.dayStressRelief) {
    chips.push({
      text: en ? `-${bonus.dayStressRelief}🧠/day` : `-${bonus.dayStressRelief}🧠/утро`,
      tone: 'sky',
    });
  }
  if (bonus.tradeEdge) {
    const feePct = Math.round(bonus.tradeEdge * 500);
    chips.push({
      text: en ? `-${feePct}% fee` : `-${feePct}% ком.`,
      tone: 'indigo',
    });
  }
  if (bonus.slipCut) {
    chips.push({
      text: en
        ? `-${Math.round(bonus.slipCut * 100)}% slip`
        : `-${Math.round(bonus.slipCut * 100)}% спред`,
      tone: 'indigo',
    });
  }
  if (bonus.jobMult && bonus.jobMult > 1) {
    chips.push({
      text: en
        ? `+${Math.round((bonus.jobMult - 1) * 100)}% jobs`
        : `+${Math.round((bonus.jobMult - 1) * 100)}% смены`,
      tone: 'amber',
    });
  }
  if (bonus.jobFocusMult && bonus.jobFocusMult < 1) {
    chips.push({
      text: en
        ? `-${Math.round((1 - bonus.jobFocusMult) * 100)}% ⚡/job`
        : `-${Math.round((1 - bonus.jobFocusMult) * 100)}% ⚡/смен`,
      tone: 'emerald',
    });
  }

  return chips;
}

export function getClanUpgradeChips(upgradeId: string, lang: 'ru' | 'en'): StatChip[] {
  const en = lang === 'en';
  switch (upgradeId) {
    // Branch 1: Trading
    case 'clan_fee_cut':
      return [
        { text: en ? '-6% fee' : '-6% ком.', tone: 'sky' },
        { text: '⚔️ +2% PnL', tone: 'emerald' },
      ];
    case 'clan_trade_2':
      return [
        { text: en ? '-10% slip' : '-10% спред', tone: 'sky' },
        { text: en ? '+0.5% edge' : '+0.5% сделка', tone: 'indigo' },
      ];
    case 'clan_slip_desk':
      return [
        { text: en ? '-20% slip' : '-20% спред', tone: 'sky' },
        { text: en ? '+1% edge' : '+1% сделка', tone: 'indigo' },
      ];
    case 'clan_trade_4':
      return [
        { text: en ? '-6% fee' : '-6% ком.', tone: 'sky' },
        { text: en ? '+0.5% edge' : '+0.5% сделка', tone: 'indigo' },
      ];
    case 'clan_citadel':
      return [
        { text: en ? '-10% fee' : '-10% ком.', tone: 'sky' },
        { text: '+1% P2P', tone: 'amber' },
        { text: '⚔️ +8% PnL', tone: 'emerald' },
      ];

    // Branch 2: Mind
    case 'clan_stress_lounge':
      return [
        { text: '+10⚡/max', tone: 'emerald' },
        { text: '+10🧠/max', tone: 'sky' },
        { text: en ? '+3⚡/day' : '+3⚡/утро', tone: 'emerald' },
        { text: en ? '⏱️-10s ⚡' : '⏱️-10с ⚡', tone: 'emerald' },
      ];
    case 'clan_mind_2':
      return [
        { text: '+12⚡/max', tone: 'emerald' },
        { text: '+12🧠/max', tone: 'sky' },
        { text: en ? '+3⚡/food' : '+3⚡/еда', tone: 'emerald' },
        { text: en ? '-3🧠/day' : '-3🧠/утро', tone: 'sky' },
        { text: en ? '⏱️-15s 🧠' : '⏱️-15с 🧠', tone: 'sky' },
      ];
    case 'clan_sleep_suite':
      return [
        { text: '+14⚡/max', tone: 'emerald' },
        { text: '+14🧠/max', tone: 'sky' },
        { text: en ? '+6⚡/sleep' : '+6⚡/сон', tone: 'emerald' },
        { text: en ? '-5🧠/sleep' : '-5🧠/сон', tone: 'sky' },
        { text: en ? '+1⚡/regen' : '+1⚡/пассив', tone: 'emerald' },
      ];
    case 'clan_vip_lounge':
      return [
        { text: '+16⚡/max', tone: 'emerald' },
        { text: '+16🧠/max', tone: 'sky' },
        { text: en ? '+5⚡/day' : '+5⚡/утро', tone: 'emerald' },
        { text: en ? '⏱️-15s 🧠' : '⏱️-15с 🧠', tone: 'sky' },
        { text: '⚔️ +4% PnL', tone: 'amber' },
      ];
    case 'clan_mind_5':
      return [
        { text: '+18⚡/max', tone: 'emerald' },
        { text: '+18🧠/max', tone: 'sky' },
        { text: en ? '+6⚡/sleep' : '+6⚡/сон', tone: 'emerald' },
        { text: en ? '-5🧠/sleep' : '-5🧠/сон', tone: 'sky' },
        { text: en ? '⏱️-10s ⚡' : '⏱️-10с ⚡', tone: 'emerald' },
        { text: en ? '⏱️-15s 🧠' : '⏱️-15с 🧠', tone: 'sky' },
        { text: en ? '-1🧠/regen' : '-1🧠/пассив', tone: 'sky' },
      ];

    // Branch 3: P2P
    case 'clan_p2p_1':
      return [{ text: '+0.6% P2P', tone: 'amber' }];
    case 'clan_p2p_desk':
      return [{ text: '+1% P2P', tone: 'amber' }];
    case 'clan_p2p_3':
      return [
        { text: '+1% P2P', tone: 'amber' },
        { text: en ? '-3🧠/sleep' : '-3🧠/сон', tone: 'sky' },
      ];
    case 'clan_p2p_4':
      return [
        { text: '+1.2% P2P', tone: 'amber' },
        { text: '⚔️ +3% PnL', tone: 'emerald' },
      ];
    case 'clan_p2p_5':
      return [
        { text: '+1.5% P2P', tone: 'amber' },
        { text: en ? '-5% fee' : '-5% ком.', tone: 'sky' },
      ];

    // Branch 4: Whales
    case 'clan_whale_1':
      return [{ text: '⚔️ +3% PnL', tone: 'emerald' }];
    case 'clan_whale_2':
      return [{ text: '🐋 +6% PnL', tone: 'amber' }];
    case 'clan_whale_radar':
      return [{ text: '🐋 +12% PnL', tone: 'amber' }];
    case 'clan_whale_4':
      return [{ text: '⚔️ +5% PnL', tone: 'emerald' }];
    case 'clan_whale_5':
      return [
        { text: '🐋 +12% PnL', tone: 'amber' },
        { text: '⚔️ +6% PnL', tone: 'emerald' },
      ];

    // Branch 5: Hustle / Shifts
    case 'clan_job_1':
      return [{ text: en ? '+4% jobs' : '+4% смены', tone: 'amber' }];
    case 'clan_job_2':
      return [
        { text: en ? '-5% ⚡/job' : '-5% ⚡/смен', tone: 'emerald' },
        { text: en ? '+4% jobs' : '+4% смены', tone: 'amber' },
      ];
    case 'clan_job_agency':
      return [
        { text: en ? '+8% jobs' : '+8% смены', tone: 'amber' },
        { text: en ? '-8% ⚡/job' : '-8% ⚡/смен', tone: 'emerald' },
      ];
    case 'clan_job_4':
      return [
        { text: en ? '+8% jobs' : '+8% смены', tone: 'amber' },
        { text: en ? '+3⚡/day' : '+3⚡/утро', tone: 'emerald' },
      ];
    case 'clan_job_5':
      return [
        { text: en ? '+10% jobs' : '+10% смены', tone: 'amber' },
        { text: en ? '-8% ⚡/job' : '-8% ⚡/смен', tone: 'emerald' },
      ];

    default:
      return [];
  }
}

export function getDonateBoostChips(boostId: DonateBoostId, lang: 'ru' | 'en'): StatChip[] {
  const en = lang === 'en';
  switch (boostId) {
    case 'boost_focus_24h':
      return [
        { text: '+25🧠/max', tone: 'sky' },
        { text: en ? '⏱️-10s 🧠' : '⏱️-10с 🧠', tone: 'sky' },
        { text: en ? '+8⚡/sleep' : '+8⚡/сон', tone: 'emerald' },
        { text: en ? '+4⚡/food' : '+4⚡/еда', tone: 'emerald' },
      ];
    case 'boost_energy_24h':
      return [
        { text: '+25⚡/max', tone: 'emerald' },
        { text: en ? '⏱️-15s ⚡' : '⏱️-15с ⚡', tone: 'emerald' },
        { text: en ? '+6⚡/day' : '+6⚡/утро', tone: 'emerald' },
        { text: en ? '-4🧠/day' : '-4🧠/утро', tone: 'sky' },
      ];
    case 'boost_job_24h':
      return [
        { text: en ? '⏱️-20% jobs' : '⏱️-20% смены', tone: 'amber' },
        { text: en ? '+12% jobs' : '+12% смены', tone: 'amber' },
      ];
    case 'boost_trader_24h':
      return [
        { text: '+20⚡/max', tone: 'emerald' },
        { text: '+20🧠/max', tone: 'sky' },
        { text: en ? '🛡️ no panic' : '🛡️ антипаника', tone: 'indigo' },
        { text: en ? '+1% edge' : '+1% сделка', tone: 'indigo' },
      ];
    case 'boost_vip_7d':
      return [
        { text: '+35⚡/max', tone: 'emerald' },
        { text: '+35🧠/max', tone: 'sky' },
        { text: en ? '+1⚡/regen' : '+1⚡/пассив', tone: 'emerald' },
        { text: en ? '-1🧠/regen' : '-1🧠/пассив', tone: 'sky' },
        { text: en ? '⏱️-15s ⚡' : '⏱️-15с ⚡', tone: 'emerald' },
        { text: en ? '⏱️-5s 🧠' : '⏱️-5с 🧠', tone: 'sky' },
        { text: en ? '+8⚡/day' : '+8⚡/утро', tone: 'emerald' },
        { text: en ? '-5🧠/day' : '-5🧠/утро', tone: 'sky' },
        { text: en ? '+10% jobs' : '+10% смены', tone: 'amber' },
      ];
    default:
      return [];
  }
}
