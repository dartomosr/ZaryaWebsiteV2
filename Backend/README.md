# Backend

ASP.NET Core API на **.NET 10**. Текущие обработчики читают новости и обновления из JSON, изображения — из каталога файлов. EF Core и SQL Server в реализации не используются.

## Запуск

Нужен .NET SDK **10.x**. Из корня репозитория:

```powershell
dotnet build Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend.slnx

$env:NewsStorage__Path = (Resolve-Path Storage/news.json).Path
$env:UpdatesStorage__Path = (Resolve-Path Storage/updates.json).Path
$env:ImageStorage__Path = (Resolve-Path Storage/Images).Path

dotnet run --project Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend/ZaryaWebSite.WebApi.csproj --launch-profile http
```

HTTP-профиль использует [localhost:5257](http://localhost:5257). В Development доступна [OpenAPI-схема работающего приложения](http://localhost:5257/openapi/v1.json). Она отражает контроллеры сервера и отличается от полного проекта в `ApiContracts`.

Переменные задаются только для текущего терминала. Абсолютные пути устраняют зависимость от рабочего каталога: JSON-провайдер разрешает относительные пути от `AppContext.BaseDirectory`, путь изображений нормализуется от content root приложения. Без переопределения JSON по умолчанию ищется в `Storage` рядом с выходной сборкой; корневые файлы туда автоматически не копируются.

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
| `ZaryaWebSite.StorageProvider` | Чтение JSON и выборка страниц |
| `ZaryaWebSite.ImageProvider` | Поиск изображения по имени `<id>.*` |

Контроллеры предоставляют чтение списков и отдельных новостей и обновлений, а также изображений. Списки фильтруют неопубликованные записи и даты в будущем, затем сортируют по дате публикации и ID перед пагинацией. Отсутствующий или скрытый ресурс возвращает 404.

В [Storage](../Storage) находятся `news.json`, `updates.json` и `Images`. JSON поддерживает строковые ID, а старые числовые ID и календарные даты по-прежнему читаются. Календарная дата означает полночь UTC. Для скрытых записей задайте `IsPublished: false`, для обложки — `CoverImageId`. По числовому ID можно по-прежнему найти одноимённый файл. `ImageStorage:Path` должен указывать на каталог публичных файлов. Храните в нём `news-default.png` для карточек новостей без обложки. Запись материалов и рабочие операции CMS/модерации пока не реализованы.

## Совместимость с frontend

API возвращает `coverUrl` и даты со временем в UTC. Список новостей отдаёт массив, список обновлений — объект с `items`, `page`, `pageSize` и `nextPage`. Для старых новостей без полного текста анонс используется как `bodyMarkdown`.

Обычный Vite-режим и preview проксируют `/api` на этот сервер с сохранением исходного host. Используйте один origin для интерфейса и API.

Для разработки страниц с демонстрационными данными используйте [mock-режим](../Frontend/README.md).
