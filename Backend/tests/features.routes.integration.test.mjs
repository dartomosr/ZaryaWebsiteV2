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

test("new SQL-backed API routes are registered and protected", async () => {
  const openapi = await (await fetch(origin + "/openapi/v1.json")).json();
  const required = [
    ["/api/me", "patch"],
    ["/api/news/{materialId}/comments", "post"],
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
  ];
  for (const [path, method] of required) assert.ok(openapi.paths[path]?.[method], `${method.toUpperCase()} ${path}`);
  const response = await fetch(origin + "/api/moderation/comments");
  assert.equal(response.status, 401);
});

test("SQL-backed social operations fail closed in file-only mode", async () => {
  const response = await fetch(origin + "/api/reactions/types");
  const body = await response.text();
  assert.equal(response.status, 503, body + "\n" + serverLog);
  assert.deepEqual(JSON.parse(body), { code: "sql_storage_required" });
});
