import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Ban,
  Check,
  CheckCheck,
  ChevronRight,
  Flag,
  Lock,
  Mail,
  MessageSquare,
  Send,
  Shield,
  Smile,
  Sparkles,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { SIDE_JOB_META } from '../../core/balance';
import { parseBattleshipInviteChatText } from '../../core/battleship';
import { parseMafiaInviteChatText } from '../../core/mafia';
import { getNameStyleClass } from '../../core/nameStyles';
import { parseRaceInviteChatText } from '../../core/race';
import {
  CHAT_EMOJI_GROUPS,
  formatChatPreviewText,
  formatStickerChatText,
  FREE_STICKER_PACK_ID,
  hasUnlockedStickerPack,
  parseStickerChatText,
  STICKER_COOLDOWN_MS,
  STICKER_PACK_MAP,
  STICKER_PACKS,
} from '../../core/stickers';
import { I18N, MESSAGE_FRAMES } from '../../data/gameData';
import type { GameState } from '../../types/game';
import type { DmPeer, DmThread, RemoteDirectMessage } from '../../utils/api/socialApi';
import { getMessageFrameDef, getPlayerSyndicateInfo, hasClan } from '../../utils/gameEngine';
import { useClockMs } from '../../utils/clockStore';
import { AvatarDisplay } from '../AvatarDisplay';
import { ChatStickerArt } from '../ChatStickerArt';
import { SwipeSheet } from '../SwipeSheet';

function formatDmClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function parseAnyRoomInvite(
  text: string
): { game: 'mafia' | 'battleship' | 'race'; code: string; body: string } | null {
  const mafia = parseMafiaInviteChatText(text);
  if (mafia) return { game: 'mafia', code: mafia.code, body: mafia.body };
  const bs = parseBattleshipInviteChatText(text);
  if (bs) return { game: 'battleship', code: bs.code, body: bs.body };
  const race = parseRaceInviteChatText(text);
  if (race) return { game: 'race', code: race.code, body: race.body };
  return null;
}

interface ChatModalProps {
  open: boolean;
  state: GameState;
  nowMs?: number;
  initialChannel?: 'global' | 'clan' | 'dm';
  dmThreads?: DmThread[];
  dmUnreadCount?: number;
  activeDmPeer?: DmPeer | null;
  dmMessages?: RemoteDirectMessage[];
  dmLoading?: boolean;
  hasOnlineSession?: boolean;
  onChannelChange?: (ch: 'global' | 'clan' | 'dm') => void;
  onClearUnread?: (ch: 'global' | 'clan' | 'dm') => void;
  onOpenClan?: () => void;
  onJoinClanTagFromChat?: (tag: string) => void;
  onJoinMafiaCodeFromChat?: (code: string) => void;
  onJoinBattleshipCodeFromChat?: (code: string) => void;
  onJoinRaceCodeFromChat?: (code: string) => void;
  onInspectPlayer?: (player: {
    id: string;
    nick: string;
    avatar: string;
    isPlayer: boolean;
    isOnline?: boolean;
    tag?: string;
  }) => void;
  dmFriendStatus?: 'none' | 'friend' | 'incoming' | 'outgoing';
  onAddDmFriend?: (peer: DmPeer) => void;
  onRespondDmFriend?: (peer: DmPeer, accept: boolean) => void;
  blockedUserIds?: string[];
  onToggleBlockUser?: (player: { id: string; nick: string }) => void;
  onReportUser?: (player: {
    id: string;
    nick: string;
    messageText?: string;
    channel?: 'global' | 'clan' | 'dm';
  }) => void;
  onSelectDmPeer?: (peer: DmPeer | null) => void;
  onOpenDmPeerProfile?: (peer: DmPeer) => void;
  onSendDm?: (peerId: string, text: string) => void;
  onEquipMessageFrame?: (frameId: string) => void;
  onOpenStickerShop?: () => void;
  onSend: (text: string, channel: 'global' | 'clan') => void;
  onClose: () => void;
}

export const ChatModal: React.FC<ChatModalProps> = ({
  open,
  state,
  nowMs: propNowMs,
  initialChannel = 'global',
  dmThreads = [],
  dmUnreadCount = 0,
  activeDmPeer = null,
  dmMessages = [],
  dmLoading = false,
  hasOnlineSession = false,
  onChannelChange,
  onClearUnread,
  onOpenClan,
  onJoinClanTagFromChat,
  onJoinMafiaCodeFromChat,
  onJoinBattleshipCodeFromChat,
  onJoinRaceCodeFromChat,
  onInspectPlayer,
  dmFriendStatus = 'none',
  onAddDmFriend,
  onRespondDmFriend,
  blockedUserIds = [],
  onToggleBlockUser,
  onReportUser,
  onSelectDmPeer,
  onOpenDmPeerProfile,
  onSendDm,
  onEquipMessageFrame,
  onOpenStickerShop,
  onSend,
  onClose,
}) => {
  const clockNowMs = useClockMs(5_000, open && propNowMs === undefined);
  const nowMs = propNowMs ?? clockNowMs;
  const [text, setText] = useState('');
  const [channel, setChannel] = useState<'global' | 'clan' | 'dm'>(initialChannel);
  const [framePickerOpen, setFramePickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<'none' | 'emoji' | 'stickers'>('none');
  const [activeStickerPackId, setActiveStickerPackId] = useState<string>(FREE_STICKER_PACK_ID);
  const [lastStickerSentAtMs, setLastStickerSentAtMs] = useState<number>(0);
  const [stickerCooldownSec, setStickerCooldownSec] = useState<number>(0);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const isNearBottomRef = useRef(true);
  const prevStreamKeyRef = useRef<string>('');
  const prevMsgCountRef = useRef<number>(0);
  const prevLastMsgIdRef = useRef<string>('');
  const t = I18N[state.lang];
  const isEn = state.lang === 'en';
  const mySyn = getPlayerSyndicateInfo(state);
  const inClan = hasClan(state);

  useEffect(() => {
    if (open) {
      const startCh = initialChannel === 'clan' && !inClan ? 'global' : initialChannel;
      setChannel(startCh);
      setFramePickerOpen(false);
      setPickerMode('none');
      onClearUnread?.(startCh);
    }
  }, [open, initialChannel, inClan]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!lastStickerSentAtMs) {
      setStickerCooldownSec(0);
      return;
    }
    const updateCd = () => {
      const rem = Math.max(0, Math.ceil((lastStickerSentAtMs + STICKER_COOLDOWN_MS - Date.now()) / 1000));
      setStickerCooldownSec(rem);
      return rem;
    };
    if (updateCd() <= 0) return;
    const id = window.setInterval(() => {
      if (updateCd() <= 0) window.clearInterval(id);
    }, 350);
    return () => window.clearInterval(id);
  }, [lastStickerSentAtMs]);

  const blockedSet = new Set(blockedUserIds);
  const rawMessages = channel === 'clan' ? state.clanChatMessages : state.chatMessages;
  const activeMessages = rawMessages.filter(
    (m) => m.isSelf || !m.userId || !blockedSet.has(String(m.userId))
  );
  const visibleDmThreads = dmThreads.filter((th) => !blockedSet.has(String(th.peerId)));
  const activePeerBlocked = Boolean(activeDmPeer && blockedSet.has(String(activeDmPeer.id)));

  const currentCount = channel === 'dm' ? dmMessages.length : activeMessages.length;
  const lastMsgId =
    channel === 'dm'
      ? dmMessages.length > 0
        ? String(dmMessages[dmMessages.length - 1]?.id ?? '')
        : ''
      : activeMessages.length > 0
        ? String(activeMessages[activeMessages.length - 1]?.id ?? '')
        : '';
  const newestIsSelf =
    channel === 'dm'
      ? Boolean(dmMessages.length > 0 && dmMessages[dmMessages.length - 1]?.isSelf)
      : Boolean(activeMessages.length > 0 && activeMessages[activeMessages.length - 1]?.isSelf);
  const streamKey = `${open ? '1' : '0'}:${channel}:${activeDmPeer?.id || ''}`;

  const handleListScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distFromBottom <= 64;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setShowScrollDown(false);
      setUnreadBelowCount(0);
    } else {
      setShowScrollDown(true);
    }
  };

  const scrollToBottomSmooth = () => {
    const el = listRef.current;
    if (!el) return;
    isNearBottomRef.current = true;
    setShowScrollDown(false);
    setUnreadBelowCount(0);
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!open) {
      prevStreamKeyRef.current = '';
      prevMsgCountRef.current = 0;
      prevLastMsgIdRef.current = '';
      setShowScrollDown(false);
      setUnreadBelowCount(0);
      isNearBottomRef.current = true;
      return;
    }
    const el = listRef.current;
    if (!el) return;

    const switchedContext = prevStreamKeyRef.current !== streamKey;
    const countDelta = currentCount - prevMsgCountRef.current;
    const tailChanged = Boolean(lastMsgId && lastMsgId !== prevLastMsgIdRef.current);
    const arrivedCount = countDelta > 0 ? countDelta : tailChanged ? 1 : 0;

    prevStreamKeyRef.current = streamKey;
    prevMsgCountRef.current = currentCount;
    prevLastMsgIdRef.current = lastMsgId;

    if (switchedContext) {
      isNearBottomRef.current = true;
      setShowScrollDown(false);
      setUnreadBelowCount(0);
      el.scrollTop = el.scrollHeight;
      return;
    }

    if (arrivedCount > 0) {
      if (isNearBottomRef.current || newestIsSelf) {
        isNearBottomRef.current = true;
        setShowScrollDown(false);
        setUnreadBelowCount(0);
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      } else {
        setUnreadBelowCount((c) => c + arrivedCount);
        setShowScrollDown(true);
      }
    }
  }, [open, streamKey, currentCount, lastMsgId, newestIsSelf]);

  if (!open) return null;

  const activeJob = state.activeSideJob;
  const shiftLeftSec = activeJob ? Math.max(0, Math.ceil((activeJob.endsAtMs - nowMs) / 1000)) : 0;

  const switchChannel = (next: 'global' | 'clan' | 'dm') => {
    setChannel(next);
    setPickerMode('none');
    onChannelChange?.(next);
    onClearUnread?.(next);
  };

  const dmInputDisabled = channel === 'dm' && (!activeDmPeer || activePeerBlocked || !hasOnlineSession);
  const clanInputDisabled = channel === 'clan' && !inClan;
  const composerDisabled = clanInputDisabled || dmInputDisabled;

  const handleInsertEmoji = (emoji: string) => {
    if (composerDisabled) return;
    const maxLen = channel === 'dm' ? 280 : 140;
    setText((prev) => {
      const next = `${prev}${emoji}`;
      return next.length <= maxLen ? next : prev;
    });
    inputRef.current?.focus();
  };

  const handleSendSticker = (stickerId: string) => {
    if (composerDisabled || stickerCooldownSec > 0) return;
    const token = formatStickerChatText(stickerId);
    if (channel === 'dm') {
      if (!activeDmPeer || activePeerBlocked || !hasOnlineSession || !onSendDm) return;
      onSendDm(activeDmPeer.id, token);
    } else {
      if (channel === 'clan' && !inClan) return;
      onSend(token, channel);
    }
    setLastStickerSentAtMs(Date.now());
    setPickerMode('none');
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (channel === 'dm') {
      if (!activeDmPeer || activePeerBlocked || !hasOnlineSession || !onSendDm) return;
      onSendDm(activeDmPeer.id, trimmed);
      setText('');
      setPickerMode('none');
      return;
    }
    if (channel === 'clan' && !inClan) return;
    onSend(trimmed, channel);
    setText('');
    setPickerMode('none');
  };

  const activeStickerPack = STICKER_PACK_MAP[activeStickerPackId] || STICKER_PACKS[0];
  const activeStickerPackUnlocked = hasUnlockedStickerPack(state.unlockedStickerPacks, activeStickerPack.id);

  return (
    <div
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[60] bg-black/75 sm:backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <SwipeSheet
        onClose={onClose}
        className="w-full sm:max-w-md h-[82vh] sm:h-[560px] rounded-t-3xl sm:rounded-2xl bg-[#0c101b] border border-slate-700/90 flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 bg-[#070a12] border-b border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-bold text-sm text-white flex items-center gap-2 min-w-0">
              {channel === 'clan' ? (
                <Shield className="w-4 h-4 text-sky-400 shrink-0" />
              ) : channel === 'dm' ? (
                <Mail className="w-4 h-4 text-indigo-300 shrink-0" />
              ) : (
                <MessageSquare className="w-4 h-4 text-indigo-400 shrink-0" />
              )}
              <span className="truncate">
                {channel === 'clan'
                  ? inClan
                    ? `${mySyn.icon} [${mySyn.tag}] ${t.clanChatTab}`
                    : t.clanChatTab
                  : channel === 'dm'
                    ? isEn
                      ? 'Direct Messages'
                      : 'Личные сообщения'
                    : t.chatTitle}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onEquipMessageFrame && (
                <button
                  type="button"
                  onClick={() => setFramePickerOpen((v) => !v)}
                  title={isEn ? 'Message Frame' : 'Рамка сообщений'}
                  className={`h-8 px-2 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition ${
                    framePickerOpen
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-300'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">{isEn ? 'Frame' : 'Рамка'}</span>
                </button>
              )}
              {channel === 'clan' && onOpenClan && !activeJob && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenClan();
                  }}
                  className="h-8 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-[11px] font-bold transition"
                >
                  {t.navClan}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {framePickerOpen && onEquipMessageFrame && (
            <div className="rounded-xl bg-[#0c1120] border border-slate-700/90 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  {isEn ? 'Message frame' : 'Рамка сообщений в чате'}
                </span>
                <span className="text-[10px] text-slate-400 font-mono-num">
                  {state.unlockedMessageFrames.length}/{MESSAGE_FRAMES.length}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-0.5">
                {MESSAGE_FRAMES.map((frame) => {
                  const unlocked = state.unlockedMessageFrames.includes(frame.id);
                  const active = (state.equippedMessageFrameId || 'msg_default') === frame.id;
                  return (
                    <button
                      key={frame.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        if (!unlocked) return;
                        onEquipMessageFrame(frame.id);
                      }}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                          : unlocked
                            ? 'bg-slate-900/90 hover:bg-slate-800 border-slate-700/80 text-slate-200'
                            : 'bg-slate-950/60 border-slate-800/70 text-slate-500 opacity-65 cursor-not-allowed'
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded-sm border shrink-0 ${
                          frame.id === 'msg_default'
                            ? 'bg-indigo-600/40 border-indigo-400/50'
                            : frame.bubbleClass
                        }`}
                      />
                      <span className="truncate max-w-[120px]">
                        {isEn ? frame.enTitle : frame.ruTitle}
                      </span>
                      {active ? (
                        <Check className="w-3 h-3 text-emerald-300 shrink-0" />
                      ) : !unlocked ? (
                        <span className="text-[9px] text-amber-400/80 shrink-0">
                          {frame.seasonExclusive ? (isEn ? 'Top-10' : 'Топ-10') : '⭐'}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeJob && (
            <div className="rounded-lg bg-amber-950/35 border border-amber-500/35 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono-num">
              <span className="text-amber-200 font-semibold truncate">
                {SIDE_JOB_META[activeJob.job]?.icon ?? '💼'}{' '}
                {isEn ? 'On shift | Chat only' : 'Идёт смена | Доступен чат'}
              </span>
              <span className="font-bold text-amber-300 shrink-0">
                {shiftLeftSec}s | +${activeJob.payout}
              </span>
            </div>
          )}

          {/* Channel Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0c101b] border border-slate-800/90">
            <button
              type="button"
              onClick={() => switchChannel('global')}
              className={`relative min-h-[38px] px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition leading-tight text-center ${
                channel === 'global'
                  ? 'bg-indigo-600/25 border border-indigo-400/45 text-indigo-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{t.globalChatTab}</span>
              {state.unreadChat && channel !== 'global' && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>
            <button
              type="button"
              onClick={() => switchChannel('clan')}
              className={`relative min-h-[38px] px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition leading-tight text-center ${
                channel === 'clan'
                  ? 'bg-sky-500/20 border border-sky-400/45 text-sky-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className="truncate">
                {inClan ? `${mySyn.icon} [${mySyn.tag}]` : isEn ? 'Clan' : 'Клан'}
              </span>
              {inClan && state.unreadClanChat && channel !== 'clan' && (
                <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              )}
            </button>
            <button
              type="button"
              onClick={() => switchChannel('dm')}
              className={`relative min-h-[38px] px-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition leading-tight text-center ${
                channel === 'dm'
                  ? 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{isEn ? 'DMs' : 'Личные'}</span>
              {dmUnreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none shrink-0 shadow-[0_0_8px_rgba(52,211,153,0.75)]">
                  {dmUnreadCount > 9 ? '9+' : dmUnreadCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Active DM Peer Subheader */}
        {channel === 'dm' && activeDmPeer && (
          <div className="px-3 py-2 bg-[#090d17] border-b border-slate-800/80 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => onSelectDmPeer?.(null)}
                aria-label={isEn ? 'Back to inbox' : 'К списку диалогов'}
                className="w-8 h-8 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0 transition"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="relative w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 shrink-0">
                <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                  <AvatarDisplay avatar={activeDmPeer.avatar} emojiClassName="text-base" alt={activeDmPeer.nick} />
                </span>
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#090d17] ${
                    activeDmPeer.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-xs font-bold text-white truncate">{activeDmPeer.nick}</span>
                  {activeDmPeer.tag && (
                    <span className="text-[10px] font-bold font-mono-num text-sky-300 shrink-0">
                      [{activeDmPeer.tag}]
                    </span>
                  )}
                </div>
                <div
                  className={`text-[10px] font-semibold ${
                    activeDmPeer.isOnline
                      ? 'text-emerald-400'
                      : activeDmPeer.isOnline === undefined && dmLoading
                        ? 'text-slate-500'
                        : 'text-slate-400'
                  }`}
                >
                  {activeDmPeer.isOnline
                    ? isEn
                      ? 'Online'
                      : 'Онлайн'
                    : activeDmPeer.isOnline === undefined && dmLoading
                      ? '...'
                      : isEn
                        ? 'Offline'
                        : 'Офлайн'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {dmFriendStatus === 'incoming' && onRespondDmFriend && (
                <button
                  type="button"
                  title={isEn ? 'Accept Friend Request' : 'Принять в друзья'}
                  aria-label={isEn ? 'Accept Friend Request' : 'Принять в друзья'}
                  onClick={() => onRespondDmFriend(activeDmPeer, true)}
                  className="w-8 h-8 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-300 flex items-center justify-center transition"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                </button>
              )}
              {dmFriendStatus === 'none' && onAddDmFriend && (
                <button
                  type="button"
                  title={isEn ? 'Add Friend' : 'Добавить в друзья'}
                  aria-label={isEn ? 'Add Friend' : 'Добавить в друзья'}
                  onClick={() => onAddDmFriend(activeDmPeer)}
                  className="w-8 h-8 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-300 flex items-center justify-center transition"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                </button>
              )}
              {onReportUser && (
                <button
                  type="button"
                  title={isEn ? 'Report player' : 'Пожаловаться'}
                  aria-label={isEn ? 'Report player' : 'Пожаловаться'}
                  onClick={() => {
                    const lastPeerMsg = [...dmMessages].reverse().find((m) => !m.isSelf);
                    onReportUser({
                      id: activeDmPeer.id,
                      nick: activeDmPeer.nick,
                      messageText: lastPeerMsg?.text,
                      channel: 'dm',
                    });
                  }}
                  className="w-8 h-8 rounded-lg bg-amber-500/12 hover:bg-amber-500/22 border border-amber-500/35 text-amber-300 flex items-center justify-center transition"
                >
                  <Flag className="w-3.5 h-3.5" />
                </button>
              )}
              {onToggleBlockUser && (
                <button
                  type="button"
                  title={
                    activePeerBlocked
                      ? isEn
                        ? 'Unblock'
                        : 'Разблокировать'
                      : isEn
                        ? 'Block'
                        : 'Заблокировать'
                  }
                  aria-label={
                    activePeerBlocked
                      ? isEn
                        ? 'Unblock'
                        : 'Разблокировать'
                      : isEn
                        ? 'Block'
                        : 'Заблокировать'
                  }
                  onClick={() => onToggleBlockUser({ id: activeDmPeer.id, nick: activeDmPeer.nick })}
                  className={`w-8 h-8 rounded-lg border flex items-center justify-center transition ${
                    activePeerBlocked
                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                      : 'bg-rose-500/12 hover:bg-rose-500/22 border-rose-500/35 text-rose-300'
                  }`}
                >
                  <Ban className="w-3.5 h-3.5" />
                </button>
              )}
              {onOpenDmPeerProfile && (
                <button
                  type="button"
                  onClick={() => onOpenDmPeerProfile(activeDmPeer)}
                  className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition"
                >
                  <User className="w-3.5 h-3.5 text-sky-400" />
                  <span>{isEn ? 'Profile' : 'Профиль'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        <div className="relative flex-1 min-h-0 flex flex-col">
          <div
            ref={listRef}
            onScroll={handleListScroll}
            className="flex-1 p-3 space-y-2 overflow-y-auto custom-scroll text-xs"
          >
            {channel === 'dm' ? (
              !hasOnlineSession ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 text-slate-400">
                  <Mail className="w-7 h-7 text-slate-600" />
                  <div className="font-bold text-slate-200">
                    {isEn ? 'Online session required' : 'Нужно подключение к серверу'}
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    {isEn
                      ? 'Direct messages sync live through the game server.'
                      : 'Личные сообщения работают при активном соединении с сервером.'}
                  </p>
                </div>
              ) : !activeDmPeer ? (
                visibleDmThreads.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 text-slate-400">
                    <Mail className="w-7 h-7 text-slate-600" />
                    <div className="font-bold text-slate-200">
                      {isEn ? 'No direct messages yet' : 'Личных диалогов пока нет'}
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      {isEn
                        ? 'Tap any player in chat, clan, leaderboard, or referrals and select Direct Message.'
                        : 'Нажми на любого игрока в чате, клане, рейтинге или рефералах и выбери «Написать в ЛС».'}
                    </p>
                  </div>
                ) : (
                  visibleDmThreads.map((th) => (
                    <button
                      key={th.peerId}
                      type="button"
                      onClick={() =>
                        onSelectDmPeer?.({
                          id: th.peerId,
                          nick: th.nick,
                          avatar: th.avatar,
                          tag: th.tag || undefined,
                          isOnline: th.isOnline,
                        })
                      }
                      className={`w-full text-left rounded-xl border p-2.5 flex items-center gap-2.5 transition active:scale-[0.99] ${
                        th.unreadCount > 0
                          ? 'bg-emerald-500/5 border-emerald-500/40 hover:border-emerald-400/65'
                          : 'bg-[#070a12] border-slate-800/85 hover:border-slate-600/80'
                      }`}
                    >
                      <div className="relative w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 shrink-0">
                        <span className="w-full h-full rounded-[inherit] overflow-hidden block">
                          <AvatarDisplay avatar={th.avatar} emojiClassName="text-xl" alt={th.nick} />
                        </span>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#070a12] ${
                            th.isOnline ? 'bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="font-bold text-white truncate">{th.nick}</span>
                            {th.tag && (
                              <span className="text-[10px] font-bold font-mono-num text-sky-300 shrink-0">
                                [{th.tag}]
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-mono-num text-slate-500 shrink-0">
                            {formatDmClock(th.lastAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className="text-[11px] text-slate-400 truncate">
                            {th.lastFromSelf ? (isEn ? 'You: ' : 'Ты: ') : ''}
                            {formatChatPreviewText(th.lastText, state.lang)}
                          </p>
                          {th.unreadCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-extrabold font-mono-num leading-none shrink-0">
                              {th.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  ))
                )
              ) : activePeerBlocked ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2.5 text-slate-400">
                  <Ban className="w-7 h-7 text-rose-400" />
                  <div className="font-bold text-slate-200">
                    {isEn ? 'Player is blocked' : 'Игрок заблокирован'}
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    {isEn
                      ? `Messages from ${activeDmPeer.nick} are hidden.`
                      : `Сообщения от ${activeDmPeer.nick} скрыты.`}
                  </p>
                  {onToggleBlockUser && (
                    <button
                      type="button"
                      onClick={() => onToggleBlockUser({ id: activeDmPeer.id, nick: activeDmPeer.nick })}
                      className="h-9 px-4 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-xs font-bold transition"
                    >
                      {isEn ? 'Unblock Player' : 'Разблокировать'}
                    </button>
                  )}
                </div>
              ) : dmLoading && dmMessages.length === 0 ? (
                <div className="h-full flex items-center justify-center text-slate-400 text-xs">
                  {isEn ? 'Loading messages...' : 'Загружаем переписку...'}
                </div>
              ) : dmMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-1.5 text-slate-400">
                  <MessageSquare className="w-7 h-7 text-slate-600" />
                  <div className="font-bold text-slate-200">
                    {isEn ? 'Start a conversation' : 'Начни диалог'}
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    {isEn
                      ? `Send a private message to ${activeDmPeer.nick}.`
                      : `Напиши личное сообщение игроку ${activeDmPeer.nick}.`}
                  </p>
                </div>
              ) : (
                dmMessages.map((dm) => {
                  const frame = getMessageFrameDef(dm.messageFrameId);
                  const hasCustomFrame = frame.id !== 'msg_default';
                  const stickerMsg = parseStickerChatText(dm.text);
                  const roomInvite = stickerMsg ? null : parseAnyRoomInvite(dm.text);
                  const inviteJoinHandler =
                    roomInvite?.game === 'mafia'
                      ? onJoinMafiaCodeFromChat
                      : roomInvite?.game === 'battleship'
                        ? onJoinBattleshipCodeFromChat
                        : roomInvite?.game === 'race'
                          ? onJoinRaceCodeFromChat
                          : undefined;
                  const inviteMeta =
                    roomInvite?.game === 'mafia'
                      ? {
                          icon: '🎭',
                          label: isEn ? `Join #${roomInvite.code}` : `В Мафию #${roomInvite.code}`,
                          box: 'border-rose-400/50 bg-gradient-to-r from-rose-950/45 via-[#0b101d] to-purple-950/35',
                          btn: 'bg-rose-500/25 hover:bg-rose-500/40 border-rose-400/55 text-rose-100',
                          fallback: isEn ? 'Crypto Mafia invite!' : 'Приглашение в Крипто-Мафию!',
                        }
                      : roomInvite?.game === 'battleship'
                        ? {
                            icon: '⚓',
                            label: isEn ? `Fight #${roomInvite.code}` : `В Морской бой #${roomInvite.code}`,
                            box: 'border-sky-400/50 bg-gradient-to-r from-sky-950/45 via-[#0b101d] to-indigo-950/35',
                            btn: 'bg-sky-500/25 hover:bg-sky-500/40 border-sky-400/55 text-sky-100',
                            fallback: isEn ? 'Battleship 1v1 challenge!' : 'Вызов на Морской бой 1 на 1!',
                          }
                        : {
                            icon: '🏎️',
                            label: isEn ? `Grid #${roomInvite?.code || ''}` : `В заезд #${roomInvite?.code || ''}`,
                            box: 'border-emerald-400/50 bg-gradient-to-r from-emerald-950/45 via-[#0b101d] to-teal-950/35',
                            btn: 'bg-emerald-500/25 hover:bg-emerald-500/40 border-emerald-400/55 text-emerald-100',
                            fallback: isEn ? 'Grand Prix race invite!' : 'Приглашение на гонку Гран-При!',
                          };
                  const bubbleTone = roomInvite
                    ? `${inviteMeta.box} text-slate-100`
                    : hasCustomFrame
                      ? `${dm.isSelf ? frame.selfBubbleClass : frame.bubbleClass} text-slate-100`
                      : dm.isSelf
                        ? 'bg-indigo-600/20 border-indigo-400/40 text-slate-100'
                        : 'bg-[#070a12] border-slate-800/90 text-slate-200';
                  return (
                    <div
                      key={dm.id}
                      className={`flex ${dm.isSelf ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-3 py-2 border space-y-1.5 ${bubbleTone} ${
                          dm.isSelf ? 'rounded-br-sm' : 'rounded-bl-sm'
                        }`}
                      >
                        {roomInvite ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold font-mono-num text-slate-300">
                              <span>{inviteMeta.icon}</span>
                              <span>#{roomInvite.code}</span>
                            </div>
                            <div className="text-xs break-words leading-snug text-white">
                              {roomInvite.body || inviteMeta.fallback}
                            </div>
                            {inviteJoinHandler && !activeJob && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  inviteJoinHandler(roomInvite.code);
                                }}
                                className={`w-full h-8 px-3 rounded-lg border text-[11px] font-extrabold flex items-center justify-between gap-2 transition active:scale-95 ${inviteMeta.btn}`}
                              >
                                <span className="truncate">{inviteMeta.label}</span>
                                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                              </button>
                            )}
                          </div>
                        ) : stickerMsg ? (
                          <div className="flex flex-col items-center py-0.5">
                            <ChatStickerArt
                              stickerId={stickerMsg.stickerId}
                              lang={state.lang}
                              className="w-22 h-22 sm:w-24 sm:h-24"
                            />
                          </div>
                        ) : (
                          <div className="break-words leading-relaxed">{dm.text}</div>
                        )}
                        <div className="flex items-center justify-end gap-1 text-[10px] font-mono-num text-slate-400">
                          {hasCustomFrame && frame.badge && <span className="text-[10px]">{frame.badge}</span>}
                          <span>{formatDmClock(dm.createdAt)}</span>
                          {dm.isSelf &&
                            (dm.readAt ? (
                              <CheckCheck className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Check className="w-3 h-3 text-slate-500" />
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              )
            ) : channel === 'clan' && !inClan ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2 text-slate-400">
                <Shield className="w-7 h-7 text-slate-600" />
                <div className="font-bold text-slate-200">
                  {isEn ? 'You are not in a clan' : 'Ты не состоишь в клане'}
                </div>
                <p className="text-[11px] leading-relaxed">
                  {isEn
                    ? 'Join a clan or found your own to unlock the private clan chat.'
                    : 'Вступи в клан или создай свой, чтобы общаться в клановом чате.'}
                </p>
              </div>
            ) : activeMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-1.5 text-slate-400">
                <MessageSquare className="w-7 h-7 text-slate-600" />
                <div className="font-bold text-slate-200">
                  {isEn ? 'No messages yet' : 'Сообщений пока нет'}
                </div>
                <p className="text-[11px] leading-relaxed">
                  {isEn ? 'Start the conversation below.' : 'Напиши первое сообщение внизу.'}
                </p>
              </div>
            ) : (
              activeMessages.map((m) => {
                const canInspect = Boolean(onInspectPlayer && (m.userId || m.isSelf));
                const frame = getMessageFrameDef(m.messageFrameId);
                const hasCustomFrame = frame.id !== 'msg_default';
                const boxClass = hasCustomFrame
                  ? m.isSelf
                    ? frame.selfBubbleClass
                    : frame.bubbleClass
                  : channel === 'clan'
                    ? 'bg-[#070a12] border-sky-900/40 hover:border-sky-500/50'
                    : m.isSelf
                      ? 'bg-emerald-500/5 border-emerald-500/30 hover:border-emerald-400/55'
                      : 'bg-[#070a12] border-slate-800/80 hover:border-slate-600/80';

                const stickerMsg = parseStickerChatText(m.text);
                const clanAdMatch =
                  !stickerMsg && channel === 'global'
                    ? /^📣 \[([A-Z0-9]{2,4})\]\s*(.+)$/s.exec(m.text)
                    : null;
                const adClanTag = clanAdMatch ? clanAdMatch[1] : null;
                const adClanText = clanAdMatch ? clanAdMatch[2] : m.text;
                const mafiaInvite = !stickerMsg && !adClanTag ? parseMafiaInviteChatText(m.text) : null;
                const battleshipInvite =
                  !stickerMsg && !adClanTag && !mafiaInvite ? parseBattleshipInviteChatText(m.text) : null;
                const raceInvite =
                  !stickerMsg && !adClanTag && !mafiaInvite && !battleshipInvite
                    ? parseRaceInviteChatText(m.text)
                    : null;

                const handleInspectSender = () =>
                  onInspectPlayer?.({
                    id: m.userId || 'player',
                    nick: m.sender,
                    avatar: m.avatar,
                    isPlayer: Boolean(m.isSelf),
                    ...(m.tag || adClanTag ? { tag: m.tag || adClanTag || undefined } : {}),
                    ...(typeof m.isOnline === 'boolean' ? { isOnline: m.isOnline } : {}),
                  });

                const avatarBadge = (
                  <span className="relative w-9 h-9 shrink-0 block">
                    <span className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700/80 overflow-hidden inline-flex items-center justify-center">
                      <AvatarDisplay avatar={m.avatar} emojiClassName="text-lg" />
                    </span>
                    {m.isOnline && !(m.isSelf && state.profileHidden) && (
                      <span
                        title={isEn ? 'Online' : 'Онлайн'}
                        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#070a12]"
                      />
                    )}
                  </span>
                );

                const headerRow = (
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5 gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {canInspect ? (
                        <button
                          type="button"
                          onClick={handleInspectSender}
                          aria-label={isEn ? `Open ${m.sender} profile` : `Открыть профиль ${m.sender}`}
                          className="p-0.5 -m-0.5 rounded-xl hover:bg-white/10 active:scale-95 transition shrink-0"
                        >
                          {avatarBadge}
                        </button>
                      ) : (
                        avatarBadge
                      )}
                      <span
                        className={`font-bold truncate ${getNameStyleClass(
                          m.nameStyleId,
                          hasCustomFrame
                            ? frame.senderClass
                            : m.isSelf
                              ? 'text-emerald-300'
                              : 'text-slate-200'
                        )}`}
                      >
                        {m.sender}
                      </span>
                      {hasCustomFrame && frame.badge && (
                        <span className="text-[11px] shrink-0">{frame.badge}</span>
                      )}
                      {m.tag && !adClanTag && (
                        <span className="text-[10px] font-bold font-mono-num text-sky-300/90 shrink-0">
                          [{m.tag}]
                        </span>
                      )}
                      {m.role && (
                        <span className="text-[10px] font-semibold text-sky-300 shrink-0">
                          | {m.role}
                        </span>
                      )}
                      {adClanTag && (
                        <span className="px-1.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold font-mono-num shrink-0">
                          📣 [{adClanTag}]
                        </span>
                      )}
                      {mafiaInvite && (
                        <span className="px-1.5 py-0.5 rounded-md bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[10px] font-bold font-mono-num shrink-0">
                          🎭 #{mafiaInvite.code}
                        </span>
                      )}
                      {battleshipInvite && (
                        <span className="px-1.5 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-200 text-[10px] font-bold font-mono-num shrink-0">
                          ⚓ #{battleshipInvite.code}
                        </span>
                      )}
                      {raceInvite && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-bold font-mono-num shrink-0">
                          🏎️ #{raceInvite.code}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono-num">{m.time}</span>
                      {canInspect && (
                        <button
                          type="button"
                          onClick={handleInspectSender}
                          aria-label={isEn ? `Open ${m.sender} profile` : `Открыть профиль ${m.sender}`}
                          className="p-1 -m-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 active:scale-95 transition"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );

                if (mafiaInvite) {
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-rose-500/45 bg-gradient-to-r from-rose-950/40 via-[#070a12] to-purple-950/35 p-2.5 space-y-2"
                    >
                      <div>
                        {headerRow}
                        <div className="text-rose-50/95 break-words leading-snug">
                          {mafiaInvite.body || (isEn ? 'Crypto Mafia room invite!' : 'Приглашение в комнату Крипто-Мафии!')}
                        </div>
                      </div>
                      {onJoinMafiaCodeFromChat && !activeJob && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onJoinMafiaCodeFromChat(mafiaInvite.code);
                            }}
                            className="h-7 px-3 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-rose-100 text-[11px] font-bold flex items-center gap-1.5 transition active:scale-95"
                          >
                            <span>🎭</span>
                            <span>
                              {isEn ? `Join #${mafiaInvite.code}` : `Зайти #${mafiaInvite.code}`}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                if (battleshipInvite) {
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-sky-500/45 bg-gradient-to-r from-sky-950/40 via-[#070a12] to-indigo-950/35 p-2.5 space-y-2"
                    >
                      <div>
                        {headerRow}
                        <div className="text-sky-50/95 break-words leading-snug">
                          {battleshipInvite.body || (isEn ? 'Battleship 1v1 duel invite!' : 'Вызов на Морской бой 1 на 1!')}
                        </div>
                      </div>
                      {onJoinBattleshipCodeFromChat && !activeJob && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onJoinBattleshipCodeFromChat(battleshipInvite.code);
                            }}
                            className="h-7 px-3 rounded-lg bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/50 text-sky-100 text-[11px] font-bold flex items-center gap-1.5 transition active:scale-95"
                          >
                            <span>⚓</span>
                            <span>
                              {isEn ? `Fight #${battleshipInvite.code}` : `В бой #${battleshipInvite.code}`}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                if (raceInvite) {
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-emerald-500/45 bg-gradient-to-r from-emerald-950/40 via-[#070a12] to-teal-950/35 p-2.5 space-y-2"
                    >
                      <div>
                        {headerRow}
                        <div className="text-emerald-50/95 break-words leading-snug">
                          {raceInvite.body || (isEn ? 'Grand Prix race invite!' : 'Приглашение на гонку Гран-При!')}
                        </div>
                      </div>
                      {onJoinRaceCodeFromChat && !activeJob && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onJoinRaceCodeFromChat(raceInvite.code);
                            }}
                            className="h-7 px-3 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/50 text-emerald-100 text-[11px] font-bold flex items-center gap-1.5 transition active:scale-95"
                          >
                            <span>🏎️</span>
                            <span>
                              {isEn ? `Grid #${raceInvite.code}` : `В заезд #${raceInvite.code}`}
                            </span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                if (adClanTag) {
                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-amber-500/45 bg-gradient-to-r from-amber-950/35 via-[#070a12] to-indigo-950/30 p-2.5 space-y-2"
                    >
                      <div>
                        {headerRow}
                        <div className="text-amber-50/95 break-words leading-snug">{adClanText}</div>
                      </div>
                      {!inClan && onJoinClanTagFromChat && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onJoinClanTagFromChat(adClanTag);
                            }}
                            className="h-7 px-3 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 text-[11px] font-bold flex items-center gap-1.5 transition active:scale-95"
                          >
                            <UserPlus className="w-3 h-3 text-amber-300" />
                            <span>
                              {isEn ? `Join [${adClanTag}]` : `Вступить в [${adClanTag}]`}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-2.5 ${boxClass}`}
                  >
                    {headerRow}
                    {stickerMsg ? (
                      <div className="pt-1 flex items-center">
                        <ChatStickerArt
                          stickerId={stickerMsg.stickerId}
                          lang={state.lang}
                          className="w-22 h-22 sm:w-24 sm:h-24 shrink-0"
                        />
                      </div>
                    ) : (
                      <div className="text-slate-200 break-words">{m.text}</div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {(showScrollDown || unreadBelowCount > 0) && (channel !== 'dm' || Boolean(activeDmPeer)) && (
            <button
              type="button"
              onClick={scrollToBottomSmooth}
              aria-label={isEn ? 'Scroll to latest messages' : 'К новым сообщениям'}
              className="absolute bottom-3 right-3 z-10 h-10 px-3 rounded-full bg-indigo-500 hover:bg-indigo-400 text-white shadow-lg shadow-indigo-950/70 border border-indigo-300/40 flex items-center gap-1.5 transition active:scale-95"
            >
              <ArrowDown className="w-4 h-4 shrink-0" />
              {unreadBelowCount > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-400 text-slate-950 text-[11px] font-mono-num font-black flex items-center justify-center leading-none">
                  {unreadBelowCount > 99 ? '99+' : unreadBelowCount}
                </span>
              )}
            </button>
          )}
        </div>

        {(channel !== 'dm' || activeDmPeer) && (
          <div className="bg-[#070a12] border-t border-slate-800">
            {pickerMode !== 'none' && !composerDisabled && (
              <div className="border-b border-slate-800/90 bg-[#090d18] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#050811] border border-slate-800/90 flex-1 max-w-[230px]">
                    <button
                      type="button"
                      onClick={() => setPickerMode('emoji')}
                      className={`h-7 px-2 rounded-md text-[11px] font-bold transition ${
                        pickerMode === 'emoji'
                          ? 'bg-indigo-500/25 text-indigo-100 border border-indigo-400/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      😀 {isEn ? 'Emojis' : 'Смайлы'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerMode('stickers')}
                      className={`h-7 px-2 rounded-md text-[11px] font-bold transition ${
                        pickerMode === 'stickers'
                          ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/40'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      🚀 {isEn ? 'Stickers' : 'Стикеры'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickerMode('none')}
                    aria-label={isEn ? 'Close picker' : 'Закрыть панель'}
                    className="w-7 h-7 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 flex items-center justify-center shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {pickerMode === 'emoji' ? (
                  <div className="max-h-44 overflow-y-auto custom-scroll space-y-2 pr-0.5">
                    {CHAT_EMOJI_GROUPS.map((grp) => (
                      <div key={grp.id} className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                          {isEn ? grp.enTitle : grp.ruTitle}
                        </div>
                        <div className="grid grid-cols-6 gap-1">
                          {grp.emojis.map((em) => (
                            <button
                              key={`${grp.id}_${em}`}
                              type="button"
                              onClick={() => handleInsertEmoji(em)}
                              className="h-9 rounded-lg bg-slate-900/75 hover:bg-slate-800 active:scale-90 text-lg flex items-center justify-center transition"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {/* Sticker Pack Tabs */}
                    <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                      {STICKER_PACKS.map((pack) => {
                        const unlocked = hasUnlockedStickerPack(state.unlockedStickerPacks, pack.id);
                        const active = activeStickerPack.id === pack.id;
                        return (
                          <button
                            key={pack.id}
                            type="button"
                            onClick={() => setActiveStickerPackId(pack.id)}
                            className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 transition whitespace-nowrap ${
                              active
                                ? unlocked
                                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                                  : 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                                : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <span>{pack.icon}</span>
                            <span>{isEn ? pack.enTitle : pack.ruTitle}</span>
                            {!unlocked && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>

                    {/* Stickers Grid (icons only) */}
                    <div className="grid grid-cols-3 gap-1.5 max-h-44 overflow-y-auto custom-scroll pr-0.5">
                      {activeStickerPack.stickers.map((stk) => {
                        const label = isEn ? stk.enLabel : stk.ruLabel;
                        return (
                          <button
                            key={stk.id}
                            type="button"
                            title={label}
                            aria-label={label}
                            disabled={activeStickerPackUnlocked && stickerCooldownSec > 0}
                            onClick={() => {
                              if (activeStickerPackUnlocked) {
                                handleSendSticker(stk.id);
                              } else if (onOpenStickerShop) {
                                onClose();
                                onOpenStickerShop();
                              }
                            }}
                            className={`relative rounded-xl border p-2 flex items-center justify-center transition ${
                              activeStickerPackUnlocked
                                ? 'bg-[#070a12] hover:bg-slate-900 border-slate-800/90 hover:border-emerald-400/45 active:scale-95 disabled:opacity-55'
                                : 'bg-[#070a12]/75 border-slate-800/70 opacity-75 hover:opacity-100 hover:border-amber-400/45'
                            }`}
                          >
                            <ChatStickerArt stickerId={stk.id} lang={state.lang} className="w-16 h-16" />
                            {!activeStickerPackUnlocked && (
                              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-slate-950/90 border border-amber-400/45 flex items-center justify-center">
                                <Lock className="w-2.5 h-2.5 text-amber-300" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Locked Pack Unlock Bar or Cooldown Notice */}
                    {!activeStickerPackUnlocked ? (
                      <div className="rounded-xl bg-amber-950/30 border border-amber-400/40 px-2.5 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-extrabold text-amber-100 truncate">
                            {activeStickerPack.icon}{' '}
                            {isEn ? activeStickerPack.enTitle : activeStickerPack.ruTitle} ({activeStickerPack.stars} ⭐)
                          </div>
                          <div className="text-[10px] text-amber-200/80 truncate">
                            {isEn ? 'Unlock all 6 stickers forever' : 'Все 6 стикеров навсегда для чатов и ЛС'}
                          </div>
                        </div>
                        {onOpenStickerShop && !activeJob && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenStickerShop();
                            }}
                            className="h-8 px-3 rounded-lg bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 text-[11px] font-extrabold shrink-0 whitespace-nowrap transition"
                          >
                            {isEn ? 'Open Shop' : 'В магазин'}
                          </button>
                        )}
                      </div>
                    ) : stickerCooldownSec > 0 ? (
                      <div className="text-[10px] font-mono-num text-center text-amber-300 font-semibold">
                        {isEn
                          ? `Next sticker in ${stickerCooldownSec}s`
                          : `Следующий стикер через ${stickerCooldownSec} сек`}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            )}

            <form onSubmit={submit} className="p-3 flex items-center gap-2">
              <button
                type="button"
                disabled={composerDisabled}
                onClick={() => setPickerMode((cur) => (cur === 'none' ? 'emoji' : 'none'))}
                title={isEn ? 'Emojis & Stickers' : 'Смайлы и стикеры'}
                aria-label={isEn ? 'Emojis & Stickers' : 'Смайлы и стикеры'}
                className={`h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 transition disabled:opacity-45 ${
                  pickerMode !== 'none'
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <Smile className="w-4 h-4" />
              </button>
              <input
                ref={inputRef}
                type="text"
                maxLength={channel === 'dm' ? 280 : 140}
                disabled={composerDisabled}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={
                  channel === 'dm'
                    ? activeDmPeer
                      ? isEn
                        ? `Message ${activeDmPeer.nick}...`
                        : `Написать ${activeDmPeer.nick}...`
                      : isEn
                        ? 'Select a dialog...'
                        : 'Выбери диалог...'
                    : channel === 'clan'
                      ? inClan
                        ? isEn
                          ? `Message [${mySyn.tag}]...`
                          : `Написать в клан [${mySyn.tag}]...`
                        : isEn
                          ? 'Join a clan to send messages...'
                          : 'Вступи в клан, чтобы писать...'
                      : isEn
                        ? 'Write a message...'
                        : 'Написать в чат...'
                }
                className="flex-1 h-10 rounded-xl bg-slate-900 border border-slate-700 px-3 text-xs text-white focus:outline-none focus:border-indigo-400 disabled:opacity-45"
              />
              <button
                type="submit"
                disabled={composerDisabled}
                className="h-10 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center transition disabled:opacity-45"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}
      </SwipeSheet>
    </div>
  );
};
