#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# CryptoHobo — One-command setup for Moscow VPS (Ubuntu 24.04)
# Installs PostgreSQL + Bun + Caddy + systemd + GitHub deploy SSH key
# ============================================================

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo bash setup-moscow-vps.sh"
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive

echo "==> [1/6] Installing system packages, PostgreSQL, and Caddy..."
apt-get update -y
apt-get install -y curl unzip ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https openssl

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

apt-get install -y postgresql postgresql-contrib
systemctl enable postgresql
systemctl start postgresql

echo "==> [2/6] Installing Bun runtime..."
if [ ! -x /root/.bun/bin/bun ]; then
  curl -fsSL https://bun.sh/install | bash
fi
ln -sf /root/.bun/bin/bun /usr/local/bin/bun
bun --version

echo "==> [3/6] Creating PostgreSQL database & user..."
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
ALLOWED_ORIGINS=https://cryptohobo.ru,https://www.cryptohobo.ru,https://ru.cryptohobo.ru,capacitor://localhost,http://localhost
PUBLIC_API_URL=https://ru.cryptohobo.ru
MINI_APP_URL=https://cryptohobo.ru
ADMIN_USER_IDS=
TELEGRAM_BOT_TOKEN=
TELEGRAM_BOT_USERNAME=
TELEGRAM_WEBHOOK_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
FCM_SERVICE_ACCOUNT_JSON_BASE64=
ENV
  chmod 600 /opt/cryptohobo/.env
  echo "Created /opt/cryptohobo/.env"
else
  echo "Keeping existing /opt/cryptohobo/.env"
fi

echo "==> [4/6] Configuring systemd service (cryptohobo-api)..."
cat > /etc/systemd/system/cryptohobo-api.service <<'UNIT'
[Unit]
Description=CryptoHobo Moscow Standalone API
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

echo "==> [5/6] Configuring Caddy reverse proxy + static site..."
cat > /etc/caddy/Caddyfile <<'CADDY'
ru.cryptohobo.ru {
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

    handle {
        respond "CryptoHobo Moscow API" 200
    }
}

cryptohobo.ru, www.cryptohobo.ru {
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

echo "==> [6/6] Configuring GitHub Actions SSH deploy key..."
mkdir -p /root/.ssh
chmod 700 /root/.ssh
if [ ! -f /root/.ssh/github_deploy_ed25519 ]; then
  ssh-keygen -t ed25519 -N "" -f /root/.ssh/github_deploy_ed25519 -C "github-actions-cryptohobo" >/dev/null
  cat /root/.ssh/github_deploy_ed25519.pub >> /root/.ssh/authorized_keys
  chmod 600 /root/.ssh/authorized_keys
fi

echo ""
echo "============================================================"
echo " MOSCOW VPS IS READY!"
echo " Copy the ONE-LINE KEY below into GitHub Secret:"
echo "   MOSCOW_VPS_SSH_KEY"
echo "============================================================"
base64 -w 0 /root/.ssh/github_deploy_ed25519
echo ""
echo "============================================================"
echo " Also open ports 22, 80, 443 in your VPS firewall/panel if enabled."
