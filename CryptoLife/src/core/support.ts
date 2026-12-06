export type SupportCategory = 'bug' | 'idea' | 'partner' | 'report';
export type SupportTicketStatus = 'new' | 'in_progress' | 'resolved' | 'closed';

export const SUPPORT_COOLDOWN_SEC = 180;
export const SUPPORT_MIN_LEN = 10;
export const SUPPORT_MAX_LEN = 1500;

export interface SupportCategoryDef {
  id: SupportCategory;
  icon: string;
  ruLabel: string;
  enLabel: string;
  subjectTag: string;
  plusTag: string;
  ruDesc: string;
  enDesc: string;
  ruPlaceholder: string;
  enPlaceholder: string;
}

export const SUPPORT_CATEGORIES: SupportCategoryDef[] = [
  {
    id: 'bug',
    icon: '🐞',
    ruLabel: 'Баг / Абуз',
    enLabel: 'Bug / Exploit',
    subjectTag: 'Баг/Абуз',
    plusTag: 'bug',
    ruDesc: 'Ошибки, баги интерфейса, дюпы или абуз механик',
    enDesc: 'Glitches, UI bugs, exploits or abuse reports',
    ruPlaceholder: 'Опиши, что сломалось или как воспроизвести баг/абуз шаг за шагом...',
    enPlaceholder: 'Describe what broke or how to reproduce the bug/exploit step by step...',
  },
  {
    id: 'idea',
    icon: '💡',
    ruLabel: 'Предложения по улучшению игры',
    enLabel: 'Game Improvement Idea',
    subjectTag: 'Улучшение',
    plusTag: 'idea',
    ruDesc: 'Новые монеты, режимы, баланс, фичи и дизайн',
    enDesc: 'New coins, modes, balance tweaks, features and UI ideas',
    ruPlaceholder: 'Поделись идеей, что стоит добавить или улучшить в КриптоБомже...',
    enPlaceholder: 'Share your idea on what we should add or improve in CryptoBum...',
  },
  {
    id: 'partner',
    icon: '🤝',
    ruLabel: 'Предложения по сотрудничеству',
    enLabel: 'Partnership Proposal',
    subjectTag: 'Сотрудничество',
    plusTag: 'partner',
    ruDesc: 'Реклама, интеграции, каналы, коллаборации',
    enDesc: 'Ads, integrations, channels, collaborations',
    ruPlaceholder: 'Расскажи о предложении, проекте/канале и оставь контакт для связи (@username)...',
    enPlaceholder: 'Describe your proposal, project/channel and leave a contact (@username)...',
  },
  {
    id: 'report',
    icon: '🚨',
    ruLabel: 'Жалоба на игрока',
    enLabel: 'Player Report',
    subjectTag: 'Жалоба',
    plusTag: 'report',
    ruDesc: 'Читеры, скамеры, оскорбления в чате или накрутка',
    enDesc: 'Cheaters, scammers, chat abuse or multi-accounting',
    ruPlaceholder: 'Укажи ник, @username или ID нарушителя и опиши, что произошло...',
    enPlaceholder: 'Include the offender nick, @username or ID and describe what happened...',
  },
];

export function getSupportCategoryDef(cat: string): SupportCategoryDef {
  return SUPPORT_CATEGORIES.find((c) => c.id === cat) || SUPPORT_CATEGORIES[0];
}

export interface SupportTicketRow {
  id: number;
  userId: string;
  username: string;
  displayName: string;
  category: SupportCategory;
  message: string;
  playerDay: number;
  playerBalance: number;
  playerNetWorth: number;
  status: SupportTicketStatus;
  adminNote: string;
  emailSent: boolean;
  emailTarget: string;
  emailError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportSubmitResult {
  ok: boolean;
  ticket?: SupportTicketRow;
  emailSent?: boolean;
  cooldownSec?: number;
  retryAfterSec?: number;
  error?: string;
}

export interface AdminSupportResponse {
  ok: boolean;
  tickets: SupportTicketRow[];
  countsByCategory: Record<SupportCategory | 'all', number>;
  newCountsByCategory: Record<SupportCategory | 'all', number>;
}
