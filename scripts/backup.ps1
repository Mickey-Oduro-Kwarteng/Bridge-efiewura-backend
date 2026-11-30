# Daily encrypted database backup (GH-20), for Windows.
#   .\scripts\backup.ps1                     # writes backups\gatehouse-YYYYMMDD-HHMMSS.sql.gz.enc
# Needs: Docker running the compose stack, and BACKUP_PASSPHRASE set (store it in a password manager, NOT next to the backups).
# Schedule daily with Task Scheduler:
#   schtasks /Create /SC DAILY /ST 02:00 /TN "Gatehouse backup" /TR "powershell -File D:\bridge-efiewura\backend\scripts\backup.ps1"
# Restore: see README "Backups".
$ErrorActionPreference = 'Stop'
if (-not $env:BACKUP_PASSPHRASE) { throw 'Set BACKUP_PASSPHRASE first.' }
$root = Split-Path -Parent $PSScriptRoot
$dir = Join-Path $root 'backups'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$out = Join-Path $dir "gatehouse-$stamp.sql.gz.enc"

# Dump inside the db container, compress and encrypt there (AES-256, PBKDF2), then copy out.
docker compose -f (Join-Path $root 'docker-compose.yml') exec -T -e BACKUP_PASSPHRASE db sh -c `
  'pg_dump -U gatehouse -d gatehouse --format=plain | gzip | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE > /tmp/backup.enc'
docker compose -f (Join-Path $root 'docker-compose.yml') cp db:/tmp/backup.enc $out
docker compose -f (Join-Path $root 'docker-compose.yml') exec -T db rm -f /tmp/backup.enc

# Keep 30 days.
Get-ChildItem $dir -Filter 'gatehouse-*.sql.gz.enc' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item
Write-Output "Backup written: $out"
