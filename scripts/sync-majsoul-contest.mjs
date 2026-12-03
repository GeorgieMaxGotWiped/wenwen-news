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

async function fetchContestRecords(contestId, dhsToken, seasonIdArg, apiHost = "https://contest-gate-202411.maj-soul.com") {
  const headers = {
    Authorization: `Majsoul ${dhsToken}`,
    "X-Web-Client-Version": "v0.18.0",
    Accept: "application/json",
  };

  let seasonId = seasonIdArg;
  if (!seasonId) {
    const sUrl = new URL("/api/contest/fetch_contest_season_list", apiHost);
    sUrl.searchParams.set("unique_id", contestId);
    const sRes = await fetch(sUrl, { headers }).then((r) => r.json());
    const list = sRes?.data?.season_list ?? sRes?.season_list ?? [];
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error(`无法获取赛事 ${contestId} 的赛季列表: ${JSON.stringify(sRes)}`);
    }
    const sorted = [...list].sort((a, b) => Number(b.season_id ?? 0) - Number(a.season_id ?? 0));
    seasonId = String(sorted[0].season_id);
  }

  const allRecords = [];
  let cursorToken;
  for (let page = 0; page < 50; page += 1) {
    const rUrl = new URL("/api/contest/fetch_contest_game_records", apiHost);
    rUrl.searchParams.set("unique_id", contestId);
    rUrl.searchParams.set("season_id", seasonId);
    rUrl.searchParams.set("offset", String(page * 100));
    rUrl.searchParams.set("limit", "100");
    if (cursorToken) rUrl.searchParams.set("token", cursorToken);

    const rRes = await fetch(rUrl, { headers }).then((r) => r.json());
    const data = rRes?.data ?? rRes;
    const list = data?.record_list ?? [];
    allRecords.push(...list);
    cursorToken = data?.token;
    const total = Number(data?.total ?? 0);
    if (list.length < 100 || (total > 0 && allRecords.length >= total)) break;
  }

  return JSON.stringify({ record_list: allRecords });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const endpoint = args.endpoint ?? "http://localhost:3000/api/events/majsoul/sync";
  const secret = args.secret ?? process.env.MAJSOUL_SYNC_SECRET ?? "";
  const filePath = args.file;
  const sourceUrl = args.url;
  const contestId = args["contest-id"] ?? "29700478";
  const dhsToken = args["dhs-token"] ?? process.env.MAJSOUL_CONTEST_TOKEN ?? "";

  if (!secret) {
    console.error("缺少同步密钥：请传入 --secret <token> 或设置环境变量 MAJSOUL_SYNC_SECRET");
    process.exit(1);
  }
  if (!filePath && !sourceUrl && !dhsToken) {
    console.error(
      "用法示例:\n" +
        "  1) 直连雀魂赛事后台拉取并推送:\n" +
        "     node scripts/sync-majsoul-contest.mjs --contest-id 29700478 --dhs-token <dhs-token> --secret <后台同步密钥>\n" +
        "  2) 推送本地导出的 CSV/JSON 文件:\n" +
        "     node scripts/sync-majsoul-contest.mjs --file ./contest.csv --secret <后台同步密钥>",
    );
    process.exit(1);
  }

  let payload;
  let defaultSource = "CLI 自动同步";
  if (filePath) {
    payload = await readFile(filePath, "utf8");
    defaultSource = "CLI 文件自动同步";
  } else if (sourceUrl) {
    const res = await fetch(sourceUrl);
    if (!res.ok) throw new Error(`拉取远程文件失败: HTTP ${res.status}`);
    payload = await res.text();
    defaultSource = "CLI 远程中转同步";
  } else {
    payload = await fetchContestRecords(contestId, dhsToken, args["season-id"], args["api-host"]);
    defaultSource = `雀魂后台 #${contestId} CLI 同步`;
  }

  const targetUrl = new URL(endpoint);
  if (args.mode) targetUrl.searchParams.set("mode", args.mode);
  targetUrl.searchParams.set("source", args.source ?? defaultSource);

  const res = await fetch(targetUrl, {
    method: "POST",
    headers: {
      "Content-Type":
        payload.trim().startsWith("{") || payload.trim().startsWith("[")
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
