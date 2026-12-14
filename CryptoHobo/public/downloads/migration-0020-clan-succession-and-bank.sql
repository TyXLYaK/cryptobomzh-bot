-- Persistent Clan XP / Treasury (prevents level rollback on member leave/kick)
-- and member join timestamp (for longest-tenured deputy leadership succession).

alter table public.players
  add column if not exists clan_joined_at timestamptz;

alter table public.clans
  add column if not exists clan_xp integer not null default 100 check (clan_xp >= 0),
  add column if not exists treasury_usd double precision not null default 50 check (treasury_usd >= 0);

-- Backfill clan_joined_at for existing clan members using account creation time
update public.players
set clan_joined_at = coalesce(clan_joined_at, created_at, now())
where syndicate_tag is not null
  and btrim(syndicate_tag) <> ''
  and clan_joined_at is null;

-- Backfill clans.clan_xp and clans.treasury_usd from highest current member save
update public.clans c
set clan_xp = greatest(
      coalesce(c.clan_xp, 100),
      coalesce((
        select max(greatest(0, coalesce((s.state->>'clanXp')::int, 0)))
        from public.players p
        left join public.saves s on s.user_id = p.user_id
        where upper(btrim(coalesce(p.syndicate_tag, ''))) = upper(c.tag)
          and p.is_banned = false
      ), 100)
    ),
    treasury_usd = greatest(
      coalesce(c.treasury_usd, 50),
      coalesce((
        select max(greatest(0, coalesce((s.state->>'clanTreasury')::double precision, 0)))
        from public.players p
        left join public.saves s on s.user_id = p.user_id
        where upper(btrim(coalesce(p.syndicate_tag, ''))) = upper(c.tag)
          and p.is_banned = false
      ), 50)
    );

create index if not exists players_clan_joined_idx
  on public.players (syndicate_tag, clan_joined_at asc)
  where syndicate_tag is not null;
