import React, { useEffect, useState } from 'react';
import { Download, Loader2, Share2, X } from 'lucide-react';
import { stripUrlsForCardCaption } from '../../utils/shareCardCaption';
import type { SoundKind } from '../../utils/soundFx';
import { telegram } from '../../utils/telegram';

export type SharePreviewKind =
  | 'profile'
  | 'trade'
  | 'referral'
  | 'race'
  | 'race_lap'
  | 'mafia'
  | 'battleship'
  | 'weekly_pnl';

export interface SharePreviewMeta {
  title: string;
  caption: string;
  fallbackText: string;
  fallbackUrl?: string;
  buttonText: string;
}

export interface SharePreviewRequest {
  kind: SharePreviewKind;
  initialLang: 'ru' | 'en';
  fileName: string;
  startParam?: string;
  renderBlob: (lang: 'ru' | 'en', mimeType: 'image/png' | 'image/jpeg') => Promise<Blob | null>;
  buildMeta: (lang: 'ru' | 'en') => SharePreviewMeta;
}

interface ShareCardPreviewModalProps {
  request: SharePreviewRequest | null;
  uiLang: 'ru' | 'en';
  onClose: () => void;
  notify: (msg: string) => void;
  playSfx: (kind: SoundKind) => void;
}

export const ShareCardPreviewModal: React.FC<ShareCardPreviewModalProps> = ({
  request,
  uiLang,
  onClose,
  notify,
  playSfx,
}) => {
  const [cardLang, setCardLang] = useState<'ru' | 'en'>(request?.initialLang || uiLang);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [sending, setSending] = useState(false);
  const [renderFailed, setRenderFailed] = useState(false);

  const isEnUi = uiLang === 'en';

  useEffect(() => {
    if (request) {
      setCardLang(request.initialLang);
    }
  }, [request]);

  useEffect(() => {
    if (!request) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setRendering(true);
    setRenderFailed(false);

    void request
      .renderBlob(cardLang, 'image/png')
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setRenderFailed(true);
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return objectUrl;
        });
      })
      .catch(() => {
        if (!cancelled) setRenderFailed(true);
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [request, cardLang]);

  if (!request) return null;

  const meta = request.buildMeta(cardLang);

  const handleShare = async () => {
    if (sending) return;
    setSending(true);
    playSfx('click');
    try {
      if (telegram.isActive()) {
        const jpgBlob = await request.renderBlob(cardLang, 'image/jpeg');
        const tgRes = await telegram.sharePreparedCard({
          imageBlob: jpgBlob,
          caption: stripUrlsForCardCaption(meta.caption),
          buttonText: meta.buttonText,
          startParam: request.startParam || '',
        });
        if (tgRes === 'shared' || tgRes === 'aborted') {
          if (tgRes === 'shared') {
            playSfx('reward');
            onClose();
          }
          return;
        }
      }

      const pngBlob = await request.renderBlob(cardLang, 'image/png');
      const { trySharePngCardFile } = await import('../../utils/shareCard');
      const fileRes = await trySharePngCardFile(
        pngBlob,
        request.fileName,
        meta.title,
        meta.fallbackText
      );
      if (fileRes === 'shared' || fileRes === 'aborted') {
        if (fileRes === 'shared') {
          playSfx('reward');
          onClose();
        }
        return;
      }

      const res = await telegram.shareResult(meta.fallbackText, meta.fallbackUrl);
      if (res === 'copied') {
        notify(isEnUi ? 'Copied to clipboard!' : 'Скопировано в буфер обмена!');
      }
      onClose();
    } finally {
      setSending(false);
    }
  };

  const handleDownloadPng = async () => {
    if (sending) return;
    setSending(true);
    playSfx('click');
    try {
      const pngBlob = await request.renderBlob(cardLang, 'image/png');
      if (!pngBlob) {
        notify(
          isEnUi
            ? 'Could not generate card image.'
            : 'Не удалось создать картинку карточки.'
        );
        return;
      }
      const url = URL.createObjectURL(pngBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = request.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      playSfx('reward');
      notify(isEnUi ? 'PNG card saved!' : 'PNG-карточка сохранена!');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEnUi ? 'Share card preview' : 'Предпросмотр карточки'}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/80 sm:backdrop-blur-sm p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[460px] rounded-2xl bg-[#0c1220] border border-slate-700/90 shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-800/90 bg-[#090e1a]">
          <div className="min-w-0">
            <div className="text-sm font-black text-white truncate">
              {isEnUi ? 'Card Preview' : 'Предпросмотр карточки'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {meta.title}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* RU / EN language switcher for card */}
            <div
              className="inline-flex rounded-lg bg-slate-900 border border-slate-700/80 p-0.5"
              role="group"
              aria-label={isEnUi ? 'Card language' : 'Язык карточки'}
            >
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setCardLang('ru');
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-extrabold transition ${
                  cardLang === 'ru'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                RU
              </button>
              <button
                type="button"
                onClick={() => {
                  playSfx('click');
                  setCardLang('en');
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-extrabold transition ${
                  cardLang === 'en'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={isEnUi ? 'Close' : 'Закрыть'}
              className="w-8 h-8 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Rendered canvas preview */}
        <div className="p-3 bg-[#070b14]">
          <div className="relative aspect-[1080/620] w-full rounded-xl overflow-hidden border border-slate-800/90 bg-slate-900/70 flex items-center justify-center">
            {previewUrl && !renderFailed && (
              <img
                src={previewUrl}
                alt={meta.title}
                className={`w-full h-full object-contain transition-opacity duration-150 ${
                  rendering ? 'opacity-50' : 'opacity-100'
                }`}
              />
            )}
            {rendering && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/35">
                <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
              </div>
            )}
            {!rendering && renderFailed && (
              <div className="px-4 text-center text-xs text-slate-400">
                {isEnUi
                  ? 'Preview unavailable on this device. You can still share text.'
                  : 'Предпросмотр недоступен на этом устройстве. Можно отправить текстом.'}
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center gap-2 px-3.5 py-3 border-t border-slate-800/90 bg-[#090e1a]">
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleShare()}
            className="cta-sheen flex-1 min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-sm font-black inline-flex items-center justify-center gap-2 transition active:scale-[0.98]"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Share2 className="w-4 h-4 shrink-0" />
            )}
            <span>{isEnUi ? 'Share' : 'Поделиться'}</span>
          </button>

          <button
            type="button"
            disabled={sending || renderFailed}
            onClick={() => void handleDownloadPng()}
            className="min-h-[42px] px-3.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-slate-100 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] shrink-0"
            title={isEnUi ? 'Download PNG' : 'Скачать PNG'}
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>PNG</span>
          </button>
        </div>
      </div>
    </div>
  );
};
