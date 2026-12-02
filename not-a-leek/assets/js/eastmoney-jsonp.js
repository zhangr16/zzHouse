const KLINE_ENDPOINT = "https://push2his.eastmoney.com/api/qt/stock/kline/get";
const UT = "fa5fd1943c7b386f172d6893dbfba10b";
let callbackSequence = 0;

function parseKline(payload) {
  const rows = payload?.data?.klines;
  if (!Array.isArray(rows)) return [];
  return rows.map(row => {
    const parts = String(row).split(",");
    if (parts.length < 6) return null;
    const [date, open, close, high, low, volume, amount, amplitude, changePercent, changeAmount, turnover] = parts;
    const closeValue = Number(close);
    if (!date || !Number.isFinite(closeValue)) return null;
    return {
      date,
      open: Number(open),
      close: closeValue,
      high: Number(high),
      low: Number(low),
      volume: Number(volume) || 0,
      amount: Number(amount) || 0,
      amplitude: Number(amplitude) || 0,
      changePercent: Number(changePercent) || 0,
      changeAmount: Number(changeAmount) || 0,
      turnover: Number(turnover) || 0
    };
  }).filter(Boolean);
}

function fetchOnce({ secid, range = 90, timeout = 8000, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const callback = `jQuery${Date.now()}_${callbackSequence++}`;
    const script = document.createElement("script");
    let timer = null;
    function cleanup() {
      if (timer) clearTimeout(timer);
      delete window[callback];
      script.remove();
      script.src = "";
      signal?.removeEventListener?.("abort", onAbort);
    }

    function onAbort() {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    }

    window[callback] = payload => {
      cleanup();
      const kline = parseKline(payload);
      if (!kline.length) {
        reject(new Error("东方财富返回空 K 线"));
        return;
      }
      resolve({
        secid,
        code: String(payload?.data?.code || ""),
        name: String(payload?.data?.name || ""),
        kline
      });
    };
    script.onerror = () => {
      cleanup();
      reject(new Error("东方财富 JSONP 请求失败"));
    };
    timer = setTimeout(() => {
      cleanup();
      reject(new Error("东方财富 JSONP 超时"));
    }, timeout);
    signal?.addEventListener?.("abort", onAbort, { once: true });

    const params = new URLSearchParams({
      secid,
      ut: UT,
      fields1: "f1,f2,f3,f4,f5,f6",
      fields2: "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61",
      klt: "101",
      fqt: "1",
      end: "20500101",
      lmt: String(Math.max(30, Math.min(240, Number(range) || 90))),
      cb: callback
    });
    params.set("callback", callback);
    params.set("_", String(Date.now()));
    script.src = `${KLINE_ENDPOINT}?${params.toString()}`;
    document.head.appendChild(script);
  });
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

export async function fetchEastmoneyKline({ secid, range = 90, timeout = 6000, attempts = 2, signal } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < Math.max(1, attempts); attempt += 1) {
    try {
      return await fetchOnce({ secid, range, timeout, signal });
    } catch (error) {
      lastError = error;
      const timedOut = /超时/.test(String(error?.message || ""));
      if (error?.name === "AbortError" || timedOut || attempt >= attempts - 1) break;
      await wait(300, signal);
    }
  }
  throw lastError || new Error("东方财富 JSONP 请求失败");
}
