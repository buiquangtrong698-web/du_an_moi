$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = "backups"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
docker compose exec -T db pg_dump -U "${env:POSTGRES_USER}" -d "${env:POSTGRES_DB}" > "$backupDir\steamcam-$timestamp.sql"
