# Backend

ASP.NET Core API на **.NET 10**. Публичное чтение публикаций работает из JSON или SQL Server; операции аккаунтов, CMS, модерации и социальных функций требуют SQL Server. Изображения хранятся в файловом каталоге, а их метаданные — в SQL.

[Скрипты базы данных](Database/README.txt) создают схему, индексы, представления, процедуры, справочники и роли. Для защищённых операций запускайте SQL Server и передавайте `ConnectionStrings__ZaryaWebsite`; пустое значение включает файловый режим чтения.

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

Для операций профиля, комментариев, реакций, CMS, медиа и модерации требуется SQL Server. Локально из корня репозитория поднимите БД и API:

```powershell
& Backend/Database/LocalDatabase.ps1 -Action Setup
& Backend/Database/LocalDatabase.ps1 -Action Run
```

`Setup` применяет SQL-скрипты, импортирует материалы и задаёт прикладную учётную запись. `Run` запускает API с SQL connection string. Настройте Keycloak по инструкции ниже; CMS и модерация требуют назначенных там ролей `admin`/`owner` и `moderator` соответственно.

Переменные задаются только для текущего терминала. Абсолютные пути устраняют зависимость от рабочего каталога: JSON-провайдер разрешает относительные пути от `AppContext.BaseDirectory`, путь изображений нормализуется от content root приложения. Без переопределения JSON по умолчанию ищется в `Storage` рядом с выходной сборкой; корневые файлы туда автоматически не копируются.

Для проверки из второго терминала запросите первую страницу и текущее состояние сессии.

```powershell
Invoke-RestMethod 'http://localhost:5257/api/news?page=1&pageSize=2'
Invoke-RestMethod 'http://localhost:5257/api/updates?page=1&pageSize=2'
Invoke-RestMethod 'http://localhost:5257/api/auth/session'
```

Для непустых файлов проекта ожидаются карточки новостей, страница обновлений и состояние `anonymous` без cookie. При ошибке `503` на запросе ленты проверьте пути JSON и журнал API. Некорректный JSON может привести к `500` для всей ленты и отдельных записей из того же файла.

Для остановки нажмите `Ctrl+C`. После работы переменные можно убрать:

```powershell
Remove-Item Env:NewsStorage__Path, Env:UpdatesStorage__Path, Env:ImageStorage__Path
```

## Вход через Keycloak

Включите подтверждение email и настройте OTP для ролей с повышенными правами. Регистрация backend создаёт обычного пользователя через Keycloak Admin API и отправляет одноразовый токен подтверждения через настроенный SMTP. Сайт не использует пароль для входа: `/api/auth/login` перенаправляет в Keycloak, а успешный OIDC callback создаёт или обновляет локальную SQL-запись.

Создайте в Keycloak realm и клиент OpenID Connect с включёнными **Client authentication** и **Standard flow**. Отключите **Direct access grants**, укажите PKCE **S256** и точный **Valid redirect URI** `http://127.0.0.1:5173/api/auth/callback` для локального Vite. Для развёртывания используйте URL сайта с HTTPS и обратный прокси, который сохраняет публичный host и передаёт схему HTTPS в ASP.NET через доверенную конфигурацию. Разрешите вход по email в realm, если он нужен наряду с username. Пользователь вводит логин и пароль на странице Keycloak.

Перед запуском backend настройте параметры в том же терминале PowerShell:

```powershell
$env:Keycloak__Authority = 'http://127.0.0.1:8080/realms/zarya'
$env:Keycloak__ClientId = 'zarya-web'
$secret = Read-Host 'Keycloak client secret' -AsSecureString
$env:Keycloak__ClientSecret = [pscredential]::new('keycloak', $secret).GetNetworkCredential().Password
```

Для операций регистрации и управления аккаунтами включите у confidential-клиента service accounts и назначьте его service account client роли realm `manage-users`, `view-users` и `query-users`. Секрет клиента остаётся только в окружении backend. Одноразовые письма аккаунта отправляет backend через `Mail__Smtp__Host`, `Mail__Smtp__Port`, `Mail__Smtp__Username`, `Mail__Smtp__Password`, `Mail__Smtp__EnableSsl` и `Mail__From`; ключи realm SMTP не используются для этих писем.

Операции, которым по контракту нужно повторно проверить текущий пароль, используют отдельный confidential client с Direct Access Grants и переменные `Keycloak__PasswordVerifier__ClientId` / `Keycloak__PasswordVerifier__ClientSecret`. Не включайте этот grant у браузерного клиента. Задайте `DataProtection__KeysPath` на постоянный каталог с ограниченным доступом; он хранит ключи шифрования TOTP-секретов и должен сохраняться между перезапусками backend.

Секрет используется только на backend. При запуске из IDE задайте те же переменные в окружении backend. Локальный HTTP для Keycloak разрешён для loopback в Development. Для локальной проверки создайте пользователя с username, подтверждённым email и паролем в Keycloak, затем запустите backend и web и откройте `/login` на frontend.

Для профиля ID token должен включать `sub`, `preferred_username`, `email` и `email_verified`. Для служебных ролей добавьте в ID token mapper ролей клиента как многозначный claim `zarya_roles` со значениями `moderator`, `admin` и `owner`. Настройте прохождение OTP в браузерном потоке Keycloak и AMR mapper для ID token с reference `otp` на исполнении OTP. Без подтверждённого email и этого подтверждения второго фактора служебная сессия ограничена.

Для `preferred_username` разрешены 3–30 латинских букв ASCII, цифр и знаков подчёркивания. [Профиль](ZaryaWebSiteBackend/ZaryaWebSiteBackend/Authentication/SessionSnapshot.cs) строится из claims при входе. `twoFactorEnabled` отражает наличие `amr=otp` в этом входе. Сервер отдельно не запрашивает настройки аккаунта Keycloak. `avatarUrl` равен `null`, поля `createdAt` и `pendingEmail` отсутствуют.

### Как проходит вход

1. Клиент получает токен через `GET /api/auth/csrf`. Для `POST /api/auth/login` и `POST /api/auth/logout` нужны соответствующая cookie и заголовок `X-CSRF-Token`. Если запрос содержит `Origin`, сервер сравнивает его со своей схемой и host.
2. `POST /api/auth/login` без тела возвращает `authorizationUrl`. Если секция Keycloak отсутствует, корректный запрос входа возвращает `503`. Неполная секция может остановить запуск приложения.
3. После входа Keycloak возвращает браузер на `/api/auth/callback`. Маршрут обрабатывает [OIDC middleware](ZaryaWebSiteBackend/ZaryaWebSiteBackend/Authentication/WebsiteAuthentication.cs) при подключённом Keycloak. Затем браузер переходит на `/login`.
4. Клиент повторно получает состояние через `GET /api/auth/session`. Для `GET /api/me` нужно состояние `active`. За новым CSRF-токеном [клиент](../Frontend/apps/web/src/pages/login/api/session.js) обращается перед следующим защищённым POST-запросом.

`zarya_session` ссылается на сессию в памяти процесса. Срок ограничен 30 минутами без продления и может быть короче в зависимости от токена. Выход отзывает сессию сайта, следующий вход повторно запрашивает пароль в Keycloak. Перезапуск backend очищает сессии. Для нескольких экземпляров задайте общее хранилище сессий и общий постоянный каталог ключей Data Protection.

## Код и данные

Все серверные проекты находятся в `ZaryaWebSiteBackend`:

| Проект | Назначение |
| --- | --- |
| `ZaryaWebSiteBackend` | Запуск Web API, контроллеры и DTO |
| `ZaryaWebSite.Application` | MediatR-запросы, обработчики и интерфейсы провайдеров |
| `ZaryaWebSite.Domain` | Модели News и Update |
| `ZaryaWebSite.StorageProvider` | JSON- и SQL-выборка опубликованных материалов |
| `ZaryaWebSite.ImageProvider` | Поиск изображения по имени `<id>.*` |

[Program.cs](ZaryaWebSiteBackend/ZaryaWebSiteBackend/Program.cs) регистрирует реализации интерфейсов Application. Контроллеры публикаций вызывают обработчики через MediatR. [JsonProvider](ZaryaWebSiteBackend/ZaryaWebSite.StorageProvider/JsonProvider.cs) читает весь соответствующий файл на каждый запрос, в том числе при поиске по ID. Контроллер формирует DTO и отдельно проверяет существование каждой обложки через [ImageProvider](ZaryaWebSiteBackend/ZaryaWebSite.ImageProvider/ImageProvider.cs).

### Условия публикации

- В `news.json` и `updates.json` используйте уникальные в пределах файла строковые ID длиной 1–128 символов. Старые целые ID в диапазоне Int32 при чтении переводятся в строки. При дублировании ID запрос деталей выбирает первую видимую запись.
- Запись видна, если `IsPublished` имеет значение `true` (по умолчанию) и `PublishedAt` задана и уже наступила. Календарная дата означает полночь UTC. Запрос скрытой или отсутствующей публикации возвращает `404`.
- `CoverImageId` соответствует имени файла без расширения с учётом регистра. При отсутствии значения сервер пробует числовой ID самой публикации. Поддерживаются JPEG, PNG и WebP. Храните только один файл на ID. Если обложка не найдена, `coverUrl` равен `null`.

В файловом режиме все подходящие файлы в `ImageStorage:Path` доступны по `/api/images/{id}`. В SQL-режиме публичная выдача ограничена изображениями, которые связаны с опубликованными материалами. API записи требует SQL-хранилище.

### Реализованные защищённые операции

- `PATCH /api/me` — изменение отображаемого имени.
- `GET/POST /api/news/{id}/comments`, `GET/POST /api/updates/{id}/comments`, `GET /api/comments/{rootId}/replies`, `PATCH/DELETE /api/comments/{id}` — чтение и управление собственными комментариями.
- `GET /api/reactions/types`, `GET /api/news/{id}/reactions`, `PUT/DELETE /api/news/{id}/reaction` — каталог и реакции новостей.
- `GET /api/moderation/comments`, `POST /api/moderation/comments/{id}/hide` и `/restore` — модерация.
- `POST /api/cms/news`, `PATCH /api/cms/news/{id}/draft`, `POST /api/cms/news/{id}/publish` и аналогичные маршруты `/api/cms/updates` — создание черновиков, сохранение правок и публикация.
- `POST /api/cms/media` — загрузка JPEG, PNG или WebP до 5 МБ с проверкой содержимого файла.

Изменения CMS используют обязательный `If-Match` с текущим `editVersion`. Все изменяющие запросы проверяют CSRF-токен. Редакторские операции доступны только Admin/Owner, модерация — Moderator/Owner.

## Совместимость с frontend

Обе ленты принимают `page` от 1 и `pageSize` от 1 до 50. По умолчанию сервер отдаёт первую страницу из 12 записей. Сортировка перед пагинацией идёт по убыванию даты публикации, при равенстве по возрастанию строкового ID в порядке `Ordinal`. Время публикации и правок передаётся в UTC.

| Запрос GET | Особенности ответа |
| --- | --- |
| `/api/news` | Массив карточек. Ссылка на обложку задаётся путём от корня сайта. |
| `/api/news/{newsId}` | При отсутствии полного текста в `bodyMarkdown` попадает анонс. Ссылка на обложку абсолютная. |
| `/api/updates` | Объект с `items`, `page`, `pageSize`, `nextPage`. На последней странице `nextPage` равен `null`. Ссылки на обложки абсолютные. |
| `/api/updates/{updateId}` | Полный выпуск с непустыми разделами. Если нет ни одного раздела, в `changes` попадает анонс. |

Обычный Vite-режим и preview проксируют `/api` на этот сервер с сохранением исходного host. Используйте один origin для интерфейса и API. Политика CORS `Frontend` зарегистрирована, но в `Program.cs` отсутствует вызов `UseCors`.

При завершении TLS на обратном прокси отдельно проверьте, какую схему, host и IP клиента видит приложение. От них зависят абсолютные ссылки, callback, проверка `Origin` и лимит входа (20 запросов за минуту на IP). Явной обработки forwarded headers в `Program.cs` нет. Настройку доверенных прокси нужно проверить в окружении развёртывания.

## Ограничения окружения

| Когда | Что проверить или изменить | Критерий готовности |
| --- | --- | --- |
| До внешнего запуска | Проверить передачу схемы, host и IP через доверенный прокси, затем пройти вход, callback, выход и истечение сессии. Отделить настройку второго фактора от подтверждения OTP в текущем входе. | Внешние URL корректны, лимиты клиентов независимы, подсказки для аккаунта без настройки и без подтверждения различаются. При нескольких процессах согласованы общие сессии и ключи. |
| Перед SQL-проверкой | Запустить Docker Desktop и выполнить `node --test Backend/tests/database.integration.test.mjs`. | Проверены DDL/права БД, импорты и SQL-представления в disposable SQL Server. |
| Перед внешним запуском | Настроить Keycloak self-registration, email verification, OTP и доверенный HTTPS reverse proxy. | Проверены signup/login/callback/logout, роли и публичные URL на развёрнутом окружении. |
| При росте архива | Измерить чтение JSON и перебор каталога для обложек. Передать отмену до чтения файлов. При необходимости хранить проверенный снимок и индекс изображений. | После замены файлов выдача обновляется, отложенные публикации появляются вовремя, число чтений и задержка измерены до и после. |
| При импорте новых материалов | У новостей перед публикацией должен быть непустой `BodyMarkdown`; существующий импорт может использовать сводку как текст только после редакторского подтверждения. | Публичные DTO до и после импорта совпадают по согласованным материалам. |
| При обслуживании конфигурации | Заменить устаревший запрос weatherforecast в [HTTP-файле](ZaryaWebSiteBackend/ZaryaWebSiteBackend/ZaryaWebSiteBackend.http) и пересмотреть неиспользуемую регистрацию CORS при едином origin. | Пример читает новости, правила размещения согласованы с клиентом. |

Для разработки страниц с демонстрационными данными используйте [mock-режим](../Frontend/README.md).
