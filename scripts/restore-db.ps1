param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile
)

if (-not (Test-Path $BackupFile)) {
    throw "Không tìm thấy file backup: $BackupFile"
}

Get-Content $BackupFile -Raw | docker compose exec -T db psql -U "${env:POSTGRES_USER}" -d "${env:POSTGRES_DB}"
