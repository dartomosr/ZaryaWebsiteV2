$ErrorActionPreference = 'Stop'

$secretPath = Join-Path $env:LOCALAPPDATA 'ZaryaWebsite\launcher-secrets.json'
if (-not (Test-Path -LiteralPath $secretPath)) {
    throw 'Run Run-Zarya.cmd once first so the Keycloak client secrets are stored locally.'
}

$current = Get-Content -LiteralPath $secretPath -Raw | ConvertFrom-Json
$email = (Read-Host 'Gmail address to send from').Trim()
if ($email -notmatch '^[^\s@]+@gmail\.com$') {
    throw 'Enter the Gmail address whose app password you created.'
}

$securePassword = Read-Host 'Google app password (input hidden)' -AsSecureString
$password = [pscredential]::new('gmail', $securePassword).GetNetworkCredential().Password -replace '\s', ''
if ($password.Length -lt 16) {
    throw 'The app password looks incomplete. Enter the 16-character Google app password.'
}
$securePassword = ConvertTo-SecureString $password -AsPlainText -Force

$updated = [ordered]@{}
foreach ($property in $current.PSObject.Properties) {
    $updated[$property.Name] = $property.Value
}
$updated.MailUsername = $email
$updated.MailPassword = ConvertFrom-SecureString $securePassword
$updated | ConvertTo-Json | Set-Content -LiteralPath $secretPath -Encoding ASCII

Write-Host 'Gmail SMTP settings saved with Windows DPAPI encryption.' -ForegroundColor Green
Write-Host 'Now run Run-Zarya.cmd. The backend will use Gmail on port 587 with TLS.'
