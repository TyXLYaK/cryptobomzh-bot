-- One-time bidirectional cross-server transfer (EU <-> RU) for both Telegram and Web/Email/Google accounts
alter table players
  add column if not exists migrated_from_region text,
  add column if not exists exported_to_region text,
  add column if not exists migrated_at timestamptz;
