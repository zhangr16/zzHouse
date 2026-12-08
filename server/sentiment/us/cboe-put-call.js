const { createCboeHistoryService } = require("./cboe-history");

const PUT_CALL_URLS = process.env.CBOE_PUT_CALL_URL
  ? [process.env.CBOE_PUT_CALL_URL]
  : [
    "https://cdn.cboe.com/api/global/us_indices/daily_prices/CPC_History.csv",
    "https://cdn.cboe.com/api/global/us_indices/daily_prices/CPCE_History.csv"
  ];

function createCboePutCallService(options = {}) {
  return createCboeHistoryService({
    ...options,
    source: "cboe-put-call",
    label: "CBOE Put/Call",
    unit: "ratio",
    urls: options.urls || (options.url ? [options.url] : PUT_CALL_URLS)
  });
}

module.exports = { createCboePutCallService, PUT_CALL_URLS };
