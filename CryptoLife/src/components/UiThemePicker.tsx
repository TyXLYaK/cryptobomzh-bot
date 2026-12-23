import React, { useEffect, useState } from 'react';
import { Check, Crown, Eye, Lock, RotateCcw, Sparkles } from 'lucide-react';
import {
  DEFAULT_UI_THEME_ID,
  getUiThemeDef,
  normalizeUnlockedUiThemes,
  UI_THEMES,
  type UiThemeDef,
} from '../core/uiThemes';
import type { GameState } from '../types/game';
import {
  getPreviewUiThemeId,
  setPreviewUiThemeId,
  subscribePreviewUiTheme,
} from '../utils/uiPrefs';

interface UiThemePickerProps {
  state: GameState;
  onEquipTheme: (themeId: string) => void;
  onBuyCashTheme: (themeId: string) => void;
  onOpenPremiumThemes?: () => void;
  compact?: boolean;
}

const RARITY_TEXT: Record<UiThemeDef['rarity'], string> = {
  rare: 'text-sky-300',
  epic: 'text-fuchsia-300',
  legend: 'text-amber-300',
  mythic: 'text-amber-200',
};

export const UiThemePicker: React.FC<UiThemePickerProps> = ({
  state,
  onEquipTheme,
  onBuyCashTheme,
  onOpenPremiumThemes,
  compact = false,
}) => {
  const en = state.lang === 'en';
  const unlockedList = normalizeUnlockedUiThemes(state.unlockedUiThemes);
  const unlockedSet = new Set(unlockedList);
  const equippedId =
    state.equippedUiThemeId && unlockedSet.has(state.equippedUiThemeId)
      ? state.equippedUiThemeId
      : DEFAULT_UI_THEME_ID;

  const [previewId, setPreviewIdState] = useState<string | null>(() => getPreviewUiThemeId());

  useEffect(() => {
    return subscribePreviewUiTheme((nextId) => setPreviewIdState(nextId));
  }, []);

  const setPreviewId = (nextId: string | null) => {
    setPreviewUiThemeId(nextId);
  };

  const freeThemes = UI_THEMES.filter((t) => t.tier === 'free');
  const cashThemes = UI_THEMES.filter((t) => t.tier === 'cash');
  const starsThemes = UI_THEMES.filter((t) => t.tier === 'stars');

  const previewDef = previewId ? getUiThemeDef(previewId) : null;
  const ownedTotal = UI_THEMES.filter((t) => unlockedSet.has(t.id)).length;

  const handleTogglePreview = (id: string) => {
    setPreviewId(previewId === id ? null : id);
  };

  const renderCard = (theme: UiThemeDef) => {
    const owned = unlockedSet.has(theme.id);
    const equipped = equippedId === theme.id;
    const previewing = previewId === theme.id;
    const [canvasHex, cardHex, accentHex, borderHex] = theme.swatches;
    const canAffordCash =
      theme.tier === 'cash' && typeof theme.priceUsd === 'number' && state.balance >= theme.priceUsd;

    return (
      <div
        key={theme.id}
        className={`rounded-2xl bg-[#070a12] border p-2.5 flex flex-col justify-between gap-2 transition ${
          equipped
            ? 'border-emerald-400/60'
            : previewing
              ? 'border-amber-400/70'
              : 'border-slate-800/90 hover:border-slate-700/90'
        }`}
      >
        {/* Mini visual terminal preview — tap to live-preview on whole app */}
        <button
          type="button"
          onClick={() => {
            if (owned) {
              setPreviewId(null);
              if (!equipped) onEquipTheme(theme.id);
            } else {
              handleTogglePreview(theme.id);
            }
          }}
          className="w-full text-left space-y-2 group"
        >
          <div
            data-theme-preview="1"
            className="relative w-full h-16 rounded-xl p-2 flex flex-col justify-between overflow-hidden border transition group-active:scale-[0.98]"
            style={{ background: theme.previewBg, borderColor: borderHex }}
          >
            {/* Top simulated status strip */}
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: accentHex }}
                />
                <span
                  className="h-1.5 w-8 rounded-full"
                  style={{ backgroundColor: theme.isLight ? 'rgba(15,23,42,0.34)' : 'rgba(255,255,255,0.34)' }}
                />
              </div>
              {!owned && (
                <span
                  className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded"
                  style={{
                    backgroundColor: theme.isLight ? 'rgba(15,23,42,0.1)' : 'rgba(0,0,0,0.52)',
                    color: theme.isLight ? '#0f172a' : '#f1f5f9',
                  }}
                >
                  <Eye className="w-2.5 h-2.5" />
                  <span>{previewing ? (en ? 'Live' : 'Эфир') : (en ? 'Try' : 'Вид')}</span>
                </span>
              )}
              {equipped && (
                <span
                  className="inline-flex items-center gap-0.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded"
                  style={{
                    backgroundColor: theme.isLight ? 'rgba(5,150,105,0.16)' : 'rgba(0,0,0,0.6)',
                    color: theme.isLight ? '#047857' : '#6ee7b7',
                  }}
                >
                  <Check className="w-2.5 h-2.5" />
                </span>
              )}
            </div>

            {/* Bottom simulated card + chart bars */}
            <div className="flex items-end justify-between gap-1.5">
              <div
                className="flex-1 h-5 rounded-md border px-1.5 flex items-center gap-1"
                style={{ backgroundColor: cardHex, borderColor: borderHex }}
              >
                <span className="h-1 w-6 rounded-full" style={{ backgroundColor: accentHex }} />
                <span
                  className="h-1 w-4 rounded-full"
                  style={{ backgroundColor: theme.isLight ? 'rgba(15,23,42,0.22)' : 'rgba(255,255,255,0.24)' }}
                />
              </div>
              <div
                className="w-5 h-5 rounded-md border flex items-center justify-center text-[10px]"
                style={{ backgroundColor: canvasHex, borderColor: borderHex }}
              >
                {theme.icon}
              </div>
            </div>
          </div>

          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-extrabold text-white truncate">
                {en ? theme.enTitle : theme.ruTitle}
              </span>
              {theme.tier === 'stars' && (
                <span className={`text-[10px] font-bold shrink-0 ${RARITY_TEXT[theme.rarity]}`}>
                  {en ? theme.enTag : theme.ruTag}
                </span>
              )}
            </div>
            {!compact && (
              <p className="text-[10.5px] text-slate-400 leading-snug line-clamp-2">
                {en ? theme.enDesc : theme.ruDesc}
              </p>
            )}
          </div>
        </button>

        {/* Action CTA */}
        {owned ? (
          <button
            type="button"
            disabled={equipped}
            onClick={() => {
              setPreviewId(null);
              onEquipTheme(theme.id);
            }}
            className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition whitespace-nowrap ${
              equipped
                ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-white'
            }`}
          >
            {equipped && <Check className="w-3.5 h-3.5 shrink-0" />}
            <span>
              {equipped
                ? en
                  ? 'Active'
                  : 'Активна'
                : en
                  ? 'Apply'
                  : 'Применить'}
            </span>
          </button>
        ) : theme.tier === 'cash' ? (
          <button
            type="button"
            disabled={!canAffordCash}
            onClick={() => {
              setPreviewId(null);
              onBuyCashTheme(theme.id);
            }}
            className={`w-full min-h-[38px] px-2.5 rounded-xl border text-xs font-extrabold font-mono-num flex items-center justify-center gap-1 transition whitespace-nowrap ${
              canAffordCash
                ? 'bg-emerald-500 hover:bg-emerald-400 border-emerald-300/70 text-slate-950 shadow-[0_2px_10px_rgba(16,185,129,0.22)]'
                : 'bg-slate-900/90 border-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            {!canAffordCash && <Lock className="w-3 h-3 shrink-0" />}
            <span>${(theme.priceUsd || 0).toLocaleString()}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setPreviewId(null);
              onOpenPremiumThemes?.();
            }}
            className="w-full min-h-[38px] px-2.5 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/50 text-amber-200 text-xs font-extrabold font-mono-num flex items-center justify-center gap-1 transition whitespace-nowrap"
          >
            <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>{theme.stars} ⭐</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Live preview indicator banner */}
      {previewDef && (
        <div className="rounded-xl bg-amber-500/14 border border-amber-400/50 px-3 py-2 flex items-center justify-between gap-2">
          <div className="text-[11px] text-amber-100 font-semibold min-w-0 truncate">
            {en
              ? `Live preview: ${previewDef.enTitle}`
              : `Примерка: ${previewDef.ruTitle}`}
          </div>
          <button
            type="button"
            onClick={() => setPreviewId(null)}
            className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-[11px] font-bold flex items-center gap-1 shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{en ? 'Reset' : 'Сброс'}</span>
          </button>
        </div>
      )}

      {/* Counter + hint */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 px-0.5">
        <span className="min-w-0 truncate">
          {en
            ? 'Tap any theme to preview across the app'
            : 'Нажми на тему для примерки поверх игры'}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {!previewDef && (
            <button
              type="button"
              onClick={() => setPreviewId(equippedId)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[10.5px] font-bold transition whitespace-nowrap"
            >
              <Eye className="w-3 h-3 text-emerald-400" />
              <span>{en ? 'Preview all' : 'Листать все'}</span>
            </button>
          )}
          <span className="font-mono-num font-bold text-emerald-300 shrink-0">
            {ownedTotal}/{UI_THEMES.length}
          </span>
        </div>
      </div>

      {/* Section 1: 3 Free Base Themes */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
            {en ? 'Base Themes · Free' : 'Основные темы · Бесплатно'}
          </span>
          <span className="text-[10.5px] font-mono-num text-emerald-400 font-bold">
            {freeThemes.length}/{freeThemes.length}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {freeThemes.map((t) => renderCard(t))}
        </div>
      </div>

      {/* Section 2: 5 Cash-Purchasable Themes */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
            {en ? 'Exchange Themes · Cash ($)' : 'Темы за доллары ($)'}
          </span>
          <span className="text-[10.5px] font-mono-num text-slate-400 font-bold">
            {en ? 'Balance:' : 'Баланс:'} ${Math.floor(state.balance).toLocaleString()}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {cashThemes.map((t) => renderCard(t))}
        </div>
      </div>

      {/* Section 3: 4 Exclusive Premium Stars Themes */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1">
            <Sparkles className="w-3 h-3" />
            <span>{en ? 'Exclusive Themes · Premium' : 'Эксклюзивные темы · Премиум'}</span>
          </span>
          {onOpenPremiumThemes && (
            <button
              type="button"
              onClick={() => {
                setPreviewId(null);
                onOpenPremiumThemes();
              }}
              className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline-offset-2 hover:underline"
            >
              {en ? 'Open Premium →' : 'В Премиум →'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {starsThemes.map((t) => renderCard(t))}
        </div>
      </div>
    </div>
  );
};
