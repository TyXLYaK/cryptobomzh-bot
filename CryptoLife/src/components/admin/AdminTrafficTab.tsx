import React from 'react';
import { BarChart3, BellRing, Copy, Link2, Loader2, RefreshCw } from 'lucide-react';
import {
  buildTrafficCampaignLink,
  type AdminLiveOpsSummary,
  type AdminTrafficSourceRow,
} from '../../core/attribution';

interface AdminTrafficTabProps {
  isEn: boolean;
  liveOps: AdminLiveOpsSummary | null;
  sources: AdminTrafficSourceRow[];
  totalTrackedUsers: number;
  loadingSources: boolean;
  sourcesError: boolean;
  retentionBusy: boolean;
  campaignSlugInput: string;
  copiedCampaignLink: boolean;
  onSetCampaignSlugInput: (val: string) => void;
  onSetCopiedCampaignLink: (val: boolean) => void;
  onLoadSources: () => Promise<void>;
  onRunRetentionPushes: () => Promise<void>;
  onRunFcmTest?: (delaySec: number) => Promise<void>;
}

export const AdminTrafficTab: React.FC<AdminTrafficTabProps> = ({
  isEn,
  liveOps,
  sources,
  totalTrackedUsers,
  loadingSources,
  sourcesError,
  retentionBusy,
  campaignSlugInput,
  copiedCampaignLink,
  onSetCampaignSlugInput,
  onSetCopiedCampaignLink,
  onLoadSources,
  onRunRetentionPushes,
  onRunFcmTest,
}) => {
  const built = buildTrafficCampaignLink(campaignSlugInput);
  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(built.url);
    } catch {
      // Fallback ignored if clipboard blocked
    }
    onSetCopiedCampaignLink(true);
    window.setTimeout(() => onSetCopiedCampaignLink(false), 1800);
  };

  return (
    <div className="space-y-3">
      {/* LiveOps Activity, Retention & Monetization Dashboard */}
      {liveOps && (
        <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>{isEn ? 'LiveOps & Monetization' : 'Активность, удержание и доход'}</span>
            </span>
            <span className="text-[10px] font-mono-num text-slate-400">
              {isEn ? `Season ${liveOps.seasonNumber}` : `Сезон ${liveOps.seasonNumber}`}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <div className="rounded-xl bg-slate-900/80 border border-slate-800/80 px-2 py-2 text-center">
              <div className="text-[10px] text-slate-400">{isEn ? 'Online' : 'Онлайн'}</div>
              <div className="text-sm font-extrabold font-mono-num text-emerald-300">
                {liveOps.onlineNow}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-slate-800/80 px-2 py-2 text-center">
              <div className="text-[10px] text-slate-400">DAU 24ч</div>
              <div className="text-sm font-extrabold font-mono-num text-sky-300">
                {liveOps.dau}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-slate-800/80 px-2 py-2 text-center">
              <div className="text-[10px] text-slate-400">WAU 7д</div>
              <div className="text-sm font-extrabold font-mono-num text-indigo-300">
                {liveOps.wau}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-slate-800/80 px-2 py-2 text-center">
              <div className="text-[10px] text-slate-400">{isEn ? 'New 24h' : 'Новых 24ч'}</div>
              <div className="text-sm font-extrabold font-mono-num text-amber-300">
                +{liveOps.newToday}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] text-slate-400">Retention D1</div>
                <div className="text-[10px] text-slate-500 font-mono-num">
                  {isEn ? `cohort: ${liveOps.retentionD1Base}` : `база: ${liveOps.retentionD1Base}`}
                </div>
              </div>
              <div className="text-base font-extrabold font-mono-num text-emerald-300">
                {liveOps.retentionD1Pct}%
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-2.5 py-2 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] text-slate-400">Retention D7</div>
                <div className="text-[10px] text-slate-500 font-mono-num">
                  {isEn ? `cohort: ${liveOps.retentionD7Base}` : `база: ${liveOps.retentionD7Base}`}
                </div>
              </div>
              <div className="text-base font-extrabold font-mono-num text-sky-300">
                {liveOps.retentionD7Pct}%
              </div>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-2 py-1.5 text-center">
              <div className="text-[10px] text-slate-400">{isEn ? 'Ads 24h' : 'Реклама'}</div>
              <div className="text-xs font-extrabold font-mono-num text-emerald-200">
                {liveOps.adsTodayCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-2 py-1.5 text-center">
              <div className="text-[10px] text-slate-400">Stars ★</div>
              <div className="text-xs font-extrabold font-mono-num text-amber-300">
                {liveOps.starsSpentTotal.toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-2 py-1.5 text-center">
              <div className="text-[10px] text-slate-400">{isEn ? 'Payers' : 'Платящих'}</div>
              <div className="text-xs font-extrabold font-mono-num text-fuchsia-300">
                {liveOps.payingUsersCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-2 py-1.5 text-center">
              <div className="text-[10px] text-slate-400">PRO</div>
              <div className="text-xs font-extrabold font-mono-num text-amber-200">
                {liveOps.seasonProCount}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={retentionBusy}
            onClick={() => void onRunRetentionPushes()}
            className="w-full min-h-[38px] px-3 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-400/45 text-indigo-200 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {retentionBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <BellRing className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>
              {isEn
                ? 'Run offline retention pushes (streak / energy / season)'
                : 'Отправить оффлайн-пуши возврата (стрик / энергия / сезон)'}
            </span>
          </button>

          {onRunFcmTest && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={retentionBusy}
                onClick={() => void onRunFcmTest(0)}
                className="min-h-[36px] px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/45 text-emerald-200 text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-50"
              >
                <BellRing className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Check FCM now' : 'Проверить FCM'}</span>
              </button>
              <button
                type="button"
                disabled={retentionBusy}
                onClick={() => void onRunFcmTest(5)}
                className="min-h-[36px] px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-200 text-[11px] font-bold flex items-center justify-center gap-1 disabled:opacity-50"
              >
                <BellRing className="w-3.5 h-3.5 shrink-0" />
                <span>{isEn ? 'Push in 5s' : 'Тест пуш 5с'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Link Builder */}
      <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-white flex items-center gap-1.5">
            <Link2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{isEn ? 'Campaign Link Builder' : 'Генератор рекламной ссылки'}</span>
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            {isEn ? `Total: ${totalTrackedUsers}` : `Всего: ${totalTrackedUsers}`}
          </span>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={campaignSlugInput}
            onChange={(e) => onSetCampaignSlugInput(e.target.value)}
            placeholder={isEn ? 'Source slug (e.g. channel_1)' : 'Метка (напр. vk_clip_1, rustore)'}
            className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/70"
          />
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>
              {copiedCampaignLink
                ? isEn
                  ? 'Copied!'
                  : 'Скопировано!'
                : isEn
                  ? 'Copy'
                  : 'Копировать'}
            </span>
          </button>
        </div>

        <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-3 py-2 text-[11px] font-mono text-slate-300 break-all">
          {built.url}
        </div>
      </div>

      {/* Funnel Analytics */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-xs font-bold text-slate-300">
          {isEn ? 'Sources & First-Trade Funnel' : 'Источники и вовлечённость'}
        </span>
        <button
          type="button"
          disabled={loadingSources}
          onClick={() => void onLoadSources()}
          className="min-h-[34px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0"
        >
          {loadingSources ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {sourcesError ? (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 p-4 text-center space-y-2">
          <div className="text-xs text-rose-200 font-semibold">
            {isEn ? 'Failed to load traffic sources.' : 'Не удалось загрузить статистику трафика.'}
          </div>
          <button
            type="button"
            onClick={() => void onLoadSources()}
            className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-xs font-bold text-rose-100"
          >
            {isEn ? 'Retry' : 'Повторить'}
          </button>
        </div>
      ) : sources.length === 0 ? (
        <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 p-5 text-center text-xs text-slate-400">
          {loadingSources
            ? isEn
              ? 'Loading traffic stats...'
              : 'Загрузка источников...'
            : isEn
              ? 'No attributed players yet'
              : 'Пока нет данных по источникам'}
        </div>
      ) : (
        <div className="rounded-2xl bg-[#070a12] border border-slate-800/90 overflow-hidden divide-y divide-slate-800/80">
          {sources.map((row) => {
            const clickPct = row.users > 0 ? Math.round((row.clickedUsers / row.users) * 100) : 0;
            const retPct = row.users > 0 ? Math.round((row.retainedUsers / row.users) * 100) : 0;
            return (
              <div key={row.source} className="px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {row.source === 'organic'
                      ? isEn
                        ? 'Organic / Direct'
                        : 'Органика / Прямой заход'
                      : row.source === 'referral'
                        ? isEn
                          ? 'Player Referrals'
                          : 'Рефералы игроков'
                        : row.source}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                    {isEn ? '1+ trade:' : '1+ сделка:'}{' '}
                    <span className="text-emerald-300 font-semibold">
                      {row.clickedUsers} ({clickPct}%)
                    </span>{' '}
                    | {isEn ? 'Engaged:' : 'Вовлечено:'}{' '}
                    <span className="text-sky-300 font-semibold">
                      {row.retainedUsers} ({retPct}%)
                    </span>
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-sm font-extrabold text-white">{row.users}</div>
                  <div className="text-[10px] text-slate-400">
                    ≈ ${row.avgNetWorth.toLocaleString('en-US')}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
