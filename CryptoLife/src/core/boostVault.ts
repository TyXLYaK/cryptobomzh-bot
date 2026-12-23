import type { BoostVaultState, BoostVaultTicketId, DonateBoostId } from '../types/game';

export const BOOST_VAULT_CAPS = {
  energyPool: 120,
  antistressPool: 100,
  energyUseStep: 20,
  antistressUseStep: 20,
  dailyEnergyLimit: 100,
  dailyStressLimit: 80,
  liquidationShields: 5,
} as const;

export interface BoostVaultTicketDef {
  id: BoostVaultTicketId;
  boostId: DonateBoostId;
  hours: number;
  maxStack: number;
  maxActiveDays: number;
  icon: string;
  ruTitle: string;
  enTitle: string;
  ruEffect: string;
  enEffect: string;
  accent: 'amber' | 'sky' | 'emerald' | 'indigo' | 'purple';
}

export const BOOST_VAULT_TICKETS: readonly BoostVaultTicketDef[] = [
  {
    id: 'ticket_vip_24h',
    boostId: 'boost_vip_7d',
    hours: 24,
    maxStack: 7,
    maxActiveDays: 14,
    icon: '⭐',
    ruTitle: 'VIP-комфорт (24ч)',
    enTitle: 'VIP Comfort (24h)',
    ruEffect: '+35⚡/+35🧠 макс | +1⚡/+1🧠 пассив | -4% ком.',
    enEffect: '+35⚡/+35🧠 max | +1⚡/+1🧠 regen | -4% fee',
    accent: 'amber',
  },
  {
    id: 'ticket_trader_24h',
    boostId: 'boost_trader_24h',
    hours: 24,
    maxStack: 5,
    maxActiveDays: 7,
    icon: '📊',
    ruTitle: 'Терминал PRO-пасс (24ч)',
    enTitle: 'Terminal PRO Pass (24h)',
    ruEffect: '+20⚡/+20🧠 макс | -15% спред | -5% ком.',
    enEffect: '+20⚡/+20🧠 max | -15% slip | -5% fee',
    accent: 'emerald',
  },
  {
    id: 'ticket_energy_24h',
    boostId: 'boost_energy_24h',
    hours: 24,
    maxStack: 5,
    maxActiveDays: 7,
    icon: '🔋',
    ruTitle: 'Энерго-резерв (24ч)',
    enTitle: 'Energy Reserve (24h)',
    ruEffect: '+25⚡/макс | ⏱️-15с ⚡ | +6⚡/+4🧠 утро',
    enEffect: '+25⚡/max | ⏱️-15s ⚡ | +6⚡/+4🧠 day',
    accent: 'sky',
  },
  {
    id: 'ticket_focus_24h',
    boostId: 'boost_focus_24h',
    hours: 24,
    maxStack: 5,
    maxActiveDays: 7,
    icon: '🧠',
    ruTitle: 'Антистресс-пропуск (24ч)',
    enTitle: 'Calm Stress Pass (24h)',
    ruEffect: '+25🧠/макс | ⏱️-10с 🧠 | +8⚡/сон | +4⚡/еда',
    enEffect: '+25🧠/max | ⏱️-10s 🧠 | +8⚡/sleep | +4⚡/food',
    accent: 'purple',
  },
  {
    id: 'ticket_job_24h',
    boostId: 'boost_job_24h',
    hours: 24,
    maxStack: 5,
    maxActiveDays: 7,
    icon: '⚡',
    ruTitle: 'Ритм трейдера (24ч)',
    enTitle: 'Trader Rhythm (24h)',
    ruEffect: '+1% P2P | -3% ком. | +4⚡/еда | +4🧠/сон',
    enEffect: '+1% P2P | -3% fee | +4⚡/food | +4🧠/sleep',
    accent: 'indigo',
  },
] as const;

export const BOOST_VAULT_TICKET_BY_ID: Record<BoostVaultTicketId, BoostVaultTicketDef> =
  BOOST_VAULT_TICKETS.reduce(
    (acc, def) => {
      acc[def.id] = def;
      return acc;
    },
    {} as Record<BoostVaultTicketId, BoostVaultTicketDef>
  );

export const BOOST_ID_TO_TICKET_ID: Record<DonateBoostId, BoostVaultTicketId> = {
  boost_vip_7d: 'ticket_vip_24h',
  boost_trader_24h: 'ticket_trader_24h',
  boost_energy_24h: 'ticket_energy_24h',
  boost_focus_24h: 'ticket_focus_24h',
  boost_job_24h: 'ticket_job_24h',
};

export const VALID_VAULT_TICKET_IDS: readonly BoostVaultTicketId[] = BOOST_VAULT_TICKETS.map(
  (t) => t.id
);

export function getVaultDateKey(nowMs = Date.now()): string {
  const d = new Date(Number.isFinite(nowMs) ? nowMs : Date.now());
  return d.toISOString().slice(0, 10);
}

export function createInitialBoostVault(nowMs = Date.now()): BoostVaultState {
  return {
    energyPool: 0,
    antistressPool: 0,
    tickets: {},
    liquidationShields: 0,
    dailyUsedDate: getVaultDateKey(nowMs),
    dailyEnergyUsed: 0,
    dailyStressUsed: 0,
  };
}

export function normalizeBoostVault(raw: unknown, nowMs = Date.now()): BoostVaultState {
  const today = getVaultDateKey(nowMs);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createInitialBoostVault(nowMs);
  }
  const obj = raw as Record<string, unknown>;
  const energyPool = Math.max(
    0,
    Math.min(BOOST_VAULT_CAPS.energyPool, Math.floor(Number(obj.energyPool) || 0))
  );
  const antistressPool = Math.max(
    0,
    Math.min(BOOST_VAULT_CAPS.antistressPool, Math.floor(Number(obj.antistressPool) || 0))
  );
  const liquidationShields = Math.max(
    0,
    Math.min(BOOST_VAULT_CAPS.liquidationShields, Math.floor(Number(obj.liquidationShields) || 0))
  );

  const tickets: Partial<Record<BoostVaultTicketId, number>> = {};
  const rawTickets =
    obj.tickets && typeof obj.tickets === 'object' && !Array.isArray(obj.tickets)
      ? (obj.tickets as Record<string, unknown>)
      : {};
  for (const def of BOOST_VAULT_TICKETS) {
    const count = Math.max(0, Math.min(def.maxStack, Math.floor(Number(rawTickets[def.id]) || 0)));
    if (count > 0) {
      tickets[def.id] = count;
    }
  }

  const rawDate = typeof obj.dailyUsedDate === 'string' && obj.dailyUsedDate ? obj.dailyUsedDate : today;
  const sameDay = rawDate === today;
  const dailyEnergyUsed = sameDay
    ? Math.max(0, Math.min(BOOST_VAULT_CAPS.dailyEnergyLimit, Math.floor(Number(obj.dailyEnergyUsed) || 0)))
    : 0;
  const dailyStressUsed = sameDay
    ? Math.max(0, Math.min(BOOST_VAULT_CAPS.dailyStressLimit, Math.floor(Number(obj.dailyStressUsed) || 0)))
    : 0;

  return {
    energyPool,
    antistressPool,
    tickets,
    liquidationShields,
    dailyUsedDate: today,
    dailyEnergyUsed,
    dailyStressUsed,
  };
}

export function getTotalVaultTicketsCount(vault: BoostVaultState | undefined): number {
  if (!vault?.tickets) return 0;
  let total = 0;
  for (const id of VALID_VAULT_TICKET_IDS) {
    total += Math.max(0, Math.floor(Number(vault.tickets[id]) || 0));
  }
  return total;
}

/**
 * Count of distinct usable items/charges for compact HUD badges:
 * 1 badge unit if energyPool > 0, 1 if antistressPool > 0, plus total ticket count.
 */
export function getVaultBadgeCount(vault: BoostVaultState | undefined): number {
  if (!vault) return 0;
  let count = getTotalVaultTicketsCount(vault);
  if ((vault.energyPool || 0) > 0) count += 1;
  if ((vault.antistressPool || 0) > 0) count += 1;
  if ((vault.liquidationShields || 0) > 0) count += 1;
  return count;
}

export function hasAnyVaultItems(vault: BoostVaultState | undefined): boolean {
  if (!vault) return false;
  return (
    (vault.energyPool || 0) > 0 ||
    (vault.antistressPool || 0) > 0 ||
    (vault.liquidationShields || 0) > 0 ||
    getTotalVaultTicketsCount(vault) > 0
  );
}

export interface VaultDepositInput {
  focus?: number;
  stress?: number; // negative number (e.g. -10 means 10 anti-stress)
  boostId?: DonateBoostId;
  boostHours?: number;
  liquidationShields?: number;
}

export interface VaultDepositResult {
  vault: BoostVaultState;
  storedEnergy: number;
  overflowEnergy: number;
  storedStress: number;
  overflowStress: number;
  storedTickets: number;
  overflowBoostHours: number;
  storedShields: number;
  ticketId?: BoostVaultTicketId;
}

export function depositRewardToBoostVault(
  rawVault: BoostVaultState | undefined,
  reward: VaultDepositInput,
  nowMs = Date.now()
): VaultDepositResult {
  const vault = normalizeBoostVault(rawVault, nowMs);
  const nextTickets: Partial<Record<BoostVaultTicketId, number>> = { ...vault.tickets };

  let storedEnergy = 0;
  let overflowEnergy = 0;
  const focusGain = Math.max(0, Math.round(Number(reward.focus) || 0));
  if (focusGain > 0) {
    const freeSpace = Math.max(0, BOOST_VAULT_CAPS.energyPool - vault.energyPool);
    storedEnergy = Math.min(focusGain, freeSpace);
    overflowEnergy = Math.max(0, focusGain - storedEnergy);
  }

  let storedStress = 0;
  let overflowStress = 0;
  const stressRelief = Math.max(0, Math.round(-(Number(reward.stress) || 0)));
  if (stressRelief > 0) {
    const freeSpace = Math.max(0, BOOST_VAULT_CAPS.antistressPool - vault.antistressPool);
    storedStress = Math.min(stressRelief, freeSpace);
    overflowStress = Math.max(0, stressRelief - storedStress);
  }

  let storedTickets = 0;
  let overflowBoostHours = 0;
  let ticketId: BoostVaultTicketId | undefined;
  if (reward.boostId && reward.boostHours && reward.boostHours > 0) {
    ticketId = BOOST_ID_TO_TICKET_ID[reward.boostId];
    const def = BOOST_VAULT_TICKET_BY_ID[ticketId];
    if (def) {
      const ticketsEarned = Math.max(1, Math.round(reward.boostHours / def.hours));
      const curCount = Math.max(0, Math.floor(Number(nextTickets[ticketId]) || 0));
      const freeSlots = Math.max(0, def.maxStack - curCount);
      storedTickets = Math.min(ticketsEarned, freeSlots);
      const overflowTickets = Math.max(0, ticketsEarned - storedTickets);
      overflowBoostHours = overflowTickets * def.hours;
      if (curCount + storedTickets > 0) {
        nextTickets[ticketId] = curCount + storedTickets;
      }
    }
  }

  const curShields = Math.max(0, Math.floor(Number(vault.liquidationShields) || 0));
  const shieldsAdd = Math.max(0, Math.floor(Number(reward.liquidationShields) || 0));
  const storedShields = Math.min(shieldsAdd, Math.max(0, BOOST_VAULT_CAPS.liquidationShields - curShields));

  return {
    vault: {
      ...vault,
      energyPool: vault.energyPool + storedEnergy,
      antistressPool: vault.antistressPool + storedStress,
      liquidationShields: curShields + storedShields,
      tickets: nextTickets,
    },
    storedEnergy,
    overflowEnergy,
    storedStress,
    overflowStress,
    storedTickets,
    overflowBoostHours,
    storedShields,
    ticketId,
  };
}

export function consumeLiquidationShield(
  rawVault: BoostVaultState | undefined,
  nowMs = Date.now()
): { used: boolean; vault: BoostVaultState } {
  const vault = normalizeBoostVault(rawVault, nowMs);
  const cur = Math.max(0, Math.floor(Number(vault.liquidationShields) || 0));
  if (cur <= 0) return { used: false, vault };
  return {
    used: true,
    vault: {
      ...vault,
      liquidationShields: cur - 1,
    },
  };
}
