# API-контракт: навигация и проверка

[openapi.yaml](openapi.yaml) объединяет проект HTTP API публичного сайта, CMS и модерации в формате OpenAPI 3.0.3. Состояние операции в спецификации задаёт `x-stability` (текущие операции помечены `proposed`). Чтобы узнать, что реально отдаёт сервер, сверяйтесь с [backend](../Backend/README.md) и схемой запущенного приложения, а не с наличием операции здесь.

## Куда смотреть

| Нужно | Откройте |
| --- | --- |
| Найти путь, метод или `operationId` | [Генерируемый индекс](guides/API_INDEX.md) |
| Проверить поля, права и ошибки | YAML-источник операции: [foundation](foundation.yaml) для аккаунтов и сессий; модули из [core manifest](core/manifest.yaml) для публикаций, материалов, CMS и модерации; [extended](extended.yaml) для Мировой Машины, пакетов и редакций |
| Найти переиспользуемую схему | [Общие схемы](shared/common.yaml) и [компоненты Core](core/shared.yaml) |
| Разобрать последовательность запросов | [HTTP-сценарии](guides/EXAMPLES.md); [файл для HTTP-клиента](guides/EXAMPLES.http) с исполняемыми примерами для условного origin |
| Подключить новость с фотографиями | [От JSON до статьи](guides/NEWS_RESPONSE.md) |

## Просмотр

Из корня репозитория, с Python **3.12+**:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install PyYAML jsonschema
.\.venv\Scripts\python.exe -B ApiContracts/tools/serve_docs.py
```

Если рабочее окружение уже есть, сначала создавать его не нужно: подставьте путь к его интерпретатору. [Swagger UI](http://127.0.0.1:8088/viewer/) загружает интерфейс с CDN и не выполняет запросы к API. YAML и автоматические проверки работают локально.

## Проверки

Из корня репозитория, в том же окружении:

```powershell
.\.venv\Scripts\python.exe -B ApiContracts/tools/validate_contract.py
.\.venv\Scripts\python.exe -B -m unittest discover -s ApiContracts/tests -p 'test_*.py' -v
.\.venv\Scripts\python.exe -B ApiContracts/tools/check_docs.py
```

Проверяются сборка YAML, ссылки, схемы, совместимость и привязка HTTP-примеров. Это проверки файлов, не доказательство прав доступа, транзакций или работы сервера. Для исторических текстовых снимков допустимы одинаковые окончания строк во всём файле (LF либо CRLF); смешанные окончания и изменения содержимого считаются ошибкой. [Исторический multipart-тест](tests/multipart.test.js) не применяется для приёмки актуального JSON-клиента; его проверяет [frontend](../Frontend/README.md#проверки-и-сборка).

## Изменить контракт

1. Согласуйте изменение с учётом потребителей, прав доступа, ошибок и совместимости. Найдите операцию в индексе и правьте её YAML-источник. Новый модуль Core зарегистрируйте в manifest.
2. Если согласованное изменение затрагивает зафиксированную редакцию, после ревью обновите снимок с конкретным основанием. Из каталога `ApiContracts`:

   ```powershell
   ..\.venv\Scripts\python.exe -B tools/update_baseline.py --reason "Основание согласованного изменения"
   ```

3. Из корня пересоберите производные файлы и повторите проверки:

   ```powershell
   .\.venv\Scripts\python.exe -B ApiContracts/tools/validate_contract.py --write
   ```

Не правьте вручную `core.yaml`, `openapi.yaml` и `guides/API_INDEX.md`. Исторические фикстуры и снимки не удаляйте и не обновляйте ради зелёных тестов.

[EXAMPLES.md](guides/EXAMPLES.md) содержит привязанные к операциям HTTP-блоки. После согласованного изменения примеров обновите производный файл из корня:

```powershell
.\.venv\Scripts\python.exe -B ApiContracts/tools/check_docs.py --write-http
```

## Граница между схемой и поведением

При интеграции проверяйте сессию, состояние аккаунта и доступ к объекту на сервере. Согласуйте cookies, CORS, CSRF, origins и сроки сессий с конфигурацией развёртывания. Соблюдайте `If-Match` там, где он задан; не повторяйте изменяющий POST после потери ответа без предусмотренной идемпотентности. Конкретные требования определяются операциями, а демонстрации интерфейса с MSW описаны в [Frontend README](../Frontend/README.md).
