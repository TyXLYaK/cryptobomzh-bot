import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Palette, X } from 'lucide-react';
import { DEFAULT_UI_THEME_ID, UI_THEMES } from '../core/uiThemes';
import {
  getPreviewUiThemeId,
  setPreviewUiThemeId,
  subscribePreviewUiTheme,
} from '../utils/uiPrefs';

interface ThemePreviewBarProps {
  lang: 'ru' | 'en';
  equippedThemeId?: string | null;
  /** Show compact launcher button even when no preview is active (AI Studio preview hosts only) */
  showLauncher?: boolean;
}

export const ThemePreviewBar: React.FC<ThemePreviewBarProps> = ({
  lang,
  equippedThemeId,
  showLauncher = false,
}) => {
  const en = lang === 'en';
  const [previewId, setPreviewId] = useState<string | null>(() => getPreviewUiThemeId());
  const [gridOpen, setGridOpen] = useState(false);

  useEffect(() => {
    return subscribePreviewUiTheme((nextId) => {
      setPreviewId(nextId);
      if (!nextId) setGridOpen(false);
    });
  }, []);

  const resolvedEquipped = equippedThemeId || DEFAULT_UI_THEME_ID;
  const activeId = previewId || resolvedEquipped;
  const activeIndex = Math.max(
    0,
    UI_THEMES.findIndex((t) => t.id === activeId)
  );
  const activeTheme = UI_THEMES[activeIndex] || UI_THEMES[0];

  if (!previewId && !showLauncher) return null;

  const stepTheme = (delta: number) => {
    const nextIdx = (activeIndex + delta + UI_THEMES.length) % UI_THEMES.length;
    setPreviewUiThemeId(UI_THEMES[nextIdx].id);
  };

  if (!previewId) {
    return (
      <button
        type="button"
        onClick={() => {
          setPreviewUiThemeId(activeTheme.id);
          setGridOpen(true);
        }}
        className="fixed right-3 bottom-[calc(70px+env(safe-area-inset-bottom))] lg:bottom-4 z-[150] flex items-center gap-1.5 px-3 min-h-[38px] rounded-2xl bg-[#0c101b]/95 border border-slate-700/90 text-slate-100 text-xs font-bold shadow-2xl backdrop-blur-md hover:border-emerald-400/60 active:scale-[0.97] transition"
      >
        <Palette className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>{en ? `Themes (${UI_THEMES.length})` : `Темы (${UI_THEMES.length})`}</span>
      </button>
    );
  }

  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(70px+env(safe-area-inset-bottom))] lg:bottom-4 z-[150] w-[min(calc(100vw-20px),440px)] flex flex-col items-center gap-2 pointer-events-none">
      {gridOpen && (
        <div className="pointer-events-auto w-full rounded-2xl bg-[#0c101b]/98 border border-slate-700/90 p-2.5 shadow-2xl backdrop-blur-md">
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 max-h-[46vh] overflow-y-auto custom-scroll">
            {UI_THEMES.map((t) => {
              const isCurrent = t.id === activeId;
              const [canvasHex, cardHex, accentHex, borderHex] = t.swatches;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPreviewUiThemeId(t.id)}
                  className={`rounded-xl p-1.5 border text-left transition flex flex-col gap-1 ${
                    isCurrent
                      ? 'bg-[#111626] border-emerald-400/80'
                      : 'bg-[#070a12] border-slate-800 hover:border-slate-600'
                  }`}
                >
                  <div
                    data-theme-preview="1"
                    className="w-full h-7 rounded-lg border px-1.5 flex items-center justify-between"
                    style={{ background: t.previewBg, borderColor: borderHex }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/20"
                      style={{ backgroundColor: accentHex }}
                    />
                    <div className="flex items-center gap-0.5">
                      <span
                        className="w-2 h-2 rounded-sm border border-white/15"
                        style={{ backgroundColor: canvasHex }}
                      />
                      <span
                        className="w-2 h-2 rounded-sm border border-white/15"
                        style={{ backgroundColor: cardHex }}
                      />
                    </div>
                  </div>
                  <div className="text-[10px] font-bold text-slate-100 leading-tight truncate">
                    {t.icon} {en ? t.enTitle : t.ruTitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="pointer-events-auto flex items-center gap-1 rounded-2xl bg-[#0c101b]/95 border border-slate-700/90 p-1 shadow-2xl backdrop-blur-md">
        <button
          type="button"
          onClick={() => stepTheme(-1)}
          aria-label={en ? 'Previous theme' : 'Предыдущая тема'}
          className="w-9 h-9 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 flex items-center justify-center shrink-0 transition"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setGridOpen((v) => !v)}
          className="min-w-0 max-w-[230px] px-2.5 h-9 rounded-xl hover:bg-slate-800/70 flex items-center gap-2 transition"
        >
          <span
            data-theme-preview="1"
            className="w-3.5 h-3.5 rounded-full border shrink-0"
            style={{
              backgroundColor: activeTheme.swatches[2],
              borderColor: activeTheme.swatches[3],
            }}
          />
          <span className="text-xs font-extrabold text-white truncate">
            {activeTheme.icon} {en ? activeTheme.enTitle : activeTheme.ruTitle}
          </span>
          <span className="text-[10.5px] font-mono-num text-slate-400 shrink-0">
            {activeIndex + 1}/{UI_THEMES.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => stepTheme(1)}
          aria-label={en ? 'Next theme' : 'Следующая тема'}
          className="w-9 h-9 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-100 flex items-center justify-center shrink-0 transition"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            setGridOpen(false);
            setPreviewUiThemeId(null);
          }}
          aria-label={en ? 'Exit theme preview' : 'Закрыть примерку'}
          className="w-9 h-9 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-rose-200 flex items-center justify-center shrink-0 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
