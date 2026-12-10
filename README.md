# ZaryaWebsite

Сайт игры **«ЗАРЯ: Марш Революции»** и код для её публичного API, CMS и модерации.

## Быстрый запуск с тестовыми данными

Чтобы посмотреть сайт без сервера и базы данных, установите Node.js **24.x** и npm **11 или новее**. Из корня репозитория в PowerShell:

```powershell
cd Frontend
npm.cmd ci
npm.cmd run dev:web:mock
```

Откройте [сайт](http://127.0.0.1:5173/). В этом режиме можно прочитать новости и обновления, посмотреть материалы и войти под тестовым пользователем. Данные демонстрационные.

## Запуск с данными проекта

Кроме Node.js и npm нужен **.NET SDK 10.x**. Здесь сайт обращается к локальному backend, который читает публикации и изображения из `Storage`, без MSW и базы данных.

В первом терминале PowerShell из корня репозитория запустите API:

```powershell
$env:NewsStorage__Path = (Resolve-Path Storage/news.json).Path
$env:UpdatesStorage__Path = (Resolve-Path Storage/updates.json).Path
$env:ImageStorage__Path = (Resolve-Path Storage/Images).Path
dotnet run --project Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend/ZaryaWebSite.WebApi.csproj --launch-profile http
```

Во втором терминале из корня репозитория запустите сайт:

```powershell
cd Frontend
npm.cmd ci
npm.cmd run dev:web
```

Если зависимости уже установлены, повторять `npm.cmd ci` не нужно. Если mock-режим ещё работает, остановите его: оба режима используют порт 5173.

Откройте [новости](http://127.0.0.1:5173/news) или [обновления](http://127.0.0.1:5173/updates). Vite передаёт запросы `/api` на `http://localhost:5257`. Для чтения публикаций Keycloak не нужен. Если хотите проверить вход и профиль, [настройте Keycloak](Backend/README.md#вход-через-keycloak) перед запуском API.

## Из чего состоит проект

| Часть | Что в ней | С чего начать |
| --- | --- | --- |
| Frontend | Публичный сайт с главной, новостями, обновлениями, материалами и профилем. CMS и модерация пока представлены отдельными оболочками без рабочих экранов. | [Режимы запуска и проверки](Frontend/README.md) |
| Backend | ASP.NET Core выдаёт публикации и изображения из JSON и файлов; вход и профиль используют настроенный Keycloak. SQL-скрипты не подключены к текущему API. | [Запуск сервера и настройка входа](Backend/README.md) |
| Storage | Данные для файлового backend: [новости](Storage/news.json), [обновления](Storage/updates.json) и каталог изображений. Это не фикстуры MSW. | [Подключение данных](Backend/README.md#запуск) |
| ApiContracts | Проект OpenAPI для публичного сайта и служебных интерфейсов. Операция в спецификации не обязательно реализована на сервере. | [Навигация по контракту](ApiContracts/README.md) |

Если вы уже запустили frontend и ищете, где менять экран или запрос, начните с [карты клиентского кода](Frontend/docs/ARCHITECTURE.md).

Условия использования: [лицензия проекта](LICENSE.md).
