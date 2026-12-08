const dns = require("node:dns");
const { createCboeVxnService } = require("../sentiment/us/cboe-vxn");
const { createCboePutCallService } = require("../sentiment/us/cboe-put-call");
const { createCnnFearGreedService } = require("../sentiment/us/cnn-fear-greed");

dns.setDefaultResultOrder("ipv4first");

const CNN_URL = "https://production.dataviz.cnn.io/index/fearandgreed/graphdata";
const CNN_HEADERS = {
  accept: "application/json",
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  referer: "https://www.cnn.com/markets/fear-and-greed"
};

async function main() {
  const services = [
    ["vxn", createCboeVxnService({ cacheTtlMs: 1 })],
    ["put-call", createCboePutCallService({ cacheTtlMs: 1 })]
  ];
  for (const [name, service] of services) {
    try {
      const value = await service.getSnapshot();
      console.log(`${name}: ${JSON.stringify(value)}`);
    } catch (error) {
      console.log(`${name}: failed ${error.message}`);
    }
  }
  try {
    const cnn = await createCnnFearGreedService({ cacheTtlMs: 1 }).getFearGreed();
    console.log(`cnn-put-call: ${JSON.stringify(cnn.putCall)}`);
  } catch (error) {
    console.log(`cnn-put-call: failed ${error.message}`);
  }
  try {
    const response = await fetch(`${CNN_URL}?ts=${Date.now()}`, { headers: CNN_HEADERS });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    const section = payload?.put_call_options || {};
    const points = Array.isArray(section.data) ? section.data : [];
    console.log(`cnn-put-call raw: score=${section.score ?? "—"} points=${points.length}`);
    points.slice(-5).forEach(point => {
      const date = point?.x ? new Date(Number(point.x)).toISOString().slice(0, 10) : "—";
      console.log(`  ${date} y=${point?.y}`);
    });
  } catch (error) {
    console.log(`cnn-put-call raw: failed ${error.message}`);
  }
}

main().catch(error => {
  console.error(`probe cboe failed: ${error.message}`);
  process.exitCode = 1;
});
