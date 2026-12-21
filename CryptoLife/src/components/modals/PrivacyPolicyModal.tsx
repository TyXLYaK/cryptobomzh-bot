import React from 'react';
import { FileText, Settings, X } from 'lucide-react';
import type { Lang } from '../../types/game';
import type { StoreChannel } from '../../utils/ads';
import { openExternalUrl } from '../../utils/appUpdate';
import { telegram } from '../../utils/telegram';
import { SwipeSheet } from '../SwipeSheet';

interface PrivacyPolicyModalProps {
  open: boolean;
  lang: Lang;
  storeChannel?: StoreChannel;
  onClose: () => void;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({
  open,
  lang,
  storeChannel = 'web',
  onClose,
}) => {
  if (!open) return null;
  const isEn = lang === 'en';
  const showAdSdkNote = storeChannel !== 'google_play' && storeChannel !== 'telegram';

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[140] bg-black/80 sm:backdrop-blur-sm safe-pt flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md max-h-[86dvh] rounded-t-3xl sm:rounded-2xl bg-[#0e1320] border border-slate-700/90 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#080b14] border-b border-slate-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="font-extrabold text-sm text-white truncate">
              {isEn ? 'Privacy Policy & Rules' : 'Политика конфиденциальности'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Закрыть'}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto custom-scroll text-xs text-slate-200 leading-relaxed">
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 p-3 space-y-1">
            <div className="font-extrabold text-amber-200">
              {isEn ? 'Virtual Simulator Disclaimer' : 'Отказ от ответственности (симулятор)'}
            </div>
            <p className="text-[11px] text-amber-100/90">
              {isEn
                ? 'CryptoHobo is an entertainment trading simulator. All coins, balances, P2P trades, futures, and prizes are 100% virtual. There is no real cryptocurrency, financial advice, or cash withdrawal.'
                : 'CryptoHobo — игровой симулятор трейдера. Все монеты, балансы, P2P-сделки, фьючерсы и награды полностью виртуальны. В игре нет реальной криптовалюты, финансовых советов или вывода денег.'}
            </p>
          </div>

          <div className="rounded-xl bg-[#080b14] border border-slate-800 p-3 space-y-1.5">
            <div className="font-extrabold text-white">
              {isEn ? '1. Data We Process' : '1. Какие данные хранятся'}
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300">
              <li>
                {isEn
                  ? 'Account credentials (email, Google ID, or Telegram ID) for cross-device cloud saves.'
                  : 'Данные входа (email, Google ID или Telegram ID) для облачного сохранения прогресса.'}
              </li>
              <li>
                {isEn
                  ? 'Nickname, avatar, virtual portfolio, stats, clan membership, chat/DM messages, and player reports.'
                  : 'Никнейм, аватар, виртуальный портфель, достижения, клан, сообщения в чате/ЛС и жалобы модерации.'}
              </li>
              {showAdSdkNote && (
                <li>
                  {isEn
                    ? 'Rewarded ads SDK (Android builds) may process advertising identifiers for ad rewards.'
                    : 'В Android-сборках с вознаграждаемой рекламой рекламный SDK может использовать рекламный ID.'}
                </li>
              )}
            </ul>
          </div>

          <div className="rounded-xl bg-[#080b14] border border-slate-800 p-3 space-y-1.5">
            <div className="font-extrabold text-white">
              {isEn ? '2. Chat Safety & Account Deletion' : '2. Безопасность чата и удаление аккаунта'}
            </div>
            <p className="text-[11px] text-slate-300">
              {isEn
                ? 'You can report abusive players or block them anytime from chat, DMs, or their profile. You can also erase your account and cloud data permanently via Settings -> Delete Account & Data.'
                : 'Вы можете пожаловаться на нарушителя или заблокировать его в чате, ЛС или профиле. Удалить аккаунт и все облачные данные навсегда можно в Настройках → Удалить аккаунт и данные.'}
            </p>
            <p className="text-[11px] text-slate-400">
              {isEn ? 'Support & Privacy contact:' : 'Почта поддержки и приватности:'}{' '}
              <span className="text-sky-300 font-semibold">support@cryptohobo.ru</span>
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => void openExternalUrl('https://cryptohobo.ru/privacy.html')}
              className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-[11px] font-bold transition truncate"
            >
              {isEn ? 'Privacy' : 'Политика'}
            </button>
            <button
              type="button"
              onClick={() => void openExternalUrl('https://cryptohobo.ru/offer.html')}
              className="h-9 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-[11px] font-bold transition truncate"
            >
              {isEn ? 'Offer' : 'Оферта'}
            </button>
            <button
              type="button"
              onClick={() => void openExternalUrl('https://cryptohobo.ru/delete-account.html')}
              className="h-9 px-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/35 text-rose-200 text-[11px] font-bold transition truncate"
            >
              {isEn ? 'Delete ID' : 'Удаление'}
            </button>
          </div>
        </div>
      </SwipeSheet>
    </div>
  );
};
