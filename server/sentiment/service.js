const { buildContrarianStrategy } = require("./eastmoney/strategy");

function createSentimentService({ provider }) {
  if (!provider || typeof provider.fetchDaily !== "function") {
    throw new Error("sentiment provider must implement fetchDaily()");
  }

  return {
    async getDaily({ range = 30, currentPosition = null } = {}) {
      const data = await provider.fetchDaily({ range });
      const strategy = buildContrarianStrategy(data, { currentPosition });
      return {
        ...data,
        strategy,
        meta: {
          ...(data.meta || {}),
          provider: provider.name || "unknown",
          range,
          servedAt: new Date().toISOString()
        }
      };
    }
  };
}

module.exports = { createSentimentService };
