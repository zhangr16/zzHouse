(function () {
  "use strict";

  let DATA = window.JCC_DATA || { heroes: [], items: [] };
  let LINEUPS = window.JCC_LINEUP_DATA || { comps: [] };
  let MAOMI = window.JCC_MAOMI_DATA || { catalog: {}, stats: {}, unitEquip: {}, insights: {} };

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
  const BUILD_FILTER_TABS = [
    { key: "all", label: "全部" },
    { key: "standard", label: "常规" },
    { key: "artifact", label: "含神器" },
    { key: "emblem", label: "含纹章" },
  ];
  const BUILD_TIER_RANK = { S: 5, A: 4, B: 3, C: 2, D: 1 };
  const BUILD_SORT_DEFAULT_DIR = {
    tier: "desc",
    avgPlacement: "asc",
    placementDelta: "asc",
    playRate: "desc",
    sampleCount: "desc",
  };
  const EQUIP_TYPE_LABELS = {
    artifact: "神器",
    emblem: "纹章",
    radiant: "光明",
  };
  const SPECIAL_EQUIP_TYPES = new Set(Object.keys(EQUIP_TYPE_LABELS));

  let root = null;
  let backBtn = null;
  let hero = null;
  let itemCatalog = { byId: new Map(), byName: new Map() };
  let specialEquipTypeByNorm = new Map();
  let state = null;
  let activeSession = 0;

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

  function skillValueClasses(raw, start, end) {
    const direct = raw.slice(end, end + 32).match(/^\s*[（(]?\s*((?:【(?:AD|AP|HP|ARMOR|MR)】)+)/);
    let tags = direct ? direct[1] : "";
    if (!tags) {
      const before = raw.slice(Math.max(0, start - 3), start);
      if (/[\[［]\s*$/.test(before)) {
        const bracketPos = Math.max(raw.lastIndexOf("[", start), raw.lastIndexOf("［", start));
        const prefix = raw.slice(0, bracketPos);
        const boundary = Math.max(
          prefix.lastIndexOf("。"),
          prefix.lastIndexOf("；"),
          prefix.lastIndexOf(";"),
          prefix.lastIndexOf("]"),
          prefix.lastIndexOf("］")
        );
        tags = prefix.slice(boundary + 1);
      }
    }
    const hasAd = tags.includes("【AD】");
    const hasAp = tags.includes("【AP】");
    const hasHp = tags.includes("【HP】");
    const types = [];
    if (hasAd) types.push("ad");
    if (hasAp) types.push("ap");
    if (hasHp) types.push("hp");
    if (!types.length) return "";
    if (types.length === 1) return `is-${types[0]}`;
    return `is-mixed is-${types.join("-")}`;
  }

  function highlightSkillValues(value) {
    const raw = String(value == null ? "" : value);
    const pattern = /【(?:AD|AP|HP)】|\d+(?:\.\d+)?%?(?:\s*[\/／]\s*\d+(?:\.\d+)?%?)+/g;
    let html = "";
    let lastIndex = 0;
    let match;
    while ((match = pattern.exec(raw))) {
      html += escapeHtml(raw.slice(lastIndex, match.index));
      const token = match[0];
      if (token === "【AD】") {
        html += '<span class="hd-skill-tag is-ad">【AD】</span>';
      } else if (token === "【AP】") {
        html += '<span class="hd-skill-tag is-ap">【AP】</span>';
      } else if (token === "【HP】") {
        html += '<span class="hd-skill-tag is-hp">【HP】</span>';
      } else {
        const valueClasses = skillValueClasses(raw, match.index, match.index + token.length);
        html += valueClasses
          ? `<span class="hd-skill-value ${valueClasses}">${escapeHtml(token)}</span>`
          : escapeHtml(token);
      }
      lastIndex = match.index + match[0].length;
    }
    return html + escapeHtml(raw.slice(lastIndex));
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

  function maomiHeroName(name) {
    const normalized = normalize(name);
    if (normalized === normalize("塔莉娅")) return "塔莉垭";
    if (normalized === normalize("塔莉垭")) return "塔莉娅";
    return String(name || "");
  }

  function maomiItemName(name) {
    const normalized = normalize(name);
    if (normalized === normalize("巨人捕手")) return "巨人杀手";
    if (normalized === normalize("巨人杀手")) return "巨人捕手";
    if (normalized === normalize("死亡之蔑")) return "死亡蔑视";
    if (normalized === normalize("死亡蔑视")) return "死亡之蔑";
    if (normalized === normalize("制作人纹章")) return "音乐制作人纹章";
    if (normalized === normalize("音乐制作人纹章")) return "制作人纹章";
    return String(name || "");
  }

  function maomiItemType(category) {
    if (category === "artifact" || category === "special") return "artifact";
    if (category === "emblem") return "emblem";
    if (category === "radiant") return "radiant";
    return "standard";
  }

  function maomiUnitStat(name) {
    const targets = [name, maomiHeroName(name)].filter(Boolean).map((value) => normalize(value));
    if (!targets.length) return null;
    return (
      (MAOMI?.stats?.units || []).find((entry) =>
        [entry?.name, entry?.entity_id, maomiHeroName(entry?.name)]
          .filter(Boolean)
          .some((value) => targets.includes(normalize(value)))
      ) || null
    );
  }

  function maomiCatalogUnit(name) {
    const targets = [name, maomiHeroName(name)].filter(Boolean).map((value) => normalize(value));
    if (!targets.length) return null;
    return (
      (MAOMI?.catalog?.units || []).find((entry) =>
        [entry?.name, entry?.id, maomiHeroName(entry?.name)]
          .filter(Boolean)
          .some((value) => targets.includes(normalize(value)))
      ) || null
    );
  }

  function maomiUnitEquipEntry(name) {
    const units = MAOMI?.unitEquip?.units || {};
    if (!name) return null;
    if (units[name]) return units[name];
    const alias = maomiHeroName(name);
    if (units[alias]) return units[alias];
    const targets = [name, alias].filter(Boolean).map((value) => normalize(value));
    const key = Object.keys(units).find(
      (entry) => targets.includes(normalize(entry)) || targets.includes(normalize(maomiHeroName(entry)))
    );
    return key ? units[key] : null;
  }

  function buildItemCatalog() {
    const byId = new Map();
    const byName = new Map();
    (MAOMI?.catalog?.items || []).forEach((item) => {
      if (!item) return;
      const id = String(item.id || "");
      const type = maomiItemType(item.category);
      const record = {
        id,
        name: item.name || "",
        icon: item.icon || "",
        effect: item.desc || "",
        category: item.category,
        type,
        typeLabel: EQUIP_TYPE_LABELS[type] || "",
      };
      if (id) byId.set(id, record);
      [record.name, maomiItemName(record.name)].filter(Boolean).forEach((name) => {
        const key = normalize(name);
        if (key && !byName.has(key)) byName.set(key, record);
      });
    });
    return { byId, byName };
  }

  function buildSpecialEquipTypeMap() {
    const map = new Map();
    (MAOMI?.catalog?.items || []).forEach((item) => {
      if (!item?.name) return;
      const type = maomiItemType(item.category);
      if (!SPECIAL_EQUIP_TYPES.has(type)) return;
      [item.name, maomiItemName(item.name)].forEach((name) => map.set(normalize(name), type));
    });
    return map;
  }

  function refreshDataSources() {
    DATA = window.JCC_DATA || { heroes: [], items: [] };
    LINEUPS = window.JCC_LINEUP_DATA || { comps: [] };
    MAOMI = window.JCC_MAOMI_DATA || { catalog: {}, stats: {}, unitEquip: {}, insights: {} };
    specialEquipTypeByNorm = buildSpecialEquipTypeMap();
    itemCatalog = buildItemCatalog();
  }

  function requestedFromParams(params) {
    return {
      hero: params.get("hero") || "",
      key: params.get("key") || "",
      name: params.get("name") || "",
    };
  }

  function normalizeRequestedRef(ref) {
    const empty = { hero: "", key: "", name: "" };
    if (ref instanceof URLSearchParams) return requestedFromParams(ref);
    if (typeof ref === "string") {
      const raw = ref.trim();
      if (!raw) return empty;
      if (/^(?:https?:|hero-detail\.html|\?)/.test(raw) || raw.includes("hero=")) {
        const queryIndex = raw.indexOf("?");
        return requestedFromParams(new URLSearchParams(queryIndex >= 0 ? raw.slice(queryIndex + 1) : raw));
      }
      return { hero: raw, key: "", name: raw };
    }
    if (!ref || typeof ref !== "object") return empty;

    const element = ref.nodeType === 1 ? ref : null;
    const href = element?.getAttribute?.("href") || ref.href || ref.url || "";
    const parsed = href ? normalizeRequestedRef(href) : empty;
    const dataset = element?.dataset || {};
    return {
      hero: String(dataset.heroId || ref.hero || ref.id || ref.heroId || parsed.hero || ""),
      key: String(dataset.heroKey || ref.key || parsed.key || ""),
      name: String(dataset.heroName || ref.name || ref.heroName || parsed.name || ""),
    };
  }

  function findLocalHero(requested) {
    const heroes = DATA.heroes || [];
    const direct = heroes.find(
      (unit) =>
        (requested.hero && String(unit.id) === requested.hero) ||
        (requested.key && String(unit.key) === requested.key)
    );
    if (direct) return direct;
    const nameTargets = [requested.hero, requested.name].filter(Boolean).map((value) => normalize(value));
    if (!nameTargets.length) return null;
    return (
      heroes.find((unit) =>
        [unit.name, maomiHeroName(unit.name)]
          .filter(Boolean)
          .some((value) => nameTargets.includes(normalize(value)))
      ) || null
    );
  }

  function findLineupUnit(requested) {
    const nameTargets = [requested.hero, requested.name].filter(Boolean).map((value) => normalize(value));
    for (const comp of LINEUPS.comps || []) {
      const found = (comp.units || []).find((unit) => {
        if (
          (requested.hero && String(unit.id) === requested.hero) ||
          (requested.key && String(unit.key) === requested.key)
        ) {
          return true;
        }
        if (!nameTargets.length) return false;
        return [unit.name, maomiHeroName(unit.name)]
          .filter(Boolean)
          .some((value) => nameTargets.includes(normalize(value)));
      });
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
    const name = local?.name || lineupUnit?.name || source.name || requested.name || requested.hero || "";
    if (!local && !lineupUnit && !name) return null;

    const unitStat = maomiUnitStat(name);
    const catalogUnit = maomiCatalogUnit(name);
    const traits = Array.isArray(catalogUnit?.traits)
      ? catalogUnit.traits
      : Array.isArray(local?.traits)
        ? local.traits
        : Array.isArray(lineupUnit?.traits)
          ? lineupUnit.traits
          : [];
    const unitTop4 = finiteNumber(unitStat?.top4_rate);
    const unitWin = finiteNumber(unitStat?.win_rate);
    const unitPick = finiteNumber(unitStat?.appearance_rate);
    return {
      id: String(local?.id || lineupUnit?.id || source.id || requested.hero || ""),
      key: String(local?.key || lineupUnit?.key || source.key || requested.key || ""),
      name,
      nickname: local?.nickname || source.nickname || "",
      title: local?.title || source.title || "",
      cost: Number(catalogUnit?.cost ?? local?.cost ?? lineupUnit?.cost ?? source.cost ?? 0),
      role:
        local?.role ||
        source.role ||
        (catalogUnit?.cost || lineupUnit?.cost
          ? `${catalogUnit?.cost || lineupUnit?.cost} 费特殊单位`
          : "特殊单位"),
      roleKey: local?.roleKey || source.roleKey || "",
      traits,
      skillName: catalogUnit?.skillName || local?.skillName || source.skillName || "",
      skill: catalogUnit?.skillDesc || local?.skill || source.skill || "",
      img: catalogUnit?.icon || local?.img || lineupUnit?.img || source.img || "",
      stats: {
        top4: unitTop4 === null ? null : unitTop4 * 100,
        win: unitWin === null ? null : unitWin * 100,
        avg: finiteNumber(unitStat?.avg_placement),
        count: finiteNumber(unitStat?.samples),
        pick: unitPick === null ? null : unitPick * 100,
        source: "MaomiTFT",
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
      comboFilter: "all",
      comboQuery: "",
      comboSortKey: "tier",
      comboSortDir: "desc",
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

  function syncLoading() {
    if (!root || !hero || !state) return;
    state.loading = false;
    root.setAttribute("aria-busy", "false");
    const indicator = root.querySelector("#heroDetailLoading");
    if (indicator) indicator.hidden = true;
  }

  function resolveEquipType(types, names) {
    for (const rawType of types) {
      const type = String(rawType || "").toLowerCase();
      if (SPECIAL_EQUIP_TYPES.has(type)) return type;
    }
    for (const name of names) {
      if (!name) continue;
      const knownType = specialEquipTypeByNorm.get(normalize(name));
      if (knownType) return knownType;
    }
    const name = names.find(Boolean) || "";
    if (/纹章$/.test(name)) return "emblem";
    if (/^光明/.test(name)) return "radiant";
    return "standard";
  }

  function resolveEquip(equip) {
    const id = String(equip?.id ?? equip?.equipId ?? "");
    const rawName = equip?.name || equip?.localName || "";
    const local =
      itemCatalog.byId.get(id) ||
      itemCatalog.byName.get(normalize(rawName)) ||
      itemCatalog.byName.get(normalize(maomiItemName(rawName))) ||
      {};
    const name = rawName || local.name || "装备";
    const type = resolveEquipType(
      [equip?.type, local.type],
      [rawName, local.name, local.localName, maomiItemName(rawName)]
    );
    return {
      id,
      name,
      icon: local.icon || equip?.icon || equip?.picture || "",
      effect: local.effect || equip?.effect || "装备效果以游戏内说明为准。",
      type,
      typeLabel: EQUIP_TYPE_LABELS[type] || "",
    };
  }

  function heroStatsSnapshot() {
    return {
      top4: firstFinite(hero.stats.top4),
      win: firstFinite(hero.stats.win),
      avg: firstFinite(hero.stats.avg),
      count: firstFinite(hero.stats.count),
      pick: firstFinite(hero.stats.pick),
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
      ? `<p class="hd-skill" title="${escapeHtml(hero.skill)}"><b>${escapeHtml(hero.skillName || "技能")}</b>${highlightSkillValues(hero.skill)}</p>`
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
    if (hero.key && String(unit.key || "") === hero.key) return true;
    if (hero.id && String(unit.id || "") === hero.id) return true;
    const names = new Set(
      [hero.name, maomiHeroName(hero.name)].filter(Boolean).map((value) => normalize(value))
    );
    return [unit.name, maomiHeroName(unit.name)]
      .filter(Boolean)
      .some((value) => names.has(normalize(value)));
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

  function comboEquipDetail(equip) {
    return `
      <article class="hd-equip-detail${equip.type !== "standard" ? ` is-${equip.type}` : ""}">
        ${equipImageHtml(equip)}
        <div>
          <strong>${escapeHtml(equip.name)}${equip.typeLabel ? `<em>${escapeHtml(equip.typeLabel)}</em>` : ""}</strong>
          <p>${escapeHtml(equip.effect)}</p>
        </div>
      </article>`;
  }

  function buildEquipMarkup(equip) {
    const typeClass = equip.type !== "standard" ? ` is-${equip.type}` : "";
    const heading = [equip.typeLabel, equip.name].filter(Boolean).join(" · ");
    const title = [heading, equip.effect].filter(Boolean).join("\n");
    const icon = equip.icon
      ? `<img src="${escapeHtml(equip.icon)}" alt="${escapeHtml(equip.name)}" loading="lazy">`
      : `<i>${escapeHtml(equip.name.slice(0, 1))}</i>`;
    return `<span class="hd-build-equip${typeClass}" title="${escapeHtml(title)}">${icon}</span>`;
  }

  function decorateBuildCombo(combo, index) {
    const equips = (combo?.equips || []).map(resolveEquip);
    const id = String(combo?.id || index);
    const tier = String(combo?.tier || "").toUpperCase();
    const searchText = normalize(
      [id, tier, ...equips.flatMap((equip) => [equip.name, equip.typeLabel, equip.id])].join(" ")
    );
    return { combo, equips, id, tier, index, searchText };
  }

  function buildFilterFlags(entry) {
    const types = new Set(entry.equips.map((equip) => equip.type));
    return {
      hasArtifact: types.has("artifact"),
      hasEmblem: types.has("emblem"),
    };
  }

  function buildFilterCounts(entries) {
    const counts = { all: entries.length, standard: 0, artifact: 0, emblem: 0 };
    entries.forEach((entry) => {
      const { hasArtifact, hasEmblem } = buildFilterFlags(entry);
      if (!hasArtifact && !hasEmblem) counts.standard += 1;
      if (hasArtifact) counts.artifact += 1;
      if (hasEmblem) counts.emblem += 1;
    });
    return counts;
  }

  function filteredBuildEntries(entries) {
    const query = normalize(state.comboQuery);
    return entries.filter((entry) => {
      const { hasArtifact, hasEmblem } = buildFilterFlags(entry);
      if (state.comboFilter === "standard" && (hasArtifact || hasEmblem)) return false;
      if (state.comboFilter === "artifact" && !hasArtifact) return false;
      if (state.comboFilter === "emblem" && !hasEmblem) return false;
      if (query && !entry.searchText.includes(query)) return false;
      return true;
    });
  }

  function buildSortValue(entry, key) {
    const combo = entry.combo;
    if (key === "tier") return BUILD_TIER_RANK[entry.tier] ?? null;
    if (key === "avgPlacement") return finiteNumber(combo?.avgPlacement);
    if (key === "placementDelta") return finiteNumber(combo?.placementDelta);
    if (key === "playRate") return finiteNumber(combo?.playRate);
    if (key === "sampleCount") return finiteNumber(combo?.sampleCount);
    return null;
  }

  function compareBuildEntries(a, b) {
    const key = state.comboSortKey;
    const aValue = buildSortValue(a, key);
    const bValue = buildSortValue(b, key);
    if (aValue === null && bValue !== null) return 1;
    if (aValue !== null && bValue === null) return -1;
    if (aValue !== null && bValue !== null && aValue !== bValue) {
      const difference = state.comboSortDir === "asc" ? aValue - bValue : bValue - aValue;
      if (difference) return difference;
    }
    const sampleDifference =
      (finiteNumber(b.combo?.sampleCount) || 0) - (finiteNumber(a.combo?.sampleCount) || 0);
    if (sampleDifference) return sampleDifference;
    const placeDifference =
      (finiteNumber(a.combo?.avgPlacement) ?? 99) - (finiteNumber(b.combo?.avgPlacement) ?? 99);
    if (placeDifference) return placeDifference;
    return a.index - b.index;
  }

  function buildSortHeader(key, label, className = "") {
    const active = state.comboSortKey === key;
    const arrow = active ? (state.comboSortDir === "asc" ? "↑" : "↓") : "↕";
    const ariaSort = active ? (state.comboSortDir === "asc" ? "ascending" : "descending") : "none";
    return `
      <th scope="col" class="${className}" aria-sort="${ariaSort}">
        <button class="hd-build-sort${active ? " is-active" : ""}" type="button" data-build-sort="${key}">
          <span>${escapeHtml(label)}</span><i aria-hidden="true">${arrow}</i>
        </button>
      </th>`;
  }

  function buildPlaceTone(value) {
    const place = finiteNumber(value);
    if (place === null) return "neutral";
    if (place <= 3.6) return "great";
    if (place <= 4.1) return "good";
    if (place <= 4.6) return "mid";
    if (place <= 5.1) return "poor";
    return "bad";
  }

  function buildTierFor(value) {
    const place = finiteNumber(value);
    if (place === null) return "";
    if (place <= 3.6) return "S";
    if (place <= 4.1) return "A";
    if (place <= 4.6) return "B";
    if (place <= 5.1) return "C";
    return "D";
  }

  function renderBuildRow(entry) {
    const combo = entry.combo;
    const equips = entry.equips;
    const expanded = state.expandedComboId === entry.id;
    const tier = entry.tier;
    const tierColor = TIER_COLORS[tier] || "#7b8499";
    const tierMarkup = tier
      ? `<span class="hd-build-tier" style="--tier-color:${tierColor}">${escapeHtml(tier)}</span>`
      : '<span class="hd-build-muted">--</span>';
    const place = finiteNumber(combo?.avgPlacement);
    const delta = finiteNumber(combo?.placementDelta);
    const deltaClass = delta === null ? "neutral" : delta < 0 ? "good" : delta > 0 ? "bad" : "neutral";
    const playRate = finiteNumber(combo?.playRate);
    const sampleCount = finiteNumber(combo?.sampleCount);
    const buildNames = equips.map((equip) => equip.name).join(" + ");
    const row = `
      <tr class="hd-build-row${expanded ? " is-expanded" : ""}" data-build-row="${escapeHtml(entry.id)}">
        <td class="hd-build-items-cell">
          <button class="hd-build-stack" type="button" data-build-toggle="${escapeHtml(entry.id)}"
            aria-expanded="${expanded}" aria-label="查看 ${escapeHtml(buildNames)} 装备效果">
            ${equips.map(buildEquipMarkup).join("")}
          </button>
        </td>
        <td class="hd-build-tier-cell">${tierMarkup}</td>
        <td class="hd-build-place hd-build-place-${buildPlaceTone(place)}">${formatPlace(place)}</td>
        <td class="hd-build-delta ${deltaClass}" title="相对该弈子平均名次的变化，负值更好">${formatDelta(delta)}</td>
        <td class="hd-build-win">${formatPercent(playRate)}</td>
        <td class="hd-build-frequency">
          <b>${formatInteger(sampleCount)}</b>
          <small>样本</small>
        </td>
      </tr>`;
    if (!expanded) return row;
    return `${row}
      <tr class="hd-build-detail-row">
        <td colspan="6">
          <div class="hd-build-detail">
            <div class="hd-build-detail-head">
              <strong>${escapeHtml(buildNames)}</strong>
              <small>平均名次 ${formatPlace(place)} · 名次变化 ${formatDelta(delta)} · 出场率 ${formatPercent(playRate)} · 样本 ${formatInteger(sampleCount)}</small>
            </div>
            <div class="hd-build-detail-grid">${equips.map(comboEquipDetail).join("")}</div>
          </div>
        </td>
      </tr>`;
  }

  function renderBuildSection() {
    const body = root?.querySelector("#hdBuildBody");
    if (!body || !state) return;
    const entries = (Array.isArray(state.combos) ? state.combos : []).map(decorateBuildCombo);
    const filterHost = root.querySelector("#hdBuildFilters");
    if (filterHost) {
      const counts = buildFilterCounts(entries);
      filterHost.innerHTML = BUILD_FILTER_TABS.map((tab) => {
        const active = state.comboFilter === tab.key;
        return `
          <button class="hd-build-filter${active ? " is-active" : ""}" type="button"
            data-build-filter="${tab.key}" aria-pressed="${active}">
            <span>${escapeHtml(tab.label)}</span><small>${counts[tab.key] || 0}</small>
          </button>`;
      }).join("");
    }
    const filtered = filteredBuildEntries(entries).sort(compareBuildEntries);
    body.innerHTML = filtered.map(renderBuildRow).join("");
    const tableWrap = root.querySelector("#hdBuildTableWrap");
    const empty = root.querySelector("#hdBuildEmpty");
    if (tableWrap) tableWrap.hidden = filtered.length === 0;
    if (empty) empty.hidden = filtered.length !== 0;
    const summary = root.querySelector("#hdBuildSummary");
    if (summary) {
      const isFiltered = state.comboFilter !== "all" || Boolean(state.comboQuery);
      summary.textContent = isFiltered
        ? `筛出 ${filtered.length} / ${entries.length} 组`
        : `${entries.length} 组构筑`;
    }
  }

  function renderItemsPanel() {
    const panel = root?.querySelector("#panel-items");
    if (!panel) return;
    const allCombos = Array.isArray(state.combos) ? state.combos : [];
    const hasBuilds = state.combosLoaded && allCombos.length > 0;
    let summaryLabel = "暂无";
    let sectionBody;
    if (hasBuilds) {
      summaryLabel = `${allCombos.length} 组构筑`;
      sectionBody = `
        <div class="hd-build-toolbar">
          <div class="hd-build-filters" id="hdBuildFilters" role="group" aria-label="按装备类型筛选"></div>
          <label class="search-box hd-build-search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>
            <input id="hdBuildSearch" type="search" value="${escapeHtml(state.comboQuery)}"
              placeholder="筛选装备，如 无尽 / 纹章 / 神器" autocomplete="off">
          </label>
        </div>
        <div class="hd-build-table-wrap" id="hdBuildTableWrap">
          <table class="hd-build-table">
            <colgroup>
              <col class="hd-build-col-items">
              <col class="hd-build-col-tier">
              <col class="hd-build-col-place">
              <col class="hd-build-col-delta">
              <col class="hd-build-col-win">
              <col class="hd-build-col-frequency">
            </colgroup>
            <thead>
              <tr>
                <th scope="col" class="hd-build-items-head">Build</th>
                ${buildSortHeader("tier", "段位", "hd-build-tier-head")}
                ${buildSortHeader("avgPlacement", "平均名次", "hd-build-place-head")}
                ${buildSortHeader("placementDelta", "名次变化", "hd-build-delta-head")}
                ${buildSortHeader("playRate", "出场率", "hd-build-win-head")}
                ${buildSortHeader("sampleCount", "样本量", "hd-build-frequency-head")}
              </tr>
            </thead>
            <tbody id="hdBuildBody"></tbody>
          </table>
        </div>
        <div class="hd-build-empty" id="hdBuildEmpty" hidden>
          <strong>没有匹配的构筑</strong>
          <p>换个关键词，或切换装备类型筛选。</p>
          <button type="button" data-build-reset>清空筛选</button>
        </div>
        <p class="hd-build-note">数据来自 MaomiTFT 三件套统计；点击任意 Build 可展开查看装备效果，点击表头可排序。</p>`;
    } else if (!state.combosLoaded) {
      summaryLabel = "读取中";
      sectionBody = `<div class="hd-skeleton"><span></span><span></span><span></span><span></span></div>`;
    } else {
      const emptyNote = state.combosError
        ? "当前快照读取失败，请重新同步 MaomiTFT 数据。"
        : "当前快照还没有该弈子的三件套样本。";
      sectionBody = `<div class="hd-empty"><strong>${state.combosError ? "装备数据加载失败" : "暂无三件套构筑"}</strong>${emptyNote}</div>`;
    }

    panel.innerHTML = `
      <div class="hd-items-layout">
        <section class="hd-build-section">
          <div class="hd-section-head">
            <div><span class="hd-kicker">BUILDS</span><h2>最佳出装</h2></div>
            <span id="hdBuildSummary">${escapeHtml(summaryLabel)}</span>
          </div>
          ${sectionBody}
        </section>
        <div class="hd-position-column" id="panel-position" aria-label="${escapeHtml(hero.name)}棋子站位"></div>
      </div>`;
    if (hasBuilds) renderBuildSection();
    renderPositionPanel();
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
    if (state.positionStatus === "loading" || state.positionStatus === "done") return;
    const heroNames = new Set(
      [hero.name, maomiHeroName(hero.name)].filter(Boolean).map((value) => normalize(value))
    );
    const insights = [];
    const seenInsights = new Set();
    (LINEUPS.comps || []).forEach((comp) => {
      const insightKey = String(comp?.insightKey || "");
      if (!insightKey || seenInsights.has(insightKey)) return;
      const insight = MAOMI?.insights?.[insightKey];
      if (!insight) return;
      const boardUnit = (insight.board || []).find((unit) =>
        [unit?.unit, maomiHeroName(unit?.unit)]
          .filter(Boolean)
          .some((value) => heroNames.has(normalize(value)))
      );
      const heat = boardUnit?.heat && typeof boardUnit.heat === "object" ? boardUnit.heat : null;
      if (!heat || !Object.keys(heat).length) return;
      seenInsights.add(insightKey);
      insights.push({
        insight,
        heat,
        samples: Math.max(0, finiteNumber(insight.samples) || 0),
      });
    });

    if (!insights.length) {
      resetPositionView();
      state.positionCompCount = 0;
      state.positionStatus = "done";
      state.positionError = "暂无 MaomiTFT 真实站位样本";
      renderPositionPanel();
      finish();
      return;
    }

    const totalSamples = insights.reduce((sum, entry) => sum + entry.samples, 0);
    const totalWeight = insights.reduce((sum, entry) => sum + (entry.samples || 1), 0);
    const cellsByKey = new Map();
    insights.forEach(({ heat, samples }) => {
      const weight = samples || 1;
      Object.entries(heat).forEach(([coord, rawRate]) => {
        const [x, y] = String(coord).split(",").map(Number);
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= COL_COUNT || y < 0 || y >= ROW_COUNT) return;
        const rate = Math.max(0, finiteNumber(rawRate) || 0);
        if (!rate) return;
        const key = `${y + 1},${x + 1}`;
        const cell = cellsByKey.get(key) || {
          key,
          row: y + 1,
          col: x + 1,
          weighted: 0,
          samples: 0,
          builds: 0,
        };
        cell.weighted += rate * weight;
        cell.samples += rate * weight;
        cell.builds += 1;
        cellsByKey.set(key, cell);
      });
    });

    const cells = Array.from(cellsByKey.values())
      .map((cell) => {
        const pickRate = totalWeight > 0 ? (cell.weighted / totalWeight) * 100 : 0;
        return {
          key: cell.key,
          row: cell.row,
          col: cell.col,
          samples: Math.round(cell.samples),
          builds: cell.builds,
          top4: null,
          top: null,
          win: null,
          avg: null,
          value: pickRate,
          delta: null,
          pickRate,
        };
      })
      .filter((cell) => cell.pickRate > 0)
      .sort((a, b) => b.pickRate - a.pickRate || b.samples - a.samples);

    if (!cells.length) {
      resetPositionView();
      state.positionCompCount = insights.length;
      state.positionStatus = "done";
      state.positionError = "暂无 MaomiTFT 真实站位样本";
      renderPositionPanel();
      finish();
      return;
    }

    const group = {
      key: "all",
      label: "MaomiTFT",
      metric: { key: "heat", label: "站位出现率", short: "出现率", deltaLabel: "出现率", higherIsBetter: true },
      baseline: null,
      cells,
      cellMap: new Map(cells.map((cell) => [cell.key, cell])),
      bestKey: cells[0].key,
      totalSamples,
      totalBuilds: insights.length,
      trustSamples: Math.max(MIN_POSITION_SAMPLE, Math.floor(totalSamples * 0.03)),
      maxPick: cells.reduce((max, cell) => Math.max(max, cell.pickRate), 0),
      share: 100,
      isAggregate: false,
    };
    state.positionCompCount = insights.length;
    state.positionGroups = [];
    state.positionAll = group;
    state.positionGroupKey = "all";
    state.positionFocusKey = group.bestKey;
    state.positionStatus = "done";
    state.positionError = "";
    renderPositionPanel();
    finish();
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
      group.metric.key === "samples" || group.metric.key === "heat" || stat.delta === null
        ? ""
        : `<span>${escapeHtml(group.metric.deltaLabel)} <b class="${deltaClass}">${formatDeltaPercent(stat.delta)}</b></span>`;
    return `
      <div class="hd-hex-focus-line">
        <strong>${position.row}排${position.col}列</strong>
        ${deltaBlock}
        <span>${group.metric.key === "heat" ? "出现率" : "登场率"} <b>${formatPercent(stat.pickRate, 1)}</b></span>
        <span>样本 <b>${formatInteger(stat.samples)}</b></span>
        <span><b>${stat.builds}</b> 套阵容</span>
        ${lowSample ? "<em>样本偏少</em>" : ""}
      </div>
      ${defaultNote ? `<p class="hd-hex-focus-note">${escapeHtml(defaultNote)}</p>` : ""}`;
  }

  function positionMetricNote(group) {
    if (!group?.totalSamples) return "暂无可用站位样本";
    if (group.metric.key === "heat") return `按 ${group.label} 阵容洞察样本加权，显示该站位出现率`;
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
      classes.push("has-data");
      if (group.bestKey === key) classes.push("is-best");
      if (lowSample) classes.push("is-low-sample");
      if (key === focusKey) classes.push("is-selected");
      inner =
        group.metric.key === "heat"
          ? `
        <span class="hd-hex-delta neutral">${escapeHtml(formatPercent(stat.pickRate, 1))}</span>
        <span class="hd-hex-label">出现率</span>
        <span class="hd-hex-pick">${escapeHtml(formatCount(stat.samples))}</span>
        <span class="hd-hex-label">样本</span>`
          : `
        <span class="hd-hex-delta ${deltaClass}">${escapeHtml(
            group.metric.key === "samples" ? formatCount(stat.samples) : formatDeltaPercent(stat.delta)
          )}</span>
        <span class="hd-hex-label">${escapeHtml(group.metric.key === "samples" ? "样本" : group.metric.short)}</span>
        <span class="hd-hex-pick">${escapeHtml(formatPercent(stat.pickRate, 1))}</span>
        <span class="hd-hex-label">登场率</span>`;
      title = [
        `${row}排${col}列`,
        group.metric.key === "heat" ? `站位出现率 ${formatPercent(stat.pickRate, 1)}` : "",
        stat.delta !== null ? `${group.metric.deltaLabel} ${formatDeltaPercent(stat.delta)}` : "",
        group.metric.key !== "heat" ? `登场率 ${formatPercent(stat.pickRate, 1)}` : "",
        `样本 ${formatInteger(stat.samples)} · ${stat.builds} 套阵容`,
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
      ? `${formatInteger(group.totalBuilds)} 套洞察阵容 · ${formatCount(group.totalSamples)} 样本`
      : "暂无站位样本";
    const error = state.positionError ? `<p class="hd-hex-error">${escapeHtml(state.positionError)}</p>` : "";
    const legend = group?.metric?.key === "heat"
      ? `<span><i class="positive"></i>越亮表示站位出现率越高</span>
          <span>按 MaomiTFT 阵容洞察样本加权</span>
          <span>上排为前排</span>`
      : `<span><i class="positive"></i>绿色高于同组均值</span>
          <span><i class="negative"></i>红色低于同组均值</span>
          <span>边框越亮表示登场率越高</span>
          <span>上排为前排</span>`;

    panel.innerHTML = `
      <section class="hd-hex-panel">
        <div class="hd-side-section-head">
          <h3>棋子站位</h3>
          <p>${escapeHtml(positionMetricNote(group))} · ${escapeHtml(summary)}</p>
        </div>
        ${groupTabs}
        ${error}
        <div class="hd-hex-board-wrap">
          <div class="hd-hex-board" role="grid" aria-label="${escapeHtml(hero.name)} 4×7 站位热力棋盘">${rows.join("")}</div>
        </div>
        <div class="hd-hex-legend">${legend}</div>
        <div class="hd-hex-focus" id="hdPositionFocus">${renderPositionFocus(focusKey)}</div>
      </section>`;
  }

  function toggleCombo(id) {
    state.expandedComboId = state.expandedComboId === id ? "" : id;
    renderBuildSection();
  }

  function setBuildSort(key) {
    if (!Object.prototype.hasOwnProperty.call(BUILD_SORT_DEFAULT_DIR, key)) return;
    if (state.comboSortKey === key) {
      state.comboSortDir = state.comboSortDir === "asc" ? "desc" : "asc";
    } else {
      state.comboSortKey = key;
      state.comboSortDir = BUILD_SORT_DEFAULT_DIR[key];
    }
    renderBuildSection();
  }

  function resetBuildFilters() {
    state.comboFilter = "all";
    state.comboQuery = "";
    const input = root?.querySelector("#hdBuildSearch");
    if (input) input.value = "";
    renderBuildSection();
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
      const filterButton = event.target.closest?.("[data-build-filter]");
      if (filterButton) {
        state.comboFilter = filterButton.dataset.buildFilter || "all";
        renderBuildSection();
        return;
      }
      const sortButton = event.target.closest?.("[data-build-sort]");
      if (sortButton) {
        setBuildSort(sortButton.dataset.buildSort);
        return;
      }
      if (event.target.closest?.("[data-build-reset]")) {
        resetBuildFilters();
        return;
      }
      const buildButton = event.target.closest?.("[data-build-toggle]");
      if (buildButton) {
        toggleCombo(buildButton.dataset.buildToggle);
        return;
      }
      const buildRow = event.target.closest?.("[data-build-row]");
      if (buildRow) {
        toggleCombo(buildRow.dataset.buildRow);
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

    root.addEventListener("input", (event) => {
      if (!state || !root) return;
      if (event.target?.id !== "hdBuildSearch") return;
      state.comboQuery = event.target.value.trim();
      renderBuildSection();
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
    if (session !== activeSession) return Promise.resolve();
    const entry = maomiUnitEquipEntry(hero.name);
    const itemIndexes = Array.isArray(MAOMI?.unitEquip?.items) ? MAOMI.unitEquip.items : [];
    const catalogById = new Map((MAOMI?.catalog?.items || []).map((item) => [String(item.id), item]));
    const rows = Array.isArray(entry?.t) ? entry.t : [];
    state.combos = rows
      .map((row, index) => {
        const itemIndexesForRow = Array.isArray(row) ? row.slice(0, 3).map(Number) : [];
        if (itemIndexesForRow.length !== 3 || !itemIndexesForRow.every(Number.isInteger)) return null;
        const equips = itemIndexesForRow.map((itemIndex) => {
          const id = String(itemIndexes[itemIndex] || "");
          const item = catalogById.get(id);
          return {
            id,
            name: item?.name || "",
            icon: item?.icon || "",
            type: maomiItemType(item?.category),
          };
        });
        if (equips.some((equip) => !equip.id)) return null;
        const sampleCount = finiteNumber(row[3]);
        const avgPlacement = finiteNumber(row[4]);
        const rawPlayRate = finiteNumber(row[5]);
        const placementDelta = finiteNumber(row[6]);
        if (sampleCount === null || sampleCount <= 0 || avgPlacement === null) return null;
        return {
          id: `maomi-${index}-${itemIndexesForRow.join("-")}`,
          equips,
          sampleCount,
          avgPlacement,
          playRate: rawPlayRate === null ? null : rawPlayRate * 100,
          placementDelta,
          tier: buildTierFor(avgPlacement),
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.sampleCount - a.sampleCount)
      .slice(0, 30);
    state.combosLoaded = true;
    state.combosError = false;
    state.detail = { source: "MaomiTFT", version: MAOMI?.meta?.gameVersion || "" };
    state.coreSettled = true;
    state.corePromise = Promise.resolve();
    return state.corePromise;
  }

  function cancel() {
    activeSession += 1;
    if (!root) return;
    root.setAttribute("aria-busy", "false");
    const indicator = root.querySelector("#heroDetailLoading");
    if (indicator) indicator.hidden = true;
  }

  function mount(container, ref, options = {}) {
    if (!container) return false;
    activeSession += 1;
    const session = activeSession;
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
          <strong>正在整理 MaomiTFT 棋子装备与站位…</strong>
          <small>读取三件套构筑、阵容洞察站位与对局样本</small>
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
