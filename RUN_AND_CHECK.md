# Запуск и проверка ZaryaWebsite

Инструкция для Windows и PowerShell. Команды запускайте из корня репозитория:

```powershell
cd C:\Projects\ZaryaWebsiteV2
```

## Что установить

- [.NET SDK 10 для Windows](https://dotnet.microsoft.com/download/dotnet/10.0) — нужен именно SDK, не только Runtime
- [Node.js 24 LTS для Windows x64](https://nodejs.org/dist/v24.24.0/node-v24.24.0-x64.msi) — npm ставится вместе с Node
- [Docker Desktop для Windows](https://docs.docker.com/desktop/setup/install/windows-install/) — для SQL Server, Keycloak и Mailpit в контейнерах; после установки запустите Docker Desktop и выберите Linux containers / WSL 2
- Playwright Chromium — только для браузерных E2E-тестов

У вас сейчас установлен Node 26, а проект требует Node 24 (`>=24 <25`). Установите Node 24 и откройте новое окно PowerShell. Если `node --version` всё ещё показывает v26, удалите Node 26 через Windows Settings → Apps → Installed apps, затем повторно установите Node 24.

Проверьте версии:

```powershell
dotnet --version
node --version
npm --version
docker info
```

Для Node ожидается версия `v24.x`; npm должен быть `11.x` или новее. Если npm сообщает о несовместимой версии Node, установите Node 24.

После разовой настройки клиентов Keycloak сайт можно запускать двойным щелчком по [Run-Zarya.cmd](Run-Zarya.cmd). Скрипт проверит зависимости, подготовит SQL, запустит backend, Keycloak, Mailpit и три приложения. При первом запуске он попросит два client secret и сохранит их локально под защитой Windows DPAPI; следующие запуски их повторно не спрашивают. Если старые frontend/backend уже работают, остановите их через `Ctrl+C` перед запуском файла.

## Первый запуск: полный режим с SQL Server

### 1. Подготовить локальную базу (один раз)

Убедитесь, что Docker Desktop запущен, затем выполните:

```powershell
& .\Backend\Database\LocalDatabase.ps1 -Action Setup
```

Скрипт создаёт локальный SQL Server в Docker, настраивает схему и загружает проектные данные. Повторный `Setup` снова применяет подготовку и импорт. Для обычного последующего запуска используйте `Run`.

### Ежедневный запуск всех сервисов одним блоком

Скопируйте весь блок ниже в новое окно **Windows PowerShell 5.1** после первого запуска `Setup` и настройки realm/клиентов Keycloak. Он попросит два client secret, запустит backend и три приложения в отдельных окнах, а затем откроет их в браузере. Блок исполняется как единая PowerShell-операция и останавливается при ошибке.

```powershell
& {
$ErrorActionPreference = 'Stop'
$root = 'C:\Projects\ZaryaWebsiteV2'
$frontend = Join-Path $root 'Frontend'
Set-Location $root

if ((node -p "process.versions.node.split('.')[0]") -ne '24') {
    throw 'Установите Node.js 24.x, откройте новое PowerShell и повторите запуск.'
}
if (-not (Test-Path (Join-Path $frontend 'node_modules\.bin\vite.cmd'))) {
    throw 'Не найдены frontend-зависимости. Сначала выполните: cd Frontend; npm ci'
}

$containers = @(docker ps -a --format '{{.Names}}')
if ($containers -contains 'zarya-keycloak-local') {
    docker start zarya-keycloak-local | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось запустить zarya-keycloak-local.' }
} elseif ($containers -contains 'zarya-keycloak') {
    docker start zarya-keycloak | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Не удалось запустить zarya-keycloak.' }
} else {
    throw 'Контейнер Keycloak не найден. Один раз создайте его командой из раздела Keycloak ниже.'
}

if ($containers -contains 'zarya-mailpit') {
    docker start zarya-mailpit | Out-Null
} else {
    docker run --detach --name zarya-mailpit --publish 127.0.0.1:1025:1025 --publish 127.0.0.1:8025:8025 axllent/mailpit:latest | Out-Null
}
if ($LASTEXITCODE -ne 0) { throw 'Не удалось запустить Mailpit. Проверьте, свободны ли порты 1025 и 8025.' }

$env:Keycloak__Authority = 'http://127.0.0.1:8080/realms/zarya'
$env:Keycloak__ClientId = 'zarya-web'
$secret = Read-Host 'Client secret zarya-web' -AsSecureString
$env:Keycloak__ClientSecret = [pscredential]::new('keycloak', $secret).GetNetworkCredential().Password

$env:Keycloak__PasswordVerifier__ClientId = 'zarya-password-verifier'
$secret = Read-Host 'Client secret zarya-password-verifier' -AsSecureString
$env:Keycloak__PasswordVerifier__ClientSecret = [pscredential]::new('keycloak', $secret).GetNetworkCredential().Password

$env:Mail__Smtp__Host = '127.0.0.1'
$env:Mail__Smtp__Port = '1025'
$env:Mail__Smtp__EnableSsl = 'false'
$env:Mail__From = 'zarya-local@example.test'
$env:DataProtection__KeysPath = Join-Path $env:LOCALAPPDATA 'ZaryaWebsite\DataProtection'
New-Item -ItemType Directory -Force $env:DataProtection__KeysPath | Out-Null

Start-Process powershell.exe -WorkingDirectory $root -ArgumentList @('-NoExit', '-Command', '& .\Backend\Database\LocalDatabase.ps1 -Action Run')
Start-Process powershell.exe -WorkingDirectory $frontend -ArgumentList @('-NoExit', '-Command', 'npm run dev:web')
Start-Process powershell.exe -WorkingDirectory $frontend -ArgumentList @('-NoExit', '-Command', 'npm run dev:cms')
Start-Process powershell.exe -WorkingDirectory $frontend -ArgumentList @('-NoExit', '-Command', 'npm run dev:moderation')

Remove-Item Env:Keycloak__ClientSecret, Env:Keycloak__PasswordVerifier__ClientSecret -ErrorAction SilentlyContinue
Remove-Variable secret -ErrorAction SilentlyContinue
Start-Sleep -Seconds 8
Start-Process 'http://127.0.0.1:5173'
Start-Process 'http://localhost:5174'
Start-Process 'http://localhost:5175'
Start-Process 'http://127.0.0.1:8025'
}
```

Секреты берите в Keycloak → Clients → соответствующий клиент → Credentials. Блок использует `zarya-keycloak-local`, если он есть, иначе `zarya-keycloak`; Mailpit создаёт сам. Если порт 8080 занят другим Keycloak, второй экземпляр не запускайте. Не запускайте параллельно `npm run dev:all`: он поднимет другой backend без SQL.

### 2. Запустить backend с SQL

В первом окне PowerShell:

```powershell
& .\Backend\Database\LocalDatabase.ps1 -Action Run
```

Оставьте окно открытым. API будет доступен на `http://localhost:5257`.

### 3. Установить зависимости frontend

В новом окне PowerShell:

```powershell
cd C:\Projects\ZaryaWebsiteV2\Frontend
npm ci
```

Чтобы открыть все приложения, запустите команды в отдельных окнах:

```powershell
# Публичный сайт: http://localhost:5173
npm run dev:web

# CMS: http://localhost:5174
npm run dev:cms

# Модерация: http://localhost:5175
npm run dev:moderation
```

Frontend проксирует `/api` на backend `http://localhost:5257`. Оставьте backend и нужные frontend-окна открытыми одновременно.

### 4. Проверить API и приложения

В отдельном окне PowerShell:

```powershell
Invoke-RestMethod 'http://localhost:5257/api/auth/session'
Invoke-RestMethod 'http://localhost:5257/api/news?page=1&pageSize=2'
Invoke-RestMethod 'http://localhost:5257/api/updates?page=1&pageSize=2'
```

Откройте `http://localhost:5173`, `http://localhost:5174` и `http://localhost:5175`. Публичная лента должна загрузиться через API. CMS и модерация откроют интерфейс, но действия, требующие входа, требуют настроенного Keycloak, SQL Server и назначенных ролей.

## Быстрая проверка кода без SQL

Если SQL Server не нужен, запустите из корня:

```powershell
cd C:\Projects\ZaryaWebsiteV2\Frontend
npm ci
npm run check
```

Команда проверяет форматирование, lint, типы, unit-тесты и production-сборки CMS, moderation и web.

Чтобы поднять приложения и локальный API одной командой без SQL и Keycloak:

```powershell
cd C:\Projects\ZaryaWebsiteV2\Frontend
npm run dev:all
```

Откройте адреса, напечатанные в терминале (обычно сайт `http://localhost:5173`, CMS `http://localhost:5174`, модерация `http://localhost:5175`). Эта команда использует JSON в `Storage` и не проверяет вход через Keycloak. Для остановки нажмите `Ctrl+C`.

Для локального API в файловом режиме откройте отдельное окно PowerShell в корне репозитория:

```powershell
$env:NewsStorage__Path = (Resolve-Path .\Storage\news.json).Path
$env:UpdatesStorage__Path = (Resolve-Path .\Storage\updates.json).Path
$env:ImageStorage__Path = (Resolve-Path .\Storage\Images).Path
dotnet run --project .\Backend\ZaryaWebSiteBackend\ZaryaWebSiteBackend\ZaryaWebSite.WebApi.csproj --launch-profile http
```

Затем отдельно запустите frontend-команды из шага 3. Файловый режим подходит для публичного чтения; защищённые функции аккаунта, CMS, модерации и социальных действий требуют SQL.

## Полный набор автоматических проверок

### Frontend

```powershell
cd C:\Projects\ZaryaWebsiteV2\Frontend
npm run check
```

Playwright E2E запускает три frontend-приложения автоматически. Установите браузер один раз, затем запускайте тесты:

```powershell
npx playwright install chromium
npm run test:e2e
```

### Backend и контракты

Из корня репозитория:

```powershell
dotnet build .\Backend\ZaryaWebSiteBackend\ZaryaWebSiteBackend\ZaryaWebSite.WebApi.csproj
node --test .\Backend\tests\*.test.mjs
python -B .\ApiContracts\tools\validate_contract.py
python -B .\ApiContracts\tools\check_docs.py
```

Для сборки backend потребуется .NET SDK 10; для контрактных скриптов — Python 3.

### Проверка SQL-интеграции и HTTP API

Сначала выполните `Setup`, затем:

```powershell
& .\Backend\Database\LocalDatabase.ps1 -Action Verify
```

Команда собирает Release-конфигурацию backend и запускает SQL-backed HTTP integration tests. Для неё нужен работающий Docker Desktop и настроенная база.

## Keycloak

Для локального входа нужен работающий Keycloak. В репозитории нет отдельного compose-файла Keycloak: ниже команды для тестового локального контейнера. Режим `start-dev` предназначен только для разработки.

### 1. Запустить Keycloak

В новом PowerShell окне при работающем Docker Desktop:

```powershell
$kcPasswordSecure = Read-Host 'Локальный пароль администратора Keycloak' -AsSecureString
$kcPassword = [pscredential]::new('keycloak', $kcPasswordSecure).GetNetworkCredential().Password
docker run --detach --name zarya-keycloak `
  --publish 127.0.0.1:8080:8080 `
  --volume zarya-keycloak-data:/opt/keycloak/data `
  --env KC_BOOTSTRAP_ADMIN_USERNAME=admin `
  --env "KC_BOOTSTRAP_ADMIN_PASSWORD=$kcPassword" `
  quay.io/keycloak/keycloak:26.8.3 start-dev
Remove-Variable kcPassword, kcPasswordSecure
```

Первый запуск скачает образ и может занять несколько минут. Админ-консоль: `http://127.0.0.1:8080/admin/`; войдите именем `admin` и заданным паролем. Следующий запуск уже созданного контейнера:

```powershell
docker start zarya-keycloak
```

Если контейнер `zarya-keycloak` уже существует, не запускайте `docker run` повторно. Посмотреть запуск: `docker logs -f zarya-keycloak`. Официальная инструкция Keycloak описывает переменные начального администратора и контейнерный запуск в dev-режиме: [Keycloak containers](https://www.keycloak.org/server/containers).

### 2. Создать realm и браузерный клиент

В Admin Console:

1. Создайте realm `zarya`.
2. В Realm settings → Login включите подтверждение email; разрешите вход по email, если хотите входить не только по username.
3. Создайте OpenID Connect client `zarya-web` с Client authentication **On**, Standard flow **On**, Direct access grants **Off**. Включите Service accounts roles на этом же клиенте: backend использует его client credentials для административного API Keycloak.
4. Добавьте в Valid redirect URIs точные callback-адреса всех интерфейсов: `http://127.0.0.1:5173/api/auth/callback`, `http://localhost:5173/api/auth/callback`, `http://127.0.0.1:5174/api/auth/callback`, `http://localhost:5174/api/auth/callback`, `http://127.0.0.1:5175/api/auth/callback` и `http://localhost:5175/api/auth/callback`. В `Web origins` добавьте соответствующие origins (`http://localhost` и `http://127.0.0.1` с портами 5173, 5174 и 5175). Launcher открывает CMS и модерацию через `localhost`, поэтому callback сайта на порту 5173 в одиночку недостаточен.
5. В client settings включите PKCE method `S256`. Скопируйте client secret из Credentials — он понадобится только backend.
6. В `zarya-web` добавьте protocol mapper **User Realm Role**: claim name `zarya_roles`, multivalued **On**, добавить в ID token **On**. Приложение читает роли `moderator`, `admin` и `owner` из этого claim и синхронизирует их с локальным SQL аккаунтом.
7. Для elevated-роли настройте OTP в browser authentication flow. На execution `OTP Form` задайте authenticator reference `otp`. У клиента `zarya-web` добавьте protocol mapper **Authentication Method Reference** (`oidc-amr-mapper`) в ID token и access token. Тогда после успешного OTP Keycloak добавит `amr: ["otp"]`; backend ограничивает служебный доступ без подтверждённого email и OTP.

### 3. Выдать права служебной учётной записи backend

В Service account roles клиента `zarya-web` назначьте из клиента `realm-management` роли `manage-users`, `view-users`, `query-users`. Также откройте вкладку **Client scopes** клиента `zarya-web` и добавьте встроенный scope `kc-admin-api` как **Default**. Без этого в Keycloak 26.8.2 токен успешно выдаётся, но запросы к Admin REST API получают `401 Unauthorized`, даже если роли `realm-management` присутствуют. Для API сайта у `zarya-web` Direct access grants должен оставаться **Off**.

Для повторной проверки текущего пароля нужен ещё один confidential client `zarya-password-verifier` с Direct access grants On. Используйте его только в backend через `Keycloak__PasswordVerifier__ClientId` и `Keycloak__PasswordVerifier__ClientSecret`. Не включайте Direct access grants у `zarya-web`.

### 4. Настроить локальную почту через Mailpit

Backend отправляет подтверждения и recovery-токены через SMTP. Для локальной разработки можно поднять Mailpit:

```powershell
docker run --detach --name zarya-mailpit `
  --publish 127.0.0.1:1025:1025 `
  --publish 127.0.0.1:8025:8025 `
  axllent/mailpit:latest
```

Письма смотрите в `http://127.0.0.1:8025`. SMTP для backend: host `127.0.0.1`, port `1025`, TLS выключен. Следующий запуск: `docker start zarya-mailpit`.

#### Отправлять настоящие письма через Gmail

1. В Google Account включите двухэтапную аутентификацию и создайте пароль приложения для почты. Не используйте обычный пароль Google.
2. Запустите `Configure-ZaryaGmail.cmd`. Введите Gmail-адрес отправителя и пароль приложения; поле пароля скрыто.
3. Запустите `Run-Zarya.cmd`. Настройки будут сохранены через Windows DPAPI в `%LOCALAPPDATA%\ZaryaWebsite\launcher-secrets.json`; backend подключится к `smtp.gmail.com:587` с TLS.

Пароль приложения не отправляйте в чат и не добавляйте в файлы проекта. Чтобы вернуться к локальному Mailpit, удалите `MailUsername` и `MailPassword` из локального файла секретов и запустите launcher снова.

### 5. Запустить backend с Keycloak, SQL и почтой

Сначала запустите SQL (`LocalDatabase.ps1 -Action Setup`, затем `-Action Run` в отдельном окне) и контейнеры Keycloak и Mailpit. В окне backend задайте окружение и запустите API:

```powershell
$env:Keycloak__Authority = 'http://127.0.0.1:8080/realms/zarya'
$env:Keycloak__ClientId = 'zarya-web'
$secret = Read-Host 'Secret zarya-web' -AsSecureString
$env:Keycloak__ClientSecret = [pscredential]::new('keycloak', $secret).GetNetworkCredential().Password

$env:Keycloak__PasswordVerifier__ClientId = 'zarya-password-verifier'
$secret = Read-Host 'Secret zarya-password-verifier' -AsSecureString
$env:Keycloak__PasswordVerifier__ClientSecret = [pscredential]::new('keycloak', $secret).GetNetworkCredential().Password

$env:Mail__Smtp__Host = '127.0.0.1'
$env:Mail__Smtp__Port = '1025'
$env:Mail__Smtp__EnableSsl = 'false'
$env:Mail__From = 'zarya-local@example.test'
$env:DataProtection__KeysPath = Join-Path $env:LOCALAPPDATA 'ZaryaWebsite\DataProtection'
New-Item -ItemType Directory -Force $env:DataProtection__KeysPath | Out-Null
```

Затем запустите из корня:

```powershell
& .\Backend\Database\LocalDatabase.ps1 -Action Run
```

Оставьте окно открытым. Для следующего запуска повторите переменные окружения в том же окне, где запускаете backend. Секреты не помещайте в frontend, README или git. `DataProtection__KeysPath` должен сохраняться между перезапусками.

### Что проверить самому в браузере

Это ручная проверка интерфейса, без запуска тестовых команд. Используйте тестовые учётные записи и проверяйте шаги по порядку:

1. **Связность.** Откройте `http://127.0.0.1:8080/realms/zarya/.well-known/openid-configuration` — должен вернуться JSON. Проверьте, что API отвечает на `http://localhost:5257/api/auth/session`, а `http://127.0.0.1:5173` показывает ленту без ошибок прокси.
2. **Регистрация и письмо.** Зарегистрируйте нового пользователя с валидным username, email и паролем. Откройте Mailpit, найдите письмо, введите токен подтверждения на странице сайта. До подтверждения профиль/защищённые действия должны быть ограничены; после подтверждения пользователь должен войти через Keycloak.
3. **Вход и выход.** На `http://127.0.0.1:5173/login` нажмите вход, проверьте переход на Keycloak и возврат на сайт. Профиль должен загрузиться; после выхода `/api/auth/session` должен показывать anonymous. Повторный вход должен снова пройти через Keycloak.
4. **Публичные страницы и API.** Проверьте список и страницу новости, ленту обновлений и страницу выпуска, FAQ, presskit. Убедитесь, что пустые/ошибочные ответы показывают штатное состояние, а не пустой экран.
5. **Аккаунт.** В `/profile` проверьте чтение профиля и редактирование отображаемого имени. На тестовом аккаунте проверьте смену пароля, запрос смены email и подтверждение токеном из Mailpit.
6. **2FA обычного пользователя.** В профиле выберите «Настроить», отсканируйте QR приложением-аутентификатором, подтвердите код и сохраните recovery codes. Проверьте вход/восстановление тестовыми кодами. Проверьте отключение 2FA и замену кодов с корректным подтверждением.
7. **Роли и закрытые приложения.** Создайте отдельного тестового пользователя в Keycloak. В приложении назначьте ему `moderator`, `admin` или `owner`, проверьте `zarya_roles` mapper, подтвердите email и настройте OTP. Откройте `http://localhost:5174` (CMS) и `http://localhost:5175` (модерация): moderator должен иметь модераторские действия; admin — управление CMS/пользователями; owner — владельческие действия. Обычный пользователь без роли не должен получать эти права.
8. **CMS.** Для тестовой admin-учётки проверьте создание, редактирование, публикацию и снятие с публикации новости и обновления; загрузку/удаление медиа. После публикации проверьте результат на публичном сайте. Не удаляйте реальные нужные данные.
9. **Модерация.** Оставьте тестовый комментарий с обычной учётки, затем проверьте очередь, одобрение/отклонение и ограничения пользователя из учётки moderator. Проверьте реакции и ответы на публичной странице.
10. **Защита.** Выйдите и попробуйте открыть `/profile`, CMS и модерацию без сессии; приватные данные и действия должны быть закрыты. Проверьте, что ошибочный пароль/OTP и неверный CSRF-токен не выполняют операцию.

После проверки нажмите `Ctrl+C` в каждом из четырёх окон PowerShell с API и frontend. Контейнеры Keycloak, Mailpit и SQL можно оставить включёнными; при желании остановите их командами `docker stop zarya-keycloak zarya-mailpit zarya-sql-2022`.

Если API падает с ошибкой, launcher сохраняет журнал backend в `%LOCALAPPDATA%\ZaryaWebsite\backend.log`. Последние строки можно посмотреть командой `Get-Content "$env:LOCALAPPDATA\ZaryaWebsite\backend.log" -Tail 80`. Перед повторной регистрацией проверьте пользователя в Keycloak: backend создаёт пользователя до записи локального аккаунта и отправки письма, поэтому при внутренней ошибке учётная запись могла уже появиться.

Для регистрации пользователей, смены email и некоторых операций восстановления обязательно должны работать SQL, Keycloak Admin Service Account и SMTP. Если видите `503 mail_delivery_not_configured`, проверьте `Mail__Smtp__Host` и `Mail__From`; `mail_delivery_failed` означает, что backend не смог отправить SMTP письмо. Для роли admin/owner также проверьте verified email и OTP/`amr=otp` в ID token. Более подробные ограничения Keycloak и сессии перечислены в [Backend/README.md](Backend/README.md).

## Как остановить

- В окнах frontend и backend нажмите `Ctrl+C`.
- Контейнер SQL Server можно оставить выключенным от процесса API; при следующем `Run` скрипт запустит его снова.
- Чтобы выключить SQL Server вручную: `docker stop zarya-sql-2022`.

## Если что-то не работает

- `ECONNREFUSED` на `/api/...`: проверьте, что backend запущен на порту `5257`.
- `503` на чтении публикаций: проверьте пути `Storage` и вывод backend; для SQL-запросов — что выбран `LocalDatabase.ps1 -Action Run`.
- `npm ci` сообщает о Node engine: используйте Node 24.x и npm 11.x.
- `npm ci` завершается с `EPERM` при удалении `.node` файла: остановите все `npm run dev:*`, `vite` и тестовые процессы (в их окне нажмите `Ctrl+C`), закройте терминалы, установите Node 24.x, откройте новый PowerShell, удалите только `Frontend\node_modules` и повторите `npm ci`.
- Playwright не находит Chromium: выполните `npx playwright install chromium`.
- CMS или модерация открываются, но не дают войти: проверьте конфигурацию Keycloak, роль пользователя и доступность SQL Server.

Предупреждение NU1903 при сборке .NET относится к известной уязвимости зависимости `Microsoft.Bcl.Cryptography 10.0.2`; оно не означает, что сборка завершилась ошибкой.
