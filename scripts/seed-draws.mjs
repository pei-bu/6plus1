import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { normalizeOfficialResponse } from "../shared/draws.mjs";

const source = resolve("tests/fixtures/cwl-latest-raw.json");
const raw = JSON.parse(readFileSync(source, "utf8"));
const draws = normalizeOfficialResponse(raw);
if (draws.length === 0) throw new Error("没有可写入的开奖数据");
const payload = {
  source: "seed",
  fetchedAt: new Date().toISOString(),
  note: "来自中国福彩网公开开奖接口的快照，仅作网络异常时的兜底展示；联网时会自动更新。",
  draws: draws.slice(0, 40),
};
writeFileSync(resolve("server/data/draws-seed.json"), JSON.stringify(payload, null, 2), "utf8");
console.log(`写入 ${payload.draws.length} 期开奖；最新 ${draws[0].issue}，最早 ${draws.at(-1).issue}`);
