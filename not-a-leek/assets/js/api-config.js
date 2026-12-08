(function () {
  const LOCAL_ORIGIN = "http://127.0.0.1:3000";
  const STORAGE_KEY = "not-a-leek-api-origin";
  const params = new URLSearchParams(location.search);
  const requested = (params.get("api") || "").trim();

  function normalizeOrigin(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const withProtocol = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    try {
      return new URL(withProtocol).origin;
    } catch {
      return "";
    }
  }

  try { localStorage.removeItem(STORAGE_KEY); } catch {}

  const wantsSameOrigin = requested === "same" || requested === "origin";
  let origin = "";
  if (wantsSameOrigin) origin = location.origin;
  else if (requested === "reset") origin = LOCAL_ORIGIN;
  else origin = normalizeOrigin(requested)
    || normalizeOrigin(window.NOT_A_LEEK_API_ORIGIN)
    || LOCAL_ORIGIN;
  if (!origin) origin = LOCAL_ORIGIN;

  window.NOT_A_LEEK_LOCAL_API = true;
  window.NOT_A_LEEK_LOCAL_API_BLOCKED = location.protocol === "https:"
    && /^http:\/\//i.test(origin);
  window.NOT_A_LEEK_API_ORIGIN = origin;
  window.NOT_A_LEEK_SENTIMENT_API = window.NOT_A_LEEK_SENTIMENT_API || `${origin}/api/not-a-leek/sentiment`;
  window.NOT_A_LEEK_STOCK_API = window.NOT_A_LEEK_STOCK_API || `${origin}/api/not-a-leek/stocks`;
  window.NOT_A_LEEK_NASDAQ_API = window.NOT_A_LEEK_NASDAQ_API || `${origin}/api/not-a-leek/nasdaq`;
  window.NOT_A_LEEK_FUND_API = window.NOT_A_LEEK_FUND_API || `${origin}/api/not-a-leek/fund`;

  if (window.NOT_A_LEEK_LOCAL_API_BLOCKED) {
    console.warn("[not-a-leek] HTTPS 页面无法请求本地 HTTP 接口，请改用 http://127.0.0.1:8000/not-a-leek/ 打开");
  }
  console.info(`[not-a-leek] API origin: ${origin}`);
})();
