$ErrorActionPreference = 'Stop'

# Test-LocalPort — признак доступности порта.
# Вход: Port — локальный порт.
# Результат: признак доступности порта.
function Test-LocalPort([int] $Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $pending = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $pending.AsyncWaitHandle.WaitOne(350)) { return $false }
        $client.EndConnect($pending)
        return $true
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

# Start-VisiblePowerShell — новый процесс PowerShell.
# Вход: WorkingDirectory — рабочая папка, Command — команда.
# Результат: новый процесс PowerShell.
function Start-VisiblePowerShell([string] $WorkingDirectory, [string] $Command) {
    Start-Process -FilePath 'powershell.exe' -WorkingDirectory $WorkingDirectory -ArgumentList @(
        '-NoExit', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $Command
    ) | Out-Null
}

# Wait-LocalPort — ожидание запуска либо ошибка по тайм-ауту.
# Вход: Port — порт, Name — имя службы.
# Результат: ожидание запуска либо ошибка по тайм-ауту.
function Wait-LocalPort([int] $Port, [string] $Name) {
    for ($attempt = 0; $attempt -lt 90; $attempt++) {
        if (Test-LocalPort $Port) { return }
        Start-Sleep -Seconds 1
    }
    throw "$Name не запустился на порту $Port. Проверьте окно PowerShell соответствующего сервиса."
}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$frontend = Join-Path $root 'Frontend'
$nodeVersion = (& node --version 2>$null)
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v(2[4-9]|[3-9][0-9])\.') {
    throw "Нужен Node.js версии 24 или новее. Сейчас: $nodeVersion"
}
if ([int]$nodeVersion.Substring(1).Split('.')[0] -gt 24) {
    Write-Host "Node $nodeVersion отличается от заявленного в проекте Node 24; запуск продолжится." -ForegroundColor Yellow
}

$servicePorts = [ordered]@{
    Backend = 5257
    'Публичный сайт' = 5173
    CMS = 5174
    Модерация = 5175
}
$runningServices = @{}
foreach ($service in $servicePorts.Keys) {
    $runningServices[$service] = Test-LocalPort $servicePorts[$service]
    if ($runningServices[$service]) {
        Write-Host "$service уже работает на порту $($servicePorts[$service]); повторно запускать не буду." -ForegroundColor Yellow
    }
}

docker info *> $null
if ($LASTEXITCODE -ne 0) { throw 'Запустите Docker Desktop и повторите запуск.' }

Write-Host 'Подготавливаю SQL Server и данные проекта...' -ForegroundColor Cyan
Push-Location $root
try {
    & (Join-Path $root 'Backend\Database\LocalDatabase.ps1') -Action Setup
    if ($LASTEXITCODE -ne 0) { throw 'Подготовка SQL Server завершилась ошибкой.' }
} finally {
    Pop-Location
}

$containers = @(& docker ps -a --format '{{.Names}}')
if ($LASTEXITCODE -ne 0) { throw 'Не удалось получить список Docker-контейнеров.' }
if ($containers -contains 'zarya-keycloak-local') {
    & docker start zarya-keycloak-local | Out-Null
} elseif ($containers -contains 'zarya-keycloak') {
    & docker start zarya-keycloak | Out-Null
} else {
    throw 'Контейнер Keycloak не найден. Создайте и настройте его один раз по RUN_AND_CHECK.md.'
}
if ($LASTEXITCODE -ne 0) { throw 'Keycloak не запустился. Проверьте, что порт 8080 свободен.' }

if ($containers -contains 'zarya-mailpit') {
    & docker start zarya-mailpit | Out-Null
} else {
    & docker run --detach --name zarya-mailpit `
        --publish 127.0.0.1:1025:1025 `
        --publish 127.0.0.1:8025:8025 `
        axllent/mailpit:latest | Out-Null
}
if ($LASTEXITCODE -ne 0) { throw 'Mailpit не запустился; проверьте, свободны ли порты 1025 и 8025.' }

$viteCommand = Join-Path $frontend 'node_modules\.bin\vite.cmd'
if (-not (Test-Path -LiteralPath $viteCommand)) {
    Write-Host 'Устанавливаю frontend-зависимости...' -ForegroundColor Cyan
    Push-Location $frontend
    try {
        & npm ci
        if ($LASTEXITCODE -ne 0) { throw 'npm ci завершился ошибкой. Остановите Vite, проверьте Node и повторите запуск.' }
    } finally {
        Pop-Location
    }
}

$secretPath = Join-Path $env:LOCALAPPDATA 'ZaryaWebsite\launcher-secrets.json'
if (Test-Path -LiteralPath $secretPath) {
    try {
        $encryptedSecrets = Get-Content -LiteralPath $secretPath -Raw | ConvertFrom-Json
        $webSecret = ConvertTo-SecureString $encryptedSecrets.Web
        $verifierSecret = ConvertTo-SecureString $encryptedSecrets.PasswordVerifier
    } catch {
        throw "Не удалось прочитать локальные секреты. Удалите файл $secretPath и запустите снова, чтобы ввести секреты заново."
    }
} else {
    Write-Host 'Введите client secret из Keycloak. Ввод скрыт.' -ForegroundColor Cyan
    $webSecret = Read-Host 'Secret клиента zarya-web' -AsSecureString
    $verifierSecret = Read-Host 'Secret клиента zarya-password-verifier' -AsSecureString
    $secretDirectory = Split-Path -Parent $secretPath
    New-Item -ItemType Directory -Force -Path $secretDirectory | Out-Null
    [ordered]@{
        Web = ConvertFrom-SecureString $webSecret
        PasswordVerifier = ConvertFrom-SecureString $verifierSecret
    } | ConvertTo-Json | Set-Content -LiteralPath $secretPath -Encoding ASCII
}

$mailUsername = $encryptedSecrets.MailUsername
$mailPassword = $null
if ($mailUsername -and $encryptedSecrets.MailPassword) {
    try {
        $mailPassword = ConvertTo-SecureString $encryptedSecrets.MailPassword
    } catch {
        throw "Не удалось прочитать пароль Gmail. Запустите Configure-ZaryaGmail.cmd и сохраните его заново."
    }
}

$env:Keycloak__Authority = 'http://127.0.0.1:8080/realms/zarya'
$env:Keycloak__ClientId = 'zarya-web'
$env:Keycloak__ClientSecret = [pscredential]::new('zarya-web', $webSecret).GetNetworkCredential().Password
$env:Keycloak__PasswordVerifier__ClientId = 'zarya-password-verifier'
$env:Keycloak__PasswordVerifier__ClientSecret = [pscredential]::new('zarya-password-verifier', $verifierSecret).GetNetworkCredential().Password
if ($mailUsername -and $mailPassword) {
    $env:Mail__Smtp__Host = 'smtp.gmail.com'
    $env:Mail__Smtp__Port = '587'
    $env:Mail__Smtp__EnableSsl = 'true'
    $env:Mail__Smtp__Username = $mailUsername
    $env:Mail__Smtp__Password = [pscredential]::new($mailUsername, $mailPassword).GetNetworkCredential().Password
    $env:Mail__From = $mailUsername
    Write-Host "Почта: Gmail SMTP ($mailUsername)." -ForegroundColor Cyan
} else {
    $env:Mail__Smtp__Host = '127.0.0.1'
    $env:Mail__Smtp__Port = '1025'
    $env:Mail__Smtp__EnableSsl = 'false'
    $env:Mail__From = 'zarya-local@example.test'
    Write-Host 'Почта: локальный Mailpit.' -ForegroundColor Cyan
}
$env:DataProtection__KeysPath = Join-Path $env:LOCALAPPDATA 'ZaryaWebsite\DataProtection'
New-Item -ItemType Directory -Force -Path $env:DataProtection__KeysPath | Out-Null

Write-Host 'Запускаю backend и приложения...' -ForegroundColor Cyan
$logDirectory = Join-Path $env:LOCALAPPDATA 'ZaryaWebsite'
New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null
$backendLog = Join-Path $logDirectory 'backend.log'
$backendCommand = "& { & '.\Backend\Database\LocalDatabase.ps1' -Action Run *>> '$backendLog' }"
if (-not $runningServices['Backend']) {
    Start-VisiblePowerShell $root $backendCommand
    Start-Sleep -Seconds 2
}
if (-not $runningServices['Публичный сайт']) { Start-VisiblePowerShell $frontend 'npm run dev:web' }
if (-not $runningServices['CMS']) { Start-VisiblePowerShell $frontend 'npm run dev:cms' }
if (-not $runningServices['Модерация']) { Start-VisiblePowerShell $frontend 'npm run dev:moderation' }

Remove-Item Env:Keycloak__ClientSecret, Env:Keycloak__PasswordVerifier__ClientSecret, Env:Mail__Smtp__Password -ErrorAction SilentlyContinue
Remove-Variable webSecret, verifierSecret, mailPassword -ErrorAction SilentlyContinue

Wait-LocalPort 5257 'Backend API'
Wait-LocalPort 5173 'Публичный сайт'
Wait-LocalPort 5174 'CMS'
Wait-LocalPort 5175 'Модерация'

Write-Host 'Готово. Открываю сайт, CMS, модерацию и Mailpit.' -ForegroundColor Green
Write-Host "Журнал backend: $backendLog" -ForegroundColor DarkGray
Start-Process 'http://127.0.0.1:5173'
Start-Process 'http://localhost:5174'
Start-Process 'http://localhost:5175'
Start-Process 'http://127.0.0.1:8025'
Write-Host 'Для остановки нажмите Ctrl+C в окнах запущенных backend/frontend.'
