import { useMemo, useState, useSyncExternalStore } from 'react';
import { STORAGE_KEY } from '../data/gameData';
import {
  SAVE_VERSION,
  freezeSaving,
  listBackups,
  parseSave,
  restoreBackup,
} from '../core/save';
import { BALANCE } from '../core/balance';
import { goalTable, sideJobTable, simulateSlots } from '../core/economySim';
import { clearEvents, getEvents, subscribeEvents, summarizeEvents } from '../core/eventLog';

type DevTab = 'save' | 'economy' | 'events';

function reloadSoon() {
  freezeSaving();
  window.setTimeout(() => window.location.reload(), 50);
}

function writeRawAndReload(raw: string) {
  freezeSaving();
  localStorage.setItem(STORAGE_KEY, raw);
  reloadSoon();
}

function Btn({
  children,
  onClick,
  tone = 'default',
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone?: 'default' | 'danger';
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold active:scale-95 ${
        tone === 'danger'
          ? 'border-red-500/40 bg-red-500/10 text-red-300'
          : 'border-white/15 bg-white/5 text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

function SaveSection() {
  const [importText, setImportText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const raw = localStorage.getItem(STORAGE_KEY);
  const info = parseSave(raw);
  const backups = listBackups();

  const mutate = (fn: (o: Record<string, unknown>) => Record<string, unknown>) => {
    if (!raw) return;
    writeRawAndReload(JSON.stringify(fn(JSON.parse(raw))));
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border border-white/10 bg-black/30 p-2 text-[11px] leading-5 text-slate-300">
        <div>
          Формат игры: <b className="text-white">v{SAVE_VERSION}</b>
        </div>
        <div>
          Сейв в браузере: <b className="text-white">{raw ? `${(raw.length / 1024).toFixed(1)} КБ` : 'нет'}</b>
          {raw && (
            <>
              {' '}
              · версия <b className="text-white">{info.fromVersion}</b> · {info.status}
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <Btn
          onClick={() => {
            if (!raw) return;
            void navigator.clipboard?.writeText(raw);
            setMsg('Сейв скопирован в буфер обмена');
          }}
        >
          Экспорт в буфер
        </Btn>
        <Btn
          onClick={() => {
            if (!raw) return;
            const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
            const a = document.createElement('a');
            a.href = url;
            a.download = `cryptobomzh-save-v${info.fromVersion}.json`;
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          Скачать файл
        </Btn>
        <Btn
          onClick={() =>
            mutate((o) => {
              const { version: _v, ...rest } = o;
              void _v;
              return rest;
            })
          }
        >
          Сделать «старый» сейв (без версии)
        </Btn>
        <Btn onClick={() => mutate((o) => ({ ...o, version: SAVE_VERSION + 5 }))}>
          Сейв «из будущего»
        </Btn>
        <Btn onClick={() => writeRawAndReload('{"state": {"balance": 12')}>Битый сейв</Btn>
        <Btn
          onClick={() =>
            mutate((o) => ({
              ...o,
              state: { ...(o.state as object), balance: 1_000_000, debt: 0 },
            }))
          }
        >
          Дать $1 000 000
        </Btn>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Импорт сейва</div>
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder="Вставь JSON сейва сюда"
          className="h-16 w-full rounded-lg border border-white/15 bg-black/40 p-2 font-mono text-[10px] text-slate-200"
        />
        <Btn
          onClick={() => {
            const res = parseSave(importText.trim());
            if (!res.bundle) {
              setMsg(`Не подходит: ${res.status}`);
              return;
            }
            writeRawAndReload(JSON.stringify(res.bundle));
          }}
        >
          Загрузить
        </Btn>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Резервные копии ({backups.length})
        </div>
        {backups.length === 0 && (
          <div className="text-[11px] text-slate-500">
            Появляются автоматически перед миграцией или при битом сейве.
          </div>
        )}
        {backups.map((b) => (
          <div
            key={b.key}
            className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-[11px] text-slate-300"
          >
            <span>
              {new Date(b.atMs).toLocaleTimeString()} · {b.reason} · {(b.bytes / 1024).toFixed(1)} КБ
            </span>
            <Btn
              onClick={() => {
                if (restoreBackup(b.key)) reloadSoon();
              }}
            >
              Вернуть
            </Btn>
          </div>
        ))}
      </div>

      <Btn
        tone="danger"
        onClick={() => {
          freezeSaving();
          localStorage.removeItem(STORAGE_KEY);
          reloadSoon();
        }}
      >
        Удалить сейв и начать заново
      </Btn>

      {msg && <div className="text-[11px] text-emerald-300">{msg}</div>}
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-[11px]">
      <span className="text-slate-400">{label}</span>
      <b className="text-right text-white">{value}</b>
    </div>
  );
}

function EconomySection() {
  const [spins, setSpins] = useState(100000);
  const [bet, setBet] = useState<number>(BALANCE.slots.defaultBet);
  const [seed, setSeed] = useState(1);
  const slots = useMemo(() => simulateSlots(spins, bet, seed), [spins, bet, seed]);
  const jobs = useMemo(() => sideJobTable(), []);
  const goals = useMemo(() => goalTable(), []);
  const rtpOk = Math.abs(slots.measuredRtp - slots.configRtp) < 0.02;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 rounded-lg border border-white/10 bg-black/30 p-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Слоты: симуляция</div>
        <div className="flex flex-wrap gap-1.5">
          {[10000, 100000, 1000000].map((n) => (
            <Btn key={n} onClick={() => setSpins(n)}>
              {n.toLocaleString('ru-RU')} спинов{spins === n ? ' ✓' : ''}
            </Btn>
          ))}
          <Btn onClick={() => setBet(bet === 25 ? 100 : 25)}>Ставка ${bet}</Btn>
          <Btn onClick={() => setSeed((v) => v + 1)}>Новый seed ({seed})</Btn>
        </div>
        <Row label="RTP по конфигу" value={`${(slots.configRtp * 100).toFixed(1)}%`} />
        <Row
          label="RTP в симуляции"
          value={<span className={rtpOk ? 'text-emerald-300' : 'text-amber-300'}>{(slots.measuredRtp * 100).toFixed(2)}%</span>}
        />
        <Row label="Доля выигрышных спинов" value={`${(slots.hitRate * 100).toFixed(1)}%`} />
        <Row label="Максимальный множитель" value={`x${slots.biggestWinMult}`} />
        <Row label="Худшая просадка" value={`$${slots.worstDrawdown.toLocaleString('ru-RU')}`} />
      </div>

      <div className="flex flex-col gap-1.5 rounded-lg border border-white/10 bg-black/30 p-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Подработки (старт игры)</div>
        {jobs.map((j) => (
          <div key={j.job} className="rounded-md bg-white/5 p-1.5">
            <div className="mb-0.5 text-[11px] font-bold text-white">{j.job === 'courier' ? 'Курьер' : 'Промоутер'}</div>
            <Row label="Выплата за смену" value={`$${j.payout}`} />
            <Row label="Фокус / время / стресс" value={`${j.focusCost}% / ${j.timeCostSec}с / +${j.stressGain}%`} />
            <Row label="$ за 1% фокуса" value={`$${j.perFocusPoint}`} />
            <Row label="$ за игровую минуту" value={`$${j.perGameMinute}`} />
            <Row
              label="Со 100% фокуса"
              value={`${j.jobsFromFullFocus} смен = $${j.incomeFromFullFocus}`}
            />
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1 rounded-lg border border-white/10 bg-black/30 p-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Сколько полных баров фокуса копить на покупку
        </div>
        {goals.map((g) => (
          <Row key={`${g.kind}-${g.name}`} label={`${g.name} · $${g.price}`} value={`${g.fullFocusRuns}×`} />
        ))}
      </div>
    </div>
  );
}

function useEvents() {
  return useSyncExternalStore(subscribeEvents, () => getEvents().length);
}

function EventsSection() {
  useEvents();
  const events = getEvents();
  const summary = summarizeEvents(events);
  const rows = Object.entries(summary).sort((a, b) => b[1].total - a[1].total);
  const last = events.slice(-25).reverse();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-slate-300">Событий в журнале: <b className="text-white">{events.length}</b></span>
        <Btn tone="danger" onClick={clearEvents}>
          Очистить
        </Btn>
      </div>
      <div className="flex flex-col gap-1 rounded-lg border border-white/10 bg-black/30 p-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Сводка по командам</div>
        {rows.length === 0 && <div className="text-[11px] text-slate-500">Пока пусто. Поиграй, и тут появятся действия.</div>}
        {rows.map(([type, r]) => (
          <Row
            key={type}
            label={type}
            value={`${r.total} (ошибок ${r.failed}) · ${r.delta >= 0 ? '+' : ''}$${r.delta.toFixed(0)}`}
          />
        ))}
      </div>
      <div className="flex flex-col gap-1 rounded-lg border border-white/10 bg-black/30 p-2">
        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Последние 25</div>
        {last.map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-2 text-[10px] text-slate-300">
            <span>
              {new Date(e.atMs).toLocaleTimeString()} · {e.type}
            </span>
            <span className={e.ok ? 'text-emerald-300' : 'text-red-300'}>
              {e.ok ? (e.balanceDelta ? `${e.balanceDelta > 0 ? '+' : ''}${e.balanceDelta}` : 'ok') : e.error}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DevPanel() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<DevTab>('save');

  if (!import.meta.env.DEV) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Открыть панель разработчика"
        className="fixed top-1 right-1 lg:top-auto lg:right-auto lg:bottom-2 lg:left-2 z-[90] rounded-md border border-fuchsia-400/40 bg-fuchsia-500/15 px-1.5 py-0.5 text-[9px] font-black tracking-widest text-fuchsia-200/80 hover:opacity-100 backdrop-blur"
      >
        DEV
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60" onClick={() => setOpen(false)}>
          <div
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-white/10 bg-slate-900 p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="flex gap-1">
                {([
                  ['save', 'Сейвы'],
                  ['economy', 'Экономика'],
                  ['events', 'Журнал'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`rounded-md px-2 py-1 text-[11px] font-bold ${
                      tab === id ? 'bg-fuchsia-500/30 text-white' : 'text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md px-2 py-1 text-xs text-slate-300"
                aria-label="Закрыть"
              >
                ✕
              </button>
            </div>
            {tab === 'save' && <SaveSection />}
            {tab === 'economy' && <EconomySection />}
            {tab === 'events' && <EventsSection />}
          </div>
        </div>
      )}
    </>
  );
}
