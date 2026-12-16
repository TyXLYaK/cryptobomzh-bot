import type { Lang } from '../types/game';

/**
 * Lightweight centralized translation helper.
 * Picks Russian or English copy based on active game language without duplicating ternary checks.
 */
export function tr(lang: Lang, ru: string, en: string): string {
  return lang === 'en' ? en : ru;
}

export const COMMON_I18N: Record<
  Lang,
  {
    close: string;
    cancel: string;
    save: string;
    back: string;
    buy: string;
    loading: string;
    processing: string;
    confirm: string;
    error: string;
    authRequired: string;
    energy: string;
    calmness: string;
    profit: string;
    loss: string;
    copy: string;
    copied: string;
    share: string;
    check: string;
    dismiss: string;
    today: string;
    limitReached: string;
    maxLabel: string;
  }
> = {
  ru: {
    close: 'Закрыть',
    cancel: 'Отмена',
    save: 'Сохранить',
    back: 'Назад',
    buy: 'Купить',
    loading: 'Загрузка...',
    processing: 'Покупка...',
    confirm: 'Подтвердить',
    error: 'Ошибка',
    authRequired: 'Войди в аккаунт',
    energy: 'Энергия',
    calmness: 'Спокойствие',
    profit: 'Прибыль',
    loss: 'Убыток',
    copy: 'Копировать',
    copied: 'Скопировано',
    share: 'Поделиться',
    check: 'Проверить',
    dismiss: 'Скрыть',
    today: 'Сегодня',
    limitReached: 'Лимит',
    maxLabel: 'Макс',
  },
  en: {
    close: 'Close',
    cancel: 'Cancel',
    save: 'Save',
    back: 'Back',
    buy: 'Buy',
    loading: 'Loading...',
    processing: 'Processing...',
    confirm: 'Confirm',
    error: 'Error',
    authRequired: 'Sign in required',
    energy: 'Energy',
    calmness: 'Calmness',
    profit: 'Profit',
    loss: 'Loss',
    copy: 'Copy',
    copied: 'Copied',
    share: 'Share',
    check: 'Check',
    dismiss: 'Dismiss',
    today: 'Today',
    limitReached: 'Limit reached',
    maxLabel: 'Max',
  },
};
