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

В [Storage](../Storage) находятся `news.json`, `updates.json` и `Images`. JSON поддерживает строковые ID, а старые числовые ID и календарные даты по-прежнему читаются. Календарная дата означает полночь UTC. Для скрытых записей задайте `IsPublished: false`, для обложки — `CoverImageId`. По числовому ID можно по-прежнему найти одноимённый файл. `ImageStorage:Path` должен указывать на каталог публичных файлов. Храните в нём `news-default.png` для карточек новостей без обложки. Запись материалов, аккаунты, сессии, серверные роли и рабочие операции CMS/модерации не реализованы. Отдельных серверных тестовых проектов нет.

## Совместимость с frontend

API возвращает `coverUrl` и даты со временем в UTC. Список новостей отдаёт массив, список обновлений — объект с `items`, `page`, `pageSize` и `nextPage`. Для старых новостей без полного текста анонс используется как `bodyMarkdown`.

Обычный Vite-режим и preview проксируют `/api` на этот сервер. При прямых запросах с другого origin нужно отдельно настроить CORS: политика `Frontend` зарегистрирована, но middleware `UseCors` сейчас не подключён. Cookie-аутентификация и CSRF в серверном коде отсутствуют.

Для разработки страниц с демонстрационными данными используйте [mock-режим](../Frontend/README.md).
