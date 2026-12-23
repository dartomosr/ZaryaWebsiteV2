# «ЗАРЯ» — перенос на Windows 10/11 x64

## Перед выходом на защиту

1. Скопируйте Zarya-Windows-x64.zip на другой компьютер. Отчёт Word перенесите отдельно. Для бумажного экземпляра используйте PDF «Для печати».
2. Распакуйте архив целиком в C:\Demo на локальный диск NTFS. В C:\Demo\Zarya должны находиться 01-API.cmd, 02-MOCK.cmd, папки Frontend, Backend, portable и Storage. Не запускайте файлы из окна архиватора. В папку нужна запись. Избегайте длинных путей.
3. Если на компьютере запрещены исполняемые файлы или сценарии PowerShell, заранее обратитесь к администратору аудитории. Не отключайте защиту. Первый запуск создаёт локальные связи между пакетами. При переносе в другой каталог заново распакуйте исходный ZIP.
4. Закройте старые копии сайта. Режимы используют одни и те же порты. Не запускайте два режима одновременно.

## 1. Показ реального ASP.NET Core и чтения файлов

1. Дважды щёлкните 01-API.cmd. В этом варианте поставляются Node.js, сборка сервера и среда .NET под Windows x64. Установка SDK, Docker и npm для запуска этого варианта не требуется.
2. Дождитесь строки «API готов» и трёх адресов. Не закрывайте окно. В браузере откройте http://127.0.0.1:5173/news и http://127.0.0.1:5173/updates.
3. Откройте http://localhost:5257/api/news?page=1&pageSize=2 — должны вернуться две карточки. Измените размер страницы на 51 — сервер отклонит запрос с HTTP 400. На странице новости откройте изображение.
4. Для остановки введите q и нажмите Enter. Закройте вкладки. В этом режиме чтение идёт из Storage. Запись в SQL, регистрация и административные операции требуют полной настройки из раздела 3.

## 2. Показ редактора и модерации без внешних служб

1. Запустите 02-MOCK.cmd. Откройте новое приватное окно браузера, чтобы прежние данные и сервис-воркер не повлияли на показ.
2. Откройте http://127.0.0.1:5173/login и выберите тестового пользователя. Для примера обсуждения откройте http://127.0.0.1:5173/news/telegram-74.
3. Откройте http://127.0.0.1:5174 и выберите администратора. Создайте черновик, откройте предпросмотр, попробуйте назначить прошедшую дату и дату через 200 лет. Затем назначьте завтрашнюю или опубликуйте сразу.
4. В http://127.0.0.1:5175 войдите как модератор. Скройте и восстановите сообщение. Для обмена сообщениями держите три вкладки в одном профиле браузера. В тестовом режиме пароль подтверждения Zarya123, код 123456. Это только демонстрационные данные.
5. Назовите режим при показе. Ответы здесь имитируются MSW. Введите q и Enter, закройте приватное окно перед запуском реального API.

## 3. Полная установка с SQL Server, Keycloak и Mailpit

На новом ПК этот вариант требует интернета, прав установки и времени. Начинайте заранее. Используйте отдельную свежую распаковку, например C:\Full\Zarya. Команда npm ci заменяет поставленные зависимости, поэтому оставьте демонстрационную копию в C:\Demo без изменений.

1. Установите Node.js 24.x с npm 11, .NET SDK 10.x и Docker Desktop с Linux containers на WSL 2. Перезагрузите ПК при необходимости. Запустите Docker Desktop, дождитесь готовности. Откройте Windows PowerShell 5.1.
2. Выполните последовательно

    cd C:\Full\Zarya
    node --version
    npm.cmd --version
    dotnet --list-sdks
    docker info
    npm.cmd --prefix Frontend ci
    dotnet build Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend.slnx -c Release
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Backend\Database\LocalDatabase.ps1 -Action Setup

3. Поднимите Keycloak по разделу «Keycloak» в RUN_AND_CHECK.md. Ниже приведён тот же порядок. Пароли, client secret и файлы DPAPI от старой установки в архив не включены. Создайте новые учётные данные.
4. После настройки запустите Run-Zarya.cmd в C:\Full\Zarya. Введите секреты клиентов zarya-web и zarya-password-verifier в соответствующие запросы. При первом запуске они сохраняются для текущего пользователя Windows. Для локальной почты достаточно Mailpit. Gmail не нужен.
5. Проверьте http://127.0.0.1:8080/realms/zarya/.well-known/openid-configuration и http://localhost:5257/api/auth/session. Зарегистрируйте учебный аккаунт, проверьте письмо в http://127.0.0.1:8025 и завершите подтверждение. Для административных действий настройте роль, подтверждённый адрес и OTP.
6. В чистой установке импортируются исходные JSON и изображения. Аккаунты, редактирование из предыдущей SQL-базы, настройки Keycloak, пароли и данные локального браузера автоматически не переносятся. Для точной миграции живой базы и аккаунтов потребуются отдельные защищённые резервные копии.

## 4. Как повторить тесты

В полной установке при работающем Docker выполните из корневой папки проекта

    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Backend\tests\Run-Practice.ps1
    npm.cmd --prefix Frontend run test:unit
    npm.cmd --prefix Frontend run typecheck
    npm.cmd --prefix Frontend run lint
    npm.cmd --prefix Frontend run build

Ожидаемый итог основной матрицы — PASS 36/36. Для неё нужен образ mcr.microsoft.com/mssql/server:2022-latest. Временный контейнер удаляется после завершения. Результаты сохраняются в Backend\TestResults. Протоколы проверенной версии находятся в docs\practice-testing\2026-12-23. Общий набор клиентских тестов уже включает 15 модульных проверок матрицы.

## Если что-то не запустилось

- Порт занят. Закройте собственную предыдущую копию командой q. В PowerShell проверьте Get-NetTCPConnection -State Listen -LocalPort 5173,5174,5175,5257. Не завершайте чужие процессы.
- Отсутствует пакет @zarya. Проверьте, что архив распакован на NTFS и разрешено создание связей в папке проекта.
- Ошибка подключения SQL. Проверьте docker ps и доступность порта 14333. Не удаляйте существующий том с данными.
- Пустой экран после смены режима. Закройте приватное окно и откройте новое. Не смешивайте localhost и 127.0.0.1 в пределах одной сессии.
- Если запуск Keycloak невозможен, используйте режим 1 для проверки сервера и отдельно режим 2 для интерфейсов. Не выдавайте тестовый вход за настоящий.

## Настройка Keycloak и локальной почты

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


