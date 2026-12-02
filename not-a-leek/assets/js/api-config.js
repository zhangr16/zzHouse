(function () {
  const LOCAL_HOSTS = ["localhost", "127.0.0.1", ""];
  const isPrivateHost = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname)
    || /\.local$/i.test(location.hostname);
  const isLocalPage = location.protocol === "file:" || LOCAL_HOSTS.includes(location.hostname) || isPrivateHost;
  const DEFAULT_REMOTE_ORIGIN = "https://temple-realtime-352396-5-1253854600.sh.run.tcloudbase.com";
  const STORAGE_KEY = "not-a-leek-api-origin";
  const params = new URLSearchParams(location.search);
  const requested = (params.get("api") || "").trim();

  function normalizeOrigin(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      return new URL(withProtocol).origin;
    } catch {
      return "";
    }
  }

  const wantsSameOrigin = requested === "same" || requested === "origin";
  if (requested === "reset") {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
  } else if (requested && !wantsSameOrigin) {
    const origin = normalizeOrigin(requested);
    if (origin) {
      try { localStorage.setItem(STORAGE_KEY, origin); } catch {}
    }
  }

  let saved = "";
  try { saved = localStorage.getItem(STORAGE_KEY) || ""; } catch {}

  const defaultOrigin = isLocalPage ? "http://127.0.0.1:3000" : DEFAULT_REMOTE_ORIGIN;
  let origin = "";
  if (wantsSameOrigin) origin = location.origin;
  else if (requested === "reset") origin = defaultOrigin;
  else origin = normalizeOrigin(requested)
    || normalizeOrigin(window.NOT_A_LEEK_API_ORIGIN)
    || normalizeOrigin(saved)
    || defaultOrigin;
  if (!origin) {
    origin = defaultOrigin;
  }

  window.NOT_A_LEEK_API_ORIGIN = origin;
  window.NOT_A_LEEK_SENTIMENT_API = window.NOT_A_LEEK_SENTIMENT_API || `${origin}/api/not-a-leek/sentiment`;
  window.NOT_A_LEEK_STOCK_API = window.NOT_A_LEEK_STOCK_API || `${origin}/api/not-a-leek/stocks`;
  window.NOT_A_LEEK_NASDAQ_API = window.NOT_A_LEEK_NASDAQ_API || `${origin}/api/not-a-leek/nasdaq`;
  console.info(`[not-a-leek] API origin: ${origin}`);
})();
