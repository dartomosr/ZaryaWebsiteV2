// Модуль features.routes.integration.test.mjs — автоматические проверки.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../ZaryaWebSiteBackend/ZaryaWebSiteBackend/", import.meta.url));
let folder;
let server;
let origin;
let serverLog = "";

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "zarya-features-"));
  const news = join(folder, "news.json");
  const updates = join(folder, "updates.json");
  await Promise.all([writeFile(news, "[]"), writeFile(updates, "[]")]);
  server = spawn("dotnet", [
    join(project, "bin", process.env.ZARYA_TEST_CONFIGURATION ?? "Debug", "net10.0", "ZaryaWebSite.WebApi.dll"),
    "--urls", "http://127.0.0.1:0",
  ], {
    cwd: project,
    env: { ...process.env, ASPNETCORE_ENVIRONMENT: "Development", DOTNET_ENVIRONMENT: "Development",
      ConnectionStrings__ZaryaWebsite: "", NewsStorage__Path: news, UpdatesStorage__Path: updates,
      ImageStorage__Path: join(folder, "images") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.setEncoding("utf8");
  server.stderr.setEncoding("utf8");
  server.stderr.on("data", (chunk) => { serverLog += chunk; });
  origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("API startup timeout\n" + serverLog)), 15000);
    server.once("error", (error) => { clearTimeout(timeout); reject(error); });
    server.once("exit", (code) => { clearTimeout(timeout); reject(new Error("API exited " + code + "\n" + serverLog)); });
    server.stdout.on("data", (chunk) => {
      serverLog += chunk;
      const match = serverLog.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
  });
});

after(async () => {
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    const exited = once(server, "exit"); server.kill(); await exited;
  }
  if (folder) await rm(folder, { recursive: true, force: true });
});

// Название: Маршруты SQL зарегистрированы и не предоставляют защищённые операции гостю..
// Что делает: отправляет запросы к тестовому API и проверяет ответы.
// Вход: Запросы и тестовые данные, заданные в теле теста.
// Результат: Маршруты SQL зарегистрированы и не предоставляют защищённые операции гостю.
test("new SQL-backed API routes are registered and protected", async () => {
  const openapi = await (await fetch(origin + "/openapi/v1.json")).json();
  const required = [
    ["/api/auth/csrf", "get"],
    ["/api/auth/session", "get"],
    ["/api/auth/login", "post"],
    ["/api/auth/callback", "get"],
    ["/api/auth/logout", "post"],
    ["/api/me", "get"],
    ["/api/me", "patch"],
    ["/api/me/avatar", "put"],
    ["/api/me/avatar", "delete"],
    ["/api/auth/register", "post"],
    ["/api/auth/email/resend", "post"],
    ["/api/auth/email/verify", "post"],
    ["/api/auth/email/unverified-address", "post"],
    ["/api/admin/users", "get"],
    ["/api/admin/users/{userId}", "get"],
    ["/api/admin/users/{userId}/role", "put"],
    ["/api/admin/users/{userId}/password-recovery", "post"],
    ["/api/admin/users/{userId}/2fa-recovery", "post"],
    ["/api/auth/2fa/challenge", "post"],
    ["/api/auth/2fa/setup", "post"],
    ["/api/auth/2fa/setup/confirm", "post"],
    ["/api/auth/2fa/disable", "post"],
    ["/api/auth/2fa/recovery-codes/rotate", "post"],
    ["/api/auth/2fa/assisted-recovery/complete", "post"],
    ["/api/auth/password-recovery/complete", "post"],
    ["/api/auth/owner/emergency-recovery/request", "post"],
    ["/api/auth/owner/emergency-recovery/complete", "post"],
    ["/api/auth/owner/emergency-key/rotate", "post"],
    ["/api/me/email-change", "post"],
    ["/api/me/email-change", "delete"],
    ["/api/me/email-change/resend", "post"],
    ["/api/me/password", "post"],
    ["/api/me/delete", "post"],
    ["/api/owner/transfer", "post"],
    ["/api/news/{newsId}/comments", "post"],
    ["/api/updates/{updateId}/comments", "post"],
    ["/api/comments/{commentId}", "delete"],
    ["/api/news/{newsId}/reaction", "put"],
    ["/api/cms/news", "post"],
    ["/api/cms/news", "get"],
    ["/api/cms/updates", "post"],
    ["/api/cms/updates", "get"],
    ["/api/cms/updates/{updateId}", "get"],
    ["/api/cms/media", "post"],
    ["/api/cms/media", "get"],
    ["/api/cms/media/{mediaId}", "get"],
    ["/api/cms/media/{mediaId}", "delete"],
    ["/api/cms/media/{mediaId}/content", "get"],
    ["/api/cms/media/{mediaId}/references", "get"],
    ["/api/moderation/comments", "get"],
    ["/api/moderation/comment-bans", "get"],
    ["/api/moderation/users/{userId}/comment-ban", "put"],
    ["/api/moderation/users/{userId}/comment-ban", "delete"],
    ["/api/cms/news/{newsId}", "delete"],
    ["/api/cms/news/{newsId}/draft", "delete"],
    ["/api/cms/news/{newsId}/restore", "post"],
    ["/api/cms/news/{newsId}/unschedule", "post"],
    ["/api/cms/news/{newsId}/unpublish", "post"],
    ["/api/cms/news/{newsId}/comments-settings", "patch"],
    ["/api/cms/news/{newsId}/permanent-delete", "post"],
    ["/api/cms/news/{newsId}/revisions", "get"],
    ["/api/cms/news/{newsId}/revisions/{revisionId}", "get"],
    ["/api/cms/news/{newsId}/revision-diff", "get"],
    ["/api/cms/news/{newsId}/revisions/{revisionId}/restore", "post"],
    ["/api/cms/updates/{updateId}", "delete"],
    ["/api/cms/updates/{updateId}/draft", "delete"],
    ["/api/cms/updates/{updateId}/restore", "post"],
    ["/api/cms/updates/{updateId}/unschedule", "post"],
    ["/api/cms/updates/{updateId}/unpublish", "post"],
    ["/api/cms/updates/{updateId}/comments-settings", "patch"],
    ["/api/cms/updates/{updateId}/permanent-delete", "post"],
    ["/api/cms/updates/{updateId}/revisions", "get"],
    ["/api/cms/updates/{updateId}/revisions/{revisionId}", "get"],
    ["/api/cms/updates/{updateId}/revision-diff", "get"],
    ["/api/cms/updates/{updateId}/revisions/{revisionId}/restore", "post"],
    ["/api/faq", "get"],
    ["/api/cms/faq", "get"],
    ["/api/cms/faq/items", "post"],
    ["/api/cms/faq/items/{faqId}", "get"],
    ["/api/cms/faq/items/{faqId}/draft", "put"],
    ["/api/cms/faq/items/{faqId}/stage-delete", "post"],
    ["/api/cms/faq/items/{faqId}/publish", "post"],
    ["/api/cms/faq/order/draft", "put"],
    ["/api/cms/faq/order/publish", "post"],
    ["/api/presskit", "get"],
    ["/api/presskit/archive/{snapshotId}", "get"],
    ["/api/cms/presskit", "get"],
    ["/api/cms/presskit/draft", "put"],
    ["/api/cms/presskit/publish", "post"],
    ["/api/cms/presskit/archive/preview-manifest", "get"],
    ["/api/game/summary", "get"],
    ["/api/cms/game-summary", "get"],
    ["/api/cms/game-summary/draft", "put"],
    ["/api/cms/game-summary/publish", "post"],
    ["/api/cms/publication-batches/validate", "post"],
    ["/api/cms/publication-batches/publish", "post"],
    ["/api/world-machine/texts", "get"],
    ["/api/cms/world-machine/texts", "get"],
    ["/api/cms/world-machine/texts/{textKey}", "get"],
    ["/api/cms/world-machine/texts/{textKey}/draft", "put"],
    ["/api/cms/world-machine/texts/{textKey}/draft", "delete"],
    ["/api/cms/world-machine/texts/{textKey}/publish", "post"],
    ["/api/cms/world-machine/preview", "get"],
  ];
  for (const [path, method] of required) assert.ok(openapi.paths[path]?.[method], `${method.toUpperCase()} ${path}`);
  const response = await fetch(origin + "/api/moderation/comments");
  assert.equal(response.status, 401);
});

// Название: Социальные операции без SQL-хранилища не завершаются ложным успехом..
// Что делает: отправляет запросы к тестовому API и проверяет ответы.
// Вход: Запросы и тестовые данные, заданные в теле теста.
// Результат: Социальные операции без SQL-хранилища не завершаются ложным успехом.
test("SQL-backed social operations fail closed in file-only mode", async () => {
  const response = await fetch(origin + "/api/reactions/types");
  const body = await response.text();
  assert.equal(response.status, 503, body + "\n" + serverLog);
  assert.deepEqual(JSON.parse(body), { code: "sql_storage_required" });
});

// Название: Чтение данных Мировой Машины без SQL сообщает о недоступности, а операции CMS требуют активного редактора..
// Что делает: отправляет запросы к тестовому API и проверяет ответы.
// Вход: Запросы и тестовые данные, заданные в теле теста.
// Результат: Чтение данных Мировой Машины без SQL сообщает о недоступности, а операции CMS требуют активного редактора.
test("World Machine public reads fail closed and CMS routes require an active editor", async () => {
  const publicResponse = await fetch(origin + "/api/world-machine/texts");
  assert.equal(publicResponse.status, 503);
  assert.deepEqual(await publicResponse.json(), { code: "sql_storage_required" });

  for (const [path, method] of [
    ["/api/cms/world-machine/texts", "GET"],
    ["/api/cms/world-machine/texts/gameOverview", "GET"],
    ["/api/cms/world-machine/texts/gameOverview/draft", "PUT"],
    ["/api/cms/world-machine/texts/gameOverview/draft", "DELETE"],
    ["/api/cms/world-machine/texts/gameOverview/publish", "POST"],
    ["/api/cms/world-machine/preview", "GET"],
  ]) {
    const response = await fetch(origin + path, {
      method,
      headers: method === "GET" ? {} : { "Content-Type": "application/json" },
      body: method === "GET" || method === "DELETE" ? undefined : JSON.stringify({}),
    });
    assert.equal(response.status, 401, `${method} ${path}`);
  }
});
