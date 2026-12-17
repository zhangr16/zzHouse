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
  console.log("[sync-jcc] 读取本地快照与映射资料…");
  const localData = loadWindowSnapshot("data.js", "JCC_DATA");
  const oldDataJ = loadWindowSnapshot("dataj-data.js", "JCC_DATAJ_DATA");
  const oldLineup = loadWindowSnapshot("lineup-data.js", "JCC_LINEUP_DATA");
  const fitData = loadWindowSnapshot("equip-fit-data.js", "JCC_EQUIP_FIT_DATA");

  const result = await syncCore.syncSnapshots({
    localData,
    oldDataJ,
    oldLineup,
    fitData,
    loadGameData: true,
    onProgress: ({ message }) => {
      if (message) console.log(`[sync-jcc] ${message}`);
    },
  });

  result.warnings.forEach((warning) => console.warn(`[sync-jcc] ${warning}`));
  const { datajData, lineupData } = result;
  console.log(
    `[sync-jcc] ${datajData.updatedAt} · ${datajData.gameVersion} · ${Number(datajData.battleCount).toLocaleString("zh-CN")} 局 · 弈子 ${Object.keys(datajData.heroes).length}/${localData.heroes.length} · 装备 ${Object.keys(datajData.items).length} · 特殊装备 ${datajData.specialEquips.length} · 海克斯 ${datajData.hexes.length} · 阵容 ${lineupData.comps.length}`
  );

  if (DRY_RUN) {
    console.log("[sync-jcc] dry-run 完成，未写入文件");
    return;
  }

  writeWindowSnapshot("dataj-data.js", "JCC_DATAJ_DATA", datajData);
  writeWindowSnapshot("lineup-data.js", "JCC_LINEUP_DATA", lineupData);
  console.log("[sync-jcc] 已更新 dataj-data.js 与 lineup-data.js");
}

main().catch((error) => {
  console.error(`[sync-jcc] 同步失败：${error.stack || error.message}`);
  process.exitCode = 1;
});
