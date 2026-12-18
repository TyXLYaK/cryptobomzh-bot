import React, { useEffect, useState } from 'react';
import { Globe2, Languages, RefreshCw, Server, Sparkles } from 'lucide-react';
import heroPortraitImg from '../assets/images/alex_boss_portrait_1796470929186.webp';
import {
  probeTelegramServerProgress,
  type TelegramServerProbeResult,
} from '../utils/api/authApi';
import type { ServerRegion } from '../utils/api/transport';

interface TelegramServerSelectScreenProps {
  lang: 'ru' | 'en';
  initData: string;
  onToggleLang?: () => void;
  onSelectRegion: (region: ServerRegion) => Promise<void> | void;
}

function formatProbeNetWorth(n: number | undefined): string {
  const safe = Math.max(0, Number(n) || 0);
  if (safe >= 1_000_000) return `$${(safe / 1_000_000).toFixed(2)}M`;
  if (safe >= 1_000) return `$${Math.round(safe).toLocaleString('en-US')}`;
  return `$${Math.round(safe)}`;
}

export const TelegramServerSelectScreen: React.FC<TelegramServerSelectScreenProps> = ({
  lang,
  initData,
  onToggleLang,
  onSelectRegion,
}) => {
  const en = lang === 'en';
  const [probing, setProbing] = useState(true);
  const [probes, setProbes] = useState<{
    ru: TelegramServerProbeResult | null;
    eu: TelegramServerProbeResult | null;
  }>({ ru: null, eu: null });
  const [busyRegion, setBusyRegion] = useState<ServerRegion | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setProbing(true);
    void Promise.all([
      probeTelegramServerProgress('ru', initData),
      probeTelegramServerProgress('eu', initData),
    ]).then(([ruRes, euRes]) => {
      if (cancelled) return;
      setProbes({ ru: ruRes, eu: euRes });
      setProbing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [initData]);

  const handlePick = async (region: ServerRegion) => {
    if (busyRegion) return;
    setErrorMsg(null);
    setBusyRegion(region);
    try {
      await onSelectRegion(region);
    } catch {
      setErrorMsg(
        en
          ? 'Could not connect to selected server. Check connection or try the other server.'
          : 'Не удалось подключиться к серверу. Проверь интернет/VPN или выбери другой сервер.'
      );
      setBusyRegion(null);
    }
  };

  const renderProbeStatus = (region: ServerRegion, res: TelegramServerProbeResult | null) => {
    if (probing) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>{en ? 'Checking profile...' : 'Проверяем профиль...'}</span>
        </span>
      );
    }
    if (!res?.reachable) {
      return (
        <span className="text-[11px] font-semibold text-amber-300/90">
          {region === 'eu'
            ? en
              ? 'VPN may be required in Russia'
              : 'В РФ может потребоваться VPN'
            : en
              ? 'Connection check skipped'
              : 'Проверка недоступна'}
        </span>
      );
    }
    if (res.hasSave) {
      return (
        <span
          className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${
            region === 'ru' ? 'text-emerald-300' : 'text-sky-300'
          }`}
        >
          <Sparkles className="w-3 h-3 shrink-0" />
          <span>
            {en
              ? `Found save | Day ${res.day || 1} | ${formatProbeNetWorth(res.netWorth)}`
              : `Есть профиль | День ${res.day || 1} | ${formatProbeNetWorth(res.netWorth)}`}
          </span>
        </span>
      );
    }
    return (
      <span className="text-[11px] font-semibold text-slate-400">
        {en ? 'New account (Day 1)' : 'Новый профиль (День 1)'}
      </span>
    );
  };

  return (
    <div className="min-h-screen w-full bg-[#070910] text-slate-100 safe-pt safe-pb-compact flex flex-col justify-between px-4 py-5 sm:p-6">
      <div className="w-full max-w-md mx-auto flex items-center justify-between gap-3">
        <span className="text-sm font-extrabold tracking-tight text-white whitespace-nowrap">
          CryptoHobo
        </span>
        {onToggleLang && (
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[40px] px-3 rounded-xl bg-[#0c101b] border border-slate-800 hover:border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition"
          >
            <Languages className="w-3.5 h-3.5 text-sky-300" />
            <span>{lang.toUpperCase()}</span>
          </button>
        )}
      </div>

      <div className="w-full max-w-md mx-auto my-auto py-6 space-y-5">
        <div className="text-center space-y-3">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-[#0c101b] border border-slate-700/80 shadow-xl overflow-hidden flex items-center justify-center">
            <img
              src={heroPortraitImg}
              alt="CryptoHobo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight text-balance">
              {en ? 'Choose Your Server' : 'Выбери сервер игры'}
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
              {en
                ? 'Telegram Mini App will remember your server and load that profile on every launch.'
                : 'Telegram запомнит выбор и при каждом запуске будет подтягивать именно этот профиль.'}
            </p>
          </div>
        </div>

        <div className="rounded-3xl bg-[#0c101b] border border-slate-800 shadow-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
            <span className="font-bold text-slate-300 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-emerald-400" />
              <span>{en ? 'Regional Shards' : 'Региональные серверы'}</span>
            </span>
            <span>{en ? 'Separate saves' : 'Разные аккаунты'}</span>
          </div>

          <button
            type="button"
            disabled={Boolean(busyRegion)}
            onClick={() => void handlePick('ru')}
            className="w-full p-3.5 rounded-2xl bg-[#070a12] hover:bg-emerald-950/25 border border-emerald-500/45 hover:border-emerald-400 text-left transition flex items-center justify-between gap-3 disabled:opacity-60"
          >
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-extrabold text-white flex items-center gap-2">
                <span>🇷🇺 {en ? 'CIS / Russia' : 'СНГ/Россия'}</span>
                {probes.ru?.hasSave && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300">
                    {en ? 'Active' : 'Твой сейв'}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400">
                {en ? 'Russia & CIS | Works without VPN' : 'РФ и СНГ | Работает быстро без VPN'}
              </div>
              <div>{renderProbeStatus('ru', probes.ru)}</div>
            </div>
            {busyRegion === 'ru' ? (
              <RefreshCw className="w-5 h-5 text-emerald-400 animate-spin shrink-0" />
            ) : null}
          </button>

          <button
            type="button"
            disabled={Boolean(busyRegion)}
            onClick={() => void handlePick('eu')}
            className="w-full p-3.5 rounded-2xl bg-[#070a12] hover:bg-sky-950/25 border border-sky-500/45 hover:border-sky-400 text-left transition flex items-center justify-between gap-3 disabled:opacity-60"
          >
            <div className="space-y-1 min-w-0">
              <div className="text-sm font-extrabold text-white flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Европа / США</span>
                {probes.eu?.hasSave && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-300">
                    {en ? 'Active' : 'Твой сейв'}
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-400">
                {en
                  ? 'Global server | Legacy Telegram accounts'
                  : 'Global | Старые Telegram-аккаунты и мир'}
              </div>
              <div>{renderProbeStatus('eu', probes.eu)}</div>
            </div>
            {busyRegion === 'eu' ? (
              <RefreshCw className="w-5 h-5 text-sky-400 animate-spin shrink-0" />
            ) : null}
          </button>

          {errorMsg && (
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/45 px-3 py-2 text-[11px] font-semibold text-rose-200 leading-snug">
              {errorMsg}
            </div>
          )}

          <div className="rounded-xl bg-slate-900/70 border border-slate-800/80 px-3 py-2.5 text-[11px] text-slate-400 leading-relaxed">
            {en
              ? 'CIS/Russia and Europe are separate accounts. You can switch servers or transfer your progress once anytime in Settings.'
              : 'СНГ/Россия и Европа — разные аккаунты. В Настройках потом можно переключить сервер или 1 раз перенести прогресс.'}
          </div>
        </div>
      </div>

      <div className="w-full max-w-md mx-auto text-center text-[11px] text-slate-500">
        {en
          ? 'Same Telegram account syncs across Web, APK, and Mini App'
          : 'Профиль привязан к твоему Telegram на выбранном сервере'}
      </div>
    </div>
  );
};
