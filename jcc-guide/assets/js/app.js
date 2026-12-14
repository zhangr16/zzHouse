(function () {
  "use strict";

  const data = window.JCC_DATA;
  if (!data) {
    document.body.innerHTML = '<p style="padding:40px;color:#fff">数据加载失败，请检查 assets/js/data.js。</p>';
    return;
  }

  applyMetaOverrides(data);

  function applyMetaOverrides(target) {
    const meta = window.JCC_META_DATA;
    if (!meta || !meta.heroes || !meta.items) return;

    const localItemsByKey = new Map(target.items.map((item) => [item.key, item]));
    target.heroes.forEach((hero) => {
      const metaHero = meta.heroes[hero.key];
      if (!metaHero) return;

      if (metaHero.stats) hero.stats = { ...metaHero.stats };
      const items = (metaHero.items || [])
        .map((key) => localItemsByKey.get(key))
        .filter(Boolean)
        .map((item) => ({ ...item, ...(meta.items[item.key] || {}) }));
      if (items.length) hero.items = items;
    });

    target.items = target.items.map((item) => ({ ...item, ...(meta.items[item.key] || {}) }));
    target.topItems = target.items
      .slice()
      .sort((a, b) => (b.top4 || 0) - (a.top4 || 0) || (b.count || 0) - (a.count || 0));
    target.topHeroes = target.heroes
      .slice()
      .sort((a, b) => (b.stats.top4 || 0) - (a.stats.top4 || 0));

    Object.assign(target.meta, {
      updatedAt: meta.updatedAt || target.meta.updatedAt,
      source: [meta.source, meta.dataScope].filter(Boolean).join(" · "),
      statsScope: meta.dataScope || "",
      sampleCount: meta.sampleCount || target.meta.sampleCount,
    });
  }

  const COST_COLORS = {
    1: "#c3cbd7",
    2: "#43dba4",
    3: "#40bff1",
    4: "#ca8df5",
    5: "#f7c65f",
    7: "#f472b6",
  };

  const COST_GLOWS = {
    1: "rgba(195, 203, 215, 0.14)",
    2: "rgba(67, 219, 164, 0.2)",
    3: "rgba(64, 191, 241, 0.2)",
    4: "rgba(202, 141, 245, 0.24)",
    5: "rgba(247, 198, 95, 0.23)",
    7: "rgba(244, 114, 182, 0.22)",
  };

  const TIER_COLORS = {
    S: "#ff7e83",
    A: "#ffbf7f",
    B: "#ffdf80",
    C: "#feff7f",
    D: "#bffe7f",
  };

  const TIER_LABELS = {
    S: "MetaTFT 最高评级",
    A: "强势评级",
    B: "可用评级",
    C: "一般评级",
    D: "偏低评级",
  };

  const ROUND_LABELS = {
    Early: "早期",
    Mid: "中期",
    Late: "后期",
  };

  const ITEM_ALIASES = {
    DA_GuinsoosRageblade: "羊刀",
    DA_InfinityEdge: "无尽",
    DA_SpearOfShojin: "青龙刀",
    DA_Bloodthirster: "饮血",
    DA_JeweledGauntlet: "法爆",
    DA_RabadonsDeathcap: "大帽",
    DA_ArchangelsStaff: "大天使",
    DA_BlueBuff: "蓝 BUFF",
    DA_LastWhisper: "轻语",
    DA_GiantSlayer: "巨杀",
    DA_Deathblade: "杀人剑",
    DA_GargoyleStoneplate: "石像鬼",
    DA_WarmogsArmor: "狂徒",
    DA_IonicSpark: "离子",
    DA_TitansResolve: "泰坦",
    DA_EdgeOfNight: "夜刃",
    DA_HandOfJustice: "正义",
    DA_Quicksilver: "水银",
    DA_RedBuff: "红 BUFF",
    DA_Morellonomicon: "鬼书",
  };

  const HEX_TIER_ORDER = ["S", "A", "B", "C", "D"];
  const LINEUP_TIER_ORDER = ["S", "A", "B", "C", "D"];
  const LINEUP_RECOMMENDED_TIERS = new Set(["S", "A", "B"]);
  const DEFAULT_HERO_COST_FILTER = "4-5";
  const HIGH_COST_FILTER = new Set([4, 5]);
  const LINEUP_TIER_LABELS = {
    S: "版本强势",
    A: "稳定上分",
    B: "可用阵容",
    C: "条件阵容",
    D: "低优先度",
  };
  const JCC_CODE_EXACT_ROSTER_THRESHOLD = 0.8;
  const JCC_CODE_CARRY_ROSTER_THRESHOLD = 0.5;
  const FAVORITE_COMPS_KEY = "jcc-favorite-lineups-v1";
  const HEX_RARITIES = [
    { key: "all", label: "全部" },
    { key: "prismatic", label: "彩色", value: "棱彩" },
    { key: "gold", label: "金色", value: "黄金" },
    { key: "silver", label: "银色", value: "白银" },
  ];
  const HEX_ROUNDS = ["all", "2-1", "3-2", "4-2"];

  const els = {
    costFilters: document.querySelector("#costFilters"),
    searchInput: document.querySelector("#searchInput"),
    sortSelect: document.querySelector("#sortSelect"),
    heroGrid: document.querySelector("#heroGrid"),
    emptyState: document.querySelector("#emptyState"),
    resetFilters: document.querySelector("#resetFilters"),
    resultCount: document.querySelector("#resultCount"),
    filterHint: document.querySelector("#filterHint"),
    starterNavCount: document.querySelector("#starterNavCount"),
    starterItemCount: document.querySelector("#starterItemCount"),
    starterSearchInput: document.querySelector("#starterSearchInput"),
    starterItemList: document.querySelector("#starterItemList"),
    starterDetail: document.querySelector("#starterDetail"),
    lineupNavCount: document.querySelector("#lineupNavCount"),
    lineupTiers: document.querySelector("#lineupTiers"),
    lineupSearchInput: document.querySelector("#lineupSearchInput"),
    lineupFavoriteFilter: document.querySelector("#lineupFavoriteFilter"),
    lineupFavoriteCount: document.querySelector("#lineupFavoriteCount"),
    lineupResultCount: document.querySelector("#lineupResultCount"),
    lineupCodeCount: document.querySelector("#lineupCodeCount"),
    lineupGrid: document.querySelector("#lineupGrid"),
    lineupEmptyState: document.querySelector("#lineupEmptyState"),
    matchupNavCount: document.querySelector("#matchupNavCount"),
    matchupCount: document.querySelector("#matchupCount"),
    matchupSearchInput: document.querySelector("#matchupSearchInput"),
    matchupCompList: document.querySelector("#matchupCompList"),
    matchupDetail: document.querySelector("#matchupDetail"),
    hexTiers: document.querySelector("#hexTiers"),
    hexRarityFilters: document.querySelector("#hexRarityFilters"),
    hexRoundFilters: document.querySelector("#hexRoundFilters"),
    hexGrid: document.querySelector("#hexGrid"),
    hexSearchInput: document.querySelector("#hexSearchInput"),
    hexResultCount: document.querySelector("#hexResultCount"),
    hexFilterHint: document.querySelector("#hexFilterHint"),
    hexEmptyState: document.querySelector("#hexEmptyState"),
    resetHexFilters: document.querySelector("#resetHexFilters"),
    hexHoverPreview: document.querySelector("#hexHoverPreview"),
    drawer: document.querySelector("#detailDrawer"),
    drawerBackdrop: document.querySelector("#drawerBackdrop"),
    drawerContent: document.querySelector("#drawerContent"),
    drawerClose: document.querySelector("#drawerClose"),
    railToggle: document.querySelector("#railToggle"),
    mobileMenu: document.querySelector(".mobile-menu"),
    spotlightImage: document.querySelector("#spotlightImage"),
    spotlightCost: document.querySelector("#spotlightCost"),
    spotlightRole: document.querySelector("#spotlightRole"),
    spotlightName: document.querySelector("#spotlightName"),
    spotlightTitle: document.querySelector("#spotlightTitle"),
    spotlightTop4: document.querySelector("#spotlightTop4"),
    spotlightWin: document.querySelector("#spotlightWin"),
    spotlightItems: document.querySelector("#spotlightItems"),
    metricHeroes: document.querySelector("#metricHeroes"),
    metricItems: document.querySelector("#metricItems"),
    metricSample: document.querySelector("#metricSample"),
    metricSeason: document.querySelector("#metricSeason"),
  };

  const navLinks = Array.from(document.querySelectorAll(".side-nav [data-nav-target]"));
  const navTargets = new Map(
    navLinks
      .map((link) => [link.dataset.navTarget, document.getElementById(link.dataset.navTarget)])
      .filter(([, section]) => section)
  );
  let navLockedTarget = "";
  let navScrollFrame = 0;

  const state = {
    cost: DEFAULT_HERO_COST_FILTER,
    query: "",
    sort: "default",
    hexTier: "all",
    hexRarity: "all",
    hexRound: "all",
    hexQuery: "",
    starterQuery: "",
    starterKey: "",
    lineupTier: "recommended",
    lineupQuery: "",
    lineupFavoritesOnly: false,
    expandedLineupId: "",
    matchupQuery: "",
    matchupKey: "",
    lastTrigger: null,
  };

  const heroById = new Map(data.heroes.map((hero) => [String(hero.id), hero]));
  const hexById = new Map((data.hexes || []).map((hex) => [String(hex.id), hex]));
  const itemByKey = new Map(data.items.map((item) => [item.key, item]));
  const itemMatches = buildItemMatches();
  const compCatalog = buildCompCatalog();
  const lineupCatalog = buildLineupCatalog();
  const jccLineupCodeCatalog = buildJccLineupCodeCatalog();
  attachJccLineupCodes(lineupCatalog, jccLineupCodeCatalog);
  const compByClusterId = new Map(compCatalog.map((comp) => [comp.clusterId, comp]));
  const starterCompsByItem = buildStarterCompIndex(compCatalog);
  const starterItemsData = buildStarterItems();
  const matchupCatalog = buildMatchupCatalog();
  state.starterKey =
    starterItemsData.find((item) => item.key === "DA_GuinsoosRageblade")?.key || starterItemsData[0]?.key || "";
  state.matchupKey = String(matchupCatalog[0]?.comp.clusterId || "");
  const favoriteCompIds = loadFavoriteCompIds();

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

  function formatPercent(value) {
    return Number.isFinite(Number(value)) ? `${Number(value).toFixed(1)}%` : "--";
  }

  function formatPlace(value) {
    return Number.isFinite(Number(value)) ? Number(value).toFixed(2) : "--";
  }

  function formatDelta(value) {
    if (!Number.isFinite(Number(value))) return "--";
    const number = Number(value);
    return `${number > 0 ? "+" : ""}${number.toFixed(2)}`;
  }

  function formatSimilarity(value) {
    return Number.isFinite(Number(value)) ? `${Math.round(Number(value) * 100)}%` : "--";
  }

  function formatCount(value) {
    return Number.isFinite(Number(value)) ? compactNumber.format(Number(value)) : "--";
  }

  function normalize(value) {
    return String(value == null ? "" : value)
      .toLocaleLowerCase("zh-CN")
      .replace(/[\s·_/|'"`，,。.-]+/g, "");
  }

  function setActiveNav(targetId) {
    navLinks.forEach((link) => {
      const isActive = link.dataset.navTarget === targetId;
      link.classList.toggle("active", isActive);
      if (isActive) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function setRailExpanded(expanded) {
    document.body.classList.toggle("rail-expanded", expanded);
    if (!els.railToggle) return;
    const label = expanded ? "收起侧栏" : "展开侧栏";
    els.railToggle.setAttribute("aria-expanded", String(expanded));
    els.railToggle.setAttribute("aria-label", label);
    els.railToggle.setAttribute("title", label);
  }

  function hashNavTarget() {
    const targetId = window.location.hash.replace(/^#/, "");
    return navTargets.has(targetId) ? targetId : "";
  }

  function selectNavTarget(targetId) {
    if (!navTargets.has(targetId)) return;
    navLockedTarget = targetId;
    setActiveNav(targetId);
  }

  function updateActiveNav() {
    navScrollFrame = 0;
    if (navLockedTarget) return;
    const topbar = document.querySelector(".topbar");
    const threshold = (topbar ? topbar.offsetHeight : 67) + 42;
    let activeTarget = "heroes";

    ["hexes", "heroes", "lineups", "starter-comps", "matchups"].forEach((targetId) => {
      const section = navTargets.get(targetId);
      if (section && section.getBoundingClientRect().top <= threshold) {
        activeTarget = targetId;
      }
    });

    setActiveNav(activeTarget);
  }

  function buildItemMatches() {
    const itemsById = new Map();

    data.heroes.forEach((hero) => {
      (hero.items || []).forEach((item) => {
        let entry = itemsById.get(item.id);
        if (!entry) {
          entry = { item, heroes: [], heroIds: new Set() };
          itemsById.set(item.id, entry);
        }
        if (!entry.heroIds.has(String(hero.id))) {
          entry.heroIds.add(String(hero.id));
          entry.heroes.push(hero);
        }
      });
    });

    return Array.from(itemsById.values())
      .map(({ item, heroes }) => {
        const sortedHeroes = heroes
          .slice()
          .sort(
            (a, b) =>
              (b.stats.top4 || 0) - (a.stats.top4 || 0) ||
              (b.stats.win || 0) - (a.stats.win || 0) ||
              a.name.localeCompare(b.name, "zh-CN")
          );
        return {
          id: item.id,
          key: item.key,
          name: item.name,
          baseName: item.baseName,
          effect: item.effect,
          icon: item.icon,
          top4: item.top4,
          win: item.win,
          count: item.count,
          place: item.place,
          heroes: sortedHeroes,
          heroCount: sortedHeroes.length,
        };
      })
      .sort(
        (a, b) =>
          (b.top4 || 0) - (a.top4 || 0) ||
          b.heroCount - a.heroCount ||
          a.name.localeCompare(b.name, "zh-CN")
      );
  }

  function rosterTraits(roster) {
    const traitCounts = new Map();
    roster.forEach((hero) => {
      (hero.traits || []).forEach((trait) => traitCounts.set(trait, (traitCounts.get(trait) || 0) + 1));
    });
    return Array.from(traitCounts.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN")
    );
  }

  function compPrimaryCarry(comp) {
    return comp.builds
      .slice()
      .sort((a, b) => b.count - a.count || a.avg - b.avg)[0]?.carry || comp.roster[0];
  }

  function buildMatchupCatalog() {
    const snapshot = window.JCC_MATCHUP_SNAPSHOT;
    if (!snapshot || !Array.isArray(snapshot.clusters) || !Array.isArray(snapshot.comps)) return [];

    const clusterById = new Map(
      snapshot.clusters.map(([clusterId, heroIds, carryId]) => [
        clusterId,
        {
          roster: heroIds.map((heroId) => heroById.get(String(heroId))).filter(Boolean),
          carry: heroById.get(String(carryId)) || null,
        },
      ])
    );
    const countersByComp = new Map(snapshot.comps.map(([clusterId, rows]) => [clusterId, rows]));

    return compCatalog
      .map((comp) => {
        const rows = countersByComp.get(comp.clusterId) || [];
        const ownCarry = clusterById.get(comp.clusterId)?.carry || compPrimaryCarry(comp);
        const counters = rows
          .map(([againstId, placeChange, similarity]) => {
            const opponent = compByClusterId.get(againstId);
            const meta = clusterById.get(againstId);
            const roster = opponent?.roster || meta?.roster || [];
            const carry = meta?.carry || (opponent ? compPrimaryCarry(opponent) : roster[0]);
            if (!roster.length || !carry) return null;
            return {
              clusterId: againstId,
              placeChange,
              similarity,
              roster,
              carry,
              mainTrait: opponent?.mainTrait || rosterTraits(roster)[0]?.[0] || "混合阵容",
              overallAvg: opponent?.overallAvg,
              overallCount: opponent?.overallCount,
            };
          })
          .filter(Boolean);

        return {
          comp,
          carry: ownCarry,
          counters,
          weaknesses: counters
            .filter((counter) => counter.placeChange > 0)
            .sort((a, b) => b.placeChange - a.placeChange)
            .slice(0, 6),
          advantages: counters
            .filter((counter) => counter.placeChange < 0)
            .sort((a, b) => a.placeChange - b.placeChange)
            .slice(0, 6),
        };
      })
      .filter((entry) => entry.carry && entry.counters.length);
  }

  function buildCompCatalog() {
    const snapshot = window.JCC_COMP_SNAPSHOT;
    const rawComps = snapshot && Array.isArray(snapshot.comps) ? snapshot.comps : [];

    return rawComps
      .map(([clusterId, heroIds, overallCount, overallAvg, entries]) => {
        const roster = heroIds.map((heroId) => heroById.get(String(heroId))).filter(Boolean);
        if (!roster.length) return null;

        const traits = rosterTraits(roster);

        const builds = entries
          .map(([itemKey, carryId, buildItemKeys, count, avg]) => ({
            itemKey,
            carry: heroById.get(String(carryId)),
            items: buildItemKeys.map((key) => itemByKey.get(key)).filter(Boolean),
            count,
            avg,
          }))
          .filter((entry) => entry.carry && entry.items.length);

        if (!builds.length) return null;
        return {
          clusterId,
          roster,
          traits,
          mainTrait: traits[0]?.[0] || "混合阵容",
          overallCount,
          overallAvg,
          builds,
        };
      })
      .filter(Boolean);
  }

  function lineupTierFor(avg) {
    if (avg < 4.25) return "S";
    if (avg < 4.5) return "A";
    if (avg < 4.75) return "B";
    if (avg < 5) return "C";
    return "D";
  }

  function buildLineupCatalog() {
    const snapshot = window.JCC_LINEUP_DATA;
    if (!snapshot || !Array.isArray(snapshot.comps)) return [];

    return snapshot.comps.map((comp) => {
      const roster = comp.units.map((unit) => ({
        id: String(unit.id),
        key: unit.key,
        name: unit.name,
        cost: unit.cost,
        img: unit.img,
      }));
      const rosterByKey = new Map(roster.map((hero) => [hero.key, hero]));
      const builds = comp.builds.map((build) => ({
        ...build,
        carry: rosterByKey.get(build.unitKey) || null,
      }));
      const buildByUnit = new Map(builds.map((build) => [build.unitKey, build]));
      const carry = rosterByKey.get(comp.carryKey) || builds[0]?.carry || roster[0];
      if (!carry) return null;

      const bestBuild = buildByUnit.get(carry.key) || builds[0] || null;

      return {
        ...comp,
        roster,
        builds,
        buildByUnit,
        bestBuild,
        carry,
        overallAvg: comp.avg,
        overallCount: comp.count,
        adjustedAvg: comp.avg,
        lineupRank: comp.rank,
        tier: lineupTierFor(comp.avg),
      };
    }).filter(Boolean);
  }

  function isValidJccLineupCode(code) {
    return /^【阵容码】#[^#]+#[A-Za-z0-9+/=]+$/.test(String(code || "").trim());
  }

  function buildJccLineupCodeCatalog() {
    const snapshot = window.JCC_LINEUP_CODES;
    if (!snapshot || !Array.isArray(snapshot.strategies)) return [];

    return snapshot.strategies
      .map((strategy) => {
        const heroIds = Array.from(new Set((strategy.heroIds || []).map(String).filter(Boolean)));
        const code = String(strategy.code || "").trim();
        if (!heroIds.length || !isValidJccLineupCode(code)) return null;
        return {
          ...strategy,
          code,
          heroIds,
          heroIdSet: new Set(heroIds),
          carryId: String(strategy.carryId || ""),
        };
      })
      .filter(Boolean);
  }

  function jccCodeMatchFor(lineup, strategies) {
    const lineupIds = new Set(lineup.roster.map((hero) => String(hero.id)));
    const carryId = String(lineup.carry?.id || "");
    let best = null;

    strategies.forEach((strategy) => {
      let overlap = 0;
      lineupIds.forEach((heroId) => {
        if (strategy.heroIdSet.has(heroId)) overlap += 1;
      });
      if (!overlap) return;

      const unionSize = new Set([...lineupIds, ...strategy.heroIds]).size;
      const rosterSimilarity = overlap / unionSize;
      const exactRoster = overlap === lineupIds.size && overlap === strategy.heroIds.length;
      const carryMatch = carryId === strategy.carryId;
      const accepted =
        exactRoster ||
        rosterSimilarity >= JCC_CODE_EXACT_ROSTER_THRESHOLD ||
        (carryMatch && rosterSimilarity >= JCC_CODE_CARRY_ROSTER_THRESHOLD);
      if (!accepted) return;

      const score = (exactRoster ? 1000 : 0) + (carryMatch ? 120 : 0) + rosterSimilarity * 100 + overlap;
      if (!best || score > best.score) {
        best = {
          strategy,
          overlap,
          rosterSimilarity,
          exactRoster,
          carryMatch,
          score,
          label: exactRoster && carryMatch
            ? "同构阵容 · 同主 C"
            : exactRoster
              ? "同构阵容"
              : carryMatch
                ? "同主 C 高重合"
                : "高重合参考阵容",
        };
      }
    });

    return best;
  }

  function attachJccLineupCodes(lineups, strategies) {
    lineups.forEach((lineup) => {
      lineup.jccCodeMatch = jccCodeMatchFor(lineup, strategies);
    });
  }

  function loadFavoriteCompIds() {
    try {
      const raw = window.localStorage && window.localStorage.getItem(FAVORITE_COMPS_KEY);
      const values = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(values) ? values.map(String) : []);
    } catch (error) {
      return new Set();
    }
  }

  function saveFavoriteCompIds() {
    try {
      if (!window.localStorage) return;
      window.localStorage.setItem(FAVORITE_COMPS_KEY, JSON.stringify(Array.from(favoriteCompIds)));
    } catch (error) {
      // 收藏仍保留在当前会话中，存储不可用时不影响页面。
    }
  }

  function toggleFavoriteComp(clusterId) {
    const key = String(clusterId);
    if (favoriteCompIds.has(key)) {
      favoriteCompIds.delete(key);
    } else {
      favoriteCompIds.add(key);
    }
    saveFavoriteCompIds();
  }

  function toggleExpandedLineup(clusterId) {
    const key = String(clusterId);
    state.expandedLineupId = state.expandedLineupId === key ? "" : key;
    renderLineups();
  }

  function filteredLineups() {
    const query = normalize(state.lineupQuery);
    return lineupCatalog.filter((lineup) => {
      if (state.lineupTier === "recommended" && !LINEUP_RECOMMENDED_TIERS.has(lineup.tier)) return false;
      if (!["all", "recommended"].includes(state.lineupTier) && lineup.tier !== state.lineupTier) return false;
      if (state.lineupFavoritesOnly && !favoriteCompIds.has(String(lineup.clusterId))) return false;
      if (query) {
        const searchText = normalize(
          [
            lineup.title,
            lineup.carry?.name,
            lineup.economy?.label,
            lineup.difficulty?.label,
            ...lineup.roster.map((hero) => hero.name),
            ...lineup.traits.map((trait) => trait.name),
          ].join(" ")
        );
        if (!searchText.includes(query)) return false;
      }
      return true;
    });
  }

  function lineupTierFilterButton(tier, count) {
    const isActive = state.lineupTier === tier;
    const label = tier === "all" ? "全部" : tier === "recommended" ? "推荐" : tier;
    const title =
      tier === "all"
        ? "全部阵容"
        : tier === "recommended"
          ? "推荐阵容 · S/A/B"
          : `${tier} 级 · ${LINEUP_TIER_LABELS[tier]}`;
    return `
      <button class="lineup-tier-filter${isActive ? " active" : ""}" type="button" data-lineup-tier="${tier}"
        aria-pressed="${isActive}" title="${title}">
        ${label}<small>${count}</small>
      </button>`;
  }

  function lineupTraitBadge(trait) {
    return `
      <span class="lineup-trait trait-style-${Number(trait.style) || 1}" title="${escapeHtml(trait.name)}">
        <i></i>${escapeHtml(trait.name)}
      </span>`;
  }

  function lineupItemIcon(item, variant = "") {
    if (!item.icon) {
      return `<span class="lineup-item-fallback ${variant}" title="${escapeHtml(item.name)}">${escapeHtml(item.name.slice(0, 1))}</span>`;
    }
    return `
      <span class="lineup-item-icon ${variant}" title="${escapeHtml(item.name)}">
        <img src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" loading="lazy">
      </span>`;
  }

  function lineupRosterUnit(lineup, hero) {
    const build = lineup.buildByUnit.get(hero.key);
    const items = (build?.items || []).slice(0, 3).map((item) => lineupItemIcon(item, "mini")).join("");
    const buildNames = (build?.items || []).map((item) => item.name).join(" / ");
    const unitTitle = [hero.name, `${hero.cost}费`, buildNames ? `推荐装备：${buildNames}` : ""].filter(Boolean).join(" · ");
    return `
      <button class="lineup-roster-unit${hero.id === lineup.carry.id ? " core" : ""}" type="button" data-hero-id="${escapeHtml(hero.id)}"
        title="${escapeHtml(unitTitle)}" aria-label="查看${escapeHtml(hero.name)}">
        <span class="lineup-unit-avatar"><img src="${escapeHtml(hero.img)}" alt="" loading="lazy"></span>
        <strong>${escapeHtml(hero.name)}</strong>
        <span class="lineup-unit-items">${items}</span>
      </button>`;
  }

  function lineupDetailContent(lineup) {
    const mainTrait = lineup.title.split(" · ")[0] || lineup.traits[0]?.name || "核心羁绊";
    const carryItems = (lineup.bestBuild?.items || []).map((item) => item.name).join(" / ");
    const buildSample = lineup.bestBuild?.count
      ? `该出装在 MetaTFT 记录到 ${formatCount(lineup.bestBuild.count)} 场，平均名次 ${formatPlace(lineup.bestBuild.avg)}${
          Number(lineup.bestBuild.placeChange) < 0
            ? `，相比常规出装平均名次改善 ${Math.abs(Number(lineup.bestBuild.placeChange)).toFixed(2)} 名`
            : ""
        }。`
      : "当前样本里的核心装组合较少，优先按主 C 英雄定位补齐输出装。";
    const secondaryBuilds = lineup.builds
      .filter((build) => build.carry && build.unitKey !== lineup.carry.key && build.items.length)
      .slice(0, 3)
      .map((build) => `${build.carry.name}：${build.items.map((item) => item.name).join(" / ")}`);
    const lowCostHeroes = lineup.roster
      .filter((hero) => hero.cost <= 2)
      .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, "zh-CN"))
      .slice(0, 4)
      .map((hero) => hero.name);
    const economyGuide = lineup.economy?.reroll
      ? `MetaTFT 给出的节奏是「${lineup.economy.label}」。前期优先用${lowCostHeroes.length ? lowCostHeroes.join("、") : "低费弈子"}保血并保留经济，围绕目标等级稳定搜牌，先把${lineup.carry.name}做到可用星级，再补齐其余 ${lineup.roster.length} 人。`
      : `MetaTFT 给出的节奏是「${lineup.economy?.label || "标准运营"}」。前期用低费卡和已有装备过渡，优先保血与利息，人口提升后寻找${lineup.carry.name}，再补齐 ${lineup.roster.length} 人成型。`;
    const traitText = lineup.traits
      .map((trait) => `${trait.name}${trait.style >= 3 ? "（高阶）" : ""}`)
      .join("、");
    const overview = `${lineup.title} 当前位列第 ${lineup.lineupRank} 名，评级 ${lineup.tier}（${LINEUP_TIER_LABELS[lineup.tier]}）。这是一套 ${lineup.roster.length} 人阵容，以${mainTrait}为主轴，主 C 是 ${lineup.carry.cost} 费${lineup.carry.name}。MetaTFT 样本共 ${formatCount(lineup.count)} 局，平均名次 ${formatPlace(lineup.avg)}，前四率 ${formatPercent(lineup.top4)}，登顶率 ${formatPercent(lineup.win)}，选择率 ${formatPercent(lineup.pickRate)}。`;

    return {
      overview,
      equipment: `主 C ${lineup.carry.name} 优先 ${carryItems || "核心输出三件套"}。${buildSample}`,
      economy: `${economyGuide} 难度评估为「${lineup.difficulty?.label || "中等"}」。`,
      secondary: secondaryBuilds.length
        ? `在装备有余量时，可以按以下顺序补强：${secondaryBuilds.join("；")}。前排优先承担第一轮伤害，功能装则围绕团队增益和减治疗分配。`
        : "当前样本没有稳定的副 C 装备组合，优先保证主 C 三件套，其余装备交给前排和功能位。",
      traits: traitText ? `阵容覆盖${traitText}。成型时优先保证主轴羁绊达到关键档位，再用高质量单卡和功能羁绊补足上限。` : "当前羁绊数据不足，按阵容成员的高费卡与功能位补强。",
      positioning: `站位上让${lineup.carry.name}避开敌方主坦和第一轮爆发，前排分散承伤；遇到同行或高爆发阵容时，可参考页面下方的阵容克制关系调整站位与装备。`,
    };
  }

  function lineupCodePanel(lineup) {
    const match = lineup.jccCodeMatch;
    if (!match) {
      return `
        <div class="lineup-code-panel is-unavailable">
          <div class="lineup-code-copy">
            <span class="lineup-code-kicker">JCC LINEUP CODE</span>
            <strong>暂无同构金铲铲阵容码</strong>
            <p>当前 MetaTFT 变体还没有匹配到金铲铲 S19 的高重合阵容。为避免导入后棋子或装备错位，这里不生成占位码。</p>
          </div>
        </div>`;
    }

    const strategy = match.strategy;
    const overlapText = `${match.overlap}/${lineup.roster.length}`;
    return `
      <div class="lineup-code-panel">
        <div class="lineup-code-copy">
          <span class="lineup-code-kicker">JCC LINEUP CODE</span>
          <strong>${escapeHtml(strategy.title)} · ${escapeHtml(match.label)}</strong>
          <p>与当前阵容重合 <b>${overlapText}</b> 名弈子，阵容相似度 <b>${formatSimilarity(match.rosterSimilarity)}</b>。阵容码来自金铲铲 S19 阵容库，复制后可在金铲铲阵容工具中导入；棋子星级与装备分配以该码为准。</p>
          <code title="${escapeHtml(strategy.code)}">${escapeHtml(strategy.code)}</code>
        </div>
        <div class="lineup-code-actions">
          <button class="lineup-copy-code" type="button" data-copy-code="${lineup.clusterId}">复制阵容码</button>
          <a href="${escapeHtml(strategy.sourceUrl)}" target="_blank" rel="noreferrer">查看来源 ↗</a>
          <span class="lineup-code-status" aria-live="polite"></span>
        </div>
      </div>`;
  }

  function lineupCard(lineup) {
    const isFavorite = favoriteCompIds.has(String(lineup.clusterId));
    const isExpanded = state.expandedLineupId === String(lineup.clusterId);
    const traits = lineup.traits.map(lineupTraitBadge).join("");
    const buildItems = (lineup.bestBuild?.items || []).map((item) => lineupItemIcon(item, "detail")).join("");
    const economyClass = lineup.economy?.reroll ? "reroll" : "level";
    const detail = lineupDetailContent(lineup);

    return `
      <article class="lineup-card tier-${lineup.tier}${isExpanded ? " is-expanded" : ""}" data-lineup-id="${lineup.clusterId}"
        tabindex="0" role="button" aria-expanded="${isExpanded}" aria-label="${escapeHtml(lineup.title)}阵容，点击查看详细介绍">
        <div class="lineup-row">
          <div class="lineup-tier-block" title="${lineup.tier} 级 · ${escapeHtml(LINEUP_TIER_LABELS[lineup.tier])}">
            <strong>${lineup.tier}</strong>
            <small>${escapeHtml(LINEUP_TIER_LABELS[lineup.tier])}</small>
          </div>

          <div class="lineup-identity">
            <span class="lineup-rank">#${String(lineup.lineupRank).padStart(2, "0")}</span>
            <h3>${escapeHtml(lineup.title)}</h3>
            <div class="lineup-tags">
              <span class="lineup-tag ${economyClass}">${escapeHtml(lineup.economy.label)}</span>
              <span class="lineup-tag difficulty-${lineup.difficulty.key.toLowerCase()}">${escapeHtml(lineup.difficulty.label)}</span>
              <span class="lineup-tag">${lineup.roster.length} 人</span>
            </div>
          </div>

          <div class="lineup-board">
            <div class="lineup-traits">${traits}</div>
            <div class="lineup-roster">${lineup.roster.map((hero) => lineupRosterUnit(lineup, hero)).join("")}</div>
          </div>

          <div class="lineup-stats">
            <div><span>平均名次</span><strong>${formatPlace(lineup.avg)}</strong></div>
            <div><span>选择率</span><strong>${formatPercent(lineup.pickRate)}</strong></div>
            <div><span>登顶率</span><strong>${formatPercent(lineup.win)}</strong></div>
            <div><span>前四率</span><strong>${formatPercent(lineup.top4)}</strong></div>
          </div>

          <button class="lineup-favorite${isFavorite ? " is-active" : ""}" type="button" data-favorite-comp="${lineup.clusterId}"
            aria-pressed="${isFavorite}" aria-label="${isFavorite ? "取消收藏" : "收藏"}${escapeHtml(lineup.title)}阵容" title="${isFavorite ? "取消收藏" : "收藏阵容"}">
            <span aria-hidden="true">${isFavorite ? "★" : "☆"}</span>
          </button>
        </div>

        <div class="lineup-details" ${isExpanded ? "" : "hidden"}>
          <div class="lineup-detail-copy">
            <span class="lineup-detail-kicker">COMP GUIDE · 阵容详解</span>
            <p class="lineup-detail-lead">${escapeHtml(detail.overview)}</p>
            <div class="lineup-detail-meta">
              <span>样本 <b>${formatCount(lineup.count)}</b> 局</span>
              <span>主 C <b>${escapeHtml(lineup.carry.name)}</b></span>
              <span>主 C 装备样本 <b>${formatCount(lineup.bestBuild?.count || 0)}</b></span>
            </div>
            <div class="lineup-detail-grid">
              <section>
                <h4>核心装备</h4>
                <p>${escapeHtml(detail.equipment)}</p>
              </section>
              <section>
                <h4>运营节奏</h4>
                <p>${escapeHtml(detail.economy)}</p>
              </section>
              <section>
                <h4>副 C 与功能装</h4>
                <p>${escapeHtml(detail.secondary)}</p>
              </section>
              <section>
                <h4>羁绊构成</h4>
                <p>${escapeHtml(detail.traits)}</p>
              </section>
              <section class="lineup-detail-wide">
                <h4>站位与对位</h4>
                <p>${escapeHtml(detail.positioning)}</p>
              </section>
            </div>
          </div>
          <div class="lineup-carry-build">
            <div class="lineup-carry-build-head">
              <img src="${escapeHtml(lineup.carry.img)}" alt="" loading="lazy">
              <span><strong>${escapeHtml(lineup.carry.name)}</strong><small>主 C 三件套 · 均名 ${formatPlace(lineup.bestBuild?.avg)}</small></span>
            </div>
            <div class="lineup-build-items">${buildItems}</div>
          </div>
          ${lineupCodePanel(lineup)}
        </div>
      </article>`;
  }

  function renderLineupFilters() {
    if (!els.lineupTiers) return;
    const counts = {
      all: lineupCatalog.length,
      recommended: lineupCatalog.filter((lineup) => LINEUP_RECOMMENDED_TIERS.has(lineup.tier)).length,
    };
    LINEUP_TIER_ORDER.forEach((tier) => {
      counts[tier] = lineupCatalog.filter((lineup) => lineup.tier === tier).length;
    });
    els.lineupTiers.innerHTML = [
      lineupTierFilterButton("recommended", counts.recommended),
      lineupTierFilterButton("all", counts.all),
      ...LINEUP_TIER_ORDER.map((tier) => lineupTierFilterButton(tier, counts[tier])),
    ].join("");

    if (els.lineupFavoriteFilter) {
      els.lineupFavoriteFilter.classList.toggle("active", state.lineupFavoritesOnly);
      els.lineupFavoriteFilter.setAttribute("aria-pressed", String(state.lineupFavoritesOnly));
      const icon = els.lineupFavoriteFilter.querySelector("span");
      if (icon) icon.textContent = state.lineupFavoritesOnly ? "★" : "☆";
    }
    if (els.lineupFavoriteCount) els.lineupFavoriteCount.textContent = favoriteCompIds.size;
    if (els.lineupNavCount) els.lineupNavCount.textContent = lineupCatalog.length;
    if (els.lineupCodeCount) {
      const count = lineupCatalog.filter((lineup) => lineup.jccCodeMatch).length;
      const value = els.lineupCodeCount.querySelector("b");
      if (value) value.textContent = count;
    }
  }

  function renderLineups() {
    if (!els.lineupGrid) return;
    const lineups = filteredLineups();
    renderLineupFilters();
    if (els.lineupResultCount) els.lineupResultCount.textContent = lineups.length;
    els.lineupGrid.innerHTML = lineups.map(lineupCard).join("");
    els.lineupGrid.hidden = lineups.length === 0;

    if (els.lineupEmptyState) {
      els.lineupEmptyState.hidden = lineups.length !== 0;
      if (!lineups.length) {
        const favoritesOnly = state.lineupFavoritesOnly;
        els.lineupEmptyState.innerHTML = `
          <span>${favoritesOnly ? "☆" : "⌕"}</span>
          <h3>${favoritesOnly ? "还没有收藏阵容" : "这个评级暂无阵容"}</h3>
          <p>${favoritesOnly ? "点击阵容右侧的星标，就能在这里快速找到。" : "切换其他评级或清空筛选条件试试。"}</p>
          <button type="button" id="lineupEmptyReset">查看推荐阵容</button>`;
        document.querySelector("#lineupEmptyReset")?.addEventListener("click", () => {
          state.lineupTier = "recommended";
          state.lineupQuery = "";
          state.lineupFavoritesOnly = false;
          if (els.lineupSearchInput) els.lineupSearchInput.value = "";
          renderLineups();
        });
      }
    }
  }

  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      textarea.style.pointerEvents = "none";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand && document.execCommand("copy");
      document.body.removeChild(textarea);
      copied ? resolve() : reject(new Error("copy failed"));
    });
  }

  function copyLineupCode(clusterId, button) {
    const lineup = lineupCatalog.find((item) => String(item.clusterId) === String(clusterId));
    const code = lineup?.jccCodeMatch?.strategy?.code;
    if (!code || !button) return;
    const panel = button.closest(".lineup-code-panel");
    const status = panel?.querySelector(".lineup-code-status");

    copyTextToClipboard(code)
      .then(() => {
        button.textContent = "已复制 ✓";
        button.classList.add("is-copied");
        if (status) status.textContent = "阵容码已复制，可前往金铲铲阵容工具导入。";
        window.setTimeout(() => {
          if (!document.contains(button)) return;
          button.textContent = "复制阵容码";
          button.classList.remove("is-copied");
          if (status) status.textContent = "";
        }, 1800);
      })
      .catch(() => {
        if (status) status.textContent = "自动复制失败，请手动选中上方阵容码复制。";
      });
  }

  function buildStarterCompIndex(comps) {
    const index = new Map();
    comps.forEach((comp) => {
      comp.builds.forEach((entry) => {
        if (!index.has(entry.itemKey)) index.set(entry.itemKey, []);
        index.get(entry.itemKey).push({ comp, entry });
      });
    });
    index.forEach((matches) => {
      matches.sort(
        (a, b) =>
          b.entry.count - a.entry.count ||
          a.entry.avg - b.entry.avg ||
          a.comp.overallAvg - b.comp.overallAvg
      );
      const seenDirections = new Set();
      const deduped = matches.filter((match) => {
        const directionKey = `${match.comp.mainTrait}|${match.entry.carry.id}`;
        if (seenDirections.has(directionKey)) return false;
        seenDirections.add(directionKey);
        return true;
      });
      matches.splice(0, matches.length, ...deduped);
    });
    return index;
  }

  function buildStarterItems() {
    return data.items
      .filter((item) => starterCompsByItem.has(item.key) && !/(纹章|旅者号角|异兽绘卷)/.test(item.name))
      .map((item) => ({ ...item, compMatches: starterCompsByItem.get(item.key) || [] }))
      .sort(
        (a, b) =>
          b.compMatches.length - a.compMatches.length ||
          (b.count || 0) - (a.count || 0) ||
          a.name.localeCompare(b.name, "zh-CN")
      );
  }

  function starterTransitionHeroes(item) {
    const recommendation = itemMatches.find((match) => match.key === item.key);
    if (!recommendation) {
      const rosterHeroes = new Map();
      item.compMatches.forEach((match) => {
        match.comp.roster.forEach((hero) => {
          if (hero.cost <= 3) rosterHeroes.set(String(hero.id), hero);
        });
      });
      return Array.from(rosterHeroes.values())
        .sort((a, b) => (b.stats.top4 || 0) - (a.stats.top4 || 0))
        .slice(0, 4);
    }
    const lowCostHeroes = recommendation.heroes.filter((hero) => hero.cost <= 3);
    return (lowCostHeroes.length ? lowCostHeroes : recommendation.heroes.slice().sort((a, b) => a.cost - b.cost)).slice(0, 4);
  }

  function starterSearchText(item) {
    const aliases = ITEM_ALIASES[item.key] || "";
    const compText = item.compMatches
      .map((match) => [match.comp.mainTrait, match.entry.carry.name, match.comp.roster.map((hero) => hero.name).join(" ")].join(" "))
      .join(" ");
    return normalize([item.name, aliases, item.effect, compText].join(" "));
  }

  function scheduleActiveNavUpdate() {
    if (navScrollFrame) return;
    const raf = window.requestAnimationFrame || ((callback) => window.setTimeout(callback, 16));
    navScrollFrame = raf(updateActiveNav);
  }

  function releaseNavLock() {
    if (!navLockedTarget) return;
    navLockedTarget = "";
    scheduleActiveNavUpdate();
  }

  function initNavHighlight() {
    navLinks.forEach((link) => {
      link.addEventListener("click", () => selectNavTarget(link.dataset.navTarget));
    });

    const initialTarget = hashNavTarget();
    if (initialTarget) {
      selectNavTarget(initialTarget);
    } else {
      updateActiveNav();
    }

    window.addEventListener("hashchange", () => {
      const targetId = hashNavTarget();
      if (targetId) selectNavTarget(targetId);
    });
    window.addEventListener("scroll", scheduleActiveNavUpdate, { passive: true });
    window.addEventListener("resize", scheduleActiveNavUpdate);
    window.addEventListener("wheel", releaseNavLock, { passive: true });
    window.addEventListener("touchmove", releaseNavLock, { passive: true });
    window.addEventListener("pointerdown", releaseNavLock, { passive: true });
    window.addEventListener("keydown", (event) => {
      const scrollKeys = ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "];
      if (scrollKeys.includes(event.key)) releaseNavLock();
    });
  }

  function heroSearchText(hero) {
    return normalize(
      [
        hero.name,
        hero.nickname,
        hero.title,
        hero.role,
        hero.skillName,
        hero.traits.join(" "),
        hero.items.map((item) => item.name).join(" "),
      ].join(" ")
    );
  }

  function hexSearchText(hex) {
    return normalize(
      [
        hex.name,
        hex.enName,
        hex.rarity,
        hex.desc,
        (hex.categories || []).join(" "),
        (hex.rounds || []).join(" "),
        (hex.roundVariants || []).map(roundLabel).join(" "),
      ].join(" ")
    );
  }

  function roundLabel(value) {
    return ROUND_LABELS[value] || value;
  }

  function itemTitle(item) {
    return [item.name, item.effect].filter(Boolean).join(" · ");
  }

  function sortedHeroes(list) {
    const copy = list.slice();
    switch (state.sort) {
      case "top4":
        copy.sort((a, b) => (b.stats.top4 || 0) - (a.stats.top4 || 0) || a.cost - b.cost);
        break;
      case "win":
        copy.sort((a, b) => (b.stats.win || 0) - (a.stats.win || 0) || a.cost - b.cost);
        break;
      case "name":
        copy.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
        break;
      default:
        copy.sort(
          (a, b) => a.cost - b.cost || (b.stats.top4 || 0) - (a.stats.top4 || 0) || a.name.localeCompare(b.name, "zh-CN")
        );
    }
    return copy;
  }

  function filteredHeroes() {
    const query = normalize(state.query);
    return sortedHeroes(
      data.heroes.filter((hero) => {
        if (state.cost === DEFAULT_HERO_COST_FILTER && !HIGH_COST_FILTER.has(Number(hero.cost))) return false;
        if (!["all", DEFAULT_HERO_COST_FILTER].includes(state.cost) && String(hero.cost) !== state.cost) return false;
        return !query || heroSearchText(hero).includes(query);
      })
    );
  }

  function renderSpotlight() {
    const hero = data.topHeroes[0] || data.heroes[0];
    const color = COST_COLORS[hero.cost] || COST_COLORS[4];
    els.spotlightImage.src = hero.img;
    els.spotlightImage.alt = `${hero.name}头像`;
    els.spotlightCost.textContent = `${hero.cost}费`;
    els.spotlightCost.style.background = `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 55%, #0a0e19))`;
    els.spotlightRole.textContent = hero.role;
    els.spotlightName.textContent = hero.name;
    els.spotlightTitle.textContent = hero.title || hero.traits.slice(0, 2).join(" · ");
    els.spotlightTop4.textContent = formatPercent(hero.stats.top4);
    els.spotlightWin.textContent = formatPercent(hero.stats.win);
    els.spotlightItems.innerHTML = hero.items
      .map(
        (item) => `
          <div class="spotlight-item" title="${escapeHtml(itemTitle(item))}">
            <img src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" loading="lazy">
            <span>${escapeHtml(item.name)}</span>
          </div>`
      )
      .join("");
  }

  function renderMetrics() {
    els.metricHeroes.textContent = data.meta.heroCount;
    els.metricItems.textContent = data.meta.itemCount;
    els.metricSample.textContent = formatCount(data.meta.sampleCount);
    els.metricSeason.textContent = data.meta.season;
  }

  function renderCostFilters() {
    const costCounts = data.meta.costCounts;
    const highCostCount = Array.from(HIGH_COST_FILTER).reduce((sum, cost) => sum + Number(costCounts[cost] || 0), 0);
    const buttons = [
      `<button class="cost-filter${state.cost === DEFAULT_HERO_COST_FILTER ? " active" : ""}" type="button" data-cost="${DEFAULT_HERO_COST_FILTER}">
        4–5费 <small>${highCostCount}</small>
      </button>`,
      `<button class="cost-filter${state.cost === "all" ? " active" : ""}" type="button" data-cost="all">全部 <small>${data.meta.heroCount}</small></button>`,
    ];
    Object.keys(costCounts)
      .sort((a, b) => Number(a) - Number(b))
      .forEach((cost) => {
        buttons.push(`
          <button class="cost-filter${state.cost === cost ? " active" : ""}" type="button" data-cost="${cost}">
            <i class="cost-dot cost-${cost}"></i>${cost}费 <small>${costCounts[cost]}</small>
          </button>`);
      });
    els.costFilters.innerHTML = buttons.join("");
  }

  function filteredStarterItems() {
    const query = normalize(state.starterQuery);
    return starterItemsData.filter((item) => !query || starterSearchText(item).includes(query));
  }

  function starterItemButton(item) {
    const isActive = item.key === state.starterKey;
    const alias = ITEM_ALIASES[item.key];
    return `
      <button class="starter-item${isActive ? " active" : ""}" type="button" data-starter-key="${escapeHtml(item.key)}">
        <span class="starter-item-icon"><img src="${escapeHtml(item.icon)}" alt="" loading="lazy"></span>
        <span class="starter-item-copy">
          <strong>${escapeHtml(item.name)}${alias ? `<em>${escapeHtml(alias)}</em>` : ""}</strong>
          <small>${item.compMatches.length} 套阵容 · ${formatCount(item.count)} 样本</small>
        </span>
        <span class="starter-item-score"><b>${formatPercent(item.top4)}</b><small>前四</small></span>
      </button>`;
  }

  function starterTransitionHero(hero) {
    return `
      <button class="starter-transition-hero" type="button" data-hero-id="${escapeHtml(hero.id)}">
        <img src="${escapeHtml(hero.img)}" alt="" loading="lazy">
        <span><strong>${escapeHtml(hero.name)}</strong><small>${hero.cost}费 · ${escapeHtml(hero.role)}</small></span>
        <b>${formatPercent(hero.stats.top4)}</b>
      </button>`;
  }

  function starterBuildItem(item, openingKey) {
    const isOpening = item.key === openingKey;
    return `
      <span class="starter-build-item${isOpening ? " is-opening" : ""}" title="${escapeHtml(itemTitle(item))}">
        <img src="${escapeHtml(item.icon)}" alt="" loading="lazy">
        <small>${escapeHtml(item.name)}</small>
      </span>`;
  }

  function starterRosterUnit(hero) {
    return `
      <button class="starter-roster-unit" type="button" data-hero-id="${escapeHtml(hero.id)}" title="${escapeHtml(hero.name)}">
        <img src="${escapeHtml(hero.img)}" alt="" loading="lazy">
        <small>${escapeHtml(hero.name)}</small>
      </button>`;
  }

  function starterCompCard(match, index, openingKey) {
    const { comp, entry } = match;
    const traitLine = comp.traits
      .slice(0, 3)
      .map(([trait, count]) => `${trait}${count > 1 ? ` ${count}` : ""}`)
      .join(" · ");
    return `
      <article class="starter-comp-card">
        <div class="starter-comp-head">
          <div>
            <span class="starter-comp-rank">成型方向 ${String(index + 1).padStart(2, "0")}</span>
            <h4>${escapeHtml(comp.mainTrait)} · ${escapeHtml(entry.carry.name)}</h4>
            <p>${escapeHtml(traitLine)}</p>
          </div>
          <span class="starter-comp-avg"><strong>${formatPlace(entry.avg)}</strong><small>构筑均名</small></span>
        </div>

        <div class="starter-comp-build">
          <button class="starter-carry" type="button" data-hero-id="${escapeHtml(entry.carry.id)}">
            <img src="${escapeHtml(entry.carry.img)}" alt="" loading="lazy">
            <span><strong>${escapeHtml(entry.carry.name)}</strong><small>主 C · ${entry.carry.cost}费</small></span>
          </button>
          <span class="starter-build-label">三件套</span>
          <div class="starter-build-items">${entry.items.map((item) => starterBuildItem(item, openingKey)).join("")}</div>
        </div>

        <div class="starter-comp-roster">
          <div class="starter-comp-roster-head"><span>最终阵容</span><span>${comp.roster.length} 人</span></div>
          <div class="starter-roster-units">${comp.roster.map(starterRosterUnit).join("")}</div>
        </div>

        <p class="starter-comp-foot">
          该起手构筑 ${formatCount(entry.count)} 场 · 平均名次 ${formatPlace(entry.avg)} · 阵容总样本 ${formatCount(comp.overallCount)}
        </p>
      </article>`;
  }

  function renderStarterDetail() {
    const item = starterItemsData.find((entry) => entry.key === state.starterKey);
    if (!item) {
      els.starterDetail.innerHTML = `
        <div class="starter-detail-empty">
          <span>⌕</span>
          <h3>没有匹配的起手装备</h3>
          <p>换一个装备名、别名或阵容关键词试试。</p>
        </div>`;
      return;
    }

    const matches = item.compMatches.slice(0, 4);
    const transitionHeroes = starterTransitionHeroes(item);
    const alias = ITEM_ALIASES[item.key];
    const targetText = matches
      .slice(0, 3)
      .map((match) => `${match.comp.mainTrait} · ${match.entry.carry.name}`)
      .join(" / ");

    els.starterDetail.innerHTML = `
      <header class="starter-detail-head">
        <span class="starter-detail-icon"><img src="${escapeHtml(item.icon)}" alt="" loading="lazy"></span>
        <div class="starter-detail-title">
          <span>起手装备${alias ? ` · ${escapeHtml(alias)}` : ""}</span>
          <h3>${escapeHtml(item.name)}</h3>
          <p>${escapeHtml(item.effect || "装备效果以游戏内说明为准。")}</p>
        </div>
        <div class="starter-detail-stats">
          <span><b>${formatPercent(item.top4)}</b><small>装备前四</small></span>
          <span><b>${formatPercent(item.win)}</b><small>登顶率</small></span>
          <span><b>${item.compMatches.length}</b><small>适配阵容</small></span>
        </div>
      </header>

      <div class="starter-route">
        <section class="starter-route-step">
          <span class="starter-route-label">1–3 费过渡</span>
          <div class="starter-transition-list">${transitionHeroes.map(starterTransitionHero).join("")}</div>
          <small>优先展示推荐该装备的低费弈子，并按自身前四率排序；点击可看完整装备。</small>
        </section>
        <span class="starter-route-arrow" aria-hidden="true">→</span>
        <section class="starter-route-step starter-route-target">
          <span class="starter-route-label">成型方向</span>
          <p>${escapeHtml(targetText || "暂无稳定阵容方向")}</p>
          <small>以下阵容按当前聚类中使用该起手构筑的样本量排序。</small>
        </section>
      </div>

      <div class="starter-comp-grid">${matches.map((match, index) => starterCompCard(match, index, item.key)).join("")}</div>
    `;
  }

  function renderStarterItems() {
    const items = filteredStarterItems();
    els.starterNavCount.textContent = starterItemsData.length;
    els.starterItemCount.textContent = items.length;
    if (!items.some((item) => item.key === state.starterKey)) {
      state.starterKey = items[0]?.key || "";
    }
    els.starterItemList.innerHTML = items.length
      ? items.map(starterItemButton).join("")
      : '<p class="starter-list-empty">没有找到起手装备。</p>';
    renderStarterDetail();
  }

  function filteredMatchups() {
    const query = normalize(state.matchupQuery);
    if (!query) return matchupCatalog;
    return matchupCatalog.filter((entry) =>
      normalize(
        [
          entry.comp.mainTrait,
          entry.carry.name,
          entry.comp.clusterId,
          entry.comp.roster.map((hero) => hero.name).join(" "),
          entry.comp.roster.flatMap((hero) => hero.traits || []).join(" "),
        ].join(" ")
      ).includes(query)
    );
  }

  function matchupEntryButton(entry) {
    const { comp, carry } = entry;
    const isActive = String(comp.clusterId) === state.matchupKey;
    return `
      <button class="matchup-comp-item${isActive ? " active" : ""}" type="button"
        data-matchup-key="${escapeHtml(comp.clusterId)}" aria-pressed="${isActive}">
        <span class="matchup-comp-portrait"><img src="${escapeHtml(carry.img)}" alt="" loading="lazy"></span>
        <span class="matchup-comp-copy">
          <strong>${escapeHtml(comp.mainTrait)}</strong>
          <small>${escapeHtml(carry.name)} · ${comp.roster.length} 人</small>
        </span>
        <span class="matchup-comp-score"><b>${formatPlace(comp.overallAvg)}</b><small>均名</small></span>
      </button>`;
  }

  function matchupCounterCard(counter, tone) {
    const units = counter.roster
      .slice(0, 6)
      .map(
        (hero) => `
          <button class="matchup-unit" type="button" data-hero-id="${escapeHtml(hero.id)}"
            title="查看${escapeHtml(hero.name)}" aria-label="查看${escapeHtml(hero.name)}">
            <img src="${escapeHtml(hero.img)}" alt="${escapeHtml(hero.name)}" loading="lazy">
          </button>`
      )
      .join("");

    return `
      <article class="matchup-card ${tone}">
        <div class="matchup-card-head">
          <div class="matchup-card-identity">
            <img class="matchup-card-carry" src="${escapeHtml(counter.carry.img)}" alt="" loading="lazy">
            <div>
              <strong>${escapeHtml(counter.mainTrait)}</strong>
              <small>主 C · ${escapeHtml(counter.carry.name)}</small>
            </div>
          </div>
          <span class="matchup-delta">${formatDelta(counter.placeChange)}</span>
        </div>
        <div class="matchup-card-units">${units}</div>
        <div class="matchup-card-foot">
          <span>对位名次 ${formatDelta(counter.placeChange)}</span>
          <span>重合度 ${formatSimilarity(counter.similarity)}</span>
        </div>
      </article>`;
  }

  function matchupColumn(title, subtitle, counters, tone) {
    return `
      <section class="matchup-column ${tone}">
        <div class="matchup-column-head">
          <div><span>${escapeHtml(subtitle)}</span><h4>${escapeHtml(title)}</h4></div>
          <small>${counters.length} 套</small>
        </div>
        <div class="matchup-card-stack">
          ${counters.length ? counters.map((counter) => matchupCounterCard(counter, tone)).join("") : '<p class="matchup-column-empty">暂无稳定对位数据。</p>'}
        </div>
      </section>`;
  }

  function renderMatchupDetail() {
    const entry = matchupCatalog.find((item) => String(item.comp.clusterId) === state.matchupKey);
    if (!entry) {
      els.matchupDetail.innerHTML = `
        <div class="matchup-detail-empty">
          <span>⌁</span>
          <h3>没有匹配的阵容</h3>
          <p>换一个羁绊、主 C 或弈子关键词试试。</p>
        </div>`;
      return;
    }

    const { comp, carry, weaknesses, advantages } = entry;
    const hardest = weaknesses[0];
    const easiest = advantages[0];
    const rosterNames = comp.roster.map((hero) => hero.name).join(" / ");

    els.matchupDetail.innerHTML = `
      <header class="matchup-detail-head">
        <div class="matchup-current">
          <img class="matchup-current-portrait" src="${escapeHtml(carry.img)}" alt="" loading="lazy">
          <div class="matchup-current-copy">
            <span>当前阵容 · ${formatCount(comp.overallCount)} 场样本</span>
            <h3>${escapeHtml(comp.mainTrait)} · ${escapeHtml(carry.name)}</h3>
            <p>${escapeHtml(rosterNames)}</p>
          </div>
        </div>
        <div class="matchup-stats">
          <span><b class="is-bad">${hardest ? formatDelta(hardest.placeChange) : "--"}</b><small>最难对位</small></span>
          <span><b class="is-good">${easiest ? formatDelta(easiest.placeChange) : "--"}</b><small>最佳对位</small></span>
          <span><b>${formatPlace(comp.overallAvg)}</b><small>阵容均名</small></span>
        </div>
      </header>

      <div class="matchup-verdict">
        <span class="matchup-verdict-label">核心判断</span>
        <p>
          ${hardest ? `面对 <strong>${escapeHtml(hardest.mainTrait)} · ${escapeHtml(hardest.carry.name)}</strong> 时平均名次变化 <b class="is-bad">${formatDelta(hardest.placeChange)}</b>；` : "暂无明显劣势对位；"}
          ${easiest ? `遇到 <strong>${escapeHtml(easiest.mainTrait)} · ${escapeHtml(easiest.carry.name)}</strong> 时平均名次变化 <b class="is-good">${formatDelta(easiest.placeChange)}</b>。` : "暂无明显优势对位。"}
        </p>
      </div>

      <div class="matchup-columns">
        ${matchupColumn("更难打", "被克制", weaknesses, "is-bad")}
        ${matchupColumn("更好打", "克制", advantages, "is-good")}
      </div>
    `;
  }

  function renderMatchups() {
    if (!els.matchupCompList || !els.matchupDetail) return;
    const entries = filteredMatchups();
    els.matchupNavCount.textContent = matchupCatalog.length;
    els.matchupCount.textContent = entries.length;
    if (!entries.some((entry) => String(entry.comp.clusterId) === state.matchupKey)) {
      state.matchupKey = String(entries[0]?.comp.clusterId || "");
    }
    els.matchupCompList.innerHTML = entries.length
      ? entries.map(matchupEntryButton).join("")
      : '<p class="matchup-list-empty">没有找到阵容。</p>';
    renderMatchupDetail();
  }

  function heroCard(hero) {
    const items = hero.items
      .map(
        (item) => `
          <span class="item-tile" title="${escapeHtml(itemTitle(item))}">
            <img src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" loading="lazy">
            <span>${escapeHtml(item.name)}</span>
          </span>`
      )
      .join("");

    return `
      <article class="hero-card cost-${hero.cost}" tabindex="0" role="button" data-hero-id="${escapeHtml(hero.id)}"
        aria-label="查看${escapeHtml(hero.name)}的推荐装备">
        <div class="hero-identity">
          <div class="portrait-wrap">
            <img src="${escapeHtml(hero.img)}" alt="${escapeHtml(hero.name)}" loading="lazy">
          </div>
          <h3 class="hero-name">${escapeHtml(hero.name)}</h3>
        </div>
        <div class="build-block">
          <div class="card-items">${items}</div>
        </div>
      </article>`;
  }

  function renderHexTiers() {
    if (!els.hexTiers) return;
    const hexes = data.hexes || [];
    const counts = { all: hexes.length, S: 0, A: 0, B: 0, C: 0, D: 0 };
    hexes.forEach((hex) => {
      counts[hex.tier] = (counts[hex.tier] || 0) + 1;
    });
    els.hexTiers.innerHTML = ["all", ...HEX_TIER_ORDER]
      .map(
        (tier) => `
          <button class="hex-tier-filter${tier === state.hexTier ? " active" : ""}" type="button" data-tier="${tier}"
            title="${tier === "all" ? "全部海克斯" : escapeHtml(TIER_LABELS[tier] || `${tier} 级`)}">
            ${tier === "all" ? "全部" : tier} <small>${counts[tier] || 0}</small>
          </button>`
      )
      .join("");
  }

  function renderHexPropertyFilters() {
    const hexes = data.hexes || [];
    if (els.hexRarityFilters) {
      els.hexRarityFilters.innerHTML = HEX_RARITIES.map((option) => {
        const count = option.key === "all" ? hexes.length : hexes.filter((hex) => hex.rarity === option.value).length;
        return `
          <button class="hex-option rarity-${option.key}${state.hexRarity === option.key ? " active" : ""}" type="button"
            data-rarity="${option.key}" aria-pressed="${state.hexRarity === option.key}">
            ${option.key === "all" ? "" : '<i class="hex-option-dot"></i>'}${option.label} <small>${count}</small>
          </button>`;
      }).join("");
    }

    if (els.hexRoundFilters) {
      els.hexRoundFilters.innerHTML = HEX_ROUNDS.map((round) => {
        const count = round === "all" ? hexes.length : hexes.filter((hex) => (hex.rounds || []).includes(round)).length;
        return `
          <button class="hex-option${state.hexRound === round ? " active" : ""}" type="button"
            data-round="${round}" aria-pressed="${state.hexRound === round}">
            ${round === "all" ? "全部" : round} <small>${count}</small>
          </button>`;
      }).join("");
    }
  }

  function hexCard(hex) {
    return `
      <article class="hex-card tier-${escapeHtml(hex.tier)}" tabindex="0"
        data-hex-id="${escapeHtml(hex.id)}" aria-label="${escapeHtml(`${hex.name}，${hex.tier} 级，${hex.rarity}。悬停或聚焦查看效果`)}">
        <span class="hex-icon"><img src="${escapeHtml(hex.icon)}" alt="" loading="lazy"></span>
        <div class="hex-copy"><h3>${escapeHtml(hex.name)}</h3></div>
      </article>`;
  }

  function hexTierRow(tier, hexes) {
    return `
      <section class="hex-tier-row tier-${escapeHtml(tier)}" aria-label="${escapeHtml(tier)} 级海克斯">
        <div class="hex-tier-label">
          <strong>${escapeHtml(tier)}</strong>
          <span>${hexes.length} 个</span>
        </div>
        <div class="hex-tier-items">${hexes.map(hexCard).join("")}</div>
      </section>`;
  }

  function hexPreviewContent(hex) {
    const categories = (hex.categories || []).length ? hex.categories.join(" / ") : "其他";
    const rounds = (hex.rounds || []).length ? hex.rounds.join(" / ") : "以游戏内出现规则为准";
    const variants = (hex.roundVariants || []).map(roundLabel).join(" / ") || "未标注";

    return `
      <article class="hex-preview-card tier-${escapeHtml(hex.tier)}" style="--tier-color:${TIER_COLORS[hex.tier] || TIER_COLORS.B}">
        <div class="hex-preview-head">
          <span class="hex-preview-icon"><img src="${escapeHtml(hex.icon)}" alt=""></span>
          <div class="hex-preview-title">
            <span>${escapeHtml(hex.tier)} 级 · 同档第 ${escapeHtml(hex.rank)}</span>
            <strong>${escapeHtml(hex.name)}</strong>
            <small>${escapeHtml(hex.rarity)} · ${escapeHtml(categories)}</small>
          </div>
        </div>
        <p class="hex-preview-desc">${escapeHtml(hex.desc || "效果文本暂缺，请以游戏内说明为准。")}</p>
        <div class="hex-preview-meta">
          <span>出现：${escapeHtml(rounds)}</span>
          <span>${escapeHtml(variants)}</span>
        </div>
      </article>`;
  }

  function showHexPreview(hex, target) {
    if (!els.hexHoverPreview || !hex || !target) return;
    const preview = els.hexHoverPreview;
    preview.innerHTML = hexPreviewContent(hex);
    preview.hidden = false;
    preview.style.visibility = "hidden";
    preview.style.transform = "translate3d(0, 0, 0)";

    const rect = target.getBoundingClientRect();
    const width = preview.offsetWidth;
    const height = preview.offsetHeight;
    const margin = 12;
    let left = rect.right + 12;
    if (left + width > window.innerWidth - margin) left = rect.left - width - 12;
    if (left < margin) left = Math.max(margin, Math.min(window.innerWidth - width - margin, rect.left + rect.width / 2 - width / 2));
    let top = rect.top + rect.height / 2 - height / 2;
    top = Math.max(margin, Math.min(window.innerHeight - height - margin, top));

    preview.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    preview.style.visibility = "visible";
  }

  function hideHexPreview() {
    if (!els.hexHoverPreview) return;
    els.hexHoverPreview.hidden = true;
    els.hexHoverPreview.innerHTML = "";
  }

  function renderHexes() {
    if (!els.hexGrid) return;
    hideHexPreview();
    const query = normalize(state.hexQuery);
    const rarity = HEX_RARITIES.find((option) => option.key === state.hexRarity);
    const hexes = (data.hexes || []).filter((hex) => {
      const tierMatch = state.hexTier === "all" || hex.tier === state.hexTier;
      const rarityMatch = !rarity || !rarity.value || hex.rarity === rarity.value;
      const roundMatch = state.hexRound === "all" || (hex.rounds || []).includes(state.hexRound);
      const queryMatch = !query || hexSearchText(hex).includes(query);
      return tierMatch && rarityMatch && roundMatch && queryMatch;
    });
    const tiers = state.hexTier === "all" ? HEX_TIER_ORDER : [state.hexTier];
    els.hexGrid.innerHTML = tiers
      .map((tier) => ({
        tier,
        hexes: hexes
          .filter((hex) => hex.tier === tier)
          .sort((a, b) => Number(a.rank) - Number(b.rank) || a.name.localeCompare(b.name, "zh-CN")),
      }))
      .filter((group) => group.hexes.length > 0)
      .map((group) => hexTierRow(group.tier, group.hexes))
      .join("");
    els.hexGrid.hidden = hexes.length === 0;
    if (els.hexEmptyState) els.hexEmptyState.hidden = hexes.length !== 0;
    if (els.hexResultCount) els.hexResultCount.textContent = hexes.length;
    if (els.hexFilterHint) {
      const tierText = state.hexTier === "all" ? "S–D 全部评级" : `${state.hexTier} 级`;
      const rarityText = rarity && rarity.value ? rarity.label : "";
      const roundText = state.hexRound === "all" ? "" : `${state.hexRound} 回合`;
      const hintParts = [tierText, rarityText, roundText, query ? "已应用关键词" : ""].filter(Boolean);
      els.hexFilterHint.textContent = `· ${hintParts.join(" · ")}`;
    }
  }

  function renderHeroes() {
    const heroes = filteredHeroes();
    els.resultCount.textContent = heroes.length;
    els.filterHint.textContent =
      state.cost === "all"
        ? "· 全部费用"
        : state.cost === DEFAULT_HERO_COST_FILTER
          ? "· 4–5费弈子"
          : `· ${state.cost}费弈子`;
    els.heroGrid.innerHTML = heroes.map(heroCard).join("");
    els.heroGrid.hidden = heroes.length === 0;
    els.emptyState.hidden = heroes.length !== 0;
  }

  function drawerItem(item) {
    return `
      <article class="drawer-item">
        <img src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" loading="lazy">
        <div class="drawer-item-copy">
          <strong>${escapeHtml(item.name)}</strong>
          <p>${escapeHtml(item.effect || "装备效果以游戏内说明为准。")}</p>
        </div>
        <div class="drawer-item-stat">
          <span><b>${formatPercent(item.top4)}</b>前四</span>
          <span><b>${formatCount(item.count)}</b>登场</span>
        </div>
      </article>`;
  }

  function renderDrawer(hero) {
    const color = COST_COLORS[hero.cost] || COST_COLORS[4];
    const glow = COST_GLOWS[hero.cost] || COST_GLOWS[4];
    const traits = hero.traits
      .map((trait) => `<span class="drawer-trait">${escapeHtml(trait)}</span>`)
      .join("");

    els.drawerContent.innerHTML = `
      <div class="drawer-hero" style="--drawer-cost:${color};--drawer-glow:${glow}">
        <div class="drawer-ident">
          <div class="drawer-portrait"><img src="${escapeHtml(hero.img)}" alt="${escapeHtml(hero.name)}"></div>
          <div class="drawer-name-wrap">
            <span class="drawer-cost">${hero.cost}费 · ${escapeHtml(hero.role)}</span>
            <h2>${escapeHtml(hero.name)}</h2>
            <p>${escapeHtml(hero.title || hero.nickname || "")}</p>
          </div>
        </div>
        <div class="drawer-traits">${traits}</div>
      </div>
      <div class="drawer-body">
        <section class="drawer-section">
          <div class="drawer-section-head">
            <h3>推荐装备</h3>
            <span>MetaTFT 推荐 5 件</span>
          </div>
          <div class="drawer-items">${hero.items.map(drawerItem).join("")}</div>
        </section>
        <section class="drawer-section">
          <div class="drawer-section-head">
            <h3>对局表现</h3>
            <span>${escapeHtml(data.meta.statsScope || "当前统计窗口")}</span>
          </div>
          <div class="drawer-metrics">
            <div class="drawer-metric"><b>${formatPercent(hero.stats.top4)}</b><span>前四率</span></div>
            <div class="drawer-metric"><b>${formatPercent(hero.stats.win)}</b><span>登顶率</span></div>
            <div class="drawer-metric"><b>${formatPlace(hero.stats.place)}</b><span>平均名次</span></div>
            <div class="drawer-metric"><b>${formatCount(hero.stats.count)}</b><span>登场次数</span></div>
          </div>
        </section>
        <section class="drawer-section">
          <div class="drawer-section-head">
            <h3>${escapeHtml(hero.skillName || "英雄技能")}</h3>
            <span>技能说明</span>
          </div>
          <div class="skill-card">
            <strong>${escapeHtml(hero.skillName || "被动 / 主动技能")}</strong>
            <p>${escapeHtml(hero.skill || "暂未收录技能详情。")}</p>
          </div>
        </section>
        <p class="drawer-note">装备顺序来自 MetaTFT 当前 S19 装备统计；前四率、登顶率、平均名次与登场记录按 MetaTFT 排位样本聚合。不同强化符文、站位与对局环境会影响最终选择。</p>
      </div>`;
  }

  function openDrawer(heroId, trigger) {
    const hero = heroById.get(String(heroId));
    if (!hero) return;
    state.lastTrigger = trigger || document.activeElement;
    renderDrawer(hero);
    els.drawerBackdrop.hidden = false;
    els.drawer.setAttribute("aria-hidden", "false");
    document.body.classList.add("drawer-open");
    window.requestAnimationFrame(() => els.drawerClose.focus());
  }

  function closeDrawer() {
    document.body.classList.remove("drawer-open");
    els.drawer.setAttribute("aria-hidden", "true");
    window.setTimeout(() => {
      if (!document.body.classList.contains("drawer-open")) els.drawerBackdrop.hidden = true;
    }, 310);
    if (state.lastTrigger && document.contains(state.lastTrigger)) {
      window.setTimeout(() => state.lastTrigger.focus(), 320);
    }
  }

  function setCost(cost) {
    state.cost = cost;
    els.costFilters.querySelectorAll(".cost-filter").forEach((button) => {
      button.classList.toggle("active", button.dataset.cost === cost);
    });
    renderHeroes();
  }

  function resetFilters() {
    state.cost = DEFAULT_HERO_COST_FILTER;
    state.query = "";
    state.sort = "default";
    els.searchInput.value = "";
    els.sortSelect.value = "default";
    els.costFilters.querySelectorAll(".cost-filter").forEach((button) => {
      button.classList.toggle("active", button.dataset.cost === DEFAULT_HERO_COST_FILTER);
    });
    renderHeroes();
  }

  function resetHexFilters() {
    state.hexTier = "all";
    state.hexRarity = "all";
    state.hexRound = "all";
    state.hexQuery = "";
    if (els.hexSearchInput) els.hexSearchInput.value = "";
    renderHexTiers();
    renderHexPropertyFilters();
    renderHexes();
  }

  function handleHeroActivate(event) {
    const card = event.target.closest("[data-hero-id]");
    if (!card) return;
    openDrawer(card.dataset.heroId, card);
  }

  function bindEvents() {
    els.costFilters.addEventListener("click", (event) => {
      const button = event.target.closest(".cost-filter");
      if (button) setCost(button.dataset.cost);
    });

    els.searchInput.addEventListener("input", (event) => {
      state.query = event.target.value.trim();
      renderHeroes();
    });

    els.sortSelect.addEventListener("change", (event) => {
      state.sort = event.target.value;
      renderHeroes();
    });

    if (els.hexSearchInput) {
      els.hexSearchInput.addEventListener("input", (event) => {
        state.hexQuery = event.target.value.trim();
        renderHexes();
      });
    }

    els.starterSearchInput.addEventListener("input", (event) => {
      state.starterQuery = event.target.value.trim();
      renderStarterItems();
    });

    els.starterItemList.addEventListener("click", (event) => {
      const button = event.target.closest("[data-starter-key]");
      if (!button) return;
      state.starterKey = button.dataset.starterKey;
      els.starterItemList.querySelectorAll(".starter-item").forEach((item) => {
        item.classList.toggle("active", item === button);
      });
      renderStarterDetail();
    });

    if (els.lineupTiers) {
      els.lineupTiers.addEventListener("click", (event) => {
        const button = event.target.closest("[data-lineup-tier]");
        if (!button) return;
        state.lineupTier = button.dataset.lineupTier;
        renderLineups();
      });
    }

    if (els.lineupFavoriteFilter) {
      els.lineupFavoriteFilter.addEventListener("click", () => {
        state.lineupFavoritesOnly = !state.lineupFavoritesOnly;
        renderLineups();
      });
    }

    if (els.lineupSearchInput) {
      els.lineupSearchInput.addEventListener("input", (event) => {
        state.lineupQuery = event.target.value.trim();
        renderLineups();
      });
    }

    if (els.lineupGrid) {
      els.lineupGrid.addEventListener("click", (event) => {
        const copyButton = event.target.closest("[data-copy-code]");
        if (copyButton) {
          event.preventDefault();
          event.stopPropagation();
          copyLineupCode(copyButton.dataset.copyCode, copyButton);
          return;
        }
        const favoriteButton = event.target.closest("[data-favorite-comp]");
        if (favoriteButton) {
          event.preventDefault();
          event.stopPropagation();
          toggleFavoriteComp(favoriteButton.dataset.favoriteComp);
          renderLineups();
          return;
        }
        const unitButton = event.target.closest("[data-hero-id]");
        if (unitButton) {
          handleHeroActivate(event);
          return;
        }
        if (event.target.closest("a")) return;
        const card = event.target.closest("[data-lineup-id]");
        if (card) toggleExpandedLineup(card.dataset.lineupId);
      });

      els.lineupGrid.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        if (event.target.closest("button, a")) return;
        const card = event.target.closest("[data-lineup-id]");
        if (!card) return;
        event.preventDefault();
        toggleExpandedLineup(card.dataset.lineupId);
      });
    }

    if (els.matchupSearchInput) {
      els.matchupSearchInput.addEventListener("input", (event) => {
        state.matchupQuery = event.target.value.trim();
        renderMatchups();
      });
    }

    if (els.matchupCompList) {
      els.matchupCompList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-matchup-key]");
        if (!button) return;
        state.matchupKey = button.dataset.matchupKey;
        els.matchupCompList.querySelectorAll(".matchup-comp-item").forEach((item) => {
          const isActive = item === button;
          item.classList.toggle("active", isActive);
          item.setAttribute("aria-pressed", String(isActive));
        });
        renderMatchupDetail();
      });
    }

    els.heroGrid.addEventListener("click", handleHeroActivate);
    els.heroGrid.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        const card = event.target.closest("[data-hero-id]");
        if (card) {
          event.preventDefault();
          openDrawer(card.dataset.heroId, card);
        }
      }
    });

    if (els.hexTiers) {
      els.hexTiers.addEventListener("click", (event) => {
        const button = event.target.closest(".hex-tier-filter");
        if (!button) return;
        state.hexTier = button.dataset.tier;
        renderHexTiers();
        renderHexes();
      });
    }

    if (els.hexRarityFilters) {
      els.hexRarityFilters.addEventListener("click", (event) => {
        const button = event.target.closest("[data-rarity]");
        if (!button) return;
        state.hexRarity = button.dataset.rarity;
        renderHexPropertyFilters();
        renderHexes();
      });
    }

    if (els.hexRoundFilters) {
      els.hexRoundFilters.addEventListener("click", (event) => {
        const button = event.target.closest("[data-round]");
        if (!button) return;
        state.hexRound = button.dataset.round;
        renderHexPropertyFilters();
        renderHexes();
      });
    }

    if (els.hexGrid) {
      const showCardPreview = (card) => {
        if (!card) return;
        showHexPreview(hexById.get(String(card.dataset.hexId)), card);
      };
      els.hexGrid.addEventListener("pointerover", (event) => {
        showCardPreview(event.target.closest("[data-hex-id]"));
      });
      els.hexGrid.addEventListener("pointerout", (event) => {
        const card = event.target.closest("[data-hex-id]");
        if (card && !card.contains(event.relatedTarget)) hideHexPreview();
      });
      els.hexGrid.addEventListener("pointerleave", hideHexPreview);
      els.hexGrid.addEventListener("focusin", (event) => {
        showCardPreview(event.target.closest("[data-hex-id]"));
      });
      els.hexGrid.addEventListener("focusout", hideHexPreview);
      window.addEventListener("scroll", hideHexPreview, { passive: true });
      window.addEventListener("resize", hideHexPreview);
    }

    els.starterDetail.addEventListener("click", handleHeroActivate);
    if (els.matchupDetail) els.matchupDetail.addEventListener("click", handleHeroActivate);
    els.drawerContent.addEventListener("click", handleHeroActivate);
    els.resetFilters.addEventListener("click", resetFilters);
    if (els.resetHexFilters) els.resetHexFilters.addEventListener("click", resetHexFilters);
    els.drawerClose.addEventListener("click", closeDrawer);
    els.drawerBackdrop.addEventListener("click", closeDrawer);

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && document.body.classList.contains("drawer-open")) {
        closeDrawer();
        return;
      }
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
      ) {
        event.preventDefault();
        els.searchInput.focus();
      }
    });

    if (els.mobileMenu) {
      els.mobileMenu.addEventListener("click", () => {
        document.querySelector("#heroes").scrollIntoView({ behavior: "smooth", block: "start" });
        window.setTimeout(() => els.searchInput.focus({ preventScroll: true }), 420);
      });
    }

    if (els.railToggle) {
      els.railToggle.addEventListener("click", () => {
        setRailExpanded(!document.body.classList.contains("rail-expanded"));
      });
    }
  }

  function init() {
    renderCostFilters();
    renderSpotlight();
    renderMetrics();
    renderLineups();
    renderStarterItems();
    renderMatchups();
    renderHexTiers();
    renderHexPropertyFilters();
    renderHexes();
    renderHeroes();
    bindEvents();
    initNavHighlight();
    setRailExpanded(document.body.classList.contains("rail-expanded"));
  }

  init();
})();
