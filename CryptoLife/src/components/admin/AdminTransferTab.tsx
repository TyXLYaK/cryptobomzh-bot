import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Server,
} from 'lucide-react';
import {
  executeAdminTransfer,
  fetchAdminTransferStatus,
  resetAdminTransferFlags,
  type AdminTransferAccountSide,
  type AdminTransferStatusResult,
} from '../../utils/api/socialApi';

interface AdminTransferTabProps {
  isEn: boolean;
  initialUserId: number | null;
  selfUserId: number | null;
  onSetFeedback: (fb: { ok: boolean; text: string } | null) => void;
  onSelfTransferred?: (nextState: Record<string, unknown>) => void;
}

function formatRegionLabel(region: 'eu' | 'ru' | undefined, isEn: boolean): string {
  if (region === 'ru') return isEn ? 'CIS / Russia (RU)' : 'СНГ / Россия (RU)';
  if (region === 'eu') return isEn ? 'Europe / USA (EU)' : 'Европа / США (EU)';
  return '—';
}

function formatUsd(val: number | undefined): string {
  const n = Math.max(0, Number(val) || 0);
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

function translateTransferError(err: string | undefined, isEn: boolean): string {
  switch (err) {
    case 'peer_secret_missing':
      return isEn
        ? 'TRANSFER_SECRET is not configured on the server.'
        : 'На сервере не настроен секрет межсерверного переноса (TRANSFER_SECRET).';
    case 'source_unreachable':
    case 'source_unavailable':
      return isEn
        ? 'Peer server is unreachable right now.'
        : 'Парный сервер сейчас недоступен.';
    case 'already_migrated':
      return isEn
        ? 'This account already has a transfer flag on one of the servers.'
        : 'У этого аккаунта уже стоит отметка о переносе на одном из серверов.';
    case 'source_save_empty':
      return isEn
        ? 'No meaningful save found on the source server.'
        : 'На исходном сервере нет сохранения для переноса.';
    case 'account_mismatch':
      return isEn
        ? 'Account ID or Email does not match across servers.'
        : 'ID или Email аккаунта не совпадают между серверами.';
    case 'account_banned':
      return isEn ? 'Account is banned.' : 'Аккаунт забанен.';
    case 'player_not_found':
      return isEn ? 'Player not found on current server.' : 'Игрок не найден на текущем сервере.';
    case 'forbidden':
      return isEn ? 'Admin access required.' : 'Нужны права администратора.';
    default:
      return `${isEn ? 'Error' : 'Ошибка'}: ${err || 'failed'}`;
  }
}

export const AdminTransferTab: React.FC<AdminTransferTabProps> = ({
  isEn,
  initialUserId,
  selfUserId,
  onSetFeedback,
  onSelfTransferred,
}) => {
  const [targetInput, setTargetInput] = useState(() => (initialUserId ? String(initialUserId) : ''));
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<AdminTransferStatusResult | null>(null);
  const [confirmExecute, setConfirmExecute] = useState(false);
  const [confirmResetFlags, setConfirmResetFlags] = useState(false);

  const parsedTargetId = /^\d+$/.test(targetInput.trim()) ? Number(targetInput.trim()) : 0;
  const validTargetId = Number.isSafeInteger(parsedTargetId) && parsedTargetId > 0;

  const handleInspect = async () => {
    if (!validTargetId || loading) return;
    setLoading(true);
    setConfirmExecute(false);
    setConfirmResetFlags(false);
    onSetFeedback(null);
    try {
      const res = await fetchAdminTransferStatus(parsedTargetId);
      if (!res.ok) {
        setStatus(null);
        onSetFeedback({ ok: false, text: translateTransferError(res.error, isEn) });
        return;
      }
      setStatus(res);
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteTransfer = async () => {
    if (!validTargetId || !status?.peerRegion || busy) return;
    setBusy(true);
    onSetFeedback(null);
    try {
      const res = await executeAdminTransfer(parsedTargetId, status.peerRegion);
      if (!res.ok) {
        onSetFeedback({ ok: false, text: translateTransferError(res.error, isEn) });
        return;
      }
      setConfirmExecute(false);
      if (res.save?.state && selfUserId && Number(res.targetUserId) === selfUserId && onSelfTransferred) {
        onSelfTransferred(res.save.state);
      }
      onSetFeedback({
        ok: true,
        text: isEn
          ? `Transferred ID ${parsedTargetId} (${res.migratedFromRegion?.toUpperCase()} → ${res.targetRegion?.toUpperCase()}, Day ${res.day ?? 1}, ⭐ +${res.starsTransferred ?? 0})`
          : `Перенесён ID ${parsedTargetId} (${res.migratedFromRegion?.toUpperCase()} → ${res.targetRegion?.toUpperCase()}, День ${res.day ?? 1}, ⭐ +${res.starsTransferred ?? 0})`,
      });
      const refreshed = await fetchAdminTransferStatus(parsedTargetId);
      if (refreshed.ok) setStatus(refreshed);
    } finally {
      setBusy(false);
    }
  };

  const handleResetFlags = async () => {
    if (!validTargetId || busy) return;
    setBusy(true);
    onSetFeedback(null);
    try {
      const res = await resetAdminTransferFlags(parsedTargetId);
      if (!res.ok) {
        onSetFeedback({ ok: false, text: translateTransferError(res.error, isEn) });
        return;
      }
      setConfirmResetFlags(false);
      onSetFeedback({
        ok: true,
        text: isEn
          ? `Transfer flags cleared on current server for ID ${parsedTargetId}`
          : `Флаги переноса сброшены на текущем сервере для ID ${parsedTargetId}`,
      });
      const refreshed = await fetchAdminTransferStatus(parsedTargetId);
      if (refreshed.ok) setStatus(refreshed);
    } finally {
      setBusy(false);
    }
  };

  const renderSideCard = (
    title: string,
    region: 'eu' | 'ru' | undefined,
    side: AdminTransferAccountSide | null | undefined,
    errText?: string | null
  ) => (
    <div className="rounded-xl bg-[#0a0e19] border border-slate-800/90 p-2.5 space-y-1.5 min-w-0">
      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
        <Server className="w-3.5 h-3.5 text-sky-400 shrink-0" />
        <span className="truncate">{title}</span>
      </div>
      <div className="text-[11px] font-semibold text-white truncate">{formatRegionLabel(region, isEn)}</div>
      {errText ? (
        <div className="text-[11px] text-amber-300/90 leading-snug">{translateTransferError(errText, isEn)}</div>
      ) : !side ? (
        <div className="text-[11px] text-slate-500">—</div>
      ) : !side.exists ? (
        <div className="text-[11px] text-slate-400">
          {isEn ? 'Account not created on this server' : 'Аккаунт ещё не создан на этом сервере'}
        </div>
      ) : (
        <div className="text-[11px] text-slate-300 font-mono-num space-y-0.5 leading-snug">
          <div className="font-sans font-semibold text-white truncate">
            {side.displayName} {side.isBanned ? '(BAN)' : ''}
          </div>
          <div className="text-slate-400 truncate">
            ID {side.userId}
            {side.email ? ` · ${side.email}` : ''}
          </div>
          <div>
            {side.hasSave
              ? `${isEn ? 'Day' : 'День'} ${side.day} · ${formatUsd(side.netWorth)} · ⭐ ${side.starsBalance}`
              : isEn
                ? 'Empty save (Day 1)'
                : 'Пустой сейв (День 1)'}
          </div>
          {(side.migratedFromRegion || side.exportedToRegion) && (
            <div className="text-amber-300">
              {side.migratedFromRegion
                ? `${isEn ? 'Imported from' : 'Импортирован из'} ${side.migratedFromRegion.toUpperCase()}`
                : `${isEn ? 'Exported to' : 'Экспортирован на'} ${side.exportedToRegion?.toUpperCase()}`}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const hasLocalMigrationFlag = Boolean(
    status?.local?.migratedFromRegion || status?.local?.exportedToRegion
  );

  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
        <div className="space-y-0.5">
          <div className="text-xs font-bold text-white flex items-center gap-1.5">
            <ArrowRightLeft className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>{isEn ? 'Cross-Server Account Transfer' : 'Перенос аккаунта между серверами'}</span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {isEn
              ? 'Admin-only tool. Regular players can no longer transfer accounts themselves. To move RU → EU or EU → RU, open the admin panel on the target server.'
              : 'Доступно только админу — обычные игроки больше не могут переносить аккаунт сами. Чтобы перенести игрока, открой админку на целевом сервере.'}
          </p>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            inputMode="numeric"
            value={targetInput}
            onChange={(e) => {
              setTargetInput(e.target.value.replace(/[^\d]/g, '').slice(0, 20));
              setConfirmExecute(false);
              setConfirmResetFlags(false);
            }}
            onKeyDown={(e) => e.key === 'Enter' && void handleInspect()}
            placeholder={isEn ? 'Target player numeric ID...' : 'Числовой ID игрока на этом сервере...'}
            className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs font-mono-num text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
          />
          <button
            type="button"
            disabled={!validTargetId || loading}
            onClick={() => void handleInspect()}
            className="h-9 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 text-sky-100 text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{isEn ? 'Check' : 'Проверить'}</span>
          </button>
        </div>
      </div>

      {status && (
        <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {renderSideCard(
              isEn ? 'Target (This server)' : 'Целевой (Этот сервер)',
              status.currentRegion,
              status.local
            )}
            {renderSideCard(
              isEn ? 'Source (Peer server)' : 'Исходный (Парный сервер)',
              status.peerRegion,
              status.peer,
              status.peerError
            )}
          </div>

          {status.canExecuteImport ? (
            confirmExecute ? (
              <div className="rounded-xl bg-sky-950/35 border border-sky-500/45 p-2.5 space-y-2">
                <div className="flex items-start gap-2 text-[11px] text-sky-100 leading-snug">
                  <CheckCircle2 className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                  <span>
                    {isEn
                      ? `Transfer ID ${parsedTargetId} from ${status.peerRegion?.toUpperCase()} to ${status.currentRegion?.toUpperCase()}? Save, progress and ⭐ Stars will move here; clans and referrals stay per server.`
                      : `Перенести ID ${parsedTargetId} с ${status.peerRegion?.toUpperCase()} на ${status.currentRegion?.toUpperCase()}? Сейв, прогресс и ⭐ переедут сюда, кланы и рефералы останутся на своих серверах.`}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmExecute(false)}
                    className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                  >
                    {isEn ? 'Cancel' : 'Отмена'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExecuteTransfer()}
                    className="h-8 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[11px] font-extrabold flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isEn ? 'Confirm Transfer' : 'Подтвердить перенос'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmExecute(true)}
                className="w-full h-9 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 text-xs font-extrabold flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>
                  {isEn
                    ? `Transfer ${status.peerRegion?.toUpperCase()} → ${status.currentRegion?.toUpperCase()}`
                    : `Перенести ${status.peerRegion?.toUpperCase()} → ${status.currentRegion?.toUpperCase()}`}
                </span>
              </button>
            )
          ) : (
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 px-3 py-2 text-[11px] text-slate-400 leading-snug">
              {status.peerError
                ? translateTransferError(status.peerError, isEn)
                : !status.local?.exists
                  ? isEn
                    ? 'Ask the player to sign in on this server once before transferring.'
                    : 'Попроси игрока один раз войти на этом сервере перед переносом.'
                  : !status.peer?.exists || !status.peer?.hasSave
                    ? isEn
                      ? 'No transferable save found on the peer server.'
                      : 'На парном сервере нет сохранения для переноса.'
                    : isEn
                      ? 'Transfer is blocked because one of the accounts already has a migration flag or ban.'
                      : 'Перенос заблокирован: уже есть отметка о переносе или бан.'}
            </div>
          )}

          {hasLocalMigrationFlag && (
            <div className="pt-2 border-t border-slate-800/80">
              {confirmResetFlags ? (
                <div className="rounded-xl bg-amber-950/35 border border-amber-500/40 p-2.5 space-y-2">
                  <div className="flex items-start gap-2 text-[11px] text-amber-100 leading-snug">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      {isEn
                        ? `Clear migration lock flags on ${status.currentRegion?.toUpperCase()} for ID ${parsedTargetId}?`
                        : `Сбросить флаги переноса на сервере ${status.currentRegion?.toUpperCase()} для ID ${parsedTargetId}?`}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmResetFlags(false)}
                      className="h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold"
                    >
                      {isEn ? 'Cancel' : 'Отмена'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResetFlags()}
                      className="h-8 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold"
                    >
                      {isEn ? 'Reset Flags' : 'Сбросить флаги'}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmResetFlags(true)}
                  className="w-full h-9 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Reset Local Transfer Flags' : 'Сбросить флаги переноса'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
