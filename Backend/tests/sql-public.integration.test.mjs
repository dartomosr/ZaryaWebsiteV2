// Модуль sql-public.integration.test.mjs — автоматические проверки.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readdir } from "node:fs/promises";
import { basename, extname } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const sqlConnection = process.env.ConnectionStrings__ZaryaWebsite;
const project = new URL(
  "../ZaryaWebSiteBackend/ZaryaWebSiteBackend/",
  import.meta.url,
);
const assembly = fileURLToPath(
  new URL(
    `bin/${process.env.ZARYA_TEST_CONFIGURATION ?? "Debug"}/net10.0/ZaryaWebSite.WebApi.dll`,
    project,
  ),
);
const storage = new URL("../../Storage/", import.meta.url);
const children = [];
let legacy;
let sql;

// start — подготавливает окружение и запускает обработку.
// Вход: connection — подключение к SQL Server.
// Результат: Promise — значение для вызывающего кода.
async function start(connection) {
  const child = spawn("dotnet", [assembly, "--urls", "http://127.0.0.1:0"], {
    cwd: fileURLToPath(project),
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: "Development",
      DOTNET_ENVIRONMENT: "Development",
      ConnectionStrings__ZaryaWebsite: connection,
      NewsStorage__Path: fileURLToPath(new URL("news.json", storage)),
      UpdatesStorage__Path: fileURLToPath(new URL("updates.json", storage)),
      ImageStorage__Path: fileURLToPath(new URL("Images/", storage)),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  const messages = [];
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error(messages.join("") || "API startup timeout")),
      15000,
    );
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`API exited with ${code}: ${messages.join("")}`));
    });
    child.stderr.on("data", (chunk) => messages.push(String(chunk)));
    child.stdout.on("data", (chunk) => {
      messages.push(String(chunk));
      const match = messages
        .join("")
        .match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
  });
}

// request — запрашивает ресурс по указанному пути.
// Вход: origin — Origin; path — путь к ресурсу.
// Результат: значение для вызывающего кода.
function request(origin, path) {
  return fetch(origin + path, { signal: AbortSignal.timeout(15000) });
}

// json — проверяет HTTP-ответ и разбирает JSON.
// Вход: origin — Origin; path — путь к ресурсу; status — состояние или код ответа.
// Результат: Promise — значение для вызывающего кода.
async function json(origin, path, status = 200) {
  const response = await request(origin, path);
  assert.equal(response.status, status, path);
  assert.match(response.headers.get("content-type"), /^application\/json\b/);
  return response.json();
}

// normalizedCard — приводит ссылку на обложку к сопоставимому пути.
// Вход: card — карточку; useFallback — Use Fallback.
// Результат: значение для вызывающего кода.
function normalizedCard(card, useFallback = false) {
  const coverUrl = card.coverUrl
    ? new URL(card.coverUrl, "http://127.0.0.1").pathname
    : useFallback
      ? "/api/images/news-default"
      : null;
  return { ...card, coverUrl };
}

describe(
  "public HTTP API on SQL Server 2022",
  {
    skip:
      !sqlConnection &&
      "Set ConnectionStrings__ZaryaWebsite to an imported database",
  },
  () => {
    before(async () => {
      [legacy, sql] = await Promise.all([start(""), start(sqlConnection)]);
    });

    after(async () => {
      await Promise.all(
        children.map(async (child) => {
          if (
            child.pid &&
            child.exitCode === null &&
            child.signalCode === null
          ) {
            const exited = once(child, "exit");
            child.kill();
            await exited;
          }
        }),
      );
    });

    // Название: Выдача списка и пагинация SQL API сопоставляются с файловым API, включая стандартную обложку..
    // Что делает: сравнивает или проверяет HTTP-ответы SQL API.
    // Вход: Одинаковые страницы ленты, прочитанные через JSON и SQL API.
    // Результат: Выдача списка и пагинация SQL API сопоставляются с файловым API, включая стандартную обложку.
    test("SQ-01 news list matches JSON order and pagination with the configured fallback cover", async () => {
      for (const query of [
        "",
        "?page=2&pageSize=12",
        "?page=3&pageSize=12",
        "?page=4&pageSize=12",
        "?page=2147483647&pageSize=50",
        "?pageSize=50",
      ]) {
        const path = "/api/news" + query;
        const expected = (await json(legacy, path)).map((item) =>
          normalizedCard(item, true),
        );
        assert.deepEqual(
          (await json(sql, path)).map((item) => normalizedCard(item)),
          expected,
        );
      }
    });

    // Название: Для каждой новости сравниваются публичный идентификатор, содержимое, метаданные и обложка..
    // Что делает: сравнивает или проверяет HTTP-ответы SQL API.
    // Вход: Идентификаторы всех доступных новостей и ответы двух API.
    // Результат: Для каждой новости сравниваются публичный идентификатор, содержимое, метаданные и обложка.
    test("SQ-02 all news details retain public ID, content, metadata and original cover semantics", async () => {
      const news = await json(legacy, "/api/news?pageSize=50");
      assert.equal(news.length, 44);
      for (const { id } of news) {
        const path = "/api/news/" + encodeURIComponent(id);
        const expected = normalizedCard(await json(legacy, path));
        assert.deepEqual(normalizedCard(await json(sql, path)), expected);
      }
    });

    // Название: Выдача обновлений из SQL и JSON совпадает по страницам, датам, разделам и метаданным..
    // Что делает: сравнивает или проверяет HTTP-ответы SQL API.
    // Вход: Страницы и отдельные обновления, полученные через JSON и SQL API.
    // Результат: Выдача обновлений из SQL и JSON совпадает по страницам, датам, разделам и метаданным.
    test("SQ-03 updates retain pagination, release dates, sections and metadata", async () => {
      for (const query of [
        "",
        "?page=2&pageSize=1",
        "?page=3&pageSize=1",
        "?page=4&pageSize=1",
        "?page=2147483647&pageSize=50",
      ]) {
        const path = "/api/updates" + query;
        const expected = await json(legacy, path);
        const actual = await json(sql, path);
        assert.deepEqual(
          {
            ...actual,
            items: actual.items.map((item) => normalizedCard(item)),
          },
          {
            ...expected,
            items: expected.items.map((item) => normalizedCard(item)),
          },
        );
      }
      const updates = (await json(legacy, "/api/updates")).items;
      assert.equal(updates.length, 3);
      for (const { id } of updates) {
        const path = "/api/updates/" + encodeURIComponent(id);
        assert.deepEqual(
          normalizedCard(await json(sql, path)),
          normalizedCard(await json(legacy, path)),
        );
      }
    });

    // Название: У 42 опубликованных изображений совпадают MIME-тип и байты. Два несвязанных файла SQL API скрывает с кодом 404..
    // Что делает: сравнивает или проверяет HTTP-ответы SQL API.
    // Вход: 44 файла Storage, включая 42 публичных и два не связанных с публикациями.
    // Результат: У 42 опубликованных изображений совпадают MIME-тип и байты. Два несвязанных файла SQL API скрывает с кодом 404.
    test("SQ-04 42 published images match and two unlinked assets stay private", async () => {
      const images = await readdir(new URL("Images/", storage));
      assert.equal(images.length, 44);
      const unlinked = new Set(["4dd04034934c4bc0a5d36233b85baf65", "f904d045a20a4632ae9e66be0368f832"]);
      let published = 0;
      for (const file of images) {
        const id = basename(file, extname(file));
        const path = "/api/images/" + encodeURIComponent(id);
        const actual = await request(sql, path);
        const expected = await request(legacy, path);
        if (unlinked.delete(id)) {
          assert.equal(actual.status, 404, id);
          continue;
        }
        published++;
        assert.equal(actual.status, 200, id);
        assert.equal(expected.status, 200, id);
        assert.equal(
          actual.headers.get("content-type"),
          expected.headers.get("content-type"),
        );
        assert.deepEqual(
          Buffer.from(await actual.arrayBuffer()),
          Buffer.from(await expected.arrayBuffer()),
        );
      }
      assert.equal(published, 42);
      assert.equal(unlinked.size, 0);
    });

    // Название: Некорректные параметры и отсутствующие ресурсы возвращают ожидаемые ошибки HTTP в обоих режимах..
    // Что делает: сравнивает или проверяет HTTP-ответы SQL API.
    // Вход: Ошибочные параметры страниц и несуществующие идентификаторы ресурсов.
    // Результат: Некорректные параметры и отсутствующие ресурсы возвращают ожидаемые ошибки HTTP в обоих режимах.
    test("SQ-05 invalid parameters and missing resources retain the error contract", async () => {
      // Справочник реакций должен загружаться из SQL в порядке сортировки и содержать данные значков.
      const catalog = await json(sql, "/api/reactions/types");
      assert.deepEqual(catalog.items.map((item) => item.id), ["like", "dislike"]);
      assert.ok(catalog.items.every((item) => item.label && item.iconKey));
      for (const path of ["/api/news?page=0", "/api/updates?pageSize=51"]) {
        assert.deepEqual(
          await json(sql, path, 400),
          await json(legacy, path, 400),
        );
      }
      for (const path of [
        "/api/news/missing",
        "/api/updates/missing",
        "/api/images/missing",
      ]) {
        assert.deepEqual(
          await json(sql, path, 404),
          await json(legacy, path, 404),
        );
      }
      const [{ id }] = await json(sql, "/api/news?pageSize=1");
      await json(sql, "/api/news/" + encodeURIComponent(id + " "), 404);
      for (const collection of ["news", "updates", "images"]) {
        await json(sql, "/api/" + collection + "/" + "x".repeat(129), 400);
      }
      await json(sql, "/api/updates/MOCK-UPDATE-1", 404);
    });

    // Название: Публичный набор текстов содержит gameOverview и ETag. Повторный запрос с этим ETag возвращает 304..
    // Что делает: сравнивает или проверяет HTTP-ответы SQL API.
    // Вход: GET текста Мировой Машины и повторный GET с If-None-Match.
    // Результат: Публичный набор текстов содержит gameOverview и ETag. Повторный запрос с этим ETag возвращает 304.
    test("SQ-06 World Machine text bundle returns its public generation and supports conditional GET", async () => {
      const response = await request(sql, "/api/world-machine/texts");
      assert.equal(response.status, 200);
      const etag = response.headers.get("etag");
      assert.match(etag ?? "", /^\"[^\"\r\n]+\"$/);
      assert.equal(response.headers.get("cache-control"), "public, no-cache, must-revalidate");
      const bundle = await response.json();
      assert.equal(typeof bundle.contentGeneration, "string");
      assert.ok(bundle.items.some(item => item.key === "gameOverview" && item.title && item.bodyMarkdown));

      const cached = await fetch(sql + "/api/world-machine/texts", {
        headers: { "If-None-Match": etag },
        signal: AbortSignal.timeout(15000),
      });
      assert.equal(cached.status, 304);
      assert.equal(cached.headers.get("etag"), etag);
    });
  },
);
