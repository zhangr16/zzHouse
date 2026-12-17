const fs = require("node:fs/promises");
const path = require("node:path");
const config = require("./config");
const { collectEastmoney } = require("./collector");

const latestFile = process.env.EASTMONEY_LATEST_FILE || path.join(config.dataRoot, "latest.json");

function parseTime(value, fallback = "15:10") {
  const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    if (!fallback) return null;
    return parseTime(fallback, null);
  }
  return {
    hour: Math.max(0, Math.min(23, Number(match[1]))),
    minute: Math.max(0, Math.min(59, Number(match[2])))
  };
}

function parseTimes(value, fallback = "09:45,12:30,15:10") {
  const seen = new Set();
  const times = [];
  for (const item of String(value || "").split(/[,;\s]+/).filter(Boolean)) {
    const parsed = parseTime(item, null);
    if (!parsed) continue;
    const key = `${parsed.hour}:${parsed.minute}`;
    if (seen.has(key)) continue;
    seen.add(key);
    times.push(parsed);
  }
  if (!times.length) return fallback ? parseTimes(fallback, null) : [];
  return times.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
}

function shanghaiParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type, part.value]));
  return {
    weekday: parts.weekday,
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute)
  };
}

function shanghaiDateKey(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function isWeekday(weekday) {
  return ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday);
}

function describeError(error) {
  const cause = error?.cause;
  return [error?.message || String(error), cause?.code, cause?.message].filter(Boolean).join(" / ");
}

async function isSnapshotStale() {
  try {
    const stat = await fs.stat(latestFile);
    return (Date.now() - stat.mtimeMs) / 3600000 > config.maxAgeHours;
  } catch {
    return true;
  }
}

function createCrawlScheduler(options = {}) {
  const logger = options.logger || console;
  const now = options.now || (() => new Date());
  const collect = options.collect || collectEastmoney;
  const configuredTimes = options.times
    ?? options.time
    ?? process.env.EASTMONEY_AUTO_CRAWL_TIMES
    ?? process.env.EASTMONEY_AUTO_CRAWL_TIME
    ?? "09:45,12:30,15:10";
  const times = parseTimes(configuredTimes, "09:45,12:30,15:10");
  const intervalMs = Math.max(10000, Number(options.intervalMs) || 30000);
  const runOnStartup = options.runOnStartup
    ?? process.env.EASTMONEY_AUTO_CRAWL_STARTUP !== "0";

  let timer = null;
  let running = false;
  let stopped = false;
  const lastRunKeys = new Set();

  async function run(reason) {
    if (running) {
      logger.warn?.(`[scheduler] skip ${reason}: previous crawl still running`);
      return false;
    }
    running = true;
    try {
      logger.log?.(`[scheduler] crawl start: ${reason}`);
      const snapshot = await collect({ logger });
      logger.log?.(`[scheduler] crawl done: ${snapshot.meta.postCount} posts, tradeDate ${snapshot.tradeDate}`);
      return true;
    } catch (error) {
      logger.warn?.(`[scheduler] crawl failed: ${describeError(error)}`);
      return false;
    } finally {
      running = false;
    }
  }

  async function tick() {
    if (stopped) return false;
    const current = now();
    const parts = shanghaiParts(current);
    if (!isWeekday(parts.weekday)) return false;
    for (const time of times) {
      if (parts.hour !== time.hour || parts.minute !== time.minute) continue;
      const key = `${shanghaiDateKey(current)}-${String(time.hour).padStart(2, "0")}:${String(time.minute).padStart(2, "0")}`;
      if (lastRunKeys.has(key)) return false;
      lastRunKeys.add(key);
      return run(`scheduled ${key}`);
    }
    return false;
  }

  async function start() {
    if (timer) return;
    stopped = false;
    timer = setInterval(() => {
      tick().catch(error => logger.warn?.(`[scheduler] tick failed: ${describeError(error)}`));
    }, intervalMs);
    if (typeof timer.unref === "function") timer.unref();

    if (runOnStartup) {
      try {
        if (await isSnapshotStale()) await run("startup snapshot missing or stale");
      } catch (error) {
        logger.warn?.(`[scheduler] startup check failed: ${describeError(error)}`);
      }
    }
  }

  function stop() {
    stopped = true;
    if (timer) clearInterval(timer);
    timer = null;
  }

  return {
    start,
    stop,
    tick,
    runNow: () => run("manual"),
    isRunning: () => running,
    times
  };
}

module.exports = {
  createCrawlScheduler,
  isSnapshotStale,
  isWeekday,
  parseTime,
  parseTimes,
  shanghaiDateKey,
  shanghaiParts
};
