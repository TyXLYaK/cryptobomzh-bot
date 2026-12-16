#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# CryptoHobo — One-command setup for EU Amsterdam VPS (Ubuntu 24.04)
# Installs PostgreSQL + Bun + Caddy + systemd + Supabase DB migrator
#          + daily DB backup cron + GitHub deploy SSH key
# ============================================================

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo bash setup-eu-vps.sh"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

echo "==> [1/7] Installing system packages, PostgreSQL, and Caddy..."
apt-get update -y
apt-get install -y curl unzip ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https openssl lsb-release

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

apt-get install -y postgresql postgresql-contrib
systemctl enable postgresql
systemctl start postgresql

echo "==> [2/7] Installing Bun runtime..."
if [ ! -x /root/.bun/bin/bun ]; then
  curl -fsSL https://bun.sh/install | bash
fi
ln -sf /root/.bun/bin/bun /usr/local/bin/bun
bun --version

echo "==> [3/7] Creating PostgreSQL database & user..."
mkdir -p /opt/cryptohobo
chmod 755 /opt/cryptohobo

if [ ! -f /opt/cryptohobo/.env ]; then
  DB_PASS="$(openssl rand -hex 24)"
  SESSION_SEC="$(openssl rand -hex 32)"

  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'cryptohobo') THEN
    CREATE ROLE cryptohobo LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE cryptohobo WITH PASSWORD '${DB_PASS}';
  END IF;
END
\$\$;
SQL

  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'cryptohobo'" | grep -q 1; then
    sudo -u postgres createdb -O cryptohobo cryptohobo
  fi

  cat > /opt/cryptohobo/.env <<ENV
PORT=8787
NODE_ENV=production
DATABASE_URL=postgres://cryptohobo:${DB_PASS}@127.0.0.1:5432/cryptohobo
SESSION_SECRET=${SESSION_SEC}
# IMPORTANT: Copy exact MARKET_SECRET from Moscow VPS /opt/cryptohobo/.env so coin prices match!
MARKET_SECRET=
ALLOWED_ORIGINS=https://eu.cryptohobo.ru,https://ru.cryptohobo.ru,https://cryptohobo.ru,https://www.cryptohobo.ru,https://cryptobomzh-bot.vercel.app,capacitor://localhost,http://localhost
PUBLIC_API_URL=https://eu.cryptohobo.ru
MINI_APP_URL=https://cryptohobo.ru
ADMIN_USER_IDS=
TELEGRAM_BOT_TOKEN=
TELEGRAM_BOT_USERNAME=
TELEGRAM_WEBHOOK_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
RESEND_API_KEY=
AUTH_EMAIL_FROM=
SUPPORT_EMAIL_FROM=
SUPPORT_EMAIL_TO=
PADDLE_ENV=sandbox
PADDLE_API_KEY=
PADDLE_WEBHOOK_SECRET=
PADDLE_CHECKOUT_URL=
PADDLE_PRICE_MAP_JSON=
ENV
  chmod 600 /opt/cryptohobo/.env
  echo "Created /opt/cryptohobo/.env"
else
  echo "Keeping existing /opt/cryptohobo/.env"
fi

echo "==> [4/7] Creating Supabase -> EU VPS database migration helper..."
cat > /opt/cryptohobo/migrate-from-supabase.sh <<'MIGRATE'
#!/usr/bin/env bash
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: bash /opt/cryptohobo/migrate-from-supabase.sh '<SUPABASE_SESSION_POOLER_URL>'"
  exit 1
fi

SUPABASE_DB_URL="${1:-}"
if [ -z "$SUPABASE_DB_URL" ]; then
  echo "Paste Supabase PostgreSQL Session Pooler URI (port 5432, NOT 6543):"
  read -r SUPABASE_DB_URL
fi

if [ -z "$SUPABASE_DB_URL" ]; then
  echo "Error: empty Supabase URI."
  exit 1
fi

LOCAL_DB_URL=$(grep -E '^DATABASE_URL=' /opt/cryptohobo/.env | head -n 1 | cut -d= -f2- | tr -d '"' | tr -d "'")
if [ -z "$LOCAL_DB_URL" ]; then
  echo "Error: DATABASE_URL not found in /opt/cryptohobo/.env"
  exit 1
fi

echo "==> Checking Supabase PostgreSQL version..."
REMOTE_VER_NUM=$(psql "$SUPABASE_DB_URL" -Atc "SHOW server_version_num;")
REMOTE_MAJOR=$((REMOTE_VER_NUM / 10000))
LOCAL_DUMP_MAJOR=$(pg_dump --version | sed -E 's/.* ([0-9]+)\..*/\1/')
PG_DUMP_BIN="$(command -v pg_dump)"

echo "    Supabase PostgreSQL major version: ${REMOTE_MAJOR}"
echo "    Local pg_dump major version:       ${LOCAL_DUMP_MAJOR}"

if [ "$REMOTE_MAJOR" -gt "$LOCAL_DUMP_MAJOR" ]; then
  echo "==> Installing postgresql-client-${REMOTE_MAJOR} from apt.postgresql.org to match Supabase..."
  apt-get update -y
  apt-get install -y postgresql-common ca-certificates curl
  if [ ! -f /etc/apt/sources.list.d/pgdg.list ] && [ ! -f /etc/apt/sources.list.d/pgdg.sources ]; then
    YES=1 /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
  fi
  apt-get update -y
  apt-get install -y "postgresql-client-${REMOTE_MAJOR}"
  PG_DUMP_BIN="/usr/lib/postgresql/${REMOTE_MAJOR}/bin/pg_dump"
fi

echo "==> Dumping public schema & data from Supabase..."
DUMP_FILE="/tmp/supabase_public_$(date +%Y%m%d_%H%M%S).sql"
"$PG_DUMP_BIN" "$SUPABASE_DB_URL" \
  --schema=public \
  --no-owner \
  --no-privileges \
  --format=plain \
  --file="$DUMP_FILE"

if [ ! -s "$DUMP_FILE" ] || ! grep -q "CREATE TABLE public.players" "$DUMP_FILE"; then
  echo "Error: dump looks incomplete or missing public.players: $DUMP_FILE"
  exit 1
fi

# Strip PostgreSQL 17-only SET lines, duplicate CREATE SCHEMA public, and Supabase RLS statements
sed -i \
  -e '/^SET transaction_timeout/d' \
  -e '/^CREATE SCHEMA public;/d' \
  -e '/^COMMENT ON SCHEMA public/d' \
  -e '/^ALTER SCHEMA public/d' \
  -e '/^CREATE POLICY /d' \
  -e '/^ALTER POLICY /d' \
  -e '/ENABLE ROW LEVEL SECURITY;/d' \
  "$DUMP_FILE"

echo "==> Stopping cryptohobo-api during restore..."
systemctl stop cryptohobo-api || true

BACKUP_LOCAL="/tmp/local_before_supabase_migrate_$(date +%Y%m%d_%H%M%S).sql"
pg_dump "$LOCAL_DB_URL" --no-owner --no-privileges --file="$BACKUP_LOCAL" || true
echo "    Local safety backup saved to: $BACKUP_LOCAL"

echo "==> Resetting local public schema and importing Supabase dump..."
sudo -u postgres psql -d cryptohobo -v ON_ERROR_STOP=1 -c "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public AUTHORIZATION cryptohobo;"
psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f "$DUMP_FILE"

echo "==> Starting cryptohobo-api..."
systemctl start cryptohobo-api || true

echo "==> Verification row counts in local EU PostgreSQL:"
psql "$LOCAL_DB_URL" -c "
SELECT 'players' AS tbl, count(*) FROM public.players
UNION ALL SELECT 'saves', count(*) FROM public.saves
UNION ALL SELECT 'clans', count(*) FROM public.clans
UNION ALL SELECT 'star_purchases', count(*) FROM public.star_purchases
UNION ALL SELECT 'p2p_orders', count(*) FROM public.p2p_orders;
"

echo "==> Migration complete! Keep $DUMP_FILE as temporary backup until verified, then remove it."
MIGRATE
chmod 700 /opt/cryptohobo/migrate-from-supabase.sh

echo "==> [5/7] Configuring systemd service (cryptohobo-api)..."
cat > /etc/systemd/system/cryptohobo-api.service <<'UNIT'
[Unit]
Description=CryptoHobo EU Standalone API
After=network-online.target postgresql.service
Wants=network-online.target postgresql.service

[Service]
Type=simple
WorkingDirectory=/opt/cryptohobo
EnvironmentFile=/opt/cryptohobo/.env
ExecStart=/usr/local/bin/bun run /opt/cryptohobo/server/index.ts
Restart=always
RestartSec=3
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable cryptohobo-api

echo "==> [6/7] Configuring Caddy reverse proxy + static site + daily DB backup..."
cat > /etc/caddy/Caddyfile <<'CADDY'
eu.cryptohobo.ru {
    encode gzip zstd

    handle /health {
        reverse_proxy 127.0.0.1:8787
    }

    handle /api/* {
        reverse_proxy 127.0.0.1:8787
    }

    handle /functions/v1/* {
        reverse_proxy 127.0.0.1:8787
    }

    handle /privacy* {
        reverse_proxy 127.0.0.1:8787
    }

    handle /delete-account* {
        reverse_proxy 127.0.0.1:8787
    }

    handle {
        root * /opt/cryptohobo/dist
        try_files {path} /index.html
        file_server
    }
}
CADDY

caddy validate --config /etc/caddy/Caddyfile
systemctl enable caddy
systemctl restart caddy

mkdir -p /var/backups/cryptohobo
chmod 700 /var/backups/cryptohobo
cat > /etc/cron.daily/cryptohobo-db-backup <<'CRON'
#!/usr/bin/env bash
set -euo pipefail
STAMP=$(date +%Y%m%d_%H%M%S)
sudo -u postgres pg_dump cryptohobo | gzip -9 > "/var/backups/cryptohobo/cryptohobo_${STAMP}.sql.gz"
find /var/backups/cryptohobo -name 'cryptohobo_*.sql.gz' -mtime +7 -delete
CRON
chmod 755 /etc/cron.daily/cryptohobo-db-backup

echo "==> [7/7] Configuring GitHub Actions SSH deploy key..."
mkdir -p /root/.ssh
chmod 700 /root/.ssh
if [ ! -f /root/.ssh/github_deploy_ed25519 ]; then
  ssh-keygen -t ed25519 -N "" -f /root/.ssh/github_deploy_ed25519 -C "github-actions-cryptohobo-eu" >/dev/null
  cat /root/.ssh/github_deploy_ed25519.pub >> /root/.ssh/authorized_keys
  chmod 600 /root/.ssh/authorized_keys
fi

echo ""
echo "============================================================"
echo " EU AMSTERDAM VPS IS READY!"
echo " Copy the ONE-LINE KEY below into GitHub Secret:"
echo "   EU_VPS_SSH_KEY"
echo "============================================================"
base64 -w 0 /root/.ssh/github_deploy_ed25519
echo ""
echo "============================================================"
echo " Next steps:"
echo "  1. Fill /opt/cryptohobo/.env (especially MARKET_SECRET matching Moscow!)"
echo "  2. Run: bash /opt/cryptohobo/migrate-from-supabase.sh '<SUPABASE_SESSION_POOLER_URI>'"
echo "  3. Add EU_VPS_SSH_KEY + ENABLE_EU_AUTO_DEPLOY=true in GitHub Actions"
echo "  4. Open ports 22, 80, 443 in Aeza firewall if enabled."
