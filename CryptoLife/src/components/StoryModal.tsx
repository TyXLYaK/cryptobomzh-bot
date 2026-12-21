import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Lock,
  MapPin,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { getStorySceneArt } from '../data/storySceneArt';
import {
  getUnlockedStoryChapters,
  isStoryChapterUnlocked,
  STORY_CHAPTERS,
  type StoryChapter,
  type StoryChoice,
  type StoryMood,
} from '../data/storyData';
import {
  MOOD_EXPRESSION_FILTERS,
  resolveStoryCompanionPortrait,
  resolveStorySpeakerPortrait,
  type StoryCharacterVisual,
} from '../data/storyPortraits';
import type { GameState } from '../types/game';
import { StoryCharacterSprite } from './StoryCharacterSprite';

interface StoryModalProps {
  open: boolean;
  state: GameState;
  initialChapter: StoryChapter | null;
  onMarkSeen: (storyId: string) => void;
  onSkipAllStory?: () => void;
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
    badgeRu: 'Трудный старт',
    badgeEn: 'Rough Start',
    textAccent: 'text-sky-300',
  },
  determined: {
    ring: 'border-amber-400/60 shadow-[0_0_20px_rgba(251,191,36,0.2)]',
    bg: 'from-amber-500/20 to-slate-900',
    badgeRu: 'Боевой настрой',
    badgeEn: 'Focused',
    textAccent: 'text-amber-300',
  },
  happy: {
    ring: 'border-emerald-400/60 shadow-[0_0_20px_rgba(52,211,153,0.2)]',
    bg: 'from-emerald-500/20 to-slate-900',
    badgeRu: 'На подъёме',
    badgeEn: 'Good Mood',
    textAccent: 'text-emerald-300',
  },
  proud: {
    ring: 'border-indigo-400/60 shadow-[0_0_20px_rgba(129,140,248,0.22)]',
    bg: 'from-indigo-500/20 to-slate-900',
    badgeRu: 'Дело пошло',
    badgeEn: 'Stepping Up',
    textAccent: 'text-indigo-300',
  },
  wealthy: {
    ring: 'border-amber-300/75 shadow-[0_0_24px_rgba(251,191,36,0.28)]',
    bg: 'from-amber-400/25 via-emerald-500/15 to-slate-900',
    badgeRu: 'Высшая лига',
    badgeEn: 'Top Tier',
    textAccent: 'text-amber-200',
  },
};

export const StoryModal: React.FC<StoryModalProps> = ({
  open,
  state,
  initialChapter,
  onMarkSeen,
  onSkipAllStory,
  onFinishToMarket,
  onClose,
}) => {
  const en = state.lang === 'en';
  const unlockedChapters = getUnlockedStoryChapters(state);
  const seenSet = new Set(Array.isArray(state.storySeenIds) ? state.storySeenIds : []);

  const [activeChapter, setActiveChapter] = useState<StoryChapter | null>(initialChapter);
  const [slideIdx, setSlideIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'reader' | 'archive'>(
    initialChapter ? 'reader' : 'archive'
  );
  const [typedLen, setTypedLen] = useState(0);
  const [pickedChoices, setPickedChoices] = useState<Record<string, string>>({});
  const [skipConfirmOpen, setSkipConfirmOpen] = useState(false);
  const [sceneImgFailed, setSceneImgFailed] = useState(false);

  // Smooth CSS crossfade buffer for transparent cutout character sprites (no video/GIF)
  const [shownSpeaker, setShownSpeaker] = useState<StoryCharacterVisual | null>(null);
  const [fadingSpeaker, setFadingSpeaker] = useState<StoryCharacterVisual | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const portraitFadeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      setSkipConfirmOpen(false);
      return;
    }
    setSkipConfirmOpen(false);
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

  const chapter =
    activeChapter || unlockedChapters[unlockedChapters.length - 1] || STORY_CHAPTERS[0];
  const slides = chapter.slides;
  const safeSlideIdx = Math.min(slideIdx, slides.length - 1);
  const currentSlide = slides[safeSlideIdx] || slides[0];
  const fullText = en ? currentSlide.textEn : currentSlide.textRu;

  const targetSpeaker = resolveStorySpeakerPortrait(
    currentSlide.speakerEn,
    currentSlide.speakerRu,
    currentSlide.mood,
    chapter
  );
  const companionPortrait = resolveStoryCompanionPortrait(chapter, currentSlide);

  // Smooth crossfade whenever character, outfit, or emotion changes
  useEffect(() => {
    if (!open || viewMode !== 'reader') return;
    if (!shownSpeaker) {
      setShownSpeaker(targetSpeaker);
      setFadingSpeaker(null);
      return;
    }
    if (shownSpeaker.id === targetSpeaker.id) {
      return;
    }
    setFadingSpeaker(shownSpeaker);
    setShownSpeaker(targetSpeaker);
    if (portraitFadeTimerRef.current) {
      window.clearTimeout(portraitFadeTimerRef.current);
    }
    portraitFadeTimerRef.current = window.setTimeout(() => {
      setFadingSpeaker(null);
      portraitFadeTimerRef.current = null;
    }, 360);
    return () => {
      if (portraitFadeTimerRef.current) {
        window.clearTimeout(portraitFadeTimerRef.current);
        portraitFadeTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, viewMode, targetSpeaker.id]);

  // Controlled typewriter animation using ref so skip-typing works cleanly on single tap
  useEffect(() => {
    if (typingTimerRef.current) {
      window.clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (!open || viewMode !== 'reader') return;
    setTypedLen(0);
    let idx = 0;
    const total = fullText.length;
    typingTimerRef.current = window.setInterval(() => {
      idx += 2;
      if (idx >= total) {
        setTypedLen(total);
        if (typingTimerRef.current) {
          window.clearInterval(typingTimerRef.current);
          typingTimerRef.current = null;
        }
      } else {
        setTypedLen(idx);
      }
    }, 16);
    return () => {
      if (typingTimerRef.current) {
        window.clearInterval(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    };
  }, [open, viewMode, chapter.id, safeSlideIdx, fullText]);

  useEffect(() => {
    setSceneImgFailed(false);
  }, [chapter.id]);

  if (!open) return null;

  const isLastSlide = safeSlideIdx >= slides.length - 1;
  const isTyping = typedLen < fullText.length;
  const displayedText = fullText.slice(0, typedLen);
  const art = getStorySceneArt(chapter.id, chapter.backdropHomeId);
  const moodStyle = MOOD_META[currentSlide.mood] || MOOD_META.determined;
  const moodExpr =
    MOOD_EXPRESSION_FILTERS[currentSlide.mood] || MOOD_EXPRESSION_FILTERS.determined;

  const choiceKey = `${chapter.id}:${safeSlideIdx}`;
  const selectedChoiceId = pickedChoices[choiceKey] || null;
  const selectedChoice: StoryChoice | null =
    currentSlide.choices?.find((c) => c.id === selectedChoiceId) || null;
  const needsOnboardingToMarket =
    chapter.id === 'story_intro' && !state.tutorialDone && Boolean(onFinishToMarket);

  const skipTypingNow = () => {
    if (typingTimerRef.current) {
      window.clearInterval(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    setTypedLen(fullText.length);
  };

  const handleTapDialogue = () => {
    if (isTyping) {
      skipTypingNow();
    }
  };

  const handleNext = () => {
    if (isTyping) {
      skipTypingNow();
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

  const activePortrait = shownSpeaker || targetSpeaker;
  const locationText = en ? currentSlide.locationEn : currentSlide.locationRu;
  const sfxText = en ? currentSlide.sfxEn : currentSlide.sfxRu;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !skipConfirmOpen) {
          if (activeChapter) onMarkSeen(activeChapter.id);
          onClose();
        }
      }}
      className="fixed inset-0 z-[95] bg-black/84 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="relative w-full sm:max-w-lg max-h-[94vh] rounded-t-3xl sm:rounded-2xl bg-[#0b101c] border border-amber-400/55 shadow-2xl flex flex-col overflow-hidden screen-enter">
        {/* Header with Chapters Toggle & Skip Story Warning Button */}
        <div className="px-3.5 py-2.5 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
              <BookOpen className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-white truncate">
                {en ? 'Story Diary | Rise from the Box' : 'Дневник пути | Подъём с колен'}
              </div>
              <div className="text-[10px] text-amber-300/90 font-mono-num">
                {en
                  ? `Unlocked ${unlockedChapters.length} / ${STORY_CHAPTERS.length}`
                  : `Открыто глав: ${unlockedChapters.length} / ${STORY_CHAPTERS.length}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {viewMode === 'reader' && (
              <button
                type="button"
                onClick={() => setSkipConfirmOpen(true)}
                className="h-7 px-2 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/40 text-[10.5px] font-bold text-rose-200 flex items-center gap-1 transition whitespace-nowrap"
              >
                <FastForward className="w-3 h-3" />
                <span>{en ? 'Skip' : 'Скип'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'reader' ? 'archive' : 'reader'))}
              className="h-7 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10.5px] font-bold text-slate-200 transition whitespace-nowrap"
            >
              {viewMode === 'reader'
                ? en
                  ? `Diary (${unlockedChapters.length})`
                  : `Главы (${unlockedChapters.length})`
                : en
                  ? 'Scene'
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
              const chArt = getStorySceneArt(ch.id, ch.backdropHomeId);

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
                  className={`w-full p-2 rounded-xl border text-left flex items-center justify-between gap-2.5 transition ${
                    !unlocked
                      ? 'bg-[#070a12]/60 border-slate-800/60 text-slate-500 opacity-75 cursor-not-allowed'
                      : isCurrent
                        ? 'bg-amber-500/15 border-amber-400/55 text-white'
                        : 'bg-[#070a12] hover:bg-slate-900/80 border-slate-800/90 text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className={`relative w-14 h-10 rounded-lg overflow-hidden border shrink-0 bg-gradient-to-br ${chArt.fallbackBg} ${
                        unlocked ? 'border-slate-700/80' : 'border-slate-800/60'
                      }`}
                    >
                      <img
                        src={chArt.src}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className={`w-full h-full object-cover ${!unlocked ? 'opacity-35 grayscale' : ''}`}
                      />
                      <span className="absolute bottom-0.5 left-0.5 px-1 rounded bg-slate-950/85 text-[9px] font-mono-num font-black text-amber-300 leading-tight">
                        {ch.order}
                      </span>
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-[10px] font-mono-num text-amber-300/90 truncate">
                        {en ? ch.badgeEn : ch.badgeRu}
                      </div>
                      <div className="text-xs font-extrabold truncate">
                        {unlocked
                          ? en
                            ? ch.titleEn
                            : ch.titleRu
                          : en
                            ? 'Upgrade in Shop to unlock'
                            : 'Откроется по мере покупок в Магазине'}
                      </div>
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
            {/* Living Visual-Novel Stage: Location + Dimmed Listener + Lit Active Speaker */}
            <div
              onClick={handleTapDialogue}
              className={`relative h-48 sm:h-56 rounded-2xl overflow-hidden border border-slate-600/85 bg-gradient-to-br ${art.fallbackBg} select-none cursor-pointer`}
            >
              {/* Location Background */}
              {!sceneImgFailed && (
                <img
                  key={art.src}
                  src={art.src}
                  alt={en ? chapter.titleEn : chapter.titleRu}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => setSceneImgFailed(true)}
                  className="w-full h-full object-cover object-center scale-[1.04] transition-transform duration-700"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#070a12] via-[#070a12]/35 to-[#070a12]/30" />
              <div
                className={`pointer-events-none absolute inset-0 bg-gradient-to-t ${activePortrait.auraClass} opacity-65 transition-opacity duration-500`}
              />

              {/* Dimmed Listening Companion Cutout (Opposite Side, zero box background) */}
              {companionPortrait && (
                <div
                  key={`comp-${companionPortrait.character}`}
                  className="pointer-events-none absolute right-2 sm:right-5 bottom-8 w-28 h-32 sm:w-32 sm:h-36 opacity-55 brightness-[0.68] saturate-75 scale-[0.86] origin-bottom transition-[opacity,transform] duration-500 ease-out"
                >
                  <StoryCharacterSprite
                    character={companionPortrait.character}
                    mood={companionPortrait.mood}
                    alexOutfit={companionPortrait.alexOutfit}
                    flipHorizontal={companionPortrait.character === 'alex'}
                    className="w-full h-full drop-shadow-[0_10px_18px_rgba(0,0,0,0.8)]"
                  />
                </div>
              )}

              {/* Previous Speaker Expression Crossfade-Out Layer (smooth PNG-like transition) */}
              {fadingSpeaker && (
                <div
                  key={`fade-${fadingSpeaker.id}`}
                  className="pointer-events-none absolute left-2 sm:left-5 bottom-8 w-32 h-36 sm:w-36 sm:h-40 opacity-0 scale-95 origin-bottom transition-[opacity,transform] duration-300 ease-out"
                >
                  <StoryCharacterSprite
                    character={fadingSpeaker.character}
                    mood={fadingSpeaker.mood}
                    alexOutfit={fadingSpeaker.alexOutfit}
                    className="w-full h-full drop-shadow-[0_10px_20px_rgba(0,0,0,0.85)]"
                  />
                </div>
              )}

              {/* Highlighted Active Speaking Character Cutout (no rectangular border/card) */}
              <div
                key={`active-${activePortrait.id}`}
                className="pointer-events-none absolute left-2 sm:left-5 bottom-8 w-32 h-36 sm:w-36 sm:h-40 origin-bottom transition-[opacity,transform] duration-500 ease-out story-portrait-enter"
              >
                <div
                  className="absolute inset-x-4 bottom-2 top-5 rounded-full blur-2xl opacity-55 pointer-events-none transition-opacity duration-500"
                  style={{ background: activePortrait.glowColor }}
                />
                <StoryCharacterSprite
                  character={activePortrait.character}
                  mood={activePortrait.mood}
                  alexOutfit={activePortrait.alexOutfit}
                  className={`relative w-full h-full drop-shadow-[0_12px_22px_rgba(0,0,0,0.9)] transition-transform duration-500 ${activePortrait.scaleClass}`}
                />
              </div>

              {/* Top Overlay: Location + Floating Comic SFX */}
              <div className="absolute top-2 inset-x-2.5 flex items-start justify-between gap-2">
                {locationText ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/85 border border-slate-700/80 text-[10px] font-bold text-slate-200 sm:backdrop-blur-sm max-w-[60%] truncate">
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
                  <h3 className="text-sm sm:text-base font-black text-white leading-tight truncate drop-shadow">
                    {en ? chapter.titleEn : chapter.titleRu}
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded-lg bg-slate-950/88 border border-slate-700 text-[10px] font-mono-num font-bold text-slate-200 shrink-0">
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
                  className={`h-1.5 rounded-full transition-[width,background-color] ${
                    idx < safeSlideIdx
                      ? 'bg-amber-400/80'
                      : idx === safeSlideIdx
                        ? 'bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.65)]'
                        : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>

            {/* Active Speaker Dialogue Box + Reliable Skip-Typing Control */}
            <div
              onClick={handleTapDialogue}
              className={`rounded-2xl bg-gradient-to-br ${moodStyle.bg} border ${moodStyle.ring} p-3 space-y-2.5 cursor-pointer select-none transition-colors duration-300`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-slate-950/85 border border-slate-700/80 flex items-center justify-center text-lg shrink-0">
                    {currentSlide.speakerAvatar}
                  </span>
                  <div className="min-w-0">
                    <div className={`text-xs sm:text-sm font-black truncate ${moodStyle.textAccent}`}>
                      {en ? currentSlide.speakerEn : currentSlide.speakerRu}
                    </div>
                    <div className="text-[10px] text-slate-400 font-semibold truncate">
                      {en
                        ? `${activePortrait.roleEn} | ${moodExpr.badgeEn}`
                        : `${activePortrait.roleRu} | ${moodExpr.badgeRu}`}
                    </div>
                  </div>
                </div>
                {isTyping && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      skipTypingNow();
                    }}
                    className="h-7 px-2.5 rounded-lg bg-slate-950/90 hover:bg-slate-800 border border-amber-400/50 text-[10.5px] font-extrabold text-amber-300 shrink-0 transition active:scale-95 whitespace-nowrap"
                  >
                    {en ? 'Skip typing ▸▸' : 'Показать сразу ▸▸'}
                  </button>
                )}
              </div>

              <div className="rounded-xl bg-[#070a12]/88 border border-slate-700/80 px-3 py-2.5 min-h-[78px]">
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
                <div className="space-y-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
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
                className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 flex items-center gap-1 disabled:opacity-40 transition"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{en ? 'Back' : 'Назад'}</span>
              </button>

              {!isLastSlide ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg transition active:scale-[0.98]"
                >
                  <span>
                    {isTyping
                      ? en
                        ? 'Reveal text'
                        : 'Дочитать сразу'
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
                  <span>{en ? 'Go to Exchange | Guide' : 'На Биржу — к обучению'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleFinishChapter}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg transition active:scale-[0.98]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{en ? 'Continue Journey' : 'Продолжить путь'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Warning Confirmation Modal for Skipping Current Chapter or Whole Story */}
        {skipConfirmOpen && (
          <div
            onClick={(e) => e.target === e.currentTarget && setSkipConfirmOpen(false)}
            className="absolute inset-0 z-20 bg-black/82 sm:backdrop-blur-sm flex items-center justify-center p-4"
            role="alertdialog"
            aria-modal="true"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#0c101b] border border-rose-400/50 p-4 space-y-3 shadow-2xl unlock-enter">
              <div className="flex items-start gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h4 className="text-sm font-extrabold text-white">
                    {en ? 'Skip Story Cutscenes?' : 'Пропустить сюжет?'}
                  </h4>
                  <p className="text-xs text-slate-300 leading-snug mt-1">
                    {en
                      ? 'Popups will stop appearing automatically, while all unlocked chapters remain in your Home Diary.'
                      : 'Новые сцены не будут всплывать сами — все открытые главы останутся в «Дневнике» на Главной.'}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSkipConfirmOpen(false);
                    handleFinishChapter();
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-extrabold transition"
                >
                  {needsOnboardingToMarket
                    ? en
                      ? 'Skip this scene → Go to Tutorial'
                      : 'Пропустить главу → к обучению'
                    : en
                      ? 'Skip only this chapter'
                      : 'Пропустить только эту главу'}
                </button>

                {onSkipAllStory && (
                  <button
                    type="button"
                    onClick={() => {
                      setSkipConfirmOpen(false);
                      onSkipAllStory();
                    }}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-rose-600/25 hover:bg-rose-600/35 border border-rose-400/55 text-rose-100 text-xs font-extrabold transition"
                  >
                    {en ? 'Skip ALL story popups' : 'Пропустить весь сюжет целиком'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setSkipConfirmOpen(false)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition"
                >
                  {en ? 'Keep reading' : 'Вернуться к сюжету'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
