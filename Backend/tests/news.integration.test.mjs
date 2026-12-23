// Модуль news.integration.test.mjs — автоматические проверки.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(
  new URL("../ZaryaWebSiteBackend/ZaryaWebSiteBackend/", import.meta.url),
);
const publishedAt = "2025-01-01T12:00:00Z";
const common = {
  Title: "Заголовок",
  Summary: "Анонс",
  PublishedAt: publishedAt,
};
const records = [
  { ...common, Id: 42, PublishedAt: "2024-12-31" },
  {
    ...common,
    Id: "b",
    BodyMarkdown: " ",
    CoverImageId: "absent",
    CoverAlt: "Без файла",
  },
  {
    ...common,
    Id: "a",
    BodyMarkdown: "# Текст",
    EditedAt: "2025-01-02T12:00:00Z",
    CommentsEnabled: true,
    CoverImageId: "cover-a",
    CoverAlt: "Описание",
    CoverCaption: "Подпись",
  },
  { ...common, Id: "future", PublishedAt: "2099-01-01T00:00:00Z" },
  { ...common, Id: "draft", IsPublished: false },
  { ...common, Id: "undated", PublishedAt: null },
];
const archiveIds = Array.from(
  { length: 11 },
  (_, index) => "archive-" + String(index + 1).padStart(2, "0"),
);
records.push(
  ...archiveIds.map((Id) => ({ ...common, Id, PublishedAt: "2024-01-01" })),
);
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/r1kAAAAASUVORK5CYII=",
  "base64",
);

let folder;
let server;
let origin;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "zarya-news-"));
  const images = join(folder, "images");
  const news = join(folder, "news.json");
  const updates = join(folder, "updates.json");
  await mkdir(images);
  await Promise.all([
    writeFile(news, JSON.stringify(records)),
    writeFile(updates, "[]"),
    writeFile(join(images, "cover-a.png"), png),
    writeFile(join(images, "42.png"), png),
  ]);

  server = spawn(
    "dotnet",
    [
      join(
        project,
        "bin",
        process.env.ZARYA_TEST_CONFIGURATION ?? "Debug",
        "net10.0",
        "ZaryaWebSite.WebApi.dll",
      ),
      "--urls",
      "http://127.0.0.1:0",
    ],
    {
      cwd: project,
      env: {
        ...process.env,
        ASPNETCORE_ENVIRONMENT: "Development",
        DOTNET_ENVIRONMENT: "Development",
        ConnectionStrings__ZaryaWebsite: "",
        NewsStorage__Path: news,
        UpdatesStorage__Path: updates,
        ImageStorage__Path: images,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let log = "";
  server.stdout.setEncoding("utf8");
  server.stderr.setEncoding("utf8");
  server.stderr.on("data", (chunk) => {
    log += chunk;
  });
  origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("API startup timeout\n" + log)),
      15000,
    );
    server.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    server.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error("API exited with code " + code + "\n" + log));
    });
    server.stdout.on("data", (chunk) => {
      log += chunk;
      const match = log.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
  });
});

after(async () => {
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  if (folder) {
    await rm(folder, { recursive: true, force: true });
  }
});

// get — читает запись из текущего источника.
// Вход: pathname — Pathname; status — состояние или код ответа.
// Результат: Promise — значение для вызывающего кода.
async function get(pathname, status) {
  const response = await fetch(origin + pathname, {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, status, pathname);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^application\/json\b/i,
  );
  return response.json();
}

describe("IL — GET /api/news", () => {
  test("IL-01 видимость, сортировка, DTO, даты и обложки", async () => {
    assert.deepEqual(await get("/api/news?pageSize=3", 200), [
      {
        id: "a",
        title: common.Title,
        summary: common.Summary,
        coverUrl: "/api/images/cover-a",
        publishedAt,
      },
      {
        id: "b",
        title: common.Title,
        summary: common.Summary,
        coverUrl: null,
        publishedAt,
      },
      {
        id: "42",
        title: common.Title,
        summary: common.Summary,
        coverUrl: "/api/images/42",
        publishedAt: "2024-12-31T00:00:00Z",
      },
    ]);
  });

  test("IL-02 страницы не пересекаются, за концом возвращается пустой массив", async () => {
    const expected = ["a", "b", "42", ...archiveIds];
    for (let page = 1; page <= expected.length + 1; page++) {
      const ids = expected.slice(page - 1, page);
      const result = await get("/api/news?pageSize=1&page=" + page, 200);
      assert.deepEqual(
        result.map(({ id }) => id),
        ids,
      );
    }
  });

  test("IL-03 допустимы верхние границы номера страницы и размера", async () => {
    assert.deepEqual(
      (await get("/api/news?pageSize=50", 200)).map(({ id }) => id),
      ["a", "b", "42", ...archiveIds],
    );
    assert.deepEqual(
      await get("/api/news?page=2147483647&pageSize=50", 200),
      [],
    );
  });

  test("IL-04 ошибочные значения и типы параметров дают 400", async () => {
    for (const query of [
      "page=0",
      "page=-1",
      "page=2147483648",
      "page=abc",
      "page=1.5",
      "pageSize=0",
      "pageSize=51",
      "pageSize=1.5",
    ]) {
      assert.equal(
        (await get("/api/news?" + query, 400)).code,
        "INVALID_REQUEST",
      );
    }
  });

  test("IL-05 по умолчанию возвращается первая страница из 12 карточек", async () => {
    const expected = ["a", "b", "42", ...archiveIds.slice(0, 9)];
    assert.deepEqual(
      (await get("/api/news", 200)).map(({ id }) => id),
      expected,
    );
    assert.deepEqual(
      (await get("/api/news?page=2", 200)).map(({ id }) => id),
      archiveIds.slice(9),
    );
  });
});

describe("ID — GET /api/news/{id}", () => {
  test("ID-01 опубликованная статья возвращает текст, метаданные и рабочую обложку", async () => {
    assert.deepEqual(await get("/api/news/a", 200), {
      id: "a",
      title: common.Title,
      summary: common.Summary,
      bodyMarkdown: "# Текст",
      coverUrl: origin + "/api/images/cover-a",
      publishedAt,
      editedAt: "2025-01-02T12:00:00Z",
      commentsEnabled: true,
      coverAlt: "Описание",
      coverCaption: "Подпись",
    });
    const image = await fetch(origin + "/api/images/cover-a", {
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
  });

  test("ID-02 подстановка анонса и обработка отсутствующей обложки", async () => {
    assert.deepEqual(await get("/api/news/b", 200), {
      id: "b",
      title: common.Title,
      summary: common.Summary,
      bodyMarkdown: common.Summary,
      coverUrl: null,
      publishedAt,
      editedAt: null,
      commentsEnabled: false,
    });
  });

  test("ID-03 прежний числовой идентификатор, дата и обложка по имени файла", async () => {
    const result = await get("/api/news/42", 200);
    assert.equal(result.id, "42");
    assert.equal(result.publishedAt, "2024-12-31T00:00:00Z");
    assert.equal(result.coverUrl, origin + "/api/images/42");
    assert.equal(result.bodyMarkdown, common.Summary);
  });

  test("ID-04 неизвестная, будущая, скрытая и недатированная статьи дают 404", async () => {
    for (const id of ["unknown", "future", "draft", "undated"]) {
      assert.equal((await get("/api/news/" + id, 404)).code, "NOT_FOUND");
    }
  });

  test("ID-05 допустимая длина отсутствующего ID и превышение предела", async () => {
    assert.equal(
      (await get("/api/news/" + "x".repeat(128), 404)).code,
      "NOT_FOUND",
    );
    assert.equal(
      (await get("/api/news/" + "x".repeat(129), 400)).code,
      "INVALID_REQUEST",
    );
  });
});
