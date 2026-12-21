import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { I18N } from '../../data/gameData';
import type { ClanRoleId, ClanSubtab, Lang } from '../../types/game';
import { ConfirmDialog } from '../ConfirmDialog';

interface ClanModalsProps {
  lang: Lang;
  myRoleId: ClanRoleId;
  clanTag: string;
  confirmLeaveOpen: boolean;
  onCloseLeaveConfirm: () => void;
  onLeaveSyndicate: () => void;
  transferTarget: { id: string; nick: string } | null;
  transferring: boolean;
  onSetTransferring: (val: boolean) => void;
  onCloseTransferConfirm: () => void;
  onTransferClanLeader?: (targetUserId: string, targetNick: string) => Promise<boolean>;
  confirmResetResearchOpen: boolean;
  boughtUpgradesCount: number;
  researchRefundAmount: number;
  onCloseResetResearchConfirm: () => void;
  onResetClanResearch?: () => void;
  disbandModalOpen: boolean;
  disbandTagInput: string;
  disbanding: boolean;
  onChangeDisbandTagInput: (val: string) => void;
  onSetDisbanding: (val: boolean) => void;
  onCloseDisbandModal: () => void;
  onDisbandClan?: (confirmTag: string) => Promise<boolean>;
  onSetClanView: (view: ClanSubtab) => void;
}

export const ClanModals: React.FC<ClanModalsProps> = ({
  lang,
  myRoleId,
  clanTag,
  confirmLeaveOpen,
  onCloseLeaveConfirm,
  onLeaveSyndicate,
  transferTarget,
  transferring,
  onSetTransferring,
  onCloseTransferConfirm,
  onTransferClanLeader,
  confirmResetResearchOpen,
  boughtUpgradesCount,
  researchRefundAmount,
  onCloseResetResearchConfirm,
  onResetClanResearch,
  disbandModalOpen,
  disbandTagInput,
  disbanding,
  onChangeDisbandTagInput,
  onSetDisbanding,
  onCloseDisbandModal,
  onDisbandClan,
  onSetClanView,
}) => {
  const isEn = lang === 'en';
  const t = I18N[lang];

  return (
    <>
      <ConfirmDialog
        open={confirmLeaveOpen}
        title={isEn ? 'Leave current clan?' : 'Выйти из текущего клана?'}
        body={
          myRoleId === 'leader'
            ? isEn
              ? 'Leadership will automatically pass to the Deputy who has been in the clan the longest (or the highest-ranked longest-serving member). The clan level, XP, and treasury stay intact; the clan only closes if you are the last member. You will get a 24-hour cooldown before joining or creating another clan.'
              : 'Лидерство автоматически перейдёт к Заместителю, который состоит в клане дольше всех (или к старшему по званию и стажу участнику). Уровень, опыт и казна клана полностью сохранятся — клан закроется, только если в нём никого не останется. После выхода будет кд 24 часа на вступление в новый клан.'
            : isEn
              ? 'You will lose active clan perks and receive a 24-hour cooldown before joining or founding a new clan. The clan’s level, XP, and treasury remain intact.'
              : 'Ты потеряешь активные бонусы клана и получишь кд 24 часа на вступление или создание нового клана. Уровень, опыт и казна клана при твоём выходе не снизятся.'
        }
        confirmLabel={isEn ? 'Leave clan' : 'Выйти из клана'}
        cancelLabel={t.cancelBtn}
        onConfirm={() => {
          onCloseLeaveConfirm();
          onLeaveSyndicate();
          onSetClanView('browse');
        }}
        onCancel={onCloseLeaveConfirm}
      />

      <ConfirmDialog
        open={Boolean(transferTarget)}
        title={isEn ? 'Transfer Leadership?' : 'Передать пост лидера клана?'}
        body={
          isEn
            ? `Are you sure you want to transfer clan leadership to ${transferTarget?.nick}? You will step down to Deputy, and they will become the Clan Leader.`
            : `Ты действительно хочешь передать пост лидера клана игроку ${transferTarget?.nick}? Ты перейдёшь на роль Заместителя, а он станет полноправным лидером клана.`
        }
        confirmLabel={
          transferring
            ? isEn
              ? 'Transferring...'
              : 'Передаём...'
            : isEn
              ? 'Transfer Leader'
              : 'Передать лидерство'
        }
        cancelLabel={t.cancelBtn}
        onConfirm={async () => {
          if (!transferTarget || !onTransferClanLeader || transferring) return;
          onSetTransferring(true);
          await onTransferClanLeader(transferTarget.id, transferTarget.nick);
          onSetTransferring(false);
          onCloseTransferConfirm();
        }}
        onCancel={() => {
          if (!transferring) onCloseTransferConfirm();
        }}
      />

      <ConfirmDialog
        open={confirmResetResearchOpen}
        title={isEn ? 'Reset Clan Research Tree?' : 'Сбросить древо исследований?'}
        body={
          isEn
            ? `All ${boughtUpgradesCount} researched technologies will be reset so you can choose a new specialization. The clan treasury will receive a 50% refund ($${researchRefundAmount}).`
            : `Все изученные технологии (${boughtUpgradesCount} шт.) будут сброшены, чтобы выбрать новую специализацию клана. В казну вернётся 50% стоимости ($${researchRefundAmount}).`
        }
        confirmLabel={
          isEn ? `Reset (+$${researchRefundAmount})` : `Сбросить (+$${researchRefundAmount})`
        }
        cancelLabel={t.cancelBtn}
        onConfirm={() => {
          onCloseResetResearchConfirm();
          onResetClanResearch?.();
        }}
        onCancel={onCloseResetResearchConfirm}
      />

      {disbandModalOpen && myRoleId === 'leader' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 sm:backdrop-blur-sm p-4"
          onClick={() => {
            if (!disbanding) onCloseDisbandModal();
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0d1220] border border-rose-500/45 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 bg-rose-950/35 border-b border-rose-500/30 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-400/45 flex items-center justify-center text-rose-300 shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-white truncate">
                    {isEn ? `Disband [${clanTag}]?` : `Распустить клан [${clanTag}]?`}
                  </h3>
                  <div className="text-[11px] text-rose-200/80 truncate">
                    {isEn ? 'Irreversible leader action' : 'Необратимое действие лидера'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={disbanding}
                onClick={onCloseDisbandModal}
                aria-label={isEn ? 'Close' : 'Закрыть'}
                className="w-8 h-8 rounded-xl bg-slate-900/90 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div className="rounded-xl bg-rose-950/25 border border-rose-500/30 p-3 text-xs text-rose-100/90 leading-relaxed space-y-1.5">
                <p>
                  {isEn
                    ? `Disbanding [${clanTag}] will immediately remove all members, delete the clan chat, and permanently wipe all clan XP, treasury, and researched technologies.`
                    : `Роспуск клана [${clanTag}] немедленно исключит всех участников, удалит клановый чат и навсегда сотрёт опыт, казну и все исследования клана.`}
                </p>
                <p className="text-rose-200/80 text-[11px]">
                  {isEn
                    ? 'Tip: If you only want to step down while keeping the clan alive, use "Leave" instead — leadership will pass to your longest-serving Deputy.'
                    : 'Совет: если хочешь просто уйти и сохранить клан, используй «Выйти» — лидерство автоматически перейдёт заму со стажем.'}
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-200">
                  {isEn ? (
                    <>
                      Type clan tag <span className="font-mono-num text-rose-300 font-bold">{clanTag}</span> to confirm:
                    </>
                  ) : (
                    <>
                      Введи тег клана <span className="font-mono-num text-rose-300 font-bold">{clanTag}</span> для подтверждения:
                    </>
                  )}
                </label>
                <input
                  type="text"
                  value={disbandTagInput}
                  disabled={disbanding}
                  onChange={(e) => onChangeDisbandTagInput(e.target.value.toUpperCase().slice(0, 8))}
                  placeholder={clanTag}
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-h-[44px] rounded-xl bg-slate-950 border border-slate-700 focus:border-rose-400 px-3.5 text-sm font-mono-num font-bold tracking-wider text-white uppercase placeholder:text-slate-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={disbanding}
                  onClick={onCloseDisbandModal}
                  className="min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold transition disabled:opacity-50"
                >
                  {t.cancelBtn}
                </button>
                <button
                  type="button"
                  disabled={
                    disbanding ||
                    !onDisbandClan ||
                    disbandTagInput.trim().toUpperCase() !== (clanTag || '').trim().toUpperCase()
                  }
                  onClick={async () => {
                    if (!onDisbandClan || disbanding) return;
                    const expected = (clanTag || '').trim().toUpperCase();
                    if (!expected || disbandTagInput.trim().toUpperCase() !== expected) return;
                    onSetDisbanding(true);
                    const ok = await onDisbandClan(disbandTagInput.trim().toUpperCase());
                    onSetDisbanding(false);
                    if (ok) {
                      onCloseDisbandModal();
                      onChangeDisbandTagInput('');
                      onSetClanView('browse');
                    }
                  }}
                  className="min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 disabled:bg-rose-950/40 disabled:text-rose-300/40 disabled:border-rose-900/50 border border-rose-400/60 text-white text-xs font-extrabold transition flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {disbanding
                      ? isEn
                        ? 'Disbanding...'
                        : 'Распускаем...'
                      : isEn
                        ? 'Disband Clan'
                        : 'Распустить клан'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
