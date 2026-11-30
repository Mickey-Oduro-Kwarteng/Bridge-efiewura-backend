#!/usr/bin/env sh
# Daily encrypted database backup (GH-20), for Linux/macOS servers.
#   BACKUP_PASSPHRASE=... ./scripts/backup.sh
# cron: 0 2 * * * cd /srv/gatehouse && BACKUP_PASSPHRASE=$(cat /root/.gatehouse-backup-pass) ./scripts/backup.sh
# Restore: see README "Backups".
set -eu
: "${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE first}"
cd "$(dirname "$0")/.."
mkdir -p backups
out="backups/gatehouse-$(date +%Y%m%d-%H%M%S).sql.gz.enc"
docker compose exec -T db pg_dump -U gatehouse -d gatehouse --format=plain \
  | gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE > "$out"
find backups -name 'gatehouse-*.sql.gz.enc' -mtime +30 -delete
echo "Backup written: $out"
