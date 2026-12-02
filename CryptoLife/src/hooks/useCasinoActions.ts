import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { CommandResult, DiceRollData, GameCommand } from '../core/commands';
import { BALANCE, WHEEL_SEGMENTS } from '../core/balance';
import { I18N } from '../data/gameData';
import type {
  Coin,
  CrashBetHistoryEntry,
  CrashRoundState,
  DiceFace,
  GameState,
  WheelSectorId,
} from '../types/game';
import {
  createCrashRound,
  formatShortTime,
  formatUsd,
  getActionFocusCost,
  getMaxStress,
  getStatusModifiers,
  SLOT_SYMBOLS,
  stepCrashRound,
} from '../utils/gameEngine';
import type { SoundKind } from '../utils/soundFx';
import { telegram } from '../utils/telegram';

interface UseCasinoActionsParams {
  stateRef: React.MutableRefObject<GameState>;
  coinsRef: React.MutableRefObject<Coin[]>;
  isCrashTabActive: boolean;
  setState: React.Dispatch<React.SetStateAction<GameState>>;
  dispatch: (cmd: GameCommand) => CommandResult;
  updateAndSave: (updater: (prev: GameState) => GameState, nextCoins?: Coin[]) => void;
  persist: (nextState: GameState, nextCoins: Coin[]) => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind, extra?: { mult?: number }) => void;
  spawnFloater: (text: string, tone: 'emerald' | 'rose' | 'amber' | 'sky') => void;
  onMaxStress?: () => void;
}

export function useCasinoActions({
  stateRef,
  coinsRef,
  isCrashTabActive,
  setState,
  dispatch,
  updateAndSave,
  persist,
  notify,
  playSfx,
  spawnFloater,
  onMaxStress,
}: UseCasinoActionsParams) {
  const [crashRound, setCrashRound] = useState<CrashRoundState>(() =>
    createCrashRound(Math.floor(Date.now() / 15000), Date.now())
  );
  const [reels, setReels] = useState<[string, string, string]>(['🍒', '🍋', '💎']);
  const [reelWin, setReelWin] = useState(false);
  const [lastMinesReveal, setLastMinesReveal] = useState<{
    mines: number[];
    explodedIdx: number | null;
    won: boolean;
  } | null>(null);
  const [lastDiceRoll, setLastDiceRoll] = useState<DiceRollData | null>(null);
  const [diceHistory, setDiceHistory] = useState<DiceRollData[]>([]);
  const [diceFace, setDiceFace] = useState<DiceFace>(6);
  const [diceRolling, setDiceRolling] = useState(false);
  const [wheelRotationDeg, setWheelRotationDeg] = useState(0);
  const [wheelSelectedSector, setWheelSelectedSector] = useState<WheelSectorId>('bull');
  const [wheelResult, setWheelResult] = useState<{
    landedSector: WheelSectorId;
    won: boolean;
    mult: number;
    payout: number;
  } | null>(null);

  const crashRef = useRef(crashRound);

  const slotIntervalRef = useRef<number | null>(null);
  const slotTimeoutRef = useRef<number | null>(null);
  const diceIntervalRef = useRef<number | null>(null);
  const diceTimeoutRef = useRef<number | null>(null);
  const wheelTimeoutRef = useRef<number | null>(null);
  const lastCrashTickStepRef = useRef(0);
  const lastCrashPhaseRef = useRef(crashRound.phase);

  useEffect(() => {
    return () => {
      if (slotIntervalRef.current) window.clearInterval(slotIntervalRef.current);
      if (slotTimeoutRef.current) window.clearTimeout(slotTimeoutRef.current);
      if (diceIntervalRef.current) window.clearInterval(diceIntervalRef.current);
      if (diceTimeoutRef.current) window.clearTimeout(diceTimeoutRef.current);
      if (wheelTimeoutRef.current) window.clearTimeout(wheelTimeoutRef.current);
    };
  }, []);

  // Immediately sync visible Crash UI whenever the player switches into the Crash tab
  useEffect(() => {
    if (!isCrashTabActive) return;
    const synced = stepCrashRound(crashRef.current, Date.now());
    crashRef.current = synced;
    setCrashRound(synced);
  }, [isCrashTabActive]);

  // Adaptive Crash loop: 50ms smooth updates on Crash tab (or active bet), 500ms silent background progression otherwise
  useEffect(() => {
    const tickMs = isCrashTabActive ? 50 : 250;
    const id = window.setInterval(() => {
      const now = Date.now();
      const prevRound = crashRef.current;
      const nextRound = stepCrashRound(prevRound, now);
      crashRef.current = nextRound;

      const s = stateRef.current;
      const inCrashTab = s.activeTab === 'casino' && s.casinoMode === 'crash';
      const hasActiveBet = Boolean(s.crashBet && !s.crashBet.cashedOut);
      const phaseChanged = nextRound.phase !== lastCrashPhaseRef.current;

      // Only trigger a React render when Crash UI is visible or round phase transitions with an active bet
      if (inCrashTab || (phaseChanged && hasActiveBet)) {
        setCrashRound(nextRound);
      }

      if (s.gameOverReason) return;

      if (phaseChanged) {
        lastCrashPhaseRef.current = nextRound.phase;

        if (nextRound.phase === 'flying') {
          lastCrashTickStepRef.current = 0;
          if (inCrashTab) playSfx('crash_launch');
        } else if (nextRound.phase === 'crashed') {
          const hasLostBet =
            s.crashBet && s.crashBet.roundId === nextRound.roundId && !s.crashBet.cashedOut;
          if (hasLostBet && s.crashBet) {
            const lostStake = s.crashBet.stake;
            const m = getStatusModifiers(s);
            const shieldMult = s.upgrades.stress_shield ? 0.85 : 1;
            const stressGain = Math.max(
              2,
              Math.round((2 + m.casinoLossStress) * shieldMult * m.stressGainMult)
            );
            setState((prev) => {
              const lossEntry: CrashBetHistoryEntry = {
                id: `cb_${nextRound.roundId}_${Date.now()}`,
                roundId: nextRound.roundId,
                stake: lostStake,
                outcome: 'loss',
                cashoutMult: null,
                crashPoint: nextRound.crashPoint,
                payout: 0,
                pnlUsd: Number((-lostStake).toFixed(2)),
                day: prev.day,
                time: formatShortTime(),
              };
              const updated: GameState = {
                ...prev,
                stress: Math.min(getMaxStress(prev), Math.round(prev.stress + stressGain)),
                crashBet: null,
                crashLastSettledRoundId: nextRound.roundId,
                crashHistory: [nextRound.crashPoint, ...prev.crashHistory].slice(0, 10),
                crashBetHistory: [lossEntry, ...prev.crashBetHistory].slice(0, 25),
              };
              stateRef.current = updated;
              persist(updated, coinsRef.current);
              return updated;
            });
            playSfx('crash_dump');
            telegram.haptic('error');
            notify(
              s.lang === 'en'
                ? `Crashed at ${nextRound.crashPoint.toFixed(2)}x (-${formatUsd(lostStake)})`
                : `Обвал на ${nextRound.crashPoint.toFixed(2)}x (-${formatUsd(lostStake)})`
            );
          } else {
            if (inCrashTab) playSfx('crash_dump');
            // Avoid unnecessary React state updates when away from Crash tab and no bet/history backfill is pending
            const needsBackfill = s.crashBetHistory.some(
              (entry) => entry.roundId === nextRound.roundId && entry.crashPoint === null
            );
            const hasStaleCashedBet = Boolean(s.crashBet && s.crashBet.cashedOut);
            if (inCrashTab || needsBackfill || hasStaleCashedBet) {
              setState((prev) => {
                const hasBackfill = prev.crashBetHistory.some(
                  (entry) => entry.roundId === nextRound.roundId && entry.crashPoint === null
                );
                const nextBetHistory = hasBackfill
                  ? prev.crashBetHistory.map((entry) =>
                      entry.roundId === nextRound.roundId && entry.crashPoint === null
                        ? { ...entry, crashPoint: nextRound.crashPoint }
                        : entry
                    )
                  : prev.crashBetHistory;
                const updated: GameState = {
                  ...prev,
                  crashBet: prev.crashBet && prev.crashBet.cashedOut ? null : prev.crashBet,
                  crashLastSettledRoundId: nextRound.roundId,
                  crashHistory: [nextRound.crashPoint, ...prev.crashHistory].slice(0, 10),
                  crashBetHistory: nextBetHistory,
                };
                stateRef.current = updated;
                if (hasBackfill) persist(updated, coinsRef.current);
                return updated;
              });
            }
          }
        }
      } else if (nextRound.phase === 'flying' && inCrashTab) {
        const tickStep = Math.floor(Math.max(1.0, nextRound.multiplier) * 4);
        if (tickStep > lastCrashTickStepRef.current) {
          lastCrashTickStepRef.current = tickStep;
          playSfx('crash_tick', { mult: nextRound.multiplier });
        }
      }
    }, tickMs);

    return () => window.clearInterval(id);
  }, [coinsRef, isCrashTabActive, notify, persist, playSfx, setState, stateRef]);

  const handleSpinSlots = () => {
    const started = dispatch({ type: 'slotsStart', bet: stateRef.current.bet });
    if (!started.ok || !started.slots) return;
    const { reels: finalReels, mult, bet } = started.slots;
    setReelWin(false);
    slotIntervalRef.current = window.setInterval(() => {
      playSfx('spin');
      setReels([
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
        SLOT_SYMBOLS[Math.floor(Math.random() * SLOT_SYMBOLS.length)],
      ]);
    }, BALANCE.slots.reelTickMs);

    slotTimeoutRef.current = window.setTimeout(() => {
      if (slotIntervalRef.current) window.clearInterval(slotIntervalRef.current);
      setReels(finalReels);
      setReelWin(mult > 0);
      dispatch({ type: 'slotsSettle', bet, mult });
    }, BALANCE.slots.spinDurationMs);
  };

  const handleStartMines = (minesCount: number) => {
    setLastMinesReveal(null);
    dispatch({ type: 'minesStart', bet: stateRef.current.bet, minesCount });
  };

  const handlePickMine = (index: number) => {
    const res = dispatch({ type: 'minesPick', index });
    if (res.ok && res.mines?.mineIndices) {
      setLastMinesReveal({
        mines: res.mines.mineIndices,
        explodedIdx: res.mines.hitMine ? res.mines.index : null,
        won: !res.mines.hitMine,
      });
    }
  };

  const handleCashoutMines = () => {
    const res = dispatch({ type: 'minesCashout' });
    if (res.ok && res.mines?.mineIndices) {
      setLastMinesReveal({
        mines: res.mines.mineIndices,
        explodedIdx: null,
        won: true,
      });
    }
  };

  const handleRollDice = (faces: DiceFace[]) => {
    const started = dispatch({ type: 'diceStart', bet: stateRef.current.bet, faces });
    if (!started.ok || !started.dice) return;
    const rollData = started.dice;
    setDiceRolling(true);

    if (diceIntervalRef.current) window.clearInterval(diceIntervalRef.current);
    if (diceTimeoutRef.current) window.clearTimeout(diceTimeoutRef.current);

    diceIntervalRef.current = window.setInterval(() => {
      setDiceFace((prev) => {
        const candidates = BALANCE.dice.faces.filter((f) => f !== prev);
        return candidates[Math.floor(Math.random() * candidates.length)];
      });
    }, 80);

    diceTimeoutRef.current = window.setTimeout(() => {
      if (diceIntervalRef.current) {
        window.clearInterval(diceIntervalRef.current);
        diceIntervalRef.current = null;
      }
      setDiceFace(rollData.roll);
      setDiceRolling(false);
      setLastDiceRoll(rollData);
      setDiceHistory((prev) => [rollData, ...prev].slice(0, 10));
      dispatch({ type: 'diceSettle', bet: rollData.bet, mult: rollData.mult });
    }, BALANCE.dice.rollDurationMs);
  };

  const handleSelectWheelSector = (sector: WheelSectorId) => {
    if (stateRef.current.spinning) return;
    playSfx('click');
    setWheelResult(null);
    setWheelSelectedSector(sector);
  };

  const handleSpinWheel = () => {
    const started = dispatch({
      type: 'wheelStart',
      bet: stateRef.current.bet,
      sector: wheelSelectedSector,
    });
    if (!started.ok || !started.wheel) return;
    const { segmentIndex, landedSector, mult, bet } = started.wheel;
    setWheelResult(null);

    const segAngle = 360 / WHEEL_SEGMENTS.length;
    setWheelRotationDeg((prev) => {
      const currentMod = ((prev % 360) + 360) % 360;
      const targetMod = (360 - ((segmentIndex * segAngle) % 360)) % 360;
      const delta = (targetMod - currentMod + 360) % 360;
      return prev + 360 * 5 + delta;
    });

    if (wheelTimeoutRef.current) window.clearTimeout(wheelTimeoutRef.current);
    wheelTimeoutRef.current = window.setTimeout(() => {
      dispatch({ type: 'wheelSettle', bet, mult });
      setWheelResult({
        landedSector,
        won: mult > 0,
        mult,
        payout: Number((bet * mult).toFixed(2)),
      });
    }, BALANCE.wheel.spinDurationMs);
  };

  const handleCrashAction = () => {
    const curState = stateRef.current;
    if (curState.gameOverReason) return;
    if (curState.activeSideJob) {
      playSfx('loss');
      notify(
        curState.lang === 'en'
          ? 'On shift! Only chat is available while working.'
          : 'Ты на смене! Пока работаешь, доступен только чат.'
      );
      return;
    }
    if (curState.sleepSecLeft > 0) {
      playSfx('loss');
      notify(curState.lang === 'en' ? 'Finish resting first!' : 'Сначала выспись!');
      return;
    }
    if (curState.spinning) return;
    if (crashRound.phase === 'betting') {
      const stake = Math.max(1, Math.min(100, Math.round(Number(curState.crashBetAmount) || 25)));
      const betResult: {
        status: 'placed' | 'maxStress' | 'noMoney' | 'noFocus' | 'ignored';
        focusCost: number;
        curFocus: number;
      } = {
        status: 'ignored',
        focusCost: BALANCE.focusCosts.casinoSpin,
        curFocus: curState.focus,
      };
      updateAndSave((s) => {
        if (s.gameOverReason || s.activeSideJob || s.sleepSecLeft > 0 || s.spinning) return s;
        if (s.crashBet && s.crashBet.roundId === crashRound.roundId) return s;
        if (s.stress >= getMaxStress(s)) {
          betResult.status = 'maxStress';
          return s;
        }
        if (s.balance < stake) {
          betResult.status = 'noMoney';
          return s;
        }
        const focusCost = getActionFocusCost(s, BALANCE.focusCosts.casinoSpin);
        betResult.focusCost = focusCost;
        betResult.curFocus = s.focus;
        if (s.focus < focusCost) {
          betResult.status = 'noFocus';
          return s;
        }
        betResult.status = 'placed';
        return {
          ...s,
          balance: Number((s.balance - stake).toFixed(2)),
          focus: Math.max(0, s.focus - focusCost),
          crashBet: {
            roundId: crashRound.roundId,
            stake,
            cashedOut: false,
            cashoutMult: 0,
            payout: 0,
          },
        };
      });
      if (betResult.status === 'maxStress') {
        playSfx('loss');
        telegram.haptic('error');
        if (onMaxStress) {
          onMaxStress();
        } else {
          notify(
            curState.lang === 'en'
              ? 'Your hands are shaking, you need to relieve tension (Lower your stress level)'
              : 'У вас трясутся руки, нужно снять напряжение (Понизьте уровень стресса)'
          );
        }
      } else if (betResult.status === 'noMoney') {
        playSfx('loss');
        notify(I18N[curState.lang].noMoney);
      } else if (betResult.status === 'noFocus') {
        playSfx('loss');
        const curInt = Math.floor(Math.max(0, betResult.curFocus));
        notify(
          curState.lang === 'en'
            ? `Not enough focus (need ${betResult.focusCost}⚡, have ${curInt}⚡). Rest or use Shop items.`
            : `Не хватает фокуса (нужно ${betResult.focusCost}⚡, сейчас ${curInt}⚡). Отдохните или поешьте в Магазине.`
        );
      } else if (betResult.status === 'placed') {
        playSfx('crash_bet');
        telegram.haptic('light');
        notify(
          curState.lang === 'en'
            ? `Bet $${stake} locked for #${crashRound.roundId}`
            : `Ставка $${stake} принята на #${crashRound.roundId}`
        );
      }
      return;
    }

    if (crashRound.phase === 'flying') {
      const mult = Math.max(1.0, Math.min(crashRound.multiplier, crashRound.crashPoint));
      const cashoutResult: { payout: number | null } = { payout: null };
      updateAndSave((s) => {
        if (
          s.gameOverReason ||
          s.activeSideJob ||
          s.sleepSecLeft > 0 ||
          s.spinning ||
          !s.crashBet ||
          s.crashBet.roundId !== crashRound.roundId ||
          s.crashBet.cashedOut
        ) {
          return s;
        }
        const stake = s.crashBet.stake;
        const payout = Number((stake * mult).toFixed(2));
        const pnlUsd = Number((payout - stake).toFixed(2));
        const stressDrop = mult >= 3.0 ? 4 : mult >= 1.8 ? 3 : 2;
        cashoutResult.payout = payout;
        const winEntry: CrashBetHistoryEntry = {
          id: `cb_${crashRound.roundId}_${Date.now()}`,
          roundId: crashRound.roundId,
          stake,
          outcome: 'win',
          cashoutMult: Number(mult.toFixed(2)),
          crashPoint: null,
          payout,
          pnlUsd,
          day: s.day,
          time: formatShortTime(),
        };
        return {
          ...s,
          balance: Number((s.balance + payout).toFixed(2)),
          stress: Math.max(0, Math.round(s.stress - stressDrop)),
          crashBet: { ...s.crashBet, cashedOut: true, cashoutMult: mult, payout },
          crashBetHistory: [winEntry, ...s.crashBetHistory].slice(0, 25),
        };
      });
      if (cashoutResult.payout !== null) {
        playSfx('crash_cashout');
        telegram.haptic('success');
        spawnFloater(`+${formatUsd(cashoutResult.payout)}`, 'emerald');
        notify(`${mult.toFixed(2)}x → +${formatUsd(cashoutResult.payout)}`);
      }
    }
  };

  return {
    crashRound,
    reels,
    reelWin,
    lastMinesReveal,
    lastDiceRoll,
    diceHistory,
    diceFace,
    diceRolling,
    wheelRotationDeg,
    wheelSelectedSector,
    wheelResult,
    handleSpinSlots,
    handleStartMines,
    handlePickMine,
    handleCashoutMines,
    handleRollDice,
    handleSelectWheelSector,
    handleSpinWheel,
    handleCrashAction,
  };
}
