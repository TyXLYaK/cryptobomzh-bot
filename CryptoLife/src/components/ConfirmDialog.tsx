import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;
  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onCancel()}
      className="fixed inset-0 z-[105] bg-black/70 sm:backdrop-blur-sm flex items-center justify-center px-4"
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#0c101b] border border-amber-400/40 p-4 space-y-3 screen-enter">
        <div className="flex items-start gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-300" />
          </span>
          <div className="min-w-0">
            <div className="font-bold text-sm text-white">{title}</div>
            {body && <div className="text-xs text-slate-300 leading-relaxed mt-1">{body}</div>}
          </div>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 min-h-[44px] rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-xs font-bold text-amber-100 transition"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
