// Модуль database.integration.test.mjs — автоматические проверки.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  cp,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const tool = join(
  root,
  `Backend/ZaryaWebSiteBackend/ZaryaWebSite.DatabaseTool/bin/${process.env.ZARYA_TEST_CONFIGURATION ?? "Debug"}/net10.0/ZaryaWebSite.DatabaseTool.dll`,
);
const password = "Zr!9" + randomUUID().replaceAll("-", "");
let container;
let connection;
let fixture;

// docker — выполняет команду во временном окружении SQL Server.
// Вход: ...args — ...args.
// Результат: значение для вызывающего кода.
function docker(...args) {
  return execFileSync("docker", args, {
    encoding: "utf8",
    timeout: 90000,
    env: { ...process.env, MSSQL_SA_PASSWORD: password },
  }).trim();
}

// query — выполняет запрос к тестовой базе и читает результат.
// Вход: sql — текст запроса к базе.
// Результат: значение для вызывающего кода.
function query(sql) {
  return docker(
    "exec",
    container,
    "sh",
    "-c",
    'export SQLCMDPASSWORD=$MSSQL_SA_PASSWORD; exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -I -b -l 3 -W -h -1 -Q "$1"',
    "sqlcmd",
    "SET NOCOUNT ON; USE ZaryaWebsite; " + sql,
  );
}

// runTool — вызывает утилиту БД и сверяет код завершения с ожидаемым.
// Вход: action — выбранное действие; input — входные данные; expectedError — ожидаемая причина отказа.
// Результат: без возвращаемого значения.
function runTool(action, input = root, expectedError) {
  const result = spawnSync("dotnet", [tool, action, input], {
    encoding: "utf8",
    timeout: 90000,
    env: { ...process.env, ZARYA_DATABASE_ADMIN_CONNECTION: connection },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, expectedError ? 1 : 0, result.stderr);
  if (expectedError) assert.match(result.stderr, expectedError);
}

before(async () => {
  // A disposable instance has its own system databases and no host mounts.
  container = docker(
    "run",
    "--rm",
    "-d",
    "-p",
    "127.0.0.1::1433",
    "-e",
    "ACCEPT_EULA=Y",
    "-e",
    "MSSQL_PID=Developer",
    "-e",
    "MSSQL_SA_PASSWORD",
    "mcr.microsoft.com/mssql/server:2022-latest",
  );
  const port = docker("port", container, "1433/tcp").split(":").at(-1);
  connection =
    "Server=tcp:127.0.0.1," +
    port +
    ";Encrypt=True;TrustServerCertificate=True;User ID=sa;Password=" +
    password;
  for (let attempt = 0; attempt < 60; attempt++) {
    const probe = spawnSync(
      "docker",
      [
        "exec",
        container,
        "sh",
        "-c",
        'export SQLCMDPASSWORD=$MSSQL_SA_PASSWORD; exec /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b -l 2 -Q "SELECT 1"',
      ],
      { timeout: 5000 },
    );
    if (probe.status === 0) break;
    if (attempt === 59) throw new Error("SQL Server startup timeout");
    await delay(1000);
  }
  runTool("schema");
  runTool("import");
  // РЎСЂР°РІРЅРёРІР°РµРј HTTP-РѕС‚РІРµС‚С‹ РґРѕ РёР·РјРµРЅРµРЅРёСЏ С‚РµСЃС‚РѕРІС‹С… РґР°РЅРЅС‹С…, РЅРµ Р·Р°С‚СЂР°РіРёРІР°СЏ СЂР°Р±РѕС‡СѓСЋ Р‘Р”.
  if (process.env.ZARYA_SQL_TAP) {
    const runtime = "Zr!9" + randomUUID().replaceAll("-", "");
    query(`CREATE LOGIN zarya_probe WITH PASSWORD = '${runtime}', DEFAULT_DATABASE = ZaryaWebsite;
      CREATE USER zarya_probe FOR LOGIN zarya_probe;
      ALTER ROLE zarya_runtime ADD MEMBER zarya_probe;`);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const probe = spawnSync(process.execPath, [
      "--test", "--test-reporter=tap", "--test-reporter-destination=" + process.env.ZARYA_SQL_TAP,
      join(root, "Backend/tests/sql-public.integration.test.mjs")
    ], {
      timeout: 120000, encoding: "utf8",
      env: { ...env, ConnectionStrings__ZaryaWebsite:
        `Server=tcp:127.0.0.1,${port};Database=ZaryaWebsite;Encrypt=True;TrustServerCertificate=True;User ID=zarya_probe;Password=${runtime}` }
    });
    if (probe.error) throw probe.error;
    assert.equal(probe.status, 0, "Check sql-public.tap: " + probe.stderr);
  }
  fixture = await mkdtemp(join(tmpdir(), "zarya-import-"));
  await mkdir(join(fixture, "Backend/Database"), { recursive: true });
  await copyFile(
    join(root, "Backend/Database/ImportLegacy.sql"),
    join(fixture, "Backend/Database/ImportLegacy.sql"),
  );
  await cp(join(root, "Storage"), join(fixture, "Storage"), {
    recursive: true,
  });
});

after(async () => {
  try {
    if (container) docker("stop", "-t", "5", container);
  } finally {
    if (fixture) await rm(fixture, { recursive: true, force: true });
  }
});

// Название: DB-01 схема и повторный импорт сохраняют записи, версии и связи.
// Что делает: выполняет проверку на изолированном SQL Server.
// Вход: Чистый SQL Server, схема и исходные файлы Storage; повторный импорт.
// Результат: В изолированной базе применяются схема и импорт. Повторная загрузка сохраняет идентификаторы, версии и связи.
test("DB-01 схема и повторный импорт сохраняют записи, версии и связи", async () => {
  const imageCount = (await readdir(join(root, "Storage/Images"))).length;
  const snapshot = `
    IF (SELECT compatibility_level FROM sys.databases WHERE name = DB_NAME()) <> 160
       OR (SELECT snapshot_isolation_state FROM sys.databases WHERE name = DB_NAME()) <> 1
       OR (SELECT COUNT(*) FROM content.v_PublicNews) <> 44
       OR (SELECT COUNT(*) FROM content.v_PublicUpdate) <> 3
       OR (SELECT COUNT(*) FROM media.Asset) <> ${imageCount}
       OR (SELECT COUNT(*) FROM content.Revision) <> 47
       OR (SELECT COUNT(*) FROM ops.LegacyPublicationImport) <> 47
       OR NOT EXISTS (SELECT 1 FROM site.Resource AS resource
                      INNER JOIN site.WorldMachineText AS text ON text.ResourceId = resource.ResourceId AND text.Slot = 'P'
                      WHERE resource.Kind = 'worldMachineText' AND resource.ResourceKey = N'gameOverview'
                        AND text.Title IS NOT NULL AND text.BodyMarkdown IS NOT NULL)
       OR NOT EXISTS (SELECT 1 FROM content.InlineMedia)
       OR EXISTS (SELECT MaterialId, AssetId FROM content.InlineMedia
                  EXCEPT SELECT MaterialId, AssetId FROM content.RevisionMedia WHERE UsageKind = 'inline')
       OR EXISTS (SELECT MaterialId FROM content.Material
                  EXCEPT SELECT MaterialId FROM content.RevisionChange WHERE RevisionNo = 1 AND FieldPath = 'title')
      THROW 51200, 'Unexpected import state', 1;
    SELECT MaterialId, CONVERT(varchar(18), RV, 1) FROM content.Material ORDER BY MaterialId;
    SELECT AssetId, CONVERT(varchar(18), RV, 1) FROM media.Asset ORDER BY AssetId;
    SELECT PublicId FROM content.Revision ORDER BY MaterialId;`;
  const first = query(snapshot);
  runTool("schema");
  runTool("import");
  assert.equal(query(snapshot), first);
  runTool("reimport");
  assert.equal(query(snapshot), first);
});

// Название: DB-02 конфликт источника отменяет даже вставку нового файла.
// Что делает: выполняет проверку на изолированном SQL Server.
// Вход: Изменённый заголовок и добавленный файл rollback.png при повторном импорте.
// Результат: При конфликте импорта возникает ошибка, прежние заголовки остаются неизменными, новый файл не сохраняется частично.
test("DB-02 конфликт источника отменяет даже вставку нового файла", async () => {
  const path = join(fixture, "Storage/news.json");
  const data = JSON.parse(
    (await readFile(path, "utf8")).replace(/^\uFEFF/, ""),
  );
  const before = query(
    "SELECT Title FROM content.v_PublicNews ORDER BY PublicId",
  );
  data[0].Title = "Conflict probe";
  await writeFile(path, JSON.stringify(data));
  await copyFile(
    join(fixture, "Storage/Images/news-default.png"),
    join(fixture, "Storage/Images/rollback.png"),
  );
  runTool("reimport", fixture, /SQL 51104/);
  assert.equal(
    query(`IF EXISTS (SELECT 1 FROM media.Asset WHERE PublicId = 'rollback')
    THROW 51201, 'Partial import', 1;
    SELECT Title FROM content.v_PublicNews ORDER BY PublicId`),
    before,
  );
});

// Название: DB-03 отсутствующая ссылка, дубликат ID и подмена файла отклоняются.
// Что делает: выполняет проверку на изолированном SQL Server.
// Вход: Дубликат ID, ссылка на отсутствующий файл, изменённый файл и неверная сигнатура.
// Результат: Дубликат идентификатора, отсутствующая обложка, изменённый файл и неверная сигнатура изображения отклоняются.
test("DB-03 отсутствующая ссылка, дубликат ID и подмена файла отклоняются", async () => {
  const path = join(fixture, "Storage/news.json");
  const original = await readFile(join(root, "Storage/news.json"), "utf8");
  const data = JSON.parse(original.replace(/^\uFEFF/, ""));
  await writeFile(path, JSON.stringify([...data, data[0]]));
  runTool("reimport", fixture, /Duplicate news ID/);
  data[0].CoverImageId = "missing-cover";
  await writeFile(path, JSON.stringify(data));
  runTool("reimport", fixture, /missing cover missing-cover/);
  await writeFile(path, original);
  const image = join(fixture, "Storage/Images/1.jpg");
  const bytes = await readFile(image);
  bytes[bytes.length - 4] ^= 1;
  await writeFile(image, bytes);
  runTool("reimport", fixture, /SQL 51102/);
  await writeFile(image, "invalid");
  runTool("reimport", fixture, /mismatched image format/);
});

// Название: DB-04 видимость новости и обложки зависит от даты, статуса и готовности файла.
// Что делает: выполняет проверку на изолированном SQL Server.
// Вход: Пробная новость с будущей и прошедшей датой, изменениями статуса и состояния файла.
// Результат: Будущая или снятая публикация и неподготовленный файл скрыты. Опубликованные данные и готовая обложка доступны.
test("DB-04 видимость новости и обложки зависит от даты, статуса и готовности файла", () => {
  query(`
    SET XACT_ABORT ON;
    BEGIN TRANSACTION;
    INSERT media.Asset (PublicId, OriginalFileName, StorageKey, MimeType, SizeBytes, Sha256, State)
      VALUES ('private', 'private.png', 'private.png', 'image/png', 1, CONVERT(binary(32), 0), 'ready');
    DECLARE @asset bigint = SCOPE_IDENTITY();
    INSERT content.Material (Kind, PublicId, Status, FirstPublishedAtUtc)
      VALUES ('news', 'probe', 'published', DATEADD(day, 1, SYSUTCDATETIME()));
    DECLARE @id bigint = SCOPE_IDENTITY();
    INSERT content.News VALUES (@id);
    INSERT content.MaterialContent (MaterialId, Slot, Title, Summary, CoverMediaId)
      VALUES (@id, 'P', 'Public', 'Summary', @asset), (@id, 'D', 'Draft', 'Draft', NULL);
    INSERT content.NewsContent (MaterialId, Slot, BodyMarkdown) VALUES (@id, 'P', 'Body'), (@id, 'D', 'Draft');
    IF EXISTS (SELECT 1 FROM content.v_PublicNews WHERE PublicId = 'probe')
       OR EXISTS (SELECT 1 FROM media.v_PublicImage WHERE PublicId = 'private')
      THROW 51202, 'Future content visible', 1;
    -- datetime2(3) can round the current instant up. Use an unambiguous past date.
    UPDATE content.Material SET FirstPublishedAtUtc = DATEADD(day, -1, SYSUTCDATETIME()) WHERE MaterialId = @id;
    IF (SELECT COUNT(*) FROM content.v_PublicNews WHERE PublicId = 'probe') <> 1
       OR NOT EXISTS (SELECT 1 FROM content.v_PublicNews WHERE PublicId = 'probe' AND Title = 'Public' AND BodyMarkdown = 'Body')
       OR NOT EXISTS (SELECT 1 FROM media.v_PublicImage WHERE PublicId = 'private')
      THROW 51203, 'Incorrect public snapshot', 1;
    UPDATE media.Asset SET State = 'staged' WHERE AssetId = @asset;
    IF EXISTS (SELECT 1 FROM media.v_PublicImage WHERE PublicId = 'private')
      THROW 51204, 'Staged asset visible', 1;
    UPDATE media.Asset SET State = 'ready' WHERE AssetId = @asset;
    UPDATE content.Material SET Status = 'unpublished' WHERE MaterialId = @id;
    IF EXISTS (SELECT 1 FROM content.v_PublicNews WHERE PublicId = 'probe')
       OR EXISTS (SELECT 1 FROM media.v_PublicImage WHERE PublicId = 'private')
      THROW 51205, 'Withdrawn content visible', 1;
    INSERT [account].IdentityProvider (Issuer) VALUES ('https://avatar-test.invalid');
    DECLARE @provider bigint = SCOPE_IDENTITY();
    INSERT [account].UserAccount (PublicId, ProviderId, Subject) VALUES ('avatar-test', @provider, 'avatar-test');
    DECLARE @user bigint = SCOPE_IDENTITY();
    INSERT [account].UserProfile (UserId, AvatarMediaId) VALUES (@user, @asset);
    IF NOT EXISTS (SELECT 1 FROM media.v_PublicImage WHERE PublicId = 'private')
      THROW 51208, 'Active profile avatar is not visible', 1;
    UPDATE media.Asset SET State = 'staged' WHERE AssetId = @asset;
    IF EXISTS (SELECT 1 FROM media.v_PublicImage WHERE PublicId = 'private')
      THROW 51209, 'Unready avatar is visible', 1;
    UPDATE media.Asset SET State = 'ready' WHERE AssetId = @asset;
    UPDATE [account].UserAccount SET Status = 'deleted', DeletedAtUtc = SYSUTCDATETIME() WHERE UserId = @user;
    IF EXISTS (SELECT 1 FROM media.v_PublicImage WHERE PublicId = 'private')
      THROW 51210, 'Deleted profile avatar is visible', 1;
    ROLLBACK TRANSACTION;`);
});

// Название: DB-05 роли приложения и отчётности разделяют права.
// Что делает: выполняет проверку на изолированном SQL Server.
// Вход: Тестовые пользователи с ролями zarya_runtime и zarya_report_reader.
// Результат: Роль приложения может выполнять предусмотренные изменения, роль отчётности не получает лишнего доступа к таблицам.
test("DB-05 роли приложения и отчётности разделяют права", () => {
  query(`
    BEGIN TRANSACTION;
    CREATE USER test_runtime WITHOUT LOGIN;
    CREATE USER test_reader WITHOUT LOGIN;
    ALTER ROLE zarya_runtime ADD MEMBER test_runtime;
    ALTER ROLE zarya_report_reader ADD MEMBER test_reader;
    EXECUTE AS USER = 'test_runtime';
    SELECT COUNT(*) FROM content.v_PublicNews;
    IF COALESCE(HAS_PERMS_BY_NAME('content.Material', 'OBJECT', 'UPDATE'), 0) <> 1
       OR HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CREATE TABLE') <> 0
      THROW 51206, 'Unexpected runtime privileges', 1;
    REVERT;
    EXECUTE AS USER = 'test_reader';
    SELECT COUNT(*) FROM rpt.v_CurrentPublications;
    IF COALESCE(HAS_PERMS_BY_NAME('content.Material', 'OBJECT', 'UPDATE'), 0) <> 0
       OR COALESCE(HAS_PERMS_BY_NAME('content.Material', 'OBJECT', 'SELECT'), 0) <> 0
      THROW 51207, 'Excessive reporting privileges', 1;
    REVERT;
    ROLLBACK TRANSACTION;`);
});
