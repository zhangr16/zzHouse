#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const syncCore = require("../jcc-guide/assets/js/jcc-sync-core.js");

const ROOT = path.resolve(__dirname, "..");
const JS_DIR = path.join(ROOT, "jcc-guide", "assets", "js");
const DRY_RUN = process.argv.includes("--dry-run");

function loadWindowSnapshot(fileName, globalKey) {
  const filePath = path.join(JS_DIR, fileName);
  const source = fs.readFileSync(filePath, "utf8");
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: filePath, timeout: 5000 });
  const value = sandbox.window[globalKey];
  if (!value) throw new Error(`无法读取 ${fileName} 中的 ${globalKey}`);
  return value;
}

function writeWindowSnapshot(fileName, globalKey, value) {
  const filePath = path.join(JS_DIR, fileName);
  const tempPath = `${filePath}.tmp-${process.pid}`;
  const content = `window.${globalKey} = ${JSON.stringify(value, null, 2)};\n`;
  fs.writeFileSync(tempPath, content, "utf8");
  fs.renameSync(tempPath, filePath);
}

async function main() {
  console.log("[sync-jcc] 读取本地静态资料…");
  const localData = loadWindowSnapshot("data.js", "JCC_DATA");
  const result = await syncCore.syncSnapshots({
    localData,
    onProgress: ({ message }) => {
      if (message) console.log(`[sync-jcc] ${message}`);
    },
  });

  result.warnings.forEach((warning) => console.warn(`[sync-jcc] ${warning}`));
  const { maomiData, lineupData } = result;
  const insightCount = lineupData.comps.filter((comp) => Boolean(comp.insightKey)).length;
  const lineupCodeCount = lineupData.comps.filter((comp) => Boolean(comp.gameCode)).length;
  console.log(
    `[sync-jcc] ${maomiData.meta.updatedAt} · ${maomiData.meta.gameVersion} · ${Number(maomiData.meta.matchCount).toLocaleString("zh-CN")} 局 / ${Number(maomiData.meta.recordCount).toLocaleString("zh-CN")} 条记录 · 弈子 ${maomiData.catalog.units.length} · 装备 ${maomiData.catalog.items.length} · 羁绊 ${maomiData.catalog.traits.length} · 强化 ${maomiData.catalog.augments.length} · 阵容 ${lineupData.comps.length}（含洞察 ${insightCount} · 含阵容码 ${lineupCodeCount}）`
  );

  if (DRY_RUN) {
    console.log("[sync-jcc] dry-run 完成，未写入文件");
    return;
  }

  writeWindowSnapshot("maomi-data.js", "JCC_MAOMI_DATA", maomiData);
  writeWindowSnapshot("lineup-data.js", "JCC_LINEUP_DATA", lineupData);
  console.log("[sync-jcc] 已更新 maomi-data.js 与 lineup-data.js");
}

main().catch((error) => {
  console.error(`[sync-jcc] 同步失败：${error.stack || error.message}`);
  process.exitCode = 1;
});
