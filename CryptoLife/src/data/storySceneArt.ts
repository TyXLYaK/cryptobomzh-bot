import storyAlleyMoped from '../assets/images/story_alley_moped_1797090082259.webp';
import storyTradingDesk from '../assets/images/story_trading_desk_1797090079020.webp';
import storyCitySupercar from '../assets/images/story_city_supercar_1797090083322.webp';
import storyPenthouseGala from '../assets/images/story_penthouse_gala_1797090083902.webp';
import { getStageArt, type StageArtDef } from './stageArt';

export const STORY_CHAPTER_ART: Record<string, StageArtDef> = {
  story_car_moped: {
    src: storyAlleyMoped,
    fallbackBg: 'from-amber-950/75 via-[#0e1424] to-[#070910]',
    accentText: 'text-amber-300',
    ruHookTitle: 'Первый мотор у кофейни',
    enHookTitle: 'Moped by the café',
  },
  story_car_beater: {
    src: storyAlleyMoped,
    fallbackBg: 'from-sky-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-sky-300',
    ruHookTitle: 'Двор и мокрый асфальт',
    enHookTitle: 'Rain-slicked courtyard',
  },
  story_upg_terminal: {
    src: storyTradingDesk,
    fallbackBg: 'from-emerald-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-emerald-300',
    ruHookTitle: 'Два монитора профи',
    enHookTitle: 'Dual-monitor setup',
  },
  story_car_sedan_old: {
    src: storyTradingDesk,
    fallbackBg: 'from-indigo-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-indigo-300',
    ruHookTitle: 'Вечерний штаб трейдера',
    enHookTitle: 'Evening trading station',
  },
  story_cloth_founder: {
    src: storyTradingDesk,
    fallbackBg: 'from-fuchsia-950/65 via-[#0e1424] to-[#070910]',
    accentText: 'text-fuchsia-300',
    ruHookTitle: 'Минимал и свечи',
    enHookTitle: 'Minimalist trader desk',
  },
  story_car_sedan: {
    src: storyCitySupercar,
    fallbackBg: 'from-emerald-950/75 via-[#0e1424] to-[#070910]',
    accentText: 'text-emerald-300',
    ruHookTitle: 'Деловой центр вечером',
    enHookTitle: 'Downtown district',
  },
  story_car_crossover: {
    src: storyCitySupercar,
    fallbackBg: 'from-indigo-950/75 via-[#0e1424] to-[#070910]',
    accentText: 'text-indigo-300',
    ruHookTitle: 'Проспект Сити',
    enHookTitle: 'City grand avenue',
  },
  story_car_coupe: {
    src: storyCitySupercar,
    fallbackBg: 'from-amber-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-amber-300',
    ruHookTitle: 'Огни финансового квартала',
    enHookTitle: 'Financial district lights',
  },
  story_car_hyper: {
    src: storyCitySupercar,
    fallbackBg: 'from-emerald-950/75 via-[#0f172a] to-[#070910]',
    accentText: 'text-emerald-200',
    ruHookTitle: 'Суперкар у башни',
    enHookTitle: 'Apex Supercar downtown',
  },
  story_cloth_tux: {
    src: storyPenthouseGala,
    fallbackBg: 'from-amber-900/55 via-[#0f172a] to-[#070910]',
    accentText: 'text-amber-200',
    ruHookTitle: 'VIP-приём над облаками',
    enHookTitle: 'Skyline VIP Gala',
  },
};

export function getStorySceneArt(chapterId: string, backdropHomeId: string): StageArtDef {
  return STORY_CHAPTER_ART[chapterId] || getStageArt(backdropHomeId);
}
