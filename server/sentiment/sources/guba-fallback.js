const { createSinaGubaSource } = require("./sina-guba");

function describeError(error) {
  return [error?.message || String(error), error?.cause?.code, error?.cause?.message]
    .filter(Boolean)
    .join(" / ");
}

function createGubaFallbackChain({ sources = [] } = {}) {
  const usableSources = sources.filter(source => source && typeof source.fetchPosts === "function");
  return {
    name: "guba-fallback",
    async fetchPosts(stock, options = {}) {
      const attempts = [];
      for (const source of usableSources) {
        try {
          const result = await source.fetchPosts(stock, options);
          if (Array.isArray(result?.posts) && result.posts.length) {
            return {
              ...result,
              source: result.source || source.name || "unknown",
              attempts
            };
          }
          attempts.push({ source: source.name || "unknown", error: "empty" });
        } catch (error) {
          attempts.push({ source: source.name || "unknown", error: describeError(error) });
        }
      }
      const error = new Error(`all guba fallback sources failed: ${attempts.map(item => `${item.source}: ${item.error}`).join("; ") || "no sources configured"}`);
      error.code = "GUBA_FALLBACK_FAILED";
      error.attempts = attempts;
      throw error;
    }
  };
}

function createDefaultGubaFallbackSources(options = {}) {
  return [createSinaGubaSource(options.sina || options)];
}

module.exports = {
  createGubaFallbackChain,
  createDefaultGubaFallbackSources
};
