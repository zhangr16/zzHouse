const URL = "https://www.cnn.com/markets/fear-and-greed";
const HEADERS = {
  "accept": "text/html,application/xhtml+xml",
  "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
};

function contexts(text, pattern, limit = 5, radius = 180) {
  const output = [];
  let index = 0;
  while (output.length < limit) {
    const found = text.indexOf(pattern, index);
    if (found < 0) break;
    output.push(text.slice(Math.max(0, found - radius), found + radius).replace(/\s+/g, " "));
    index = found + pattern.length;
  }
  return output;
}

function findMatches(value, pattern, path = "$", output = [], limit = 30) {
  if (output.length >= limit || value === null || value === undefined) return output;
  if (Array.isArray(value)) {
    value.forEach((item, index) => findMatches(item, pattern, `${path}[${index}]`, output, limit));
    return output;
  }
  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (pattern.test(key)) output.push({ path: `${path}.${key}`, value: child });
      if (output.length >= limit) break;
      findMatches(child, pattern, `${path}.${key}`, output, limit);
    }
  }
  return output;
}

async function main() {
  const response = await fetch(URL, { headers: HEADERS });
  const html = await response.text();
  console.log(`HTTP ${response.status}, ${html.length} bytes`);

  for (const pattern of ["fear_and_greed", "\"score\"", "\"rating\"", "graphdata", "fearandgreed"]) {
    console.log(`\n=== ${pattern} ===`);
    const matches = contexts(html, pattern);
    if (!matches.length) console.log("(none)");
    matches.forEach((item, index) => console.log(`[${index}] ${item.slice(0, 360)}`));
  }

  const next = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if (next) {
    try {
      const data = JSON.parse(next[1]);
      const matches = findMatches(data, /fear|greed|score|rating/i);
      console.log("\n=== __NEXT_DATA__ matches ===");
      console.log(JSON.stringify(matches, null, 2).slice(0, 4000));
    } catch (error) {
      console.log(`__NEXT_DATA__ parse failed: ${error.message}`);
    }
  } else {
    console.log("\n__NEXT_DATA__: not found");
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
