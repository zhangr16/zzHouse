(function () {
  "use strict";

  let DATA = window.JCC_DATA || { heroes: [], items: [] };
  let LINEUPS = window.JCC_LINEUP_DATA || { comps: [] };
  let DATAJ = window.JCC_DATAJ_DATA || { heroes: {}, items: {} };
  let EQUIP_FIT = window.JCC_EQUIP_FIT_DATA || { items: [] };

  const API_BASE = "https://www.dataj.cc/api/web";
  const API_QUERY = `setId=19&gameVersion=${encodeURIComponent(DATAJ.gameVersion || LINEUPS.gameVersion || "19.2")}`;
  const ROW_COUNT = 4;
  const COL_COUNT = 7;
  const MIN_POSITION_SAMPLE = 20;
  const COST_COLORS = {
    1: "#c3cbd7",
    2: "#43dba4",
    3: "#40bff1",
    4: "#ca8df5",
    5: "#f7c65f",
    7: "#f472b6",
  };
  const TIER_COLORS = {
    S: "#ff7e83",
    A: "#ffbf7f",
    B: "#ffdf80",
    C: "#bffe7f",
    D: "#7dd3fc",
  };

  let root = null;
  let backBtn = null;
  let hero = null;
  let heroVisuals = new Map();
  let itemCatalog = { byId: new Map(), byName: new Map() };
  let state = null;
  let activeSession = 0;
  const activeControllers = new Set();

  const MINIAPP_STORAGE_KEY = "jcc-miniapp-mode";

  function detectMiniAppMode() {
    let mini = false;
    try {
      const searchParams = new URLSearchParams(window.location.search);
      mini = searchParams.get("miniapp") === "1" || /miniprogram/i.test(navigator.userAgent);
      if (mini) window.sessionStorage.setItem(MINIAPP_STORAGE_KEY, "1");
      else mini = window.sessionStorage.getItem(MINIAPP_STORAGE_KEY) === "1";
    } catch (error) {
      mini = /[?&]miniapp=1(?:&|$)/.test(window.location.search) || /miniprogram/i.test(navigator.userAgent);
    }
    document.documentElement.classList.toggle("is-miniapp", mini);
    return mini;
  }

  const isMiniApp = detectMiniAppMode();

  function indexUrl(hash = "") {
    return `index.html${isMiniApp ? "?miniapp=1" : ""}${hash}`;
  }

  function decorateInternalLinks() {
    if (!isMiniApp) return;
    document.querySelectorAll('a[href^="index.html"]').forEach((link) => {
      const href = link.getAttribute("href");
      if (!href) return;
      const [path, fragment = ""] = href.split("#");
      const [base, query = ""] = path.split("?");
      const searchParams = new URLSearchParams(query);
      searchParams.set("miniapp", "1");
      link.setAttribute("href", `${base}?${searchParams.toString()}${fragment ? `#${fragment}` : ""}`);
    });
  }

  const compactNumber = new Intl.NumberFormat("zh-CN", {
    notation: "compact",
    maximumFractionDigits: 1,
  });

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalize(value) {
    return String(value == null ? "" : value)
      .toLocaleLowerCase("zh-CN")
      .replace(/[\s·_/|'"`，,。.:：()-]+/g, "");
  }

  function finiteNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function firstFinite(...values) {
    for (const value of values) {
      const number = finiteNumber(value);
      if (number !== null) return number;
    }
    return null;
  }

  function formatPercent(value, digits = 1) {
    const number = finiteNumber(value);
    return number === null ? "--" : `${number.toFixed(digits)}%`;
  }

  function formatPlace(value) {
    const number = finiteNumber(value);
    return number === null ? "--" : number.toFixed(2);
  }

  function formatCount(value) {
    const number = finiteNumber(value);
    return number === null ? "--" : compactNumber.format(number);
  }

  function formatInteger(value) {
    const number = finiteNumber(value);
    return number === null ? "--" : number.toLocaleString("zh-CN");
  }

  function formatDelta(value) {
    const number = finiteNumber(value);
    if (number === null) return "--";
    return `${number > 0 ? "+" : ""}${number.toFixed(2)}`;
  }

  function parseBoardPosition(raw) {
    const match = String(raw || "").trim().match(/^(\d+)\s*,\s*(\d+)$/);
    if (!match) return null;
    const row = Number(match[1]);
    const col = Number(match[2]);
    if (row < 1 || row > ROW_COUNT || col < 1 || col > COL_COUNT) return null;
    return { row, col, key: `${row},${col}` };
  }

  function buildHeroVisualMap() {
    const map = new Map();
    (DATA.heroes || []).forEach((local) => {
      const datajHeroId = (DATAJ.heroes && DATAJ.heroes[local.key]?.datajHeroId) || local.datajHeroId;
      if (!datajHeroId) return;
      map.set(String(datajHeroId), {
        name: local.name,
        img: local.img,
        cost: local.cost,
        key: local.key,
        id: local.id,
      });
    });
    (LINEUPS.comps || []).forEach((comp) => {
      (comp.units || []).forEach((unit) => {
        if (!unit.datajHeroId || map.has(String(unit.datajHeroId))) return;
        map.set(String(unit.datajHeroId), {
          name: unit.name,
          img: unit.img,
          cost: unit.cost,
          key: unit.key,
          id: unit.id,
        });
      });
    });
    Object.entries(DATAJ.heroes || {}).forEach(([key, entry]) => {
      if (!entry?.datajHeroId || map.has(String(entry.datajHeroId))) return;
      map.set(String(entry.datajHeroId), {
        name: entry.datajName || key,
        img: entry.datajPicture || "",
        cost: null,
        key,
        id: "",
      });
    });
    return map;
  }

  function buildItemCatalog() {
    const byId = new Map();
    const byName = new Map();
    const assignItem = (raw) => {
      if (!raw) return;
      const id = String(raw.id ?? raw.equipId ?? raw.datajEquipId ?? "");
      const names = [raw.name, raw.localName, raw.datajName].filter(Boolean);
      let target = (id && byId.get(id)) || null;
      if (!target) {
        for (const name of names) {
          if (byName.has(normalize(name))) {
            target = byName.get(normalize(name));
            break;
          }
        }
      }
      if (!target) target = {};
      Object.entries(raw).forEach(([key, value]) => {
        if (value !== null && value !== undefined && value !== "") target[key] = value;
      });
      if (id) {
        target.id = id;
        byId.set(id, target);
      }
      names.forEach((name) => {
        if (name) byName.set(normalize(name), target);
      });
    };

    Object.values(DATAJ.items || {}).forEach((item) =>
      assignItem({ ...item, id: item.equipId, icon: item.icon || item.picture })
    );
    (EQUIP_FIT.items || []).forEach((item) => assignItem({ ...item, id: item.equipId }));
    (DATA.items || []).forEach((item) => assignItem({ ...item, id: item.datajEquipId || item.id }));
    return { byId, byName };
  }

  function refreshDataSources() {
    DATA = window.JCC_DATA || { heroes: [], items: [] };
    LINEUPS = window.JCC_LINEUP_DATA || { comps: [] };
    DATAJ = window.JCC_DATAJ_DATA || { heroes: {}, items: {} };
    EQUIP_FIT = window.JCC_EQUIP_FIT_DATA || { items: [] };
    heroVisuals = buildHeroVisualMap();
    itemCatalog = buildItemCatalog();
  }

  function requestedFromParams(params) {
    return {
      hero: params.get("hero") || "",
      key: params.get("key") || "",
      dataj: params.get("dataj") || params.get("datajHeroId") || "",
    };
  }

  function normalizeRequestedRef(ref) {
    if (ref instanceof URLSearchParams) return requestedFromParams(ref);
    if (typeof ref === "string") {
      const raw = ref.trim();
      if (/^(?:https?:|hero-detail\.html|\?)/.test(raw) || raw.includes("hero=")) {
        const queryIndex = raw.indexOf("?");
        return requestedFromParams(new URLSearchParams(queryIndex >= 0 ? raw.slice(queryIndex + 1) : raw));
      }
      return { hero: raw, key: "", dataj: "" };
    }
    if (!ref || typeof ref !== "object") return { hero: "", key: "", dataj: "" };

    const element = ref.nodeType === 1 ? ref : null;
    const href = element?.getAttribute?.("href") || ref.href || ref.url || "";
    const parsed = href ? normalizeRequestedRef(href) : { hero: "", key: "", dataj: "" };
    const dataset = element?.dataset || {};
    return {
      hero: String(dataset.heroId || ref.hero || ref.id || ref.heroId || parsed.hero || ""),
      key: String(dataset.heroKey || ref.key || parsed.key || ""),
      dataj: String(
        dataset.datajHeroId || ref.dataj || ref.datajHeroId || parsed.dataj || ""
      ),
    };
  }

  function findLocalHero(requested) {
    return (
      (DATA.heroes || []).find(
        (unit) =>
          (requested.hero && String(unit.id) === requested.hero) ||
          (requested.key && String(unit.key) === requested.key)
      ) ||
      (DATA.heroes || []).find((unit) => {
        if (!requested.dataj) return false;
        const mappedId = DATAJ.heroes?.[unit.key]?.datajHeroId || unit.datajHeroId;
        return String(mappedId || "") === requested.dataj;
      }) ||
      null
    );
  }

  function findLineupUnit(requested) {
    for (const comp of LINEUPS.comps || []) {
      const found = (comp.units || []).find(
        (unit) =>
          (requested.hero && String(unit.id) === requested.hero) ||
          (requested.key && String(unit.key) === requested.key) ||
          (requested.dataj && String(unit.datajHeroId || "") === requested.dataj)
      );
      if (found) return found;
    }
    return null;
  }

  function resolveHero(ref) {
    refreshDataSources();
    const requested = normalizeRequestedRef(ref);
    const source = ref && typeof ref === "object" && ref.nodeType !== 1 ? ref : {};
    const local = findLocalHero(requested);
    const lineupUnit = findLineupUnit(requested);
    const djHero =
      (local && DATAJ.heroes?.[local.key]) ||
      Object.values(DATAJ.heroes || {}).find(
        (entry) => requested.dataj && String(entry?.datajHeroId || "") === requested.dataj
      ) ||
      null;
    const datajHeroId = String(
      requested.dataj ||
        local?.datajHeroId ||
        djHero?.datajHeroId ||
        lineupUnit?.datajHeroId ||
        source.datajHeroId ||
        ""
    );
    if (!local && !lineupUnit && !datajHeroId && !source.name) return null;

    const localStats = local?.stats || {};
    const sourceStats = source.stats || {};
    const djStats = djHero || {};
    const traits = Array.isArray(local?.traits)
      ? local.traits
      : Array.isArray(source.traits)
        ? source.traits
        : Array.isArray(lineupUnit?.traits)
          ? lineupUnit.traits
          : [];
    return {
      id: String(local?.id || lineupUnit?.id || source.id || requested.hero || ""),
      key: String(local?.key || lineupUnit?.key || source.key || requested.key || ""),
      datajHeroId,
      name:
        local?.name ||
        lineupUnit?.name ||
        source.name ||
        djHero?.datajName ||
        `棋子 ${datajHeroId}`,
      nickname: local?.nickname || source.nickname || "",
      title: local?.title || source.title || "",
      cost: Number(local?.cost ?? lineupUnit?.cost ?? source.cost ?? 0),
      role:
        local?.role ||
        source.role ||
        (lineupUnit?.cost ? `${lineupUnit.cost} 费特殊单位` : "特殊单位"),
      roleKey: local?.roleKey || source.roleKey || "",
      traits,
      skillName: local?.skillName || source.skillName || "",
      skill: local?.skill || source.skill || "",
      img:
        local?.img ||
        lineupUnit?.img ||
        source.img ||
        heroVisuals.get(datajHeroId)?.img ||
        "",
      localItems: Array.isArray(local?.items) ? local.items : [],
      stats: {
        top4: firstFinite(djStats.top4, localStats.top4, sourceStats.top4),
        win: firstFinite(djStats.win, localStats.win, sourceStats.win),
        avg: firstFinite(djStats.avg, localStats.place, sourceStats.avg, sourceStats.place),
        count: firstFinite(djStats.count, localStats.count, sourceStats.count),
        pick: firstFinite(djStats.pick, sourceStats.pick),
      },
    };
  }

  function createInitialState() {
    return {
      detail: null,
      combos: [],
      comps: [],
      combosLoaded: false,
      combosError: false,
      corePromise: null,
      coreSettled: false,
      positionStatus: "idle",
      positionSettled: false,
      positionGroups: [],
      positionAll: null,
      positionGroupKey: "all",
      positionFocusKey: "",
      positionCompCount: 0,
      positionError: "",
      expandedComboId: "",
      loading: true,
    };
  }

  function bindBackButton() {
    if (!backBtn || backBtn.dataset.backBound === "1") return;
    backBtn.dataset.backBound = "1";
    backBtn.addEventListener("click", () => {
      if (document.referrer && window.history.length > 1) {
        try {
          if (new URL(document.referrer).origin === window.location.origin) {
            window.history.back();
            return;
          }
        } catch (error) {
          // Ignore malformed referrer and fall back to the index page.
        }
      }
      window.location.href = indexUrl("#lineups");
    });
  }

  function renderNotFound() {
    bindBackButton();
    decorateInternalLinks();
    document.title = "未找到棋子 · 泽铲图鉴";
    root.innerHTML = `
      <div class="hd-page-empty">
        <h1>没有找到这个棋子</h1>
        <p>请从阵容评级榜单重新点击棋子头像进入详情页。</p>
        <a href="${indexUrl("#lineups")}">返回阵容评级</a>
      </div>`;
  }

  function fetchApi(path) {
    if (typeof window.fetch !== "function") return Promise.reject(new Error("fetch unavailable"));
    const controller = typeof window.AbortController === "function" ? new window.AbortController() : null;
    if (controller) activeControllers.add(controller);
    const timer = controller ? window.setTimeout(() => controller.abort(), 18000) : 0;
    return window
      .fetch(`${API_BASE}${path}`, { mode: "cors", signal: controller?.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .finally(() => {
        if (timer) window.clearTimeout(timer);
        if (controller) activeControllers.delete(controller);
      });
  }

  function cancelRequests() {
    activeControllers.forEach((controller) => {
      try {
        controller.abort();
      } catch (error) {
        // Ignore abort errors from already completed requests.
      }
    });
    activeControllers.clear();
  }

  function syncLoading() {
    if (!root || !hero || !state) return;
    const needsRemoteData = Boolean(hero.datajHeroId);
    const loading = needsRemoteData && (!state.coreSettled || !state.positionSettled);
    state.loading = loading;
    root.setAttribute("aria-busy", String(loading));
    const indicator = root.querySelector("#heroDetailLoading");
    if (indicator) indicator.hidden = !loading;
  }

  function resolveEquip(equip) {
    const id = String(equip?.id ?? equip?.equipId ?? "");
    const rawName = equip?.name || equip?.localName || equip?.datajName || "";
    const local = itemCatalog.byId.get(id) || itemCatalog.byName.get(normalize(rawName)) || {};
    return {
      id,
      name: rawName || local.name || "装备",
      icon: local.icon || equip?.icon || equip?.picture || "",
      effect: local.effect || equip?.effect || "装备效果以游戏内说明为准。",
    };
  }

  function heroStatsSnapshot() {
    const detail = state.detail || {};
    return {
      top4: firstFinite(detail.top4Rate, hero.stats.top4),
      win: firstFinite(detail.topRate, hero.stats.win),
      avg: firstFinite(detail.avgPlacement, hero.stats.avg),
      count: firstFinite(detail.sampleCount, hero.stats.count),
      pick: firstFinite(detail.playRate, hero.stats.pick),
    };
  }

  function heroHeaderHtml() {
    const stats = heroStatsSnapshot();
    const costColor = COST_COLORS[hero.cost] || "#b69cff";
    const title = [hero.title, hero.nickname].filter(Boolean)[0] || "";
    const traits = hero.traits
      .map((trait) => `<span class="hd-trait">${escapeHtml(trait)}</span>`)
      .join("");
    const skills = hero.skill
      ? `<p class="hd-skill" title="${escapeHtml(hero.skill)}"><b>${escapeHtml(hero.skillName || "技能")}</b>${escapeHtml(hero.skill)}</p>`
      : "";
    const metrics = [
      { label: "前四率", value: formatPercent(stats.top4), accent: true },
      { label: "登顶率", value: formatPercent(stats.win), accent: false },
      { label: "平均名次", value: formatPlace(stats.avg), accent: false },
      { label: "样本量", value: formatCount(stats.count), accent: false },
    ];
    const pickLabel = stats.pick !== null ? ` · 出场率 ${formatPercent(stats.pick, 2)}` : "";

    return `
      <section class="hd-hero-card" style="--hero-color:${costColor}">
        <div class="hd-portrait">
          ${
            hero.img
              ? `<img src="${escapeHtml(hero.img)}" alt="${escapeHtml(hero.name)}">`
              : `<span class="hd-portrait-fallback">${escapeHtml(hero.name.slice(0, 1))}</span>`
          }
          ${hero.cost ? `<span class="hd-cost-badge">${hero.cost} 费</span>` : ""}
        </div>
        <div class="hd-identity">
          <span class="hd-role">${escapeHtml(hero.role)}${pickLabel}</span>
          <h1>${escapeHtml(hero.name)}${title ? `<small>${escapeHtml(title)}</small>` : ""}</h1>
          ${traits ? `<div class="hd-traits">${traits}</div>` : ""}
          ${skills}
        </div>
        <div class="hd-metrics">
          ${metrics
            .map(
              (metric) => `
                <div class="hd-metric${metric.accent ? " accent" : ""}">
                  <span>${metric.label}</span>
                  <strong>${metric.value}</strong>
                </div>`
            )
            .join("")}
        </div>
      </section>`;
  }

  function renderHeader() {
    const head = root?.querySelector("#heroDetailHead");
    if (head) head.innerHTML = heroHeaderHtml();
  }

  function isSameHeroUnit(unit) {
    if (!unit) return false;
    if (hero.datajHeroId && String(unit.datajHeroId || "") === hero.datajHeroId) return true;
    if (hero.key && String(unit.key || "") === hero.key) return true;
    if (hero.id && String(unit.id || "") === hero.id) return true;
    return false;
  }

  function localRelatedComps() {
    return (LINEUPS.comps || [])
      .filter((comp) => (comp.units || []).some(isSameHeroUnit))
      .map((comp) => ({
        compId: String(comp.clusterId),
        name: comp.title,
        sampleCount: finiteNumber(comp.count),
        pickRate: finiteNumber(comp.pickRate),
        avgPlacement: finiteNumber(comp.avg),
        top4Rate: finiteNumber(comp.top4),
        topRate: finiteNumber(comp.win),
        tier: comp.tier,
        traits: Array.isArray(comp.traits) ? comp.traits : [],
        heroes: (comp.units || []).map((unit) => ({
          heroId: String(unit.datajHeroId || unit.id || ""),
          heroName: unit.name,
          isCarry: Boolean(unit.isCarry),
          isSubCarry: Boolean(unit.isSubCarry),
          isCore: Boolean(unit.isCore),
          price: Number(unit.cost) || 0,
          position: unit.position,
          img: unit.img,
        })),
        equips: (comp.builds || []).flatMap((build) => {
          const unit = (comp.units || []).find((entry) => entry.key === build.unitKey);
          return (build.items || []).map((item) => ({
            heroId: String(unit?.datajHeroId || unit?.id || ""),
            equipId: String(item.datajEquipId || item.id || ""),
            name: item.name,
            icon: item.icon,
          }));
        }),
        localFallback: true,
      }));
  }

  function relatedComps() {
    const apiComps = Array.isArray(state.comps) ? state.comps : [];
    const seen = new Set(apiComps.map((comp) => String(comp.compId)));
    const fallback = localRelatedComps().filter((comp) => !seen.has(String(comp.compId)));
    return apiComps.concat(fallback);
  }

  function heroDefaultPositions() {
    const positions = new Map();
    (LINEUPS.comps || []).forEach((comp) => {
      (comp.units || []).forEach((unit) => {
        if (!isSameHeroUnit(unit)) return;
        const position = parseBoardPosition(unit.position);
        if (!position) return;
        const current = positions.get(position.key) || { key: position.key, row: position.row, col: position.col, comps: [] };
        if (comp.title && !current.comps.includes(comp.title)) current.comps.push(comp.title);
        positions.set(position.key, current);
      });
    });
    return positions;
  }

  function equipImageHtml(equip, className = "") {
    if (equip.icon) {
      return `<img${className ? ` class="${className}"` : ""} src="${escapeHtml(equip.icon)}" alt="${escapeHtml(equip.name)}" loading="lazy">`;
    }
    return `<span class="hd-equip-fallback${className ? ` ${className}` : ""}">${escapeHtml(equip.name.slice(0, 1))}</span>`;
  }

  function comboEquipChip(equip) {
    return `
      <span class="hd-combo-equip" title="${escapeHtml(equip.name)}">
        ${equipImageHtml(equip)}
        <b>${escapeHtml(equip.name)}</b>
      </span>`;
  }

  function comboEquipDetail(equip) {
    return `
      <article class="hd-equip-detail">
        ${equipImageHtml(equip)}
        <div>
          <strong>${escapeHtml(equip.name)}</strong>
          <p>${escapeHtml(equip.effect)}</p>
        </div>
      </article>`;
  }

  function renderComboCard(combo, index, interactive) {
    const id = String(combo?.id || index);
    const tier = String(combo?.tier || "C").toUpperCase();
    const color = TIER_COLORS[tier] || "#b69cff";
    const equips = (combo?.equips || []).map(resolveEquip);
    const delta = finiteNumber(combo?.placementDelta);
    const deltaClass = delta === null ? "neutral" : delta < 0 ? "good" : delta > 0 ? "bad" : "neutral";
    const expanded = interactive && state.expandedComboId === id;
    const rowContent = `
      <span class="hd-tier-badge">${escapeHtml(tier)}</span>
      <span class="hd-combo-equips">${equips.map(comboEquipChip).join("")}</span>
      <span class="hd-combo-stats">
        <span><b>${formatPercent(combo?.top4Rate)}</b>前四</span>
        <span><b>${formatPercent(combo?.topRate)}</b>登顶</span>
        <span><b>${formatPlace(combo?.avgPlacement)}</b>均名</span>
        <span><b>${formatCount(combo?.sampleCount)}</b>样本</span>
      </span>
      <span class="hd-combo-delta ${deltaClass}" title="相对该弈子平均名次的变化，负值更好">${formatDelta(delta)}</span>`;
    const row = interactive
      ? `<button class="hd-combo-row" type="button" data-combo-toggle="${escapeHtml(id)}" aria-expanded="${expanded}">${rowContent}</button>`
      : `<div class="hd-combo-row is-static">${rowContent}</div>`;
    const detail = interactive
      ? `<div class="hd-combo-detail">
          <p class="hd-combo-detail-note">出场率 ${formatPercent(combo?.playRate)} · 样本 ${formatInteger(combo?.sampleCount)}</p>
          ${equips.map(comboEquipDetail).join("")}
        </div>`
      : "";
    return `
      <article class="hd-combo-card${expanded ? " is-expanded" : ""}" data-combo-id="${escapeHtml(id)}" style="--tier-color:${color}">
        ${row}${detail}
      </article>`;
  }

  function renderItemsPanel() {
    const panel = root?.querySelector("#panel-items");
    if (!panel) return;
    const allCombos = Array.isArray(state.combos) ? state.combos : [];
    const combos = allCombos.slice().sort(
      (a, b) =>
        (finiteNumber(b?.playRate) || 0) - (finiteNumber(a?.playRate) || 0) ||
        (finiteNumber(b?.sampleCount) || 0) - (finiteNumber(a?.sampleCount) || 0) ||
        (finiteNumber(b?.top4Rate) || 0) - (finiteNumber(a?.top4Rate) || 0)
    );
    const visibleCombos = combos.slice(0, 6);
    let listHtml;
    if (visibleCombos.length) {
      listHtml = `<div class="hd-combo-list">${visibleCombos
        .map((combo, index) => renderComboCard(combo, index, true))
        .join("")}</div>`;
    } else if (!state.combosLoaded && hero.datajHeroId) {
      listHtml = `<div class="hd-skeleton"><span></span><span></span><span></span><span></span></div>`;
    } else {
      const emptyNote = state.combosError
        ? "可以稍后刷新重试，或先参考右侧棋子站位。"
        : allCombos.length
          ? "当前没有可展示的三件套组合。"
          : "当前版本还没有足够的对局样本。";
      listHtml = `<div class="hd-empty"><strong>${state.combosError ? "装备数据加载失败" : "暂无三件套组合"}</strong>${emptyNote}</div>`;
    }
    const comboCountLabel = visibleCombos.length
      ? combos.length > visibleCombos.length
        ? `前 ${visibleCombos.length} 组 / 共 ${combos.length} 组`
        : `${visibleCombos.length} 组搭配`
      : "点击展开装备效果";

    panel.innerHTML = `
      <div class="hd-items-layout">
        <section class="hd-combo-section">
          <div class="hd-section-head">
            <div><span class="hd-kicker">ITEM COMBOS</span><h2>三件套胜率排行</h2></div>
            <span>${comboCountLabel}</span>
          </div>
          ${listHtml}
        </section>
        <div class="hd-position-column" id="panel-position" aria-label="${escapeHtml(hero.name)}棋子站位"></div>
      </div>`;
    renderPositionPanel();
  }

  function flattenBattleBuilds(groups) {
    const builds = [];
    (Array.isArray(groups) ? groups : []).forEach((group) => {
      const peopleNum = finiteNumber(group?.peopleNum) || 0;
      (Array.isArray(group?.builds) ? group.builds : []).forEach((build) => {
        const sampleCount = finiteNumber(build?.sampleCount) || 0;
        if (!sampleCount) return;
        builds.push({
          peopleNum,
          sampleCount,
          winRate: finiteNumber(build.winRate),
          top4Rate: finiteNumber(build.top4Rate),
          topRate: finiteNumber(build.topRate),
          avgPlacement: finiteNumber(build.avgPlacement),
          heroes: Array.isArray(build.heroes) ? build.heroes : [],
        });
      });
    });
    return builds;
  }

  function weightedValue(sum, weight) {
    return weight > 0 ? sum / weight : null;
  }

  function emptyPositionTotals() {
    return {
      samples: 0,
      builds: 0,
      topSum: 0,
      topWeight: 0,
      top4Sum: 0,
      top4Weight: 0,
      winSum: 0,
      winWeight: 0,
      avgSum: 0,
      avgWeight: 0,
    };
  }

  function accumulatePositionTotals(target, build) {
    const weight = finiteNumber(build.sampleCount) || 0;
    if (!weight) return;
    target.samples += weight;
    target.builds += 1;
    if (build.topRate !== null) {
      target.topSum += build.topRate * weight;
      target.topWeight += weight;
    }
    if (build.top4Rate !== null) {
      target.top4Sum += build.top4Rate * weight;
      target.top4Weight += weight;
    }
    if (build.winRate !== null) {
      target.winSum += build.winRate * weight;
      target.winWeight += weight;
    }
    if (build.avgPlacement !== null) {
      target.avgSum += build.avgPlacement * weight;
      target.avgWeight += weight;
    }
  }

  function choosePositionMetric(totals) {
    const samples = totals.samples || 0;
    if (samples && totals.top4Weight >= samples * 0.6) {
      return { key: "top4Rate", label: "前四率", short: "前四", deltaLabel: "相对前四率", higherIsBetter: true };
    }
    if (samples && totals.winWeight >= samples * 0.6) {
      return { key: "winRate", label: "胜率", short: "胜率", deltaLabel: "相对胜率", higherIsBetter: true };
    }
    if (samples && totals.avgWeight >= samples * 0.6) {
      return { key: "avgPlacement", label: "平均名次", short: "均名", deltaLabel: "相对名次", higherIsBetter: false };
    }
    return { key: "samples", label: "样本量", short: "样本", deltaLabel: "样本占比", higherIsBetter: true };
  }

  function positionMetricValue(totals, metricKey) {
    if (metricKey === "top4Rate") return weightedValue(totals.top4Sum, totals.top4Weight);
    if (metricKey === "winRate") return weightedValue(totals.winSum, totals.winWeight);
    if (metricKey === "avgPlacement") return weightedValue(totals.avgSum, totals.avgWeight);
    if (metricKey === "samples") return totals.samples;
    return null;
  }

  function rankPositionCells(cells, trustSamples) {
    return cells
      .filter((cell) => cell.delta !== null)
      .slice()
      .sort((a, b) => {
        const trustDiff = Number(b.samples >= trustSamples) - Number(a.samples >= trustSamples);
        if (trustDiff) return trustDiff;
        return b.delta - a.delta || b.samples - a.samples;
      });
  }

  function aggregatePositionGroup(label, key, matched, allSamples) {
    const totals = emptyPositionTotals();
    const cellMap = new Map();
    matched.forEach(({ build, position }) => {
      accumulatePositionTotals(totals, build);
      let cell = cellMap.get(position.key);
      if (!cell) {
        cell = { key: position.key, row: position.row, col: position.col, ...emptyPositionTotals() };
        cellMap.set(position.key, cell);
      }
      accumulatePositionTotals(cell, build);
    });
    const metric = choosePositionMetric(totals);
    const baseline = positionMetricValue(totals, metric.key);
    const cells = Array.from(cellMap.values()).map((cell) => {
      const value = positionMetricValue(cell, metric.key);
      let delta = null;
      if (metric.key !== "samples" && value !== null && baseline !== null) {
        delta = metric.higherIsBetter ? value - baseline : baseline - value;
      }
      return {
        key: cell.key,
        row: cell.row,
        col: cell.col,
        samples: cell.samples,
        builds: cell.builds,
        top4: weightedValue(cell.top4Sum, cell.top4Weight),
        top: weightedValue(cell.topSum, cell.topWeight),
        win: weightedValue(cell.winSum, cell.winWeight),
        avg: weightedValue(cell.avgSum, cell.avgWeight),
        value,
        delta,
        pickRate: totals.samples > 0 ? (cell.samples / totals.samples) * 100 : 0,
        raw: cell,
      };
    });
    const trustSamples = Math.max(MIN_POSITION_SAMPLE, Math.floor(totals.samples * 0.04));
    const ranked = rankPositionCells(cells, trustSamples);
    const best = ranked[0] || cells.slice().sort((a, b) => b.samples - a.samples)[0];
    return {
      key,
      label,
      metric,
      baseline,
      cells,
      cellMap: new Map(cells.map((cell) => [cell.key, cell])),
      bestKey: best?.key || "",
      totalSamples: totals.samples,
      totalBuilds: totals.builds,
      trustSamples,
      maxPick: cells.reduce((max, cell) => Math.max(max, cell.pickRate), 0),
      share: allSamples > 0 ? (totals.samples / allSamples) * 100 : 100,
      isAggregate: false,
    };
  }

  function aggregateAllPositionGroups(groups, totalSamples) {
    if (!groups.length) return null;
    const cellsByKey = new Map();
    const totalBuilds = groups.reduce((sum, group) => sum + group.totalBuilds, 0);
    groups.forEach((group) => {
      group.cells.forEach((cell) => {
        let target = cellsByKey.get(cell.key);
        if (!target) {
          target = {
            key: cell.key,
            row: cell.row,
            col: cell.col,
            ...emptyPositionTotals(),
            deltaSum: 0,
            deltaWeight: 0,
          };
          cellsByKey.set(cell.key, target);
        }
        target.samples += cell.samples;
        target.builds += cell.builds;
        [
          "topSum",
          "topWeight",
          "top4Sum",
          "top4Weight",
          "winSum",
          "winWeight",
          "avgSum",
          "avgWeight",
        ].forEach((field) => {
          target[field] += cell.raw[field];
        });
        if (cell.delta !== null) {
          target.deltaSum += cell.delta * cell.samples;
          target.deltaWeight += cell.samples;
        }
      });
    });
    const cells = Array.from(cellsByKey.values()).map((cell) => ({
      key: cell.key,
      row: cell.row,
      col: cell.col,
      samples: cell.samples,
      builds: cell.builds,
      top4: weightedValue(cell.top4Sum, cell.top4Weight),
      top: weightedValue(cell.topSum, cell.topWeight),
      win: weightedValue(cell.winSum, cell.winWeight),
      avg: weightedValue(cell.avgSum, cell.avgWeight),
      value: null,
      delta: weightedValue(cell.deltaSum, cell.deltaWeight),
      pickRate: totalSamples > 0 ? (cell.samples / totalSamples) * 100 : 0,
    }));
    const trustSamples = Math.max(MIN_POSITION_SAMPLE, Math.floor(totalSamples * 0.03));
    const ranked = rankPositionCells(cells, trustSamples);
    const best = ranked[0] || cells.slice().sort((a, b) => b.samples - a.samples)[0];
    return {
      key: "all",
      label: "全部",
      metric: { key: "relative", label: "相对表现", short: "胜率", deltaLabel: "位置胜率差", higherIsBetter: true },
      baseline: 0,
      cells,
      cellMap: new Map(cells.map((cell) => [cell.key, cell])),
      bestKey: best?.key || "",
      totalSamples,
      totalBuilds,
      trustSamples,
      maxPick: cells.reduce((max, cell) => Math.max(max, cell.pickRate), 0),
      share: 100,
      isAggregate: true,
    };
  }

  function emptyPositionView() {
    return { groups: [], all: null, totalSamples: 0, totalBuilds: 0 };
  }

  function buildPositionView(builds, targetId) {
    if (!targetId || !builds.length) return emptyPositionView();
    const matched = builds
      .map((build) => {
        const unit = build.heroes.find((entry) => String(entry.heroBaseId) === String(targetId));
        const position = parseBoardPosition(unit?.position);
        const samples = finiteNumber(build.sampleCount) || 0;
        return position && samples ? { build, position } : null;
      })
      .filter(Boolean);
    if (!matched.length) return emptyPositionView();
    const byPeople = new Map();
    matched.forEach((entry) => {
      const people = finiteNumber(entry.build.peopleNum);
      const key = people === null ? "unknown" : String(people);
      if (!byPeople.has(key)) byPeople.set(key, { people, entries: [] });
      byPeople.get(key).entries.push(entry);
    });
    const totalSamples = matched.reduce((sum, entry) => sum + entry.build.sampleCount, 0);
    const groups = Array.from(byPeople.values())
      .sort((a, b) => (a.people ?? 99) - (b.people ?? 99))
      .map((entry) =>
        aggregatePositionGroup(
          entry.people === null ? "其他" : `${entry.people}人口`,
          entry.people === null ? "unknown" : String(entry.people),
          entry.entries,
          totalSamples
        )
      )
      .filter((group) => group.totalSamples > 0);
    if (!groups.length) return emptyPositionView();
    const all = groups.length > 1 ? aggregateAllPositionGroups(groups, totalSamples) : groups[0];
    return { groups, all, totalSamples, totalBuilds: matched.length };
  }

  function currentPositionGroup() {
    if (state.positionGroupKey === "all") return state.positionAll || state.positionGroups[0] || null;
    return state.positionGroups.find((group) => group.key === state.positionGroupKey) || state.positionAll || state.positionGroups[0] || null;
  }

  function formatDeltaPercent(value) {
    const number = finiteNumber(value);
    if (number === null) return "--";
    const safe = Math.abs(number) < 0.05 ? 0 : number;
    return `${safe > 0 ? "+" : ""}${safe.toFixed(1)}%`;
  }

  function positionDeltaClass(value) {
    const number = finiteNumber(value);
    if (number === null || Math.abs(number) < 0.05) return "neutral";
    return number > 0 ? "positive" : "negative";
  }

  function resetPositionView() {
    state.positionGroups = [];
    state.positionAll = null;
    state.positionGroupKey = "all";
    state.positionFocusKey = "";
  }

  function ensurePositionData(session = activeSession) {
    if (!root || !hero || session !== activeSession) return;
    const finish = () => {
      if (session !== activeSession) return;
      state.positionSettled = true;
      syncLoading();
    };
    if (!hero.datajHeroId) {
      resetPositionView();
      state.positionStatus = "done";
      state.positionError = "暂无可用站位数据";
      renderPositionPanel();
      finish();
      return;
    }
    if (state.positionStatus === "loading" || state.positionStatus === "done") return;
    state.positionStatus = "loading";
    renderPositionPanel();

    const run = () => {
      if (session !== activeSession) return;
      const comps = relatedComps()
        .filter((comp) => comp.compId)
        .slice()
        .sort((a, b) => (finiteNumber(b.sampleCount) || 0) - (finiteNumber(a.sampleCount) || 0))
        .slice(0, 6);
      if (!comps.length) {
        resetPositionView();
        state.positionStatus = "done";
        state.positionError = "暂无关联阵容站位样本";
        renderPositionPanel();
        finish();
        return;
      }

      Promise.allSettled(
        comps.map((comp) =>
          fetchApi(`/comp/${encodeURIComponent(comp.compId)}/battle-builds?${API_QUERY}`).then((payload) => ({
            compId: String(comp.compId),
            groups: Array.isArray(payload?.data) ? payload.data : [],
          }))
        )
      )
        .then((results) => {
          if (session !== activeSession) return;
          const builds = [];
          results.forEach((result) => {
            if (result.status !== "fulfilled") return;
            flattenBattleBuilds(result.value.groups).forEach((build) => {
              builds.push({ ...build, compId: result.value.compId });
            });
          });
          state.positionCompCount = results.filter((result) => result.status === "fulfilled").length;
          const view = buildPositionView(builds, hero.datajHeroId);
          state.positionGroups = view.groups;
          state.positionAll = view.all;
          state.positionGroupKey = "all";
          state.positionFocusKey = view.all?.bestKey || "";
          state.positionStatus = "done";
          state.positionError = view.totalSamples ? "" : "暂无可用的真实站位样本";
          renderPositionPanel();
          finish();
        })
        .catch(() => {
          if (session !== activeSession) return;
          resetPositionView();
          state.positionStatus = "done";
          state.positionError = "站位数据加载失败，请稍后刷新重试。";
          renderPositionPanel();
          finish();
        });
    };

    if (state.corePromise) {
      state.corePromise.finally(() => {
        if (session === activeSession) run();
      });
    } else {
      run();
    }
  }

  function renderPositionFocus(key) {
    const position = parseBoardPosition(key);
    if (!position) return "";
    const group = currentPositionGroup();
    const stat = group?.cellMap?.get(key);
    const defaults = heroDefaultPositions();
    const defaultInfo = defaults.get(key);
    const defaultNote = defaultInfo?.comps?.length
      ? `默认阵容：${defaultInfo.comps.slice(0, 3).join("、")}`
      : "";

    if (!stat) {
      return `
        <div class="hd-hex-focus-line">
          <strong>${position.row}排${position.col}列</strong>
          <span>该位置暂无站位样本</span>
          ${defaultNote ? `<span>${escapeHtml(defaultNote)}</span>` : ""}
        </div>`;
    }

    const lowSample = group.cells.length > 1 && stat.samples < group.trustSamples;
    const deltaClass = positionDeltaClass(stat.delta);
    const deltaBlock =
      group.metric.key === "samples"
        ? ""
        : `<span>${escapeHtml(group.metric.deltaLabel)} <b class="${deltaClass}">${formatDeltaPercent(stat.delta)}</b></span>`;
    return `
      <div class="hd-hex-focus-line">
        <strong>${position.row}排${position.col}列</strong>
        ${deltaBlock}
        <span>登场率 <b>${formatPercent(stat.pickRate, 1)}</b></span>
        <span>样本 <b>${formatInteger(stat.samples)}</b></span>
        <span><b>${stat.builds}</b> 套构筑</span>
        ${lowSample ? "<em>样本偏少</em>" : ""}
      </div>
      ${defaultNote ? `<p class="hd-hex-focus-note">${escapeHtml(defaultNote)}</p>` : ""}`;
  }

  function positionMetricNote(group) {
    if (!group?.totalSamples) return "暂无可用站位样本";
    if (group.isAggregate) return "按全部人口样本聚合，位置差值为各人口组同口径相对均值的加权结果";
    if (group.metric.key === "top4Rate") return `按${group.label}样本聚合，显示该站位前四率相对同人口均值的差值`;
    if (group.metric.key === "winRate") return `按${group.label}样本聚合，显示该站位胜率相对同人口均值的差值`;
    if (group.metric.key === "avgPlacement") return `按${group.label}样本聚合，正数表示平均名次更靠前`;
    return `按${group.label}样本统计站位登场占比`;
  }

  function renderPositionGroupTabs(group) {
    if (state.positionGroups.length <= 1 || !state.positionAll) return "";
    const entries = [
      { key: "all", label: "全部", share: 100 },
      ...state.positionGroups.map((entry) => ({ key: entry.key, label: entry.label, share: entry.share })),
    ];
    return `
      <div class="hd-hex-groups" role="tablist" aria-label="站位人口分组">
        ${entries
          .map(
            (entry) => `
              <button class="hd-hex-group${group?.key === entry.key ? " is-active" : ""}" type="button" role="tab"
                aria-selected="${group?.key === entry.key}" data-pos-group="${escapeHtml(entry.key)}">
                <span>${escapeHtml(entry.label)}</span>
                <small>${entry.share.toFixed(2)}%</small>
              </button>`
          )
          .join("")}
      </div>`;
  }

  function renderHexCell(row, col, group, focusKey) {
    const key = `${row},${col}`;
    const stat = group?.cellMap?.get(key);
    const classes = ["hd-hex-cell"];
    let edge = "rgba(255,255,255,0.11)";
    let inner = `<span class="hd-hex-empty">—</span>`;
    let title = `${row}排${col}列 · 暂无样本`;
    if (stat) {
      const heat = group.maxPick > 0 ? Math.min(1, Math.pow(stat.pickRate / group.maxPick, 0.55)) : 0;
      edge =
        heat >= 0.32
          ? `rgba(214, 187, 112, ${(0.32 + heat * 0.48).toFixed(2)})`
          : `rgba(255,255,255,${(0.12 + heat * 0.14).toFixed(2)})`;
      const lowSample = group.cells.length > 1 && stat.samples < group.trustSamples;
      const deltaClass = positionDeltaClass(stat.delta);
      const deltaText =
        group.metric.key === "samples" ? formatCount(stat.samples) : formatDeltaPercent(stat.delta);
      const deltaLabel = group.metric.key === "samples" ? "样本" : group.metric.short;
      classes.push("has-data");
      if (group.bestKey === key) classes.push("is-best");
      if (lowSample) classes.push("is-low-sample");
      if (key === focusKey) classes.push("is-selected");
      inner = `
        <span class="hd-hex-delta ${deltaClass}">${escapeHtml(deltaText)}</span>
        <span class="hd-hex-label">${escapeHtml(deltaLabel)}</span>
        <span class="hd-hex-pick">${escapeHtml(formatPercent(stat.pickRate, 1))}</span>
        <span class="hd-hex-label">登场率</span>`;
      title = [
        `${row}排${col}列`,
        stat.delta !== null ? `${group.metric.deltaLabel} ${formatDeltaPercent(stat.delta)}` : "",
        `登场率 ${formatPercent(stat.pickRate, 1)}`,
        `样本 ${formatInteger(stat.samples)} · ${stat.builds} 套构筑`,
        stat.top4 !== null ? `前四率 ${formatPercent(stat.top4)}` : "",
        stat.top !== null ? `登顶率 ${formatPercent(stat.top)}` : "",
        stat.win !== null ? `胜率 ${formatPercent(stat.win)}` : "",
        stat.avg !== null ? `平均名次 ${formatPlace(stat.avg)}` : "",
        lowSample ? "样本偏少，仅供参考" : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    return `
      <button class="${classes.join(" ")}" type="button" role="gridcell" data-pos-key="${key}"
        style="--hex-edge:${edge}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">
        <span class="hd-hex-inner">${inner}</span>
      </button>`;
  }

  function renderPositionPanel() {
    const panel = root?.querySelector("#panel-position");
    if (!panel) return;

    if (state.positionStatus === "idle" || state.positionStatus === "loading") {
      panel.innerHTML = `
        <section class="hd-hex-panel">
          <div class="hd-side-section-head">
            <h3>棋子站位</h3>
            <p>正在读取相关阵容的真实站位样本…</p>
          </div>
          <div class="hd-skeleton hd-hex-skeleton"><span></span></div>
        </section>`;
      return;
    }

    const group = currentPositionGroup();
    const groupTabs = renderPositionGroupTabs(group);
    const focusKey =
      state.positionFocusKey || group?.bestKey || Array.from(heroDefaultPositions().keys())[0] || "1,4";
    state.positionFocusKey = focusKey;
    const rows = [];
    for (let row = 1; row <= ROW_COUNT; row += 1) {
      const cells = [];
      for (let col = 1; col <= COL_COUNT; col += 1) {
        cells.push(renderHexCell(row, col, group, focusKey));
      }
      rows.push(`<div class="hd-hex-row${row % 2 === 0 ? " is-right" : ""}" role="row">${cells.join("")}</div>`);
    }
    const summary = group?.totalSamples
      ? `${formatInteger(group.totalBuilds)} 套构筑 · ${formatCount(group.totalSamples)} 样本`
      : "暂无站位样本";
    const error = state.positionError ? `<p class="hd-hex-error">${escapeHtml(state.positionError)}</p>` : "";

    panel.innerHTML = `
      <section class="hd-hex-panel">
        <div class="hd-side-section-head">
          <h3>棋子站位</h3>
          <p>${escapeHtml(positionMetricNote(group))} · ${escapeHtml(summary)}</p>
        </div>
        ${groupTabs}
        ${error}
        <div class="hd-hex-board-wrap">
          <div class="hd-hex-board" role="grid" aria-label="${escapeHtml(hero.name)} 4×7 站位胜率棋盘">${rows.join("")}</div>
        </div>
        <div class="hd-hex-legend">
          <span><i class="positive"></i>绿色高于同组均值</span>
          <span><i class="negative"></i>红色低于同组均值</span>
          <span>边框越亮表示登场率越高</span>
          <span>上排为前排</span>
        </div>
        <div class="hd-hex-focus" id="hdPositionFocus">${renderPositionFocus(focusKey)}</div>
      </section>`;
  }

  function toggleCombo(id) {
    state.expandedComboId = state.expandedComboId === id ? "" : id;
    root?.querySelectorAll(".hd-combo-card[data-combo-id]").forEach((card) => {
      const active = card.dataset.comboId === state.expandedComboId;
      card.classList.toggle("is-expanded", active);
      const button = card.querySelector("[data-combo-toggle]");
      if (button) button.setAttribute("aria-expanded", String(active));
    });
  }

  function setPositionGroup(key) {
    if (key !== "all" && !state.positionGroups.some((group) => group.key === key)) return;
    state.positionGroupKey = key;
    const group = currentPositionGroup();
    state.positionFocusKey = group?.bestKey || "";
    renderPositionPanel();
  }

  function updatePositionFocus(key, persist = false) {
    if (persist) state.positionFocusKey = key;
    const container = root?.querySelector("#hdPositionFocus");
    if (container) container.innerHTML = renderPositionFocus(key);
    if (persist) {
      root?.querySelectorAll(".hd-hex-cell[data-pos-key]").forEach((cell) => {
        cell.classList.toggle("is-selected", cell.dataset.posKey === key);
      });
    }
  }

  function bindEvents() {
    if (!root || root.dataset.heroDetailEvents === "1") return;
    root.dataset.heroDetailEvents = "1";
    root.addEventListener("click", (event) => {
      if (!state || !root) return;
      const comboButton = event.target.closest?.("[data-combo-toggle]");
      if (comboButton) {
        toggleCombo(comboButton.dataset.comboToggle);
        return;
      }
      const groupButton = event.target.closest?.("[data-pos-group]");
      if (groupButton) {
        setPositionGroup(groupButton.dataset.posGroup);
        return;
      }
      const cell = event.target.closest?.("[data-pos-key]");
      if (cell) updatePositionFocus(cell.dataset.posKey, true);
    });

    root.addEventListener("pointerover", (event) => {
      if (!state || !root) return;
      const cell = event.target.closest?.("[data-pos-key]");
      if (cell) updatePositionFocus(cell.dataset.posKey);
    });

    root.addEventListener("focusin", (event) => {
      if (!state || !root) return;
      const cell = event.target.closest?.("[data-pos-key]");
      if (cell) updatePositionFocus(cell.dataset.posKey);
    });
  }

  function loadCoreData(session = activeSession) {
    if (!hero.datajHeroId) {
      state.combosLoaded = true;
      state.coreSettled = true;
      state.corePromise = Promise.resolve();
      syncLoading();
      return state.corePromise;
    }
    const base = `/stats/hero/${encodeURIComponent(hero.datajHeroId)}`;
    const detailPromise = fetchApi(`${base}/detail?${API_QUERY}`)
      .then((payload) => {
        if (session !== activeSession) return;
        state.detail = payload?.data || null;
        renderHeader();
      })
      .catch(() => {
        if (session !== activeSession) return;
        renderHeader();
      });
    const combosPromise = fetchApi(`${base}/three-equip-combos?${API_QUERY}`)
      .then((payload) => {
        if (session !== activeSession) return;
        state.combos = Array.isArray(payload?.data) ? payload.data : [];
        state.combosLoaded = true;
        renderItemsPanel();
      })
      .catch(() => {
        if (session !== activeSession) return;
        state.combosLoaded = true;
        state.combosError = true;
        renderItemsPanel();
      });
    const compsPromise = fetchApi(`${base}/comps?${API_QUERY}`)
      .then((payload) => {
        if (session !== activeSession) return;
        state.comps = Array.isArray(payload?.data) ? payload.data : [];
      })
      .catch(() => {});
    state.corePromise = Promise.allSettled([detailPromise, combosPromise, compsPromise]).then(() => {
      if (session !== activeSession) return;
      state.coreSettled = true;
      syncLoading();
    });
    return state.corePromise;
  }

  function cancel() {
    activeSession += 1;
    cancelRequests();
    if (!root) return;
    root.setAttribute("aria-busy", "false");
    const indicator = root.querySelector("#heroDetailLoading");
    if (indicator) indicator.hidden = true;
  }

  function mount(container, ref, options = {}) {
    if (!container) return false;
    activeSession += 1;
    const session = activeSession;
    cancelRequests();
    root = container;
    backBtn = options.standalone ? document.querySelector("#heroBackBtn") : null;
    refreshDataSources();
    hero = resolveHero(ref === undefined || ref === null ? window.location.search : ref);
    state = createInitialState();

    if (!hero) {
      if (options.standalone) {
        renderNotFound();
      } else {
        root.setAttribute("aria-busy", "false");
        root.innerHTML = `
          <div class="hd-page-empty">
            <h1>没有找到这个棋子</h1>
            <p>请重新选择弈子。</p>
          </div>`;
      }
      return false;
    }

    if (options.standalone) {
      bindBackButton();
      decorateInternalLinks();
      document.title = `${hero.name} 棋子详情 · 泽铲图鉴`;
    }

    root.setAttribute("aria-busy", "true");
    root.innerHTML = `
      <div class="drawer-loading-strip" id="heroDetailLoading" role="status" aria-live="polite">
        <span class="drawer-loading-spinner" aria-hidden="true"></span>
        <span class="drawer-loading-copy">
          <strong>正在加载棋子装备与站位…</strong>
          <small>读取三件套胜率、站位与对局样本</small>
        </span>
      </div>
      <div class="hero-detail-head" id="heroDetailHead"></div>
      <section class="hero-detail-content" id="panel-items" aria-label="棋子装备与站位"></section>`;
    renderHeader();
    bindEvents();
    loadCoreData(session);
    renderItemsPanel();
    ensurePositionData(session);
    syncLoading();
    return true;
  }

  window.JCC_HERO_DETAIL = {
    mount,
    resolveHero,
    cancel,
  };

  const standaloneRoot = document.querySelector("#heroDetailRoot");
  if (standaloneRoot) {
    mount(standaloneRoot, window.location.search, { standalone: true });
  }
})();
