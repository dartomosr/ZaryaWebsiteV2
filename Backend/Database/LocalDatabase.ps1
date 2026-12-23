# Модуль LocalDatabase.ps1 — операции раздела Database.
param(
    [Parameter(Mandatory)]
    [ValidateSet('Setup', 'Run', 'Verify')]
    [string] $Action,
    [string] $ProtocolDirectory
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$container = 'zarya-sql-2022'
$image = 'mcr.microsoft.com/mssql/server:2022-latest'
$local = Join-Path $env:LOCALAPPDATA 'ZaryaWebsite'
$adminFile = Join-Path $local 'sql-admin.dpapi'
$runtimeFile = Join-Path $local 'sql-runtime.dpapi'
$project = Join-Path $root 'Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend/ZaryaWebSite.WebApi.csproj'
$tool = Join-Path $root 'Backend/ZaryaWebSiteBackend/ZaryaWebSite.DatabaseTool/ZaryaWebSite.DatabaseTool.csproj'

# Get-Password — пароль текущего пользователя Windows для подключения.
# Вход: Path — путь к файлу DPAPI.
# Результат: пароль текущего пользователя Windows для подключения.
function Get-Password([string] $Path) {
    $saved = (Get-Content -LiteralPath $Path -Raw).Trim() | ConvertTo-SecureString
    return [pscredential]::new('sql', $saved).GetNetworkCredential().Password
}

# New-Password — новый пароль и сохранённый файл DPAPI.
# Вход: Path — путь для защищённого файла.
# Результат: новый пароль и сохранённый файл DPAPI.
function New-Password([string] $Path) {
    $generated = 'Zr!9' + [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
    ConvertTo-SecureString $generated -AsPlainText -Force |
        ConvertFrom-SecureString | Set-Content -LiteralPath $Path
    return $generated
}

# Invoke-DatabaseTool — выполнение команды или ошибка процесса.
# Вход: Command — операция утилиты БД.
# Результат: выполнение команды или ошибка процесса.
function Invoke-DatabaseTool([string] $Command) {
    & dotnet run --project $tool -- $Command $root
    if ($LASTEXITCODE) { throw "DatabaseTool failed for $Command." }
}

# Wait-Database — готовность SQL Server либо ошибка ожидания.
# Вход: нет параметров.
# Результат: готовность SQL Server либо ошибка ожидания.
function Wait-Database {
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        $output = & docker exec $container sh -c 'export SQLCMDPASSWORD=$MSSQL_SA_PASSWORD; exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -l 2 -b -Q SELECT/**/1' 2>&1
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep -Seconds 2
    }
    throw "Local SQL Server did not become ready. Check Docker and container logs. $output"
}

$containers = & docker ps -a --format '{{.Names}}'
if ($LASTEXITCODE) { throw 'Start the Docker Desktop Linux engine and retry.' }
$exists = $containers -contains $container

if ($Action -eq 'Setup') {
    New-Item -ItemType Directory -Force $local | Out-Null
    if ($exists -and -not (Test-Path -LiteralPath $adminFile)) {
        throw 'The local SQL container exists but the administrator credential is missing.'
    }
    if (-not $exists) {
        & docker pull $image
        if ($LASTEXITCODE) { throw 'Could not download SQL Server 2022.' }
        $env:MSSQL_SA_PASSWORD = if (Test-Path -LiteralPath $adminFile) { Get-Password $adminFile } else { New-Password $adminFile }
        try {
            $arguments = @('run', '--detach', '--name', $container, '--hostname', $container,
                '--publish', '127.0.0.1:14333:1433', '--volume', 'zarya-sql-2022-data:/var/opt/mssql',
                '--env', 'ACCEPT_EULA=Y', '--env', 'MSSQL_PID=Developer', '--env', 'MSSQL_SA_PASSWORD', $image)
            & docker @arguments
            if ($LASTEXITCODE) { throw 'Could not create the local SQL Server container.' }
        } finally {
            Remove-Item Env:MSSQL_SA_PASSWORD -ErrorAction SilentlyContinue
        }
    }
} elseif (-not $exists -or -not (Test-Path -LiteralPath $runtimeFile)) {
    throw 'Run LocalDatabase.ps1 -Action Setup first.'
}

$configuredImage = & docker inspect --format '{{.Config.Image}}' $container
if ($LASTEXITCODE -or $configuredImage -ne $image) { throw 'Unexpected local SQL container image.' }
& docker start $container | Out-Null
if ($LASTEXITCODE) { throw 'Could not start the local SQL Server container.' }
$publishedPort = & docker port $container 1433/tcp
if ($LASTEXITCODE -or $publishedPort -ne '127.0.0.1:14333') { throw 'Unexpected local SQL listening address.' }
Wait-Database

$connection = 'Server=tcp:127.0.0.1,14333;Database=ZaryaWebsite;Encrypt=True;TrustServerCertificate=True'
if ($Action -eq 'Setup') {
    $admin = Get-Password $adminFile
    $runtime = if (Test-Path -LiteralPath $runtimeFile) { Get-Password $runtimeFile } else { New-Password $runtimeFile }
    try {
        $env:ZARYA_DATABASE_ADMIN_CONNECTION = "$connection;User ID=sa;Password=$admin"
        $env:ZARYA_LOCAL_RUNTIME_PASSWORD = $runtime
        Invoke-DatabaseTool schema
        Invoke-DatabaseTool import
        Invoke-DatabaseTool local-runtime
    } finally {
        Remove-Item Env:ZARYA_DATABASE_ADMIN_CONNECTION, Env:ZARYA_LOCAL_RUNTIME_PASSWORD -ErrorAction SilentlyContinue
    }
    Write-Output 'SQL is ready. Run LocalDatabase.ps1 -Action Run to start the API.'
} else {
    $runtime = Get-Password $runtimeFile
    try {
        $env:ConnectionStrings__ZaryaWebsite = "$connection;User ID=zarya_local_runtime;Password=$runtime"
        $env:ImageStorage__Path = Join-Path $root 'Storage/Images'
        if ($Action -eq 'Verify') {
            $env:ZARYA_TEST_CONFIGURATION = 'Release'
            & dotnet build $project -c Release --tl:off
            if ($LASTEXITCODE) { throw 'The API build failed.' }
            $options = @('--test')
            if ($ProtocolDirectory) {
                $tap = Join-Path $ProtocolDirectory 'sql-public.tap'
                $options += @('--test-reporter=spec', '--test-reporter-destination=stdout',
                    '--test-reporter=tap', "--test-reporter-destination=$tap")
            }
            & node @options (Join-Path $root 'Backend/tests/sql-public.integration.test.mjs')
            if ($LASTEXITCODE) { throw 'The SQL API verification failed.' }
        } else {
            # Windows PowerShell 5.1 can treat dotnet's launch-profile stderr as a
            # terminating NativeCommandError when the caller redirects all streams.
            $runPreference = $ErrorActionPreference
            try {
                $ErrorActionPreference = 'Continue'
                & dotnet run --project $project --launch-profile http
            } finally {
                $ErrorActionPreference = $runPreference
            }
            if ($LASTEXITCODE) { throw 'The API exited with an error.' }
        }
    } finally {
        Remove-Item Env:ConnectionStrings__ZaryaWebsite, Env:ImageStorage__Path, Env:ZARYA_TEST_CONFIGURATION -ErrorAction SilentlyContinue
    }
}
