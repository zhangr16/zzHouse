const { analyzeTrend } = require("./trend");

function httpError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function createQuantService({ stockService, nasdaqService }) {
  if (!stockService || typeof stockService.getKline !== "function") {
    throw new Error("quant service requires stockService.getKline()");
  }
  if (!nasdaqService || typeof nasdaqService.getKline !== "function") {
    throw new Error("quant service requires nasdaqService.getKline()");
  }

  async function getTrend({ market = "a", secid = "", range = 240 } = {}) {
    const normalizedMarket = String(market || "").trim().toLowerCase();
    if (!["a", "nasdaq"].includes(normalizedMarket)) {
      throw httpError("invalid_market", 400);
    }
    const normalizedSecid = String(secid || "").trim();
    if (!normalizedSecid) throw httpError("missing_secid", 400);
    const safeRange = Math.max(120, Math.min(240, Math.floor(Number(range) || 240)));
    const service = normalizedMarket === "nasdaq" ? nasdaqService : stockService;
    const data = await service.getKline(normalizedSecid, safeRange);
    return analyzeTrend({
      ...data,
      market: normalizedMarket,
      range: safeRange
    });
  }

  return { getTrend };
}

module.exports = { createQuantService };
