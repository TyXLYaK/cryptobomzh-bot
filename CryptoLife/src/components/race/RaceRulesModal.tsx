import React from 'react';
import { ChevronRight, X } from 'lucide-react';
import {
  RACE_ENTRY_FEE_USD,
  RACE_ERS_BOOST_COST,
  RACE_ERS_DEFEND_COST,
  RACE_FASTEST_LAP_MMR_BONUS,
  RACE_PRIZES_USD,
} from '../../core/race';

export interface RaceRulesModalProps {
  isEn: boolean;
  onClose: () => void;
}

export const RaceRulesModal: React.FC<RaceRulesModalProps> = ({ isEn, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl bg-[#0c101b] border border-slate-700 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-white flex items-center gap-1.5">
            <ChevronRight className="w-4 h-4 text-emerald-400" />
            <span>{isEn ? 'How to Win Grand Prix' : 'Как побеждать в Гран-При'}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="text-xs text-slate-300 space-y-2 leading-relaxed">
          <p>
            {isEn
              ? '1. Watch tyre wear & temperature: overheating (>92°C) or dropping below 25% hurts pace, and below 15% risks a sudden tyre puncture.'
              : '1. Следите за износом и температурой шин: перегрев (>92°C) или остаток <25% замедляют болид, а <15% грозит проколом шины.'}
          </p>
          <p>
            {isEn
              ? '2. Pit-stop timing: queue fresh tyres anytime — you pit at the finish line. Switch to Wet in heavy rain!'
              : '2. Пит-стопы: выберите новую резину заранее — машина заедет в боксы на линии круга. При дожде ставьте «Дождь»!'}
          </p>
          <p>
            {isEn
              ? `3. ERS Attack (-${RACE_ERS_BOOST_COST}%) boosts speed & uses slipstream. Defense (-${RACE_ERS_DEFEND_COST}%) holds pace without penalty, fully cuts rival slipstream, suppresses 72–90% of ERS lunges within 40m (based on Defense stat), and refunds ERS on a successful block.`
              : `3. ERS: «Ускорение» (-${RACE_ERS_BOOST_COST}%) и слипстрим дают обгон. «Защита» (-${RACE_ERS_DEFEND_COST}%) держит темп без штрафа, полностью режет слипстрим, гасит 72–90% ERS-атаки в радиусе 40 м и возвращает часть ERS за успешный блок.`}
          </p>
          <p>
            {isEn
              ? `4. Ranked Entry: $${RACE_ENTRY_FEE_USD}, prizes $${RACE_PRIZES_USD[0]}/$${RACE_PRIZES_USD[1]}/$${RACE_PRIZES_USD[2]} + ${RACE_FASTEST_LAP_MMR_BONUS} MMR for Fastest Lap. Solo Bot races ($0) do not change MMR, and best laps count toward Track Records.`
              : `4. Рейтинг: взнос $${RACE_ENTRY_FEE_USD}, призы $${RACE_PRIZES_USD[0]}/$${RACE_PRIZES_USD[1]}/$${RACE_PRIZES_USD[2]} и +${RACE_FASTEST_LAP_MMR_BONUS} MMR за лучший круг. Заезды с ботами ($0) не меняют общий MMR, но записывают лучший круг в рекорды трасс.`}
          </p>
          <p>
            {isEn
              ? '5. Safety Car (rare): triggered by track debris after a tyre puncture or a sudden heavy downpour while cars are on slicks. It bunches the pack, locks ERS & overtaking, cools tyres, and opens a cheap pit-stop window.'
              : '5. Машина безопасности (редко): выезжает из-за обломков после прокола шины или сильного ливня на сликах. Собирает пелотон, временно отключает ERS и обгоны и даёт выгодное окно для пит-стопа.'}
          </p>
        </div>
      </div>
    </div>
  );
};
