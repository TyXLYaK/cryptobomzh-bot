import React from 'react';
import { Compass, X } from 'lucide-react';
import { I18N } from '../../data/gameData';
import type { CitySubtab, Coin, GameState, MarketTradeTab, SocialSubtab, TabId } from '../../types/game';
import { RoadmapPanel } from '../NextStepCard';
import type { ShopCategory } from '../ShopPanel';
import { SwipeSheet } from '../SwipeSheet';

interface RoadmapModalProps {
  open: boolean;
  state: GameState;
  coins: Coin[];
  onClose: () => void;
  onNavigate: (
    tab: TabId,
    citySubtab?: CitySubtab,
    socialSubtab?: SocialSubtab,
    extra?: { marketTab?: MarketTradeTab; shopCategory?: ShopCategory }
  ) => void;
}

export const RoadmapModal: React.FC<RoadmapModalProps> = ({
  open,
  state,
  coins,
  onClose,
  onNavigate,
}) => {
  if (!open) return null;
  const t = I18N[state.lang];

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-lg max-h-[88vh] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-emerald-400" />
            <span className="font-bold text-sm text-white">{t.roadmapTab}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto custom-scroll">
          <RoadmapPanel
            state={state}
            coins={coins}
            onNavigate={(tab, citySubtab, socialSubtab, extra) => {
              onClose();
              onNavigate(tab, citySubtab, socialSubtab, extra);
            }}
          />
        </div>
      </SwipeSheet>
    </div>
  );
};
