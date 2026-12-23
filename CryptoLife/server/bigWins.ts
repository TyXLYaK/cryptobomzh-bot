import type { DbAdapter } from './db';

export type BigWinKind = 'big_trade' | 'luxury_home' | 'luxury_car';

export async function announceBigWinInGlobalChat(
  db: DbAdapter,
  userId: number,
  kind: BigWinKind,
  text: string,
  opts?: { userCooldownMin?: number; globalCooldownMin?: number }
): Promise<boolean> {
  const cleanText = String(text || '').trim().slice(0, 195);
  if (!cleanText || !Number.isSafeInteger(userId) || userId <= 0) return false;

  const senderLabel = 'CryptoHobo · Рекорд';
  const userCooldownMin = Math.max(5, opts?.userCooldownMin ?? 30);
  const globalCooldownMin = Math.max(2, opts?.globalCooldownMin ?? 5);
  const tagMarker =
    kind === 'big_trade' ? '💰' : kind === 'luxury_home' ? '🏰' : '🏎️';

  try {
    const recentGlobal = await db.query<{ id: number }>(
      `select id from chat_messages
       where channel = 'global'
         and role = 'system'
         and sender_name = $1
         and text like $2
         and created_at > now() - ($3::text || ' minutes')::interval
       limit 1`,
      [senderLabel, `${tagMarker}%`, String(globalCooldownMin)]
    );
    if (recentGlobal.rows.length > 0) return false;

    const recentUser = await db.query<{ id: number }>(
      `select id from chat_messages
       where channel = 'global'
         and role = 'system'
         and sender_name = $1
         and user_id = $2
         and text like $3
         and created_at > now() - ($4::text || ' minutes')::interval
       limit 1`,
      [senderLabel, userId, `${tagMarker}%`, String(userCooldownMin)]
    );
    if (recentUser.rows.length > 0) return false;

    await db.query(
      `insert into chat_messages (channel, clan_tag, user_id, sender_name, avatar, role, text, message_frame_id)
       values ('global', '', $1, $2, '🏆', 'system', $3, 'msg_default')`,
      [userId, senderLabel, `${tagMarker} ${cleanText}`.slice(0, 195)]
    );
    return true;
  } catch {
    return false;
  }
}

export const BIG_WIN_TRADE_THRESHOLD_USD = 50_000;
