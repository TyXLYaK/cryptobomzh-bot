import React from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Ban,
  Bell,
  BellOff,
  ChevronRight,
  Globe2,
  Languages,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import type { GameState } from '../../types/game';
import { getServerRegionLabel, type ServerRegion } from '../../utils/api/transport';
import { isNativeApp } from '../../utils/appUpdate';
import type { BlockedPlayerEntry } from '../../utils/moderation';

interface SettingsRegionAccountPanelProps {
  activePanel: 'region' | 'account';
  state: GameState;
  en: boolean;
  tgActive: boolean;
  hasOnlineSession?: boolean;
  nicknameChangesLeft: number;
  serverRegion?: ServerRegion;
  bothServersAvailable: boolean;
  showLegacyTgTransfer: boolean;
  confirmTransfer: boolean;
  transferBusy: boolean;
  transferError: string | null;
  blockedPlayers: BlockedPlayerEntry[];
  confirmDeleteStep: boolean;
  deleteBusy: boolean;
  deleteError: string | null;
  onToggleLang: () => void;
  onSwitchServerRegion?: (region: ServerRegion) => void;
  onSetConfirmTransfer: (v: boolean) => void;
  onSetTransferError: (err: string | null) => void;
  onRunLegacyTransfer: () => Promise<void>;
  onOpenChangeNickname?: () => void;
  onOpenWebAuth?: () => void;
  onSignOutWeb?: () => void;
  onToggleTgNotifications?: () => void;
  onUnblockPlayer?: (playerId: string) => void;
  onSetConfirmDeleteStep: (v: boolean) => void;
  onSetDeleteBusy: (v: boolean) => void;
  onSetDeleteError: (err: string | null) => void;
  onDeleteAccount?: () => Promise<{ ok: boolean; error?: string }>;
}

export const SettingsRegionAccountPanel: React.FC<SettingsRegionAccountPanelProps> = ({
  activePanel,
  state,
  en,
  tgActive,
  hasOnlineSession,
  nicknameChangesLeft,
  serverRegion,
  bothServersAvailable,
  showLegacyTgTransfer,
  confirmTransfer,
  transferBusy,
  transferError,
  blockedPlayers,
  confirmDeleteStep,
  deleteBusy,
  deleteError,
  onToggleLang,
  onSwitchServerRegion,
  onSetConfirmTransfer,
  onSetTransferError,
  onRunLegacyTransfer,
  onOpenChangeNickname,
  onOpenWebAuth,
  onSignOutWeb,
  onToggleTgNotifications,
  onUnblockPlayer,
  onSetConfirmDeleteStep,
  onSetDeleteBusy,
  onSetDeleteError,
  onDeleteAccount,
}) => {
  if (activePanel === 'region') {
    return (
      <>
        <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-bold text-slate-100">
            <Languages className="w-4 h-4 text-sky-400" />
            <span>{en ? 'Interface Language' : 'Язык интерфейса'}</span>
          </span>
          <button
            type="button"
            onClick={onToggleLang}
            className="px-3 h-8 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-xs font-extrabold text-sky-200 transition"
          >
            {state.lang === 'ru' ? 'Русский' : 'English'}
          </button>
        </div>

        {serverRegion && (
          <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-200 flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-sky-400" />
                <span>{en ? 'Game Server' : 'Игровой сервер'}</span>
              </span>
              <span className="text-[10px] text-slate-500">
                {en ? 'Separate saves' : 'Разные аккаунты'}
              </span>
            </div>

            {onSwitchServerRegion && bothServersAvailable ? (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (serverRegion !== 'ru') onSwitchServerRegion('ru');
                  }}
                  className={`h-9 px-2 rounded-lg border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                    serverRegion === 'ru'
                      ? 'bg-emerald-500/15 border-emerald-400 text-white'
                      : 'bg-[#0e1320] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>🇷🇺</span>
                  <span className="truncate">{en ? 'CIS/Russia' : 'СНГ/Россия'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (serverRegion !== 'eu') onSwitchServerRegion('eu');
                  }}
                  className={`h-9 px-2 rounded-lg border text-xs font-extrabold transition flex items-center justify-center gap-1.5 ${
                    serverRegion === 'eu'
                      ? 'bg-sky-500/15 border-sky-400 text-white'
                      : 'bg-[#0e1320] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Globe2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>EU / USA</span>
                </button>
              </div>
            ) : (
              <div className="px-2.5 py-1.5 rounded-lg bg-[#0e1320] border border-slate-800 text-xs font-bold text-slate-200">
                {serverRegion === 'ru' ? '🇷🇺 ' : '🌍 '}
                {getServerRegionLabel(serverRegion, state.lang)}
              </div>
            )}

            {/* Strictly only for pre-existing legacy Telegram accounts */}
            {showLegacyTgTransfer &&
              (confirmTransfer ? (
                <div className="rounded-lg bg-sky-950/40 border border-sky-500/40 p-2 space-y-2">
                  <div className="text-[11px] text-sky-100 leading-snug">
                    {en
                      ? 'Transfer your legacy Europe Telegram progress to CIS/Russia (1-time)? Europe & CIS/Russia stay separate afterwards.'
                      : 'Перенести твой старый Telegram-прогресс с Европы на СНГ/Россия (1 раз)? После переноса серверы останутся разными аккаунтами.'}
                  </div>
                  {transferError && (
                    <div className="text-[11px] text-rose-300 font-semibold">
                      {transferError}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={transferBusy}
                      onClick={() => {
                        onSetConfirmTransfer(false);
                        onSetTransferError(null);
                      }}
                      className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                    >
                      {en ? 'Cancel' : 'Отмена'}
                    </button>
                    <button
                      type="button"
                      disabled={transferBusy}
                      onClick={() => void onRunLegacyTransfer()}
                      className="h-8 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-extrabold flex items-center justify-center gap-1 disabled:opacity-60"
                    >
                      {transferBusy && <RefreshCw className="w-3 h-3 animate-spin" />}
                      <span>{en ? 'Transfer' : 'Перенести'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSetTransferError(null);
                    onSetConfirmTransfer(true);
                  }}
                  className="w-full h-9 px-2.5 rounded-lg bg-sky-500/12 hover:bg-sky-500/22 border border-sky-500/40 flex items-center justify-center gap-1.5 text-[11px] font-extrabold text-sky-200 transition"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  <span>
                    {en
                      ? 'Transfer legacy save EU → CIS/Russia (1x)'
                      : 'Перенести прогресс Европа → СНГ/Россия (1 раз)'}
                  </span>
                </button>
              ))}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-2">
        <div className="flex items-center gap-1.5">
          {hasOnlineSession && onOpenChangeNickname && (
            <button
              type="button"
              onClick={onOpenChangeNickname}
              className="flex-1 h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5 transition truncate"
            >
              {nicknameChangesLeft > 0 ? (
                <Pencil className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span className="truncate">
                {en ? 'Nickname' : 'Сменить ник'} ({nicknameChangesLeft > 0 ? '1' : '0'})
              </span>
            </button>
          )}

          {!tgActive &&
            (onOpenWebAuth || onSignOutWeb) &&
            (hasOnlineSession
              ? onSignOutWeb && (
                  <button
                    type="button"
                    onClick={onSignOutWeb}
                    className="flex-1 h-9 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-xs font-bold text-rose-200 flex items-center justify-center gap-1.5 transition"
                  >
                    <LogOut className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                    <span>{en ? 'Sign Out' : 'Выйти'}</span>
                  </button>
                )
              : onOpenWebAuth && (
                  <button
                    type="button"
                    onClick={onOpenWebAuth}
                    className="flex-1 h-9 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-xs font-bold text-emerald-200 flex items-center justify-center gap-1.5 transition"
                  >
                    <LogIn className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>{en ? 'Sign In' : 'Войти'}</span>
                  </button>
                ))}
        </div>

        {onToggleTgNotifications && (
          <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                {state.tgNotificationsEnabled !== false ? (
                  <Bell className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <BellOff className="w-3.5 h-3.5 text-slate-500" />
                )}
                <span>
                  {en
                    ? 'Notifications'
                    : isNativeApp()
                      ? 'Уведомления'
                      : 'Пуши TG-бота'}
                </span>
              </span>
              <button
                type="button"
                onClick={onToggleTgNotifications}
                className={`px-2.5 h-7 rounded-lg text-[11px] font-extrabold border transition ${
                  state.tgNotificationsEnabled !== false
                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                {state.tgNotificationsEnabled !== false
                  ? en
                    ? 'ON'
                    : 'ВКЛ'
                  : en
                    ? 'OFF'
                    : 'ВЫКЛ'}
              </button>
            </div>
            {state.tgNotificationsEnabled !== false && (
              <div className="text-[10px] text-slate-400 leading-snug">
                {en
                  ? 'P2P deals, limit fills, futures TP/SL, Race/Mafia/Battleship rooms, clan & Weekend Sprint.'
                  : 'P2P, лимитки, TP/SL фьючерсов, комнаты гонок и мини-игр, клан и рывок выходного дня.'}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Blocked Players */}
      {blockedPlayers.length > 0 && onUnblockPlayer && (
        <div className="rounded-xl bg-[#080b14] border border-slate-800/90 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
            <span className="flex items-center gap-1.5">
              <Ban className="w-3.5 h-3.5 text-rose-400" />
              <span>{en ? 'Blocked players' : 'Чёрный список'}</span>
            </span>
            <span className="font-mono-num text-slate-400">{blockedPlayers.length}</span>
          </div>
          <div className="space-y-1 max-h-32 overflow-y-auto custom-scroll pr-0.5">
            {blockedPlayers.map((bp) => (
              <div
                key={bp.id}
                className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-[#0e1320] border border-slate-800/80 text-[11px]"
              >
                <span className="text-slate-200 font-semibold truncate">{bp.nick}</span>
                <button
                  type="button"
                  onClick={() => onUnblockPlayer(bp.id)}
                  className="px-2 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-200 text-[10px] font-bold shrink-0 transition"
                >
                  {en ? 'Unblock' : 'Разблок.'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Delete Account */}
      {hasOnlineSession && onDeleteAccount && (
        <div className="pt-1">
          {!confirmDeleteStep ? (
            <button
              type="button"
              onClick={() => {
                onSetDeleteError(null);
                onSetConfirmDeleteStep(true);
              }}
              className="w-full h-9 px-3 rounded-xl bg-rose-950/35 hover:bg-rose-950/55 border border-rose-500/35 flex items-center justify-between gap-2 text-xs font-bold text-rose-200 transition active:scale-[0.99]"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="truncate">
                  {en ? 'Delete Account & Data' : 'Удалить аккаунт и данные'}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-rose-400/70 shrink-0" />
            </button>
          ) : (
            <div className="rounded-xl bg-rose-950/45 border border-rose-500/50 p-2.5 space-y-2">
              <div className="flex items-start gap-2 text-[11px] text-rose-100 leading-snug">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold">
                    {en
                      ? 'Permanent Account Deletion'
                      : 'Безвозвратное удаление аккаунта'}
                  </div>
                  <p className="text-rose-200/85 mt-0.5">
                    {en
                      ? 'Your profile, cloud progress, messages, ⭐ balance, and P2P deals will be permanently erased.'
                      : 'Профиль, облачный прогресс, переписка, баланс ⭐ и сделки будут удалены навсегда без восстановления.'}
                  </p>
                </div>
              </div>
              {deleteError && (
                <div className="text-[11px] font-semibold text-rose-300">
                  {deleteError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => {
                    onSetConfirmDeleteStep(false);
                    onSetDeleteError(null);
                  }}
                  className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                >
                  {en ? 'Cancel' : 'Отмена'}
                </button>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={async () => {
                    if (deleteBusy) return;
                    onSetDeleteError(null);
                    onSetDeleteBusy(true);
                    try {
                      const res = await onDeleteAccount();
                      if (!res.ok) {
                        onSetDeleteError(
                          en
                            ? 'Could not delete account right now. Check connection and try again.'
                            : 'Не удалось удалить аккаунт. Проверь соединение и попробуй снова.'
                        );
                      }
                    } finally {
                      onSetDeleteBusy(false);
                    }
                  }}
                  className="h-8 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold flex items-center justify-center gap-1 disabled:opacity-60"
                >
                  {deleteBusy && <RefreshCw className="w-3 h-3 animate-spin" />}
                  <span>{en ? 'Delete Forever' : 'Удалить навсегда'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
