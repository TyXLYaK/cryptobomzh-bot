import cartoonHomeAlley from '../assets/images/cartoon_home_alley_1796318600663.webp';
import cartoonHomeDorm from '../assets/images/cartoon_home_dorm_1796318604046.webp';
import cartoonHomeStudio from '../assets/images/cartoon_home_studio_1796318602560.webp';
import cartoonHomeLoft from '../assets/images/cartoon_home_loft_1796318604209.webp';
import cartoonHomeEstate from '../assets/images/cartoon_home_estate_1796318605063.webp';
import cartoonHomePenthouse from '../assets/images/cartoon_home_penthouse_1796318604623.webp';
import storyBasementHq from '../assets/images/story_basement_hq_1797090078892.webp';
import storyMicroPod from '../assets/images/story_micro_pod_1797090079320.webp';

export interface StageArtDef {
  src: string;
  fallbackBg: string;
  accentText: string;
  ruHookTitle: string;
  enHookTitle: string;
}

export const STAGE_ART: Record<string, StageArtDef> = {
  home_box: {
    src: cartoonHomeAlley,
    fallbackBg: 'from-amber-950/75 via-[#0e1424] to-[#070910]',
    accentText: 'text-amber-300',
    ruHookTitle: 'Коробка у теплотрассы',
    enHookTitle: 'Alley cardboard box',
  },
  home_basement: {
    src: storyBasementHq,
    fallbackBg: 'from-orange-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-orange-300',
    ruHookTitle: 'Сухой подвал с розеткой',
    enHookTitle: 'Dry basement HQ',
  },
  home_dorm: {
    src: cartoonHomeDorm,
    fallbackBg: 'from-sky-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-sky-300',
    ruHookTitle: 'Комната в общаге',
    enHookTitle: 'Dorm room bunk',
  },
  home_pod: {
    src: storyMicroPod,
    fallbackBg: 'from-cyan-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-cyan-300',
    ruHookTitle: 'Капсула-студия',
    enHookTitle: 'Micro pod studio',
  },
  home_studio: {
    src: cartoonHomeStudio,
    fallbackBg: 'from-emerald-950/65 via-[#0e1424] to-[#070910]',
    accentText: 'text-emerald-300',
    ruHookTitle: 'Студия у метро',
    enHookTitle: 'Subway studio apartment',
  },
  home_loft: {
    src: cartoonHomeLoft,
    fallbackBg: 'from-indigo-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-indigo-300',
    ruHookTitle: 'Лофт в центре',
    enHookTitle: 'Downtown city loft',
  },
  home_villa: {
    src: cartoonHomeEstate,
    fallbackBg: 'from-violet-950/70 via-[#0e1424] to-[#070910]',
    accentText: 'text-violet-300',
    ruHookTitle: 'Таунхаус за городом',
    enHookTitle: 'Suburban townhouse',
  },
  home_penthouse: {
    src: cartoonHomePenthouse,
    fallbackBg: 'from-amber-900/50 via-[#0f172a] to-[#070910]',
    accentText: 'text-amber-200',
    ruHookTitle: 'Пентхаус над городом',
    enHookTitle: 'Skyline penthouse',
  },
};

export function getStageArt(housingId: string): StageArtDef {
  return STAGE_ART[housingId] || STAGE_ART.home_box;
}
