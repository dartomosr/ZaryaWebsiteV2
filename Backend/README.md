# Backend

ASP.NET Core API на **.NET 10**. Публичное чтение новостей, обновлений и изображений подключено к **SQL Server 2022**. Выборки выполняет EF Core 10, байты изображений остаются в файловом хранилище.

## Запуск

Нужны .NET SDK **10.x** и Docker Desktop в режиме Linux-контейнеров. Из корня репозитория в PowerShell:

```powershell
& Backend/Database/LocalDatabase.ps1 -Action Setup
& Backend/Database/LocalDatabase.ps1 -Action Run
```

`Setup` поднимает SQL Server 2022 Developer на `127.0.0.1:14333`, создаёт схему, выполняет импорт и назначает отдельному SQL-логину роль `zarya_runtime`. Контейнер называется `zarya-sql-2022`, постоянный том — `zarya-sql-2022-data`. Локальные пароли защищены Windows DPAPI в `%LOCALAPPDATA%/ZaryaWebsite`. `Run` запускает API с прикладной учётной записью. Для остановки API нажмите `Ctrl+C`. Для остановки SQL используйте `docker stop zarya-sql-2022`.

Для другого SQL Server настройте секрет `ConnectionStrings__ZaryaWebsite` у API и путь `ImageStorage__Path` к каталогу исходных файлов. Используйте `Encrypt=True` и доверенный серверный сертификат. `TrustServerCertificate=True` применяется локальным скриптом для контейнера на loopback. Установку схемы и импорт выполните отдельно до запуска API. [Порядок развёртывания](Database/README.txt)

### Файловый режим

Без заполненной строки `ConnectionStrings__ZaryaWebsite` API использует исходный файловый провайдер. Из корня репозитория:

```powershell
dotnet build Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend.slnx

$env:NewsStorage__Path = (Resolve-Path Storage/news.json).Path
$env:UpdatesStorage__Path = (Resolve-Path Storage/updates.json).Path
$env:ImageStorage__Path = (Resolve-Path Storage/Images).Path

dotnet run --project Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend/ZaryaWebSite.WebApi.csproj --launch-profile http
```

HTTP-профиль использует [localhost:5257](http://localhost:5257). В Development доступна [OpenAPI-схема работающего приложения](http://localhost:5257/openapi/v1.json). Она отражает контроллеры сервера и отличается от полного проекта в `ApiContracts`.

Переменные задаются только для текущего терминала. Абсолютные пути устраняют зависимость от рабочего каталога. По умолчанию JSON читается из `Storage` рядом с выходной сборкой, куда сборка копирует файлы публикаций.

Остановка — `Ctrl+C`. После работы переменные можно убрать:

```powershell
Remove-Item Env:NewsStorage__Path, Env:UpdatesStorage__Path, Env:ImageStorage__Path
```

## Вход через Keycloak

Создайте в Keycloak realm и клиент OpenID Connect с включёнными **Client authentication** и **Standard flow**. Отключите **Direct access grants**, укажите PKCE **S256** и точный **Valid redirect URI** `http://127.0.0.1:5173/api/auth/callback` для локального Vite. Для развёртывания используйте URL сайта с HTTPS и обратный прокси, который сохраняет публичный host и передаёт схему HTTPS в ASP.NET через доверенную конфигурацию. Разрешите вход по email в realm, если он нужен наряду с username. Пользователь вводит логин и пароль на странице Keycloak.

Перед запуском backend настройте параметры в том же терминале PowerShell:

```powershell
$env:Keycloak__Authority = 'http://127.0.0.1:8080/realms/zarya'
$env:Keycloak__ClientId = 'zarya-web'
$secret = Read-Host 'Keycloak client secret' -AsSecureString
$env:Keycloak__ClientSecret = [pscredential]::new('keycloak', $secret).GetNetworkCredential().Password
```

Секрет используется только на backend. При запуске из IDE задайте те же переменные в окружении backend. Локальный HTTP для Keycloak разрешён для loopback в Development. Для локальной проверки создайте пользователя с username, подтверждённым email и паролем в Keycloak, затем запустите backend и web и откройте `/login` на frontend.

Для профиля ID token должен включать `sub`, `preferred_username`, `email` и `email_verified`. Для служебных ролей добавьте в ID token mapper ролей клиента как многозначный claim `zarya_roles` со значениями `moderator`, `admin` и `owner`. Настройте прохождение OTP в браузерном потоке Keycloak и AMR mapper для ID token с reference `otp` на исполнении OTP. Без подтверждённого email и этого подтверждения второго фактора служебная сессия ограничена.

`zarya_session` ссылается на серверную сессию в памяти процесса. Выход отзывает эту сессию сайта, а следующий вход повторно запрашивает пароль в Keycloak. Перезапуск backend очищает сессии. Для нескольких экземпляров backend потребуется совместимое общее хранилище сессий и ключей защиты данных. Регистрация, управление аккаунтами и восстановление доступа остаются отдельными операциями проекта контракта.

## Код и данные

Все серверные проекты находятся в `ZaryaWebSiteBackend`:

| Проект | Назначение |
| --- | --- |
| `ZaryaWebSiteBackend` | Запуск Web API, контроллеры и DTO |
| `ZaryaWebSite.Application` | MediatR-запросы, обработчики и интерфейсы провайдеров |
| `ZaryaWebSite.Domain` | Модели News и Update |
| `ZaryaWebSite.StorageProvider` | EF Core-проекции публичного снимка и файловый провайдер |
| `ZaryaWebSite.ImageProvider` | Выдача файла по ключу из SQL или поиск по имени `<id>.*` в файловом режиме |
| `ZaryaWebSite.DatabaseTool` | Применение SQL-скриптов и импорт исходных публикаций и метаданных |

Контроллеры предоставляют чтение списков и отдельных новостей и обновлений, а также изображений. Списки фильтруют неопубликованные записи и даты в будущем, затем сортируют по дате публикации и ID перед пагинацией. Отсутствующий или скрытый ресурс возвращает 404.

Файлы в [Storage](../Storage) служат источником импорта. Импорт сохраняет публичные ID, даты в UTC, связи с обложками и встроенными изображениями и создаёт начальные редакции опубликованных материалов. В SQL-режиме у карточки новости без собственной обложки есть системная обложка, а в деталях `coverUrl` равен `null`. Публичная выдача изображений разрешена только для готовых файлов, связанных с опубликованными материалами, и системной обложки. Keycloak и серверные сессии обслуживаются существующей логикой. Операции записи CMS и модерации относятся к последующим этапам плана БД.

## Совместимость с frontend

API возвращает `coverUrl` и даты со временем в UTC. Список новостей отдаёт массив, список обновлений — объект с `items`, `page`, `pageSize` и `nextPage`. Для старых новостей без полного текста анонс используется как `bodyMarkdown`.

Обычный Vite-режим и preview проксируют `/api` на этот сервер с сохранением исходного host. Используйте один origin для интерфейса и API.

Для разработки страниц с демонстрационными данными используйте [mock-режим](../Frontend/README.md).
