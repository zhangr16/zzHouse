function createFallbackProvider({ primary, fallback }) {
  if (!primary || typeof primary.fetchDaily !== "function") throw new Error("primary provider is required");
  if (!fallback || typeof fallback.fetchDaily !== "function") throw new Error("fallback provider is required");
  return {
    name: `${primary.name || "primary"}+fallback`,
    async fetchDaily(options = {}) {
      try {
        const data = await primary.fetchDaily(options);
        return {
          ...data,
          meta: {
            ...(data.meta || {}),
            requestedProvider: primary.name || "primary"
          }
        };
      } catch {
        const data = await fallback.fetchDaily(options);
        return {
          ...data,
          mode: "mock",
          meta: {
            ...(data.meta || {}),
            requestedProvider: primary.name || "primary",
            fallbackProvider: fallback.name || "fallback"
          }
        };
      }
    }
  };
}

module.exports = { createFallbackProvider };
