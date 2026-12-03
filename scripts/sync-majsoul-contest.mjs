#!/usr/bin/env node
import { readFile } from "node:fs/promises";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const cur = argv[i];
    if (cur.startsWith("--")) {
      const key = cur.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : "true";
      args[key] = val;
      if (val !== "true") i += 1;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const endpoint = args.endpoint ?? "http://localhost:3000/api/events/majsoul/sync";
  const secret = args.secret ?? process.env.MAJSOUL_SYNC_SECRET ?? "";
  const filePath = args.file;
  const sourceUrl = args.url;

  if (!secret) {
    console.error("缺少同步密钥：请传入 --secret <token> 或设置环境变量 MAJSOUL_SYNC_SECRET");
    process.exit(1);
  }
  if (!filePath && !sourceUrl) {
    console.error("用法示例: node scripts/sync-majsoul-contest.mjs --file ./contest.csv --endpoint http://localhost:3000/api/events/majsoul/sync --secret <token>");
    process.exit(1);
  }

  const payload = filePath
    ? await readFile(filePath, "utf8")
    : await fetch(sourceUrl).then((res) => {
        if (!res.ok) throw new Error(`拉取远程文件失败: HTTP ${res.status}`);
        return res.text();
      });

  const targetUrl = new URL(endpoint);
  if (args.mode) targetUrl.searchParams.set("mode", args.mode);
  targetUrl.searchParams.set("source", args.source ?? (filePath ? "CLI 文件自动同步" : "CLI 远程中转同步"));

  const res = await fetch(targetUrl, {
    method: "POST",
    headers: {
      "Content-Type": payload.trim().startsWith("{") || payload.trim().startsWith("[")
        ? "application/json; charset=utf-8"
        : "text/csv; charset=utf-8",
      Authorization: `Bearer ${secret}`,
    },
    body: payload,
  });

  const result = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("同步失败:", res.status, result);
    process.exit(1);
  }
  console.log("同步完成:", result);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
