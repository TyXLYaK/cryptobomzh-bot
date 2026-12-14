-- One-time custom account nickname change tracking on public.players

alter table public.players
  add column if not exists nickname_changes integer not null default 0;

alter table public.players
  add column if not exists nickname_changed_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'players_nickname_changes_check'
  ) then
    alter table public.players
      add constraint players_nickname_changes_check
      check (nickname_changes >= 0 and nickname_changes <= 1);
  end if;
end
$$;
