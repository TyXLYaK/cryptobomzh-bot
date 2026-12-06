import type { AlexOutfitTier, StoryCharacterKey } from '../components/StoryCharacterSprite';
import type { StoryChapter, StoryMood, StorySlide } from './storyData';

export interface StoryCharacterVisual {
  id: string;
  character: StoryCharacterKey;
  alexOutfit: AlexOutfitTier;
  mood: StoryMood;
  nameRu: string;
  nameEn: string;
  roleRu: string;
  roleEn: string;
  auraClass: string;
  glowColor: string;
  scaleClass: string;
}

export const MOOD_EXPRESSION_FILTERS: Record<
  StoryMood,
  { scaleClass: string; badgeRu: string; badgeEn: string }
> = {
  sad: {
    scaleClass: 'scale-[0.98]',
    badgeRu: 'На дне, но не сломлен',
    badgeEn: 'Down, Not Out',
  },
  determined: {
    scaleClass: 'scale-[1.01]',
    badgeRu: 'Боевой настрой',
    badgeEn: 'Locked In',
  },
  happy: {
    scaleClass: 'scale-[1.03]',
    badgeRu: 'Позитивный сдвиг',
    badgeEn: 'Good Vibes',
  },
  proud: {
    scaleClass: 'scale-[1.04]',
    badgeRu: 'Уверенный рост',
    badgeEn: 'Leveling Up',
  },
  wealthy: {
    scaleClass: 'scale-[1.05]',
    badgeRu: 'Статус легенды',
    badgeEn: 'Legend Status',
  },
};

export function resolveAlexOutfitForChapter(chapter?: StoryChapter | null): AlexOutfitTier {
  if (!chapter) return 'alley';
  if (chapter.triggerId === 'cloth_tux') return 'tux';
  if (chapter.triggerId === 'cloth_founder') return 'founder';
  if (chapter.triggerId === 'cloth_hoodie') return 'hoodie';
  if (chapter.order >= 16) return 'italian';
  if (chapter.order >= 14) return 'suit';
  if (chapter.order >= 11) return 'founder';
  if (chapter.order >= 9) return 'casual';
  if (chapter.order >= 4) return 'windbreaker';
  if (chapter.order >= 2) return 'hoodie';
  return 'alley';
}

export function resolveStorySpeakerPortrait(
  speakerEn: string,
  speakerRu: string,
  mood: StoryMood,
  chapter?: StoryChapter | null
): StoryCharacterVisual {
  const key = `${speakerEn} ${speakerRu}`.toLowerCase();
  const alexOutfit = resolveAlexOutfitForChapter(chapter);
  const scaleClass = MOOD_EXPRESSION_FILTERS[mood]?.scaleClass || 'scale-100';

  if (key.includes('satoshi') || key.includes('сатоши') || key.includes('кот')) {
    return {
      id: `satoshi_${mood}`,
      character: 'satoshi',
      alexOutfit,
      mood,
      nameRu: speakerRu,
      nameEn: speakerEn,
      roleRu: 'Уличный гуру и талисман',
      roleEn: 'Alley Guru & Mascot',
      auraClass: 'from-amber-400/25 via-orange-500/10 to-transparent',
      glowColor: 'rgba(251,146,60,0.45)',
      scaleClass,
    };
  }

  if (key.includes('katya') || key.includes('катя') || key.includes('бариста')) {
    const isCrewToast = key.includes('victor') || key.includes('виктор');
    return {
      id: `katya_${isCrewToast ? 'crew' : 'solo'}_${mood}`,
      character: 'katya',
      alexOutfit,
      mood,
      nameRu: speakerRu,
      nameEn: speakerEn,
      roleRu: isCrewToast ? 'Друзья в пентхаусе' : 'Подруга из кофейни',
      roleEn: isCrewToast ? 'Penthouse Crew' : 'Roaster Café Friend',
      auraClass: 'from-emerald-400/25 via-amber-400/10 to-transparent',
      glowColor: 'rgba(52,211,153,0.42)',
      scaleClass,
    };
  }

  if (key.includes('nick') || key.includes('коля')) {
    return {
      id: `nick_${mood}`,
      character: 'nick',
      alexOutfit,
      mood,
      nameRu: speakerRu,
      nameEn: speakerEn,
      roleRu: 'Механик и старый знакомый',
      roleEn: 'Neighborhood Mechanic',
      auraClass: 'from-sky-400/25 via-indigo-500/10 to-transparent',
      glowColor: 'rgba(56,189,248,0.4)',
      scaleClass,
    };
  }

  if (key.includes('max') || key.includes('макс')) {
    return {
      id: `max_${mood}`,
      character: 'max',
      alexOutfit,
      mood,
      nameRu: speakerRu,
      nameEn: speakerEn,
      roleRu: 'Сосед по общаге',
      roleEn: 'Dorm Neighbor',
      auraClass: 'from-violet-400/25 via-sky-500/10 to-transparent',
      glowColor: 'rgba(167,139,250,0.42)',
      scaleClass,
    };
  }

  if (key.includes('artem') || key.includes('артём')) {
    return {
      id: `artem_${mood}`,
      character: 'artem',
      alexOutfit,
      mood,
      nameRu: speakerRu,
      nameEn: speakerEn,
      roleRu: 'Лидер синдиката',
      roleEn: 'Syndicate Lead',
      auraClass: 'from-amber-300/30 via-emerald-400/15 to-transparent',
      glowColor: 'rgba(251,191,36,0.45)',
      scaleClass,
    };
  }

  if (key.includes('victor') || key.includes('виктор')) {
    return {
      id: `victor_${mood}`,
      character: 'victor',
      alexOutfit,
      mood,
      nameRu: speakerRu,
      nameEn: speakerEn,
      roleRu: 'Брокер-наставник',
      roleEn: 'Market Mentor',
      auraClass: 'from-sky-400/25 via-indigo-500/15 to-transparent',
      glowColor: 'rgba(56,189,248,0.42)',
      scaleClass,
    };
  }

  // Main hero Alex — ALWAYS keeps identical face, evolving strictly in outfit & expression
  const roleRu =
    mood === 'sad'
      ? 'Начало пути'
      : mood === 'wealthy'
        ? 'Крипто-легенда сити'
        : 'Трейдер на подъёме';
  const roleEn =
    mood === 'sad'
      ? 'Day One'
      : mood === 'wealthy'
        ? 'City Crypto Legend'
        : 'Focused Trader';

  return {
    id: `alex_${alexOutfit}_${mood}`,
    character: 'alex',
    alexOutfit,
    mood,
    nameRu: speakerRu,
    nameEn: speakerEn,
    roleRu,
    roleEn,
    auraClass:
      mood === 'wealthy'
        ? 'from-amber-300/35 via-emerald-400/15 to-transparent'
        : mood === 'sad'
          ? 'from-sky-400/25 via-slate-600/15 to-transparent'
          : 'from-emerald-400/28 via-amber-400/12 to-transparent',
    glowColor:
      mood === 'wealthy'
        ? 'rgba(251,191,36,0.5)'
        : mood === 'sad'
          ? 'rgba(56,189,248,0.38)'
          : 'rgba(52,211,153,0.42)',
    scaleClass,
  };
}

/**
 * Picks a quiet dimmed companion on the opposite side of the location scene
 * so dialogue scenes feel like two consistent characters sharing the space.
 */
export function resolveStoryCompanionPortrait(
  chapter: StoryChapter,
  slide: StorySlide
): StoryCharacterVisual | null {
  const speakerLower = `${slide.speakerEn} ${slide.speakerRu}`.toLowerCase();
  const isAlexSpeaking = speakerLower.includes('alex') || speakerLower.includes('лёха');

  if (!isAlexSpeaking) {
    const alexMood: StoryMood =
      slide.mood === 'wealthy' ? 'wealthy' : slide.mood === 'sad' ? 'sad' : 'determined';
    return resolveStorySpeakerPortrait('Alex', 'Лёха', alexMood, chapter);
  }

  const otherSlide = chapter.slides.find((s) => {
    const k = `${s.speakerEn} ${s.speakerRu}`.toLowerCase();
    return !k.includes('alex') && !k.includes('лёха');
  });
  if (otherSlide) {
    return resolveStorySpeakerPortrait(
      otherSlide.speakerEn,
      otherSlide.speakerRu,
      slide.mood,
      chapter
    );
  }

  if (chapter.order <= 4) {
    return resolveStorySpeakerPortrait('Satoshi the Cat', 'Кот Сатоши', slide.mood, chapter);
  }
  return null;
}
