const DEFAULT_API = window.NOT_A_LEEK_SENTIMENT_API
  ?? `${window.NOT_A_LEEK_API_ORIGIN || "http://127.0.0.1:3000"}/api/not-a-leek/sentiment`;
const MOCK_URL = new URL("../../data/mock-sentiment.json", import.meta.url);

async function fetchJson(url, timeout = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function appendQuery(url, range, position) {
  const target = new URL(url, location.href);
  target.searchParams.set("range", String(range));
  if (position !== null && position !== undefined && position !== "") {
    target.searchParams.set("position", String(position));
  }
  return target.href;
}

export function createSentimentAdapter(options = {}) {
  const apiUrl = options.apiUrl ?? window.NOT_A_LEEK_SENTIMENT_API ?? DEFAULT_API;
  const mockUrl = options.mockUrl ?? MOCK_URL;

  async function load(range = 30, options = {}) {
    let apiError = null;
    if (apiUrl) {
      try {
        const data = await fetchJson(appendQuery(apiUrl, range, options.position));
        return { data, source: "api" };
      } catch (error) {
        apiError = error;
      }
    }
    const data = await fetchJson(mockUrl);
    return { data, source: "mock", error: apiError };
  }

  return { load };
}
