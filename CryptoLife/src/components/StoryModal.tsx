import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  MapPin,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { getStageArt } from '../data/stageArt';
import {
  getUnlockedStoryChapters,
  isStoryChapterUnlocked,
  STORY_CHAPTERS,
  type StoryChapter,
  type StoryChoice,
  type StoryMood,
} from '../data/storyData';
import type { GameState } from '../types/game';

interface StoryModalProps {
  open: boolean;
  state: GameState;
  initialChapter: StoryChapter | null;
  onMarkSeen: (storyId: string) => void;
  onFinishToMarket?: (storyId: string) => void;
  onClose: () => void;
}

const MOOD_META: Record<
  StoryMood,
  {
    ring: string;
    bg: string;
    badgeRu: string;
    badgeEn: string;
    textAccent: string;
  }
> = {
  sad: {
    ring: 'border-sky-400/50 shadow-[0_0_20px_rgba(56,189,248,0.18)]',
    bg: 'from-sky-500/20 to-slate-900',
    badgeRu: 'На дне, но не сломлен',
    badgeEn: 'Down, Not Out',
    textAccent: 'text-sky-300',
  },
  determined: {
    ring: 'border-amber-400/60 shadow-[0_0_20px_rgba(251,191,36,0.2)]',
    bg: 'from-amber-500/20 to-slate-900',
    badgeRu: 'Боевой настрой',
    badgeEn: 'Locked In',
    textAccent: 'text-amber-300',
  },
  happy: {
    ring: 'border-emerald-400/60 shadow-[0_0_20px_rgba(52,211,153,0.2)]',
    bg: 'from-emerald-500/20 to-slate-900',
    badgeRu: 'Позитивный сдвиг',
    badgeEn: 'Good Vibes',
    textAccent: 'text-emerald-300',
  },
  proud: {
    ring: 'border-indigo-400/60 shadow-[0_0_20px_rgba(129,140,248,0.22)]',
    bg: 'from-indigo-500/20 to-slate-900',
    badgeRu: 'Уверенный рост',
    badgeEn: 'Leveling Up',
    textAccent: 'text-indigo-300',
  },
  wealthy: {
    ring: 'border-amber-300/75 shadow-[0_0_24px_rgba(251,191,36,0.28)]',
    bg: 'from-amber-400/25 via-emerald-500/15 to-slate-900',
    badgeRu: 'Статус легенды',
    badgeEn: 'Legend Status',
    textAccent: 'text-amber-200',
  },
};

export const StoryModal: React.FC<StoryModalProps> = ({
  open,
  state,
  initialChapter,
  onMarkSeen,
  onFinishToMarket,
  onClose,
}) => {
  const en = state.lang === 'en';
  const unlockedChapters = getUnlockedStoryChapters(state);
  const seenSet = new Set(Array.isArray(state.storySeenIds) ? state.storySeenIds : []);

  const [activeChapter, setActiveChapter] = useState<StoryChapter | null>(initialChapter);
  const [slideIdx, setSlideIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'reader' | 'archive'>(initialChapter ? 'reader' : 'archive');
  const [typedLen, setTypedLen] = useState(0);
  const [pickedChoices, setPickedChoices] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (initialChapter) {
      setActiveChapter(initialChapter);
      setSlideIdx(0);
      setViewMode('reader');
    } else {
      const firstUnseen = unlockedChapters.find((ch) => !seenSet.has(ch.id));
      if (firstUnseen) {
        setActiveChapter(firstUnseen);
        setSlideIdx(0);
        setViewMode('reader');
      } else {
        setActiveChapter(unlockedChapters[unlockedChapters.length - 1] || STORY_CHAPTERS[0]);
        setSlideIdx(0);
        setViewMode('archive');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialChapter?.id]);

  const chapter = activeChapter || unlockedChapters[unlockedChapters.length - 1] || STORY_CHAPTERS[0];
  const slides = chapter.slides;
  const safeSlideIdx = Math.min(slideIdx, slides.length - 1);
  const currentSlide = slides[safeSlideIdx] || slides[0];
  const fullText = en ? currentSlide.textEn : currentSlide.textRu;

  useEffect(() => {
    if (!open || viewMode !== 'reader') return;
    setTypedLen(0);
    let idx = 0;
    const total = fullText.length;
    const timer = window.setInterval(() => {
      idx += 2;
      if (idx >= total) {
        setTypedLen(total);
        window.clearInterval(timer);
      } else {
        setTypedLen(idx);
      }
    }, 18);
    return () => window.clearInterval(timer);
  }, [open, viewMode, chapter.id, safeSlideIdx, fullText]);

  if (!open) return null;

  const isLastSlide = safeSlideIdx >= slides.length - 1;
  const isTyping = typedLen < fullText.length;
  const displayedText = fullText.slice(0, typedLen);
  const art = getStageArt(chapter.backdropHomeId);
  const moodStyle = MOOD_META[currentSlide.mood] || MOOD_META.determined;

  const choiceKey = `${chapter.id}:${safeSlideIdx}`;
  const selectedChoiceId = pickedChoices[choiceKey] || null;
  const selectedChoice: StoryChoice | null =
    currentSlide.choices?.find((c) => c.id === selectedChoiceId) || null;
  const needsOnboardingToMarket =
    chapter.id === 'story_intro' && !state.tutorialDone && Boolean(onFinishToMarket);

  const handleTapDialogue = () => {
    if (isTyping) {
      setTypedLen(fullText.length);
    }
  };

  const handleNext = () => {
    if (isTyping) {
      setTypedLen(fullText.length);
      return;
    }
    setSlideIdx((i) => Math.min(slides.length - 1, i + 1));
  };

  const handleFinishChapter = () => {
    if (needsOnboardingToMarket && onFinishToMarket) {
      onFinishToMarket(chapter.id);
      return;
    }
    onMarkSeen(chapter.id);
    onClose();
  };

  const locationText = en ? currentSlide.locationEn : currentSlide.locationRu;
  const sfxText = en ? currentSlide.sfxEn : currentSlide.sfxRu;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (activeChapter) onMarkSeen(activeChapter.id);
          onClose();
        }
      }}
      className="fixed inset-0 z-[95] bg-black/82 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-[#0b101c] border border-amber-400/45 shadow-2xl flex flex-col overflow-hidden screen-enter">
        {/* Compact Story Header */}
        <div className="px-3.5 py-2.5 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
              <BookOpen className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white truncate">
                {en ? 'Story Diary · Rise from the Box' : 'Дневник пути · Подъём с колен'}
              </div>
              <div className="text-[10px] text-amber-300/90 font-mono-num">
                {en
                  ? `Unlocked ${unlockedChapters.length} / ${STORY_CHAPTERS.length}`
                  : `Открыто глав: ${unlockedChapters.length} / ${STORY_CHAPTERS.length}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'reader' ? 'archive' : 'reader'))}
              className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200 transition"
            >
              {viewMode === 'reader'
                ? en
                  ? `Chapters (${unlockedChapters.length})`
                  : `Главы (${unlockedChapters.length})`
                : en
                  ? 'Back to Scene'
                  : 'К сцене'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeChapter) onMarkSeen(activeChapter.id);
                onClose();
              }}
              aria-label="Close"
              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {viewMode === 'archive' ? (
          <div className="p-3 space-y-2 overflow-y-auto custom-scroll">
            {STORY_CHAPTERS.map((ch) => {
              const unlocked = isStoryChapterUnlocked(state, ch);
              const isSeen = seenSet.has(ch.id);
              const isCurrent = ch.id === chapter.id;

              return (
                <button
                  key={ch.id}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => {
                    setActiveChapter(ch);
                    setSlideIdx(0);
                    setViewMode('reader');
                  }}
                  className={`w-full p-2.5 rounded-xl border text-left flex items-center justify-between gap-2.5 transition ${
                    !unlocked
                      ? 'bg-[#070a12]/60 border-slate-800/60 text-slate-500 opacity-75 cursor-not-allowed'
                      : isCurrent
                        ? 'bg-amber-500/15 border-amber-400/55 text-white'
                        : 'bg-[#070a12] hover:bg-slate-900/80 border-slate-800/90 text-slate-200'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[10px] font-mono-num text-amber-300/90 flex items-center gap-1.5">
                      <span>{en ? `#${ch.order}` : `№${ch.order}`}</span>
                      <span>·</span>
                      <span className="truncate">{en ? ch.badgeEn : ch.badgeRu}</span>
                    </div>
                    <div className="text-xs font-extrabold truncate">
                      {unlocked
                        ? en
                          ? ch.titleEn
                          : ch.titleRu
                        : en
                          ? 'Locked — keep upgrading in the Shop'
                          : 'Закрыто — продолжай подниматься в Магазине'}
                    </div>
                  </div>
                  <div className="shrink-0">
                    {!unlocked ? (
                      <Lock className="w-4 h-4 text-slate-600" />
                    ) : !isSeen ? (
                      <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black">
                        NEW
                      </span>
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="p-3 sm:p-4 space-y-2.5 overflow-y-auto custom-scroll">
            {/* Visual-Novel Stage Frame with Location + Comic SFX */}
            <div
              onClick={handleTapDialogue}
              className={`relative h-36 sm:h-44 rounded-2xl overflow-hidden border border-slate-700/85 bg-gradient-to-br ${art.fallbackBg} select-none cursor-pointer`}
            >
              <img
                src={art.src}
                alt={en ? chapter.titleEn : chapter.titleRu}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-center scale-[1.03] transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#070a12] via-[#070a12]/35 to-[#070a12]/30" />

              {/* Top Overlay: Location + Floating Comic SFX */}
              <div className="absolute top-2 inset-x-2.5 flex items-start justify-between gap-2">
                {locationText ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/82 border border-slate-700/80 text-[10px] font-bold text-slate-200 backdrop-blur-sm max-w-[60%] truncate">
                    <MapPin className="w-3 h-3 text-amber-300 shrink-0" />
                    <span className="truncate">{locationText}</span>
                  </span>
                ) : (
                  <span />
                )}

                {sfxText && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-black tracking-tight -rotate-2 shadow-lg shrink-0">
                    {sfxText}
                  </span>
                )}
              </div>

              {/* Bottom Overlay: Chapter Badge + Title + Slide Counter */}
              <div className="absolute bottom-2 inset-x-3 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span className="truncate">{en ? chapter.badgeEn : chapter.badgeRu}</span>
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-white leading-tight truncate">
                    {en ? chapter.titleEn : chapter.titleRu}
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-lg bg-slate-950/85 border border-slate-700 text-[10px] font-mono-num font-bold text-slate-200 shrink-0">
                  {safeSlideIdx + 1}/{slides.length}
                </span>
              </div>
            </div>

            {/* Segmented Story Progress Bars */}
            <div
              className="grid gap-1"
              style={{ gridTemplateColumns: `repeat(${slides.length}, minmax(0, 1fr))` }}
            >
              {slides.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-1.5 rounded-full transition-all ${
                    idx < safeSlideIdx
                      ? 'bg-amber-400/80'
                      : idx === safeSlideIdx
                        ? 'bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.65)]'
                        : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>

            {/* Visual-Novel Comic Dialogue Card (tap anywhere to reveal fast) */}
            <div
              onClick={handleTapDialogue}
              className={`rounded-2xl bg-gradient-to-br ${moodStyle.bg} border ${moodStyle.ring} p-3 space-y-2.5 cursor-pointer select-none transition-colors`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-slate-950/80 border border-slate-700/80 flex items-center justify-center text-2xl shrink-0 shadow-inner">
                    {currentSlide.speakerAvatar}
                  </div>
                  <div className="min-w-0">
                    <div className={`text-xs sm:text-sm font-black truncate ${moodStyle.textAccent}`}>
                      {en ? currentSlide.speakerEn : currentSlide.speakerRu}
                    </div>
                    <div className="text-[10px] text-slate-400 font-semibold">
                      {en ? moodStyle.badgeEn : moodStyle.badgeRu}
                    </div>
                  </div>
                </div>
                {isTyping && (
                  <span className="text-[10px] font-bold text-slate-400 shrink-0 animate-pulse">
                    {en ? 'tap ▸▸' : 'тап ▸▸'}
                  </span>
                )}
              </div>

              <div className="rounded-xl bg-[#070a12]/85 border border-slate-800/90 px-3 py-2.5 min-h-[74px]">
                <p className="text-xs sm:text-[13px] text-slate-100 leading-relaxed font-medium">
                  «{displayedText}
                  {isTyping && (
                    <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-amber-300 animate-pulse" />
                  )}
                  {!isTyping && '»'}
                </p>
              </div>

              {/* Interactive Zero-Economy Flavor Choices */}
              {currentSlide.choices && currentSlide.choices.length > 0 && !isTyping && (
                <div
                  className="space-y-1.5 pt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {!selectedChoice ? (
                    <>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                        {en ? 'Your reply:' : 'Твой ответ:'}
                      </div>
                      <div className="grid grid-cols-1 gap-1.5">
                        {currentSlide.choices.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() =>
                              setPickedChoices((prev) => ({
                                ...prev,
                                [choiceKey]: ch.id,
                              }))
                            }
                            className="w-full text-left px-3 py-2 rounded-xl bg-slate-900/95 hover:bg-amber-500/20 border border-slate-700 hover:border-amber-400/60 text-xs font-bold text-slate-100 transition active:scale-[0.99]"
                          >
                            {en ? ch.labelEn : ch.labelRu}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="rounded-xl bg-emerald-950/35 border border-emerald-400/45 p-2.5 space-y-1.5 unlock-enter">
                      <div className="text-[10px] font-bold text-emerald-300/90">
                        {en ? 'You:' : 'Ты:'}{' '}
                        <span className="text-slate-200 font-semibold">
                          {en ? selectedChoice.labelEn : selectedChoice.labelRu}
                        </span>
                      </div>
                      <div className="flex items-start gap-2">
                        <span className="w-7 h-7 rounded-lg bg-slate-950/90 border border-emerald-400/35 flex items-center justify-center text-base shrink-0">
                          {selectedChoice.replyAvatar}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[11px] font-extrabold text-amber-300">
                            {en ? selectedChoice.replySpeakerEn : selectedChoice.replySpeakerRu}
                          </div>
                          <p className="text-xs text-slate-100 leading-snug">
                            «{en ? selectedChoice.replyTextEn : selectedChoice.replyTextRu}»
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Navigation Footer */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                disabled={safeSlideIdx === 0}
                onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                className="min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-bold text-slate-300 flex items-center gap-1 disabled:opacity-40 transition"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{en ? 'Back' : 'Назад'}</span>
              </button>

              {!isLastSlide ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="flex-1 min-h-[42px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg transition active:scale-[0.98]"
                >
                  <span>
                    {isTyping
                      ? en
                        ? 'Reveal'
                        : 'Показать всё'
                      : en
                        ? 'Next'
                        : 'Дальше'}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : needsOnboardingToMarket ? (
                <button
                  type="button"
                  onClick={handleFinishChapter}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_8px_22px_rgba(16,185,129,0.3)] transition active:scale-[0.98]"
                >
                  <TrendingUp className="w-4 h-4 shrink-0" />
                  <span>
                    {en ? 'Go to Exchange · Tutorial' : 'На Биржу — к обучению'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinishChapter}
                  className="flex-1 min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg transition active:scale-[0.98]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{en ? 'Continue Journey' : 'Продолжить путь'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
