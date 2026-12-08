const API_ORIGIN = window.NOT_A_LEEK_API_ORIGIN || "http://127.0.0.1:3000";
const QUANT_API = window.NOT_A_LEEK_QUANT_API || `${API_ORIGIN}/api/not-a-leek/quant/trend`;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function signedPercent(value, digits = 1) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  const number = Number(value);
  return `${number > 0 ? "+" : ""}${number.toFixed(digits)}%`;
}

function percentOrUnavailable(value, digits = 0) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "样本不足";
  return `${Number(value).toFixed(digits)}%`;
}

function toneForValue(value) {
  const number = Number(value) || 0;
  return number > 0.5 ? "positive" : number < -0.5 ? "negative" : "neutral";
}

async function fetchJson(url, timeout = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { cache: "no-store", signal: controller.signal });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
    return body;
  } finally {
    clearTimeout(timer);
  }
}

function friendlyError(error) {
  const message = String(error?.message || "");
  if (error?.name === "AbortError") return "量化计算超时，请稍后重试";
  if (/HTTP 404|quant_trend_unavailable/.test(message)) return `本地量化接口未连接（${API_ORIGIN}），请先启动 server`;
  if (/insufficient_data/.test(message)) return "该标的上市时间较短，历史 K 线不足以做滚动回测";
  if (/invalid_market|missing_secid/.test(message)) return "量化请求参数不完整";
  return message || "量化走势读取失败";
}

export function createQuantTrend({ market = "a", onIndex = null, onEvent = null } = {}) {
  const elements = {
    card: document.getElementById("quant-card"),
    target: document.getElementById("quant-target"),
    badge: document.getElementById("quant-badge"),
    indexButton: document.getElementById("quant-index-button"),
    summary: document.getElementById("quant-summary"),
    score: document.getElementById("quant-score"),
    label: document.getElementById("quant-label"),
    meter: document.getElementById("quant-meter"),
    fiveDay: document.getElementById("quant-5d"),
    fiveDayDetail: document.getElementById("quant-5d-detail"),
    twentyDay: document.getElementById("quant-20d"),
    twentyDayDetail: document.getElementById("quant-20d-detail"),
    backtest: document.getElementById("quant-backtest"),
    backtestDetail: document.getElementById("quant-backtest-detail"),
    signals: document.getElementById("quant-signals"),
    note: document.getElementById("quant-note")
  };
  let requestToken = 0;
  let activeTarget = null;

  function emit(detail) {
    if (typeof onEvent !== "function") return;
    try {
      onEvent({ market, target: activeTarget, ...detail });
    } catch {}
  }

  function setLoading(target) {
    elements.card?.setAttribute("aria-busy", "true");
    if (elements.indexButton) elements.indexButton.hidden = target?.kind !== "stock" || typeof onIndex !== "function";
    elements.target.textContent = target?.name || target?.code || target?.secid || "准备计算";
    elements.badge.className = "quant-badge neutral";
    elements.badge.textContent = "计算中";
    elements.summary.textContent = "正在读取 240 日历史行情，计算趋势评分与滚动回测…";
    elements.score.textContent = "—";
    elements.label.textContent = "正在计算";
    elements.meter.style.width = "0%";
    elements.fiveDay.textContent = "—";
    elements.fiveDayDetail.textContent = "—";
    elements.twentyDay.textContent = "—";
    elements.twentyDayDetail.textContent = "—";
    elements.backtest.textContent = "—";
    elements.backtestDetail.textContent = "—";
    elements.signals.innerHTML = "";
    elements.note.textContent = "评分与回测仅使用历史行情，方向预测为概率估计，不预测具体点位。";
    emit({ loading: true });
  }

  function render(data) {
    const score = Math.max(0, Math.min(100, Number(data.score) || 0));
    elements.card?.setAttribute("aria-busy", "false");
    elements.card.dataset.tone = data.tone || "neutral";
    elements.target.textContent = `${data.name || data.code || data.secid} · ${data.asOf || "—"} · ${data.range || "—"} 日样本`;
    elements.badge.className = `quant-badge ${data.tone || "neutral"}`;
    elements.badge.textContent = data.label || "—";
    elements.summary.textContent = data.summary || "—";
    elements.score.textContent = score.toFixed(1);
    elements.score.className = data.direction || "neutral";
    elements.label.textContent = `${data.label || "—"} · 置信度 ${Math.round((Number(data.confidence) || 0) * 100)}%`;
    elements.meter.style.width = `${score}%`;
    elements.meter.className = data.tone || "neutral";

    const five = data.forward?.[5] || data.forward?.["5"] || {};
    const twenty = data.forward?.[20] || data.forward?.["20"] || {};
    elements.fiveDay.textContent = percentOrUnavailable(five.winRate, 0);
    elements.fiveDay.className = five.available ? toneForValue(five.avgReturn) : "neutral";
    elements.fiveDayDetail.textContent = five.available
      ? `同分区历史均值 ${signedPercent(five.avgReturn, 2)} · ${five.sampleCount} 次`
      : `同评分区间样本不足（${five.sampleCount || 0} 次）`;
    elements.twentyDay.textContent = percentOrUnavailable(twenty.winRate, 0);
    elements.twentyDay.className = twenty.available ? toneForValue(twenty.avgReturn) : "neutral";
    elements.twentyDayDetail.textContent = twenty.available
      ? `同分区历史均值 ${signedPercent(twenty.avgReturn, 2)} · ${twenty.sampleCount} 次`
      : `同评分区间样本不足（${twenty.sampleCount || 0} 次）`;

    const backtest = data.backtest || {};
    elements.backtest.textContent = backtest.hitRate === null || backtest.hitRate === undefined
      ? "—"
      : `${Number(backtest.hitRate).toFixed(0)}%`;
    elements.backtest.className = toneForValue(backtest.excessReturn);
    elements.backtestDetail.textContent = `策略 ${signedPercent(backtest.strategyReturn, 1)} · 基准 ${signedPercent(backtest.benchmarkReturn, 1)}`;
    elements.signals.innerHTML = (data.signals || []).map(signal => `
      <div class="quant-signal ${escapeHtml(signal.tone || "neutral")}" title="${escapeHtml(signal.detail || "")}">
        <span>${escapeHtml(signal.label)}</span>
        <strong>${escapeHtml(signal.value)}</strong>
        <small>${escapeHtml(signal.detail || "")}</small>
      </div>
    `).join("");
    elements.note.textContent = `滚动回测 ${backtest.days || 0} 天 · 最大回撤 ${Number(backtest.maxDrawdown || 0).toFixed(1)}% · ${backtest.positionRule || "按趋势评分调整仓位"}。${data.disclaimer || ""}`;
    emit({ data });
  }

  async function load(target = activeTarget, { silent = false } = {}) {
    if (!target?.secid) return false;
    activeTarget = target;
    if (elements.indexButton) elements.indexButton.hidden = target.kind !== "stock" || typeof onIndex !== "function";
    const token = ++requestToken;
    if (!silent) setLoading(target);
    try {
      const url = new URL(QUANT_API, location.href);
      url.searchParams.set("market", market);
      url.searchParams.set("secid", target.secid);
      url.searchParams.set("range", "240");
      const data = await fetchJson(url.href);
      if (token !== requestToken) return false;
      render({ ...data, name: target.name || data.name });
      return true;
    } catch (error) {
      if (token !== requestToken) return false;
      elements.card?.setAttribute("aria-busy", "false");
      elements.badge.className = "quant-badge weak";
      elements.badge.textContent = "不可用";
      elements.summary.textContent = friendlyError(error);
      elements.score.textContent = "—";
      elements.score.className = "neutral";
      elements.label.textContent = "暂无法计算";
      elements.meter.style.width = "0%";
      elements.meter.className = "neutral";
      elements.fiveDay.textContent = "—";
      elements.fiveDayDetail.textContent = "—";
      elements.twentyDay.textContent = "—";
      elements.twentyDayDetail.textContent = "—";
      elements.backtest.textContent = "—";
      elements.backtestDetail.textContent = "—";
      elements.signals.innerHTML = "";
      elements.note.textContent = "本地量化走势需要先启动 server；接口失败时不会展示旧评分。";
      emit({ error: friendlyError(error) });
      return false;
    }
  }

  function refresh() {
    return load(activeTarget, { silent: true });
  }

  if (elements.indexButton && typeof onIndex === "function") {
    elements.indexButton.addEventListener("click", onIndex);
  }

  return { load, refresh };
}
