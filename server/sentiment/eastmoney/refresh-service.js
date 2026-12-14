const { collectEastmoney, isCollectionRunning } = require("./collector");

function describeError(error) {
  const cause = error?.cause;
  return [error?.message || String(error), cause?.code, cause?.message].filter(Boolean).join(" / ");
}

function createRefreshService(options = {}) {
  const collect = options.collect || collectEastmoney;
  const isBusy = options.isCollectionRunning || isCollectionRunning;
  const logger = options.logger || console;
  const now = options.now || (() => new Date());
  let state = {
    running: false,
    startedAt: null,
    finishedAt: null,
    ok: null,
    error: null,
    summary: null
  };

  function status() {
    const startedAt = state.startedAt ? new Date(state.startedAt) : null;
    const finishedAt = state.finishedAt ? new Date(state.finishedAt) : null;
    const end = finishedAt || now();
    return {
      ...state,
      durationMs: startedAt ? Math.max(0, end.getTime() - startedAt.getTime()) : 0
    };
  }

  function start() {
    if (state.running) return { accepted: false, reason: "already_running", status: status() };
    if (isBusy()) return { accepted: false, reason: "crawl_running", status: status() };

    state = {
      running: true,
      startedAt: now().toISOString(),
      finishedAt: null,
      ok: null,
      error: null,
      summary: null
    };

    Promise.resolve()
      .then(() => collect({ logger }))
      .then(snapshot => {
        state = {
          running: false,
          startedAt: state.startedAt,
          finishedAt: now().toISOString(),
          ok: true,
          error: null,
          summary: {
            tradeDate: snapshot.tradeDate,
            sentimentScore: snapshot.summary?.sentimentScore ?? null,
            signal: snapshot.summary?.signal?.label || "",
            posts: snapshot.meta?.postCount ?? 0,
            stocks: snapshot.meta?.stocksCovered ?? 0,
            partial: Boolean(snapshot.meta?.partial),
            published: snapshot.meta?.published !== false,
            quality: snapshot.meta?.quality ?? null,
            sourceBreakdown: snapshot.meta?.sourceBreakdown ?? null,
            requestedStocks: snapshot.meta?.requestedStocks ?? null,
            coveredStocks: snapshot.meta?.coveredStocks ?? snapshot.meta?.stocksCovered ?? null,
            marketOnly: Boolean(snapshot.meta?.marketOnly),
            marketTradeDate: snapshot.meta?.marketTradeDate ?? null,
            sentimentTradeDate: snapshot.meta?.sentimentTradeDate ?? snapshot.tradeDate ?? null
          }
        };
        logger.log?.(`[refresh] completed: ${state.summary.posts} posts, tradeDate ${state.summary.tradeDate}`);
      })
      .catch(error => {
        state = {
          running: false,
          startedAt: state.startedAt,
          finishedAt: now().toISOString(),
          ok: false,
          error: describeError(error),
          summary: null
        };
        if (error?.code !== "COLLECTION_IN_PROGRESS") {
          logger.warn?.(`[refresh] failed: ${state.error}`);
        }
      });

    return { accepted: true, reason: null, status: status() };
  }

  return { start, status };
}

module.exports = { createRefreshService };
