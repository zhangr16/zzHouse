function createSentimentService({ provider }) {
  if (!provider || typeof provider.fetchDaily !== "function") {
    throw new Error("sentiment provider must implement fetchDaily()");
  }

  return {
    async getDaily({ range = 30 } = {}) {
      const data = await provider.fetchDaily({ range });
      return {
        ...data,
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
