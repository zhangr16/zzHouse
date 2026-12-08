const { createCboeHistoryService } = require("./cboe-history");

const VXN_URL = process.env.CBOE_VXN_URL
  || "https://cdn.cboe.com/api/global/us_indices/daily_prices/VXN_History.csv";

function createCboeVxnService(options = {}) {
  return createCboeHistoryService({
    ...options,
    source: "cboe-vxn",
    label: "VXN",
    unit: "index",
    url: options.url || VXN_URL
  });
}

module.exports = { createCboeVxnService, VXN_URL };
