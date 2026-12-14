(function () {
  "use strict";

  const data = window.JCC_DATA;
  if (!data) {
    document.body.innerHTML = '<p style="padding:40px;color:#fff">数据加载失败，请检查 assets/js/data.js。</p>';
    return;
  }

  const DATAJ = window.JCC_DATAJ_DATA || null;
  const SYNTH_ROSTER_SIZE = 8;
  const SYNTH_BEAM_WIDTH = 32;
  const SYNTH_CARRY_LIMIT = 10;
  const SYNTH_TRAIT_ALIASES = new Map([
    ["音乐制作人", "制作人"],
    ["8比特音乐", "8比特"],
  ]);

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

  function applyDataJOverrides(target) {
    if (!DATAJ) return;

    const fitSnapshot = window.JCC_EQUIP_FIT_DATA || { items: [] };
    const fitItems = fitSnapshot.items || [];
    const djEquipList = Object.values(DATAJ.items || {});
    const djEquipById = new Map(djEquipList.map((item) => [String(item.equipId), item]));
    const djEquipByLocalName = new Map();
    const djEquipByDisplayName = new Map();
    djEquipList.forEach((item) => {
      [item.localName, item.name].filter(Boolean).forEach((name) => {
        const key = normalize(name);
        if (!djEquipByLocalName.has(key)) djEquipByLocalName.set(key, item);
      });
      if (item.name) djEquipByDisplayName.set(normalize(item.name), item);
    });

    let standardMatched = 0;
    target.items.forEach((item) => {
      const djItem = djEquipByLocalName.get(normalize(item.name)) || djEquipByDisplayName.get(normalize(item.name));
      if (!djItem) return;
      standardMatched += 1;
      item.datajEquipId = String(djItem.equipId);
      item.datajName = djItem.datajName;
      item.name = djItem.name;
      item.top4 = djItem.top4;
      item.win = djItem.win;
      item.count = djItem.count;
      item.place = djItem.avg;
      item.source = "DataJ";
    });

    const fitByNorm = new Map(fitItems.map((item) => [normalize(item.name), item]));
    const datajItemObject = (djItem) => {
      const targetItem = target.items.find(
        (item) =>
          (item.datajEquipId && String(item.datajEquipId) === String(djItem.equipId)) ||
          normalize(item.name) === normalize(djItem.localName) ||
          normalize(item.name) === normalize(djItem.datajName)
      );
      const fitItem = fitByNorm.get(normalize(djItem.localName)) || fitByNorm.get(normalize(djItem.name));
      const base = targetItem || fitItem || {};
      return {
        id: String(djItem.equipId),
        key: base.key || `DJ_${djItem.equipId}`,
        name: djItem.name,
        baseName: base.baseName || djItem.name,
        effect: base.effect || djItem.effect || "推荐装备，具体效果以游戏内说明为准。",
        icon: base.icon || djItem.icon || "",
        top4: djItem.top4,
        win: djItem.win,
        count: djItem.count,
        place: djItem.avg,
        source: "DataJ",
      };
    };

    let heroMatched = 0;
    target.heroes.forEach((hero) => {
      const djHero = DATAJ.heroes && DATAJ.heroes[hero.key];
      if (!djHero) return;
      heroMatched += 1;
      hero.datajHeroId = djHero.datajHeroId;
      hero.stats = {
        ...(hero.stats || {}),
        top4: djHero.top4,
        win: djHero.win,
        count: djHero.count,
        place: djHero.avg,
        threeStarRate: djHero.threeStarRate,
        threeStarPlacement: djHero.threeStarPlacement,
        source: "DataJ",
      };
      const seen = new Set();
      const datajItems = (djHero.equips || [])
        .map((equip) => djEquipById.get(String(equip.equipId)))
        .filter(Boolean)
        .map(datajItemObject)
        .filter((item) => {
          const key = normalize(item.name);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      const fallbackItems = (hero.items || []).filter((item) => !seen.has(normalize(item.name)));
      hero.items = datajItems.concat(fallbackItems).slice(0, 5);
      hero.itemsSource = datajItems.length ? "DataJ" : "MetaTFT";
    });

    target.topItems = target.items
      .slice()
      .sort((a, b) => (b.top4 || 0) - (a.top4 || 0) || (b.count || 0) - (a.count || 0));
    target.topHeroes = target.heroes
      .slice()
      .sort((a, b) => (b.stats.top4 || 0) - (a.stats.top4 || 0) || (b.stats.count || 0) - (a.stats.count || 0));

    const djHexByNorm = new Map((DATAJ.hexes || []).map((item) => [normalize(item.name), item]));
    const localHexByDatajName = new Map();
    (target.hexes || []).forEach((hex) => {
      const normalized = normalize(hex.name);
      const aliasName = HEX_DATAJ_ALIASES.get(normalized);
      const djHex = djHexByNorm.get(normalized) || (aliasName ? djHexByNorm.get(normalize(aliasName)) : null);
      if (!djHex) return;
      localHexByDatajName.set(normalize(djHex.name), hex);
    });

    const localHexByNorm = new Map((target.hexes || []).map((hex) => [normalize(hex.name), hex]));
    const datajHexes = (DATAJ.hexes || []).map((djHex) => {
      const localAlias = HEX_DATAJ_LOCAL_ALIASES.get(normalize(djHex.name));
      const local =
        localHexByDatajName.get(normalize(djHex.name)) ||
        localHexByNorm.get(normalize(djHex.name)) ||
        (localAlias ? localHexByNorm.get(localAlias) : null) ||
        null;
      const dataj = {
        name: djHex.name,
        count: djHex.count,
        pick: djHex.pick,
        top4: djHex.top4,
        win: djHex.win,
        avg: djHex.avg,
        rounds: djHex.rounds || [],
        roundStats: djHex.roundStats || [],
      };
      return {
        id: `DJ_HEX_${djHex.name}`,
        name: djHex.name,
        enName: local?.enName || "",
        nickname: local?.nickname || "",
        icon: local?.icon || djHex.icon || "",
        rarity: local?.rarity || inferDatajHexRarity(djHex),
        desc: local?.desc || "",
        categories: (local?.categories || []).length ? local.categories.slice() : ["DataJ"],
        rounds: dataj.rounds.length ? dataj.rounds.slice() : (local?.rounds || []).slice(),
        roundVariants: local?.roundVariants || [],
        tier: "",
        rank: 0,
        hexScore: datajHexScore(djHex),
        localMatched: Boolean(local),
        dataj,
      };
    });
    const hexTextMatched = datajHexes.filter((hex) => hex.localMatched).length;
    datajHexes.sort(
      (a, b) =>
        (b.hexScore || 0) - (a.hexScore || 0) ||
        (b.dataj.top4 || 0) - (a.dataj.top4 || 0) ||
        (b.dataj.count || 0) - (a.dataj.count || 0)
    );
    const tierCounters = { S: 0, A: 0, B: 0, C: 0, D: 0 };
    datajHexes.forEach((hex, index) => {
      const percentile = datajHexes.length ? index / datajHexes.length : 1;
      hex.tier = percentile < 0.1 ? "S" : percentile < 0.3 ? "A" : percentile < 0.55 ? "B" : percentile < 0.8 ? "C" : "D";
      tierCounters[hex.tier] += 1;
      hex.rank = tierCounters[hex.tier];
    });
    target.hexes = datajHexes;

    const scope = `金铲铲 S19 ${DATAJ.gameVersion} · ${Number(DATAJ.battleCount).toLocaleString("zh-CN")} 局`;
    Object.assign(target.meta, {
      updatedAt: DATAJ.updatedAt || target.meta.updatedAt,
      source: "对局统计 · 补充数据",
      statsScope: scope,
      heroSource: scope,
      sampleCount: DATAJ.battleCount || target.meta.sampleCount,
      hexSource: "对局统计 · S/A/B/C/D 综合评分",
      hexSourceUrl: DATAJ.urls?.hex || "https://www.dataj.cc/hex",
      hexMatched: hexTextMatched,
      hexTotal: datajHexes.length,
      hexRated: datajHexes.length,
      datajEquipMatched: standardMatched,
      datajHeroMatched: heroMatched,
      datajMeta: DATAJ.meta || {},
      datajUpdatedAt: DATAJ.updatedAt,
      datajVersion: DATAJ.gameVersion,
    });
  }

  function datajHexScore(hex) {
    const count = Number(hex.count) || 0;
    const top4 = Number(hex.top4) || 0;
    const win = Number(hex.win) || 0;
    const avg = Number(hex.avg) || 4.5;
    const confidence = count / (count + 600);
    return (
      50 +
      (top4 - 50) * confidence +
      (win - 12.5) * 1.2 * confidence +
      (4.5 - avg) * 4 * confidence
    );
  }

  function inferDatajHexRarity(hex) {
    const match = String(hex.icon || "").match(/([123])\.png(?:\?|$)/i);
    if (!match) return "未知";
    return match[1] === "3" ? "棱彩" : match[1] === "2" ? "黄金" : "白银";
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
    S: "最高评级",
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

  const HEX_TIER_ORDER = ["S", "A", "B", "C", "D"];
  const LINEUP_TIER_ORDER = ["S", "A", "B", "C", "D"];
  const LINEUP_RECOMMENDED_TIERS = new Set(["S", "A", "B"]);
  const DEFAULT_HERO_COST_FILTER = "popular";
  const HIGH_COST_FILTER = new Set([5, 6, 7]);
  const POPULAR_HERO_LIMIT = 32;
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
  const EQUIP_FIT_TYPE_TABS = [
    { key: "all", label: "全部" },
    { key: "artifact", label: "神器" },
    { key: "emblem", label: "纹章" },
  ];
  const EQUIP_FIT_SORT_TABS = [
    { key: "rating", label: "按评级" },
    { key: "top4", label: "按前四率" },
    { key: "count", label: "按样本" },
  ];
  const HEX_DATAJ_ALIASES = new Map(
    Object.entries({
      "节拍": "爆点 I",
      "节拍 II": "爆点 II",
      "8级D干的传说": "8级嘀干的传说",
      "D个痛快！": "嘀个痛快！ I",
      "DD街区": "嘀嘀街区",
      "DD街区+": "嘀嘀街区加强版",
      "带之工匠": "带之工匠 I",
      "星界赐福": "星界赐福 I",
      "珠光莲花": "珠光莲花 I",
      "知识下载": "知识下载 I",
      "潘朵拉的装备": "潘朵拉的装备 I",
      "装备百宝袋": "装备百宝袋 I",
      "电火花": "电火花 I",
      "治疗法球": "治疗法球 I",
      "应急护甲": "应急护甲 I",
      "拥抱": "拥抱 I",
      "有用之材": "有用之材 I",
      "投资策略": "投资策略 I",
      "纵深": "纵深 I",
      "玻璃大炮": "玻璃大炮 I",
      "资本利得": "资本利得 I",
      "一二二三": "一，二，三",
      "C位的觉悟": "核心位的觉悟",
      "大明星": "金色星光秀",
      "好事成双": "好事成双 II",
      "金鳞精萃": "金鳞精粹",
      "羁绊树": "纹章树",
      "羁绊天梯": "拼盘天梯",
      "窃贼帮派": "秘法帮派",
      "窃贼帮派 II": "秘法帮派 II",
      "窃贼帮派 II+": "秘法帮派 II+",
      "窃贼帮派 II++": "秘法帮派 II++",
    }).map(([from, to]) => [normalize(from), to])
  );
  const HEX_DATAJ_LOCAL_ALIASES = new Map(
    Object.entries({
      "金字塔骗局，等级2": "金字塔骗局",
      "金字塔骗局，等级3": "金字塔骗局",
      "金字塔骗局，等级4": "金字塔骗局",
      "手气不错": "手气不错+",
      "蘑菇大礼包 II": "蘑菇大礼包",
      "声浪高涨，心跳合拍！": "声浪高涨，心跳合拍",
      "暴击符文": "暴击符文+",
    }).map(([from, to]) => [normalize(from), normalize(to)])
  );

  applyDataJOverrides(data);

  const SYNTH_EXCLUDED_TRAITS = new Set(["高能流行"]);
  const SYNTH_HERO_POOL = data.heroes.filter(
    (hero) =>
      Number(hero.cost) !== 7 &&
      !(hero.traits || []).some((trait) => SYNTH_EXCLUDED_TRAITS.has(normalizeTraitName(trait)))
  );

  const els = {
    costFilters: document.querySelector("#costFilters"),
    searchInput: document.querySelector("#searchInput"),
    sortSelect: document.querySelector("#sortSelect"),
    heroGrid: document.querySelector("#heroGrid"),
    emptyState: document.querySelector("#emptyState"),
    resetFilters: document.querySelector("#resetFilters"),
    resultCount: document.querySelector("#resultCount"),
    filterHint: document.querySelector("#filterHint"),
    hexNavCount: document.querySelector("#hexNavCount"),
    emblemNavCount: document.querySelector("#emblemNavCount"),
    emblemSelectedCount: document.querySelector("#emblemSelectedCount"),
    emblemSlots: document.querySelector("#emblemSlots"),
    emblemReset: document.querySelector("#emblemReset"),
    emblemRandom: document.querySelector("#emblemRandom"),
    emblemSearchInput: document.querySelector("#emblemSearchInput"),
    emblemPickerCount: document.querySelector("#emblemPickerCount"),
    emblemPickerList: document.querySelector("#emblemPickerList"),
    emblemResults: document.querySelector("#emblemResults"),
    equipViewTabs: document.querySelector("#equipViewTabs"),
    heroViewPanel: document.querySelector("#heroViewPanel"),
    equipFitPanel: document.querySelector("#equipFitPanel"),
    heroEquipTabMeta: document.querySelector("#heroEquipTabMeta"),
    equipFitTabMeta: document.querySelector("#equipFitTabMeta"),
    heroNavCount: document.querySelector("#heroNavCount"),
    equipFitTypeSelect: document.querySelector("#equipFitTypeSelect"),
    equipFitSearchInput: document.querySelector("#equipFitSearchInput"),
    equipFitCount: document.querySelector("#equipFitCount"),
    equipFitTableBody: document.querySelector("#equipFitTableBody"),
    equipFitEmpty: document.querySelector("#equipFitEmpty"),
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
    hexDatajHint: document.querySelector("#hexDatajHint"),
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
    mobileNavBackdrop: document.querySelector("#mobileNavBackdrop"),
    mobileNavClose: document.querySelector("#mobileNavClose"),
    sponsorTrigger: document.querySelector("#sponsorTrigger"),
    sponsorModal: document.querySelector("#sponsorModal"),
    sponsorBackdrop: document.querySelector("#sponsorBackdrop"),
    sponsorClose: document.querySelector("#sponsorClose"),
    spotlightImage: document.querySelector("#spotlightImage"),
    spotlightCost: document.querySelector("#spotlightCost"),
    spotlightRole: document.querySelector("#spotlightRole"),
    spotlightName: document.querySelector("#spotlightName"),
    spotlightTitle: document.querySelector("#spotlightTitle"),
    spotlightTop4: document.querySelector("#spotlightTop4"),
    spotlightWin: document.querySelector("#spotlightWin"),
    spotlightItems: document.querySelector("#spotlightItems"),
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
    emblemQuery: "",
    emblemSlots: ["", "", ""],
    emblemActiveSlot: 0,
    equipView: "heroes",
    equipFitType: "artifact",
    equipFitSort: "pick",
    equipFitQuery: "",
    equipFitKey: "",
    equipFitExpanded: false,
    lineupTier: "recommended",
    lineupQuery: "",
    lineupFavoritesOnly: false,
    expandedLineupId: "",
    matchupQuery: "",
    matchupKey: "",
    lastTrigger: null,
  };

  const heroById = new Map(data.heroes.map((hero) => [String(hero.id), hero]));
  const heroByKey = new Map(data.heroes.map((hero) => [hero.key, hero]));
  const heroByDatajId = new Map();
  const heroByName = new Map();
  data.heroes.forEach((hero) => {
    const nameKey = normalize(hero.name);
    if (!heroByName.has(nameKey)) heroByName.set(nameKey, hero);
  });
  if (DATAJ && DATAJ.heroes) {
    Object.entries(DATAJ.heroes).forEach(([key, entry]) => {
      const hero = heroByKey.get(key);
      if (!hero || !entry.datajHeroId) return;
      heroByDatajId.set(String(entry.datajHeroId), hero);
    });
  }
  const popularHeroIds = new Set(
    data.heroes
      .slice()
      .sort(
        (a, b) =>
          (b.stats.count || 0) - (a.stats.count || 0) ||
          (b.stats.top4 || 0) - (a.stats.top4 || 0) ||
          a.name.localeCompare(b.name, "zh-CN")
      )
      .slice(0, POPULAR_HERO_LIMIT)
      .map((hero) => String(hero.id))
  );
  const hexById = new Map((data.hexes || []).map((hex) => [String(hex.id), hex]));
  const itemByKey = new Map(data.items.map((item) => [item.key, item]));
  const compCatalog = buildCompCatalog();
  const lineupCatalog = buildLineupCatalog();
  const jccLineupCodeCatalog = buildJccLineupCodeCatalog();
  attachJccLineupCodes(lineupCatalog, jccLineupCodeCatalog);
  const compByClusterId = new Map(compCatalog.map((comp) => [comp.clusterId, comp]));
  const equipFitSnapshot = window.JCC_EQUIP_FIT_DATA || { meta: {}, items: [] };
  const equipFitItemByKey = new Map((equipFitSnapshot.items || []).map((item) => [item.key, item]));
  const equipFitItems = buildEquipFitItems();
  const emblemCatalog = buildEmblemCatalog();
  const emblemByKey = new Map(emblemCatalog.map((item) => [item.key, item]));
  const synthTraitCatalog = buildSyntheticTraitCatalog();
  const heroTraitNameSets = new Map(
    data.heroes.map((hero) => [String(hero.id), new Set((hero.traits || []).map(normalizeTraitName))])
  );
  const syntheticStrengthCache = new Map();
  const syntheticCompCache = new Map();
  const matchupCatalog = buildMatchupCatalog();
  state.emblemSlots = ["", "", ""];
  state.equipFitKey = equipFitItems[0]?.key || "";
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

  function formatLineupRate(value) {
    return Number.isFinite(Number(value)) ? `${Number(value).toFixed(2)}%` : "--";
  }

  function formatInteger(value) {
    return Number.isFinite(Number(value)) ? Number(value).toLocaleString("zh-CN") : "--";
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

  function setMobileNavOpen(open, restoreFocus = false) {
    if (!els.mobileMenu) return;
    document.body.classList.toggle("mobile-nav-open", open);
    els.mobileMenu.setAttribute("aria-expanded", String(open));
    const label = open ? "关闭导航" : "展开导航";
    els.mobileMenu.setAttribute("aria-label", label);
    if (els.mobileNavBackdrop) els.mobileNavBackdrop.hidden = !open;
    if (open && els.mobileNavClose) {
      window.setTimeout(() => els.mobileNavClose.focus({ preventScroll: true }), 30);
    } else if (!open && restoreFocus) {
      els.mobileMenu.focus({ preventScroll: true });
    }
  }

  function openSponsorModal() {
    if (!els.sponsorModal || !els.sponsorBackdrop) return;
    els.sponsorModal.hidden = false;
    els.sponsorBackdrop.hidden = false;
    els.sponsorModal.setAttribute("aria-hidden", "false");
    document.body.classList.add("sponsor-open");
    window.requestAnimationFrame(() => els.sponsorClose?.focus());
  }

  function closeSponsorModal(restoreFocus = false) {
    if (!els.sponsorModal || !els.sponsorBackdrop) return;
    els.sponsorModal.hidden = true;
    els.sponsorBackdrop.hidden = true;
    els.sponsorModal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("sponsor-open");
    if (restoreFocus) els.sponsorTrigger?.focus();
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

    ["hexes", "heroes", "lineups", "emblem-comps", "matchups"].forEach((targetId) => {
      const section = navTargets.get(targetId);
      if (section && section.getBoundingClientRect().top <= threshold) {
        activeTarget = targetId;
      }
    });

    setActiveNav(activeTarget);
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

    return snapshot.comps.map((comp, index) => {
      const roster = (Array.isArray(comp.units) ? comp.units : []).map((unit) => ({
        ...unit,
        id: String(unit.id),
        key: String(unit.key || unit.id),
        name: unit.name,
        cost: Number(unit.cost) || 0,
        img: unit.img || "",
      }));
      const rosterByKey = new Map(roster.map((hero) => [hero.key, hero]));
      const builds = (Array.isArray(comp.builds) ? comp.builds : []).map((build) => ({
        ...build,
        items: Array.isArray(build.items) ? build.items : [],
        carry: rosterByKey.get(String(build.unitKey || "")) || null,
      }));
      const buildByUnit = new Map(builds.map((build) => [String(build.unitKey || ""), build]));
      const carry = rosterByKey.get(String(comp.carryKey || "")) || builds.find((build) => build.carry)?.carry || roster[0];
      if (!carry) return null;

      const bestBuild = buildByUnit.get(carry.key) || null;
      const traits = Array.isArray(comp.traits) ? comp.traits : [];
      const conditions = Array.isArray(comp.conditions) ? comp.conditions : [];
      const rawTier = String(comp.tier || "").toUpperCase();
      const tier = LINEUP_TIER_ORDER.includes(rawTier) ? rawTier : lineupTierFor(comp.avg);

      return {
        ...comp,
        gameVersion: comp.gameVersion || snapshot.gameVersion || "",
        roster,
        traits,
        conditions,
        builds,
        buildByUnit,
        bestBuild,
        carry,
        mainTrait: comp.mainTrait || traits[0]?.name || "混合阵容",
        placementDistribution: Array.isArray(comp.placementDistribution) ? comp.placementDistribution : [],
        overallAvg: comp.avg,
        overallCount: comp.count,
        adjustedAvg: comp.avg,
        lineupRank: Number(comp.rank) || index + 1,
        tier,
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
            lineup.mainTrait,
            lineup.carry?.name,
            ...lineup.roster.map((hero) => hero.name),
            ...lineup.traits.map((trait) => trait.name),
            ...lineup.conditions.map((condition) => condition.name),
            lineup.gameCode,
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
    const thresholds = String(trait.numList || "")
      .split("|")
      .filter(Boolean)
      .join("/");
    const label = thresholds ? `${trait.name}（${thresholds}）` : trait.name;
    return `
      <span class="lineup-trait trait-style-${Number(trait.style) || 1}" title="${escapeHtml(label)}">
        <i></i>${escapeHtml(trait.name)}
      </span>`;
  }

  function lineupTraitLabel(trait) {
    const thresholds = String(trait?.numList || "")
      .split("|")
      .filter(Boolean)
      .join("/");
    return thresholds ? `${trait.name}（${thresholds}）` : String(trait?.name || "");
  }

  function lineupItemIcon(item, variant = "") {
    const name = item?.name || "装备";
    if (!item?.icon) {
      return `<span class="lineup-item-fallback ${variant}" title="${escapeHtml(name)}">${escapeHtml(name.slice(0, 1))}</span>`;
    }
    return `
      <span class="lineup-item-icon ${variant}" title="${escapeHtml(name)}">
        <img src="${escapeHtml(item.icon)}" alt="${escapeHtml(name)}" loading="lazy">
      </span>`;
  }

  function lineupRosterUnit(lineup, hero) {
    const build = lineup.buildByUnit.get(hero.key);
    const items = (build?.items || []).slice(0, 3).map((item) => lineupItemIcon(item, "mini")).join("");
    const buildNames = (build?.items || []).map((item) => item.name).join(" / ");
    const costLabel = hero.cost > 0 ? `${hero.cost}费` : "特殊单位";
    const starLabel = Number(hero.star) === 3 ? "三星" : "";
    const unitTitle = [hero.name, costLabel, starLabel, buildNames ? `推荐装备：${buildNames}` : ""].filter(Boolean).join(" · ");
    const hasHeroDetail = Boolean(hero.local && heroById.has(String(hero.id)));
    const avatar = hero.img
      ? `<span class="lineup-unit-avatar"><img src="${escapeHtml(hero.img)}" alt="" loading="lazy"></span>`
      : `<span class="lineup-unit-avatar is-fallback" aria-hidden="true">${escapeHtml((hero.name || "?").slice(0, 1))}</span>`;
    const className = `lineup-roster-unit${hero.key === lineup.carry.key ? " core" : ""}${hasHeroDetail ? "" : " is-static"}`;
    if (!hasHeroDetail) {
      return `
        <div class="${className}" title="${escapeHtml(unitTitle)}">
          ${avatar}
          <strong>${escapeHtml(hero.name)}</strong>
          <span class="lineup-unit-items">${items}</span>
        </div>`;
    }
    return `
      <button class="${className}" type="button" data-hero-id="${escapeHtml(hero.id)}"
        title="${escapeHtml(unitTitle)}" aria-label="查看${escapeHtml(hero.name)}">
        ${avatar}
        <strong>${escapeHtml(hero.name)}</strong>
        <span class="lineup-unit-items">${items}</span>
      </button>`;
  }

  function lineupDetailContent(lineup) {
    const mainTrait = lineup.mainTrait || lineup.traits[0]?.name || "核心羁绊";
    const carry = lineup.carry;
    const buildItems = lineup.bestBuild?.items || [];
    const carryItems = buildItems.map((item) => item.name).join(" / ");
    const secondaryBuilds = lineup.builds
      .filter((build) => build.carry && build.unitKey !== lineup.carry.key && build.items.length)
      .map((build) => `${build.carry.name}：${build.items.map((item) => item.name).join(" / ")}`);
    const coreUnits = lineup.roster.filter((hero) => hero.isCore).map((hero) => hero.name);
    const threeStarUnits = lineup.roster.filter((hero) => Number(hero.star) === 3).map((hero) => hero.name);
    const lowCostHeroes = lineup.roster
      .filter((hero) => hero.cost > 0 && hero.cost <= 2)
      .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, "zh-CN"))
      .slice(0, 5)
      .map((hero) => hero.name);
    const traitText = lineup.traits.map(lineupTraitLabel).filter(Boolean).join("、");
    const conditionText = lineup.conditions.length
      ? lineup.conditions
          .map((condition) => `${condition.name}${condition.desc ? `：${condition.desc}` : ""}`)
          .join("；")
      : "当前快照未记录这套阵容必须绑定的强化符文条件；实战中优先选择能直接补强主 C 装备、经济或核心羁绊的强化。";
    const distribution = (lineup.placementDistribution || []).map((value) => Number(value) || 0);
    const distributionTotal = distribution.reduce((sum, value) => sum + value, 0);
    const distributionText = distributionTotal > 0
      ? distribution
          .map((value, index) => `第 ${index + 1} 名 ${formatInteger(value)} 局（${((value / distributionTotal) * 100).toFixed(1)}%）`)
          .join("；")
      : "当前快照未提供完整的 1–8 名分布。";
    const positionedUnits = lineup.roster
      .filter((hero) => hero.position)
      .map((hero) => `${hero.name}（${hero.position}）`);
    const positionText = positionedUnits.length
      ? `记录的站位坐标（行,列）为：${positionedUnits.join("、")}。实战中让${carry.name}避开敌方主坦和第一轮爆发，前排分散承伤，并根据对手左右换边。`
      : `让${carry.name}避开敌方主坦和第一轮爆发，前排分散承伤，并根据对手左右换边。`;
    const lowCostLead = lowCostHeroes.length ? lowCostHeroes.join("、") : "低费弈子";
    const economyText =
      carry.cost > 0 && carry.cost <= 3
        ? `主 C 为 ${carry.cost} 费，可结合来牌与血量考虑在中期追三星${carry.name}；前期优先用${lowCostLead}过渡，再围绕${mainTrait}补齐 ${lineup.roster.length} 人。`
        : `主 C 为 ${carry.cost || "高"} 费，优先稳血升级人口寻找${carry.name}；前期可用${lowCostLead}过渡，后期围绕${mainTrait}补齐 ${lineup.roster.length} 人。`;
    const overview = `${lineup.title} 在金铲铲 S19 版本 ${lineup.gameVersion || "19.1a"} 中，本页按评级排序第 ${lineup.lineupRank} 位，评级 ${lineup.tier}（${LINEUP_TIER_LABELS[lineup.tier] || lineup.tier}）。这是一套 ${lineup.roster.length} 人阵容，以${mainTrait}为主轴，主 C 为${carry.cost > 0 ? ` ${carry.cost} 费` : ""}${carry.name}。样本共 ${formatCount(lineup.count)} 局，平均名次 ${formatPlace(lineup.avg)}，前四率 ${formatPercent(lineup.top4)}，登顶率 ${formatPercent(lineup.win)}，出场率 ${formatLineupRate(lineup.pickRate)}。`;

    return {
      overview,
      equipment: `当前主 C 构筑为：${carry.name} 推荐 ${carryItems || "暂无装备记录"}。${buildItems.length ? "该组合来自对局装备聚合，实战仍需按来牌和强化符文灵活替换。" : "当前快照没有记录主 C 装备，优先按主 C 输出类型补齐三件套。"}`,
      secondary: secondaryBuilds.length
        ? `还记录了以下装备分配：${secondaryBuilds.join("；")}。装备有余量时，先保证主 C 三件套，再为副 C 和前排补功能装。`
        : "当前样本没有稳定记录其他弈子的装备组合，优先保证主 C 三件套，其余装备交给前排和功能位。",
      conditions: conditionText,
      economy: economyText,
      traits: traitText
        ? `阵容覆盖 ${traitText}。${coreUnits.length ? `标记的核心弈子：${coreUnits.join("、")}。` : ""}${threeStarUnits.length ? `标记需要三星的弈子：${threeStarUnits.join("、")}。` : "当前快照没有标记需要追三星的弈子。"}`
        : "当前羁绊数据不足，按阵容成员的高费卡与功能位补强。",
      positioning: positionText,
      distribution: distributionText,
    };
  }

  function lineupCodeFor(lineup) {
    return String(lineup?.gameCode || lineup?.jccCodeMatch?.strategy?.code || "").trim();
  }

  function lineupCodePanel(lineup) {
    const code = lineupCodeFor(lineup);
    if (lineup.gameCode && code) {
      return `
        <div class="lineup-code-panel">
          <div class="lineup-code-copy">
            <span class="lineup-code-kicker">JCC LINEUP CODE</span>
            <strong>${escapeHtml(lineup.title)} · 金铲铲 S19 阵容码</strong>
            <p>阵容码对应版本 <b>${escapeHtml(lineup.gameVersion || "19.1a")}</b>。复制后可在金铲铲阵容工具中导入；棋子星级、装备分配与站位以该码为准。</p>
            <code title="${escapeHtml(code)}">${escapeHtml(code)}</code>
          </div>
          <div class="lineup-code-actions">
            <button class="lineup-copy-code" type="button" data-copy-code="${escapeHtml(lineup.clusterId)}">复制阵容码</button>
            <a href="${escapeHtml(lineup.datajUrl || "https://www.dataj.cc/comp")}" target="_blank" rel="noreferrer">查看阵容详情 ↗</a>
            <span class="lineup-code-status" aria-live="polite"></span>
          </div>
        </div>`;
    }

    const match = lineup.jccCodeMatch;
    if (!match || !code) {
      return `
        <div class="lineup-code-panel is-unavailable">
          <div class="lineup-code-copy">
            <span class="lineup-code-kicker">JCC LINEUP CODE</span>
            <strong>暂未提供这套阵容的阵容码</strong>
            <p>当前快照没有返回可直接导入的金铲铲 S19 阵容码。为避免导入后棋子或装备错位，这里不生成占位码。</p>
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
          <code title="${escapeHtml(code)}">${escapeHtml(code)}</code>
        </div>
        <div class="lineup-code-actions">
          <button class="lineup-copy-code" type="button" data-copy-code="${escapeHtml(lineup.clusterId)}">复制阵容码</button>
          <a href="${escapeHtml(strategy.sourceUrl)}" target="_blank" rel="noreferrer">查看阵容详情 ↗</a>
          <span class="lineup-code-status" aria-live="polite"></span>
        </div>
      </div>`;
  }

  function lineupCard(lineup) {
    const isFavorite = favoriteCompIds.has(String(lineup.clusterId));
    const isExpanded = state.expandedLineupId === String(lineup.clusterId);
    const traits = lineup.traits.map(lineupTraitBadge).join("");
    const buildItems = (lineup.bestBuild?.items || []).map((item) => lineupItemIcon(item, "detail")).join("");
    const code = lineupCodeFor(lineup);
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
              <span class="lineup-tag level">${escapeHtml(lineup.mainTrait || "混合阵容")}</span>
              <span class="lineup-tag reroll">主 C ${escapeHtml(lineup.carry.name)}</span>
              <span class="lineup-tag">${lineup.roster.length} 人</span>
            </div>
          </div>

          <div class="lineup-board${code ? " has-code" : ""}">
            <div class="lineup-traits">${traits}</div>
            <div class="lineup-roster">${lineup.roster.map((hero) => lineupRosterUnit(lineup, hero)).join("")}</div>
            ${
              code
                ? `<button class="lineup-code-quick" type="button" data-copy-code="${escapeHtml(lineup.clusterId)}"
                    title="直接复制 ${escapeHtml(lineup.title)} 的金铲铲阵容码">复制阵容码</button>`
                : ""
            }
          </div>

          <div class="lineup-stats">
            <div><span>平均名次</span><strong>${formatPlace(lineup.avg)}</strong></div>
            <div><span>出场率</span><strong>${formatLineupRate(lineup.pickRate)}</strong></div>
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
              <span>评级 <b>${lineup.tier}</b></span>
              <span>版本 <b>${escapeHtml(lineup.gameVersion || "19.1a")}</b></span>
            </div>
            <div class="lineup-detail-grid">
              <section>
                <h4>核心装备</h4>
                <p>${escapeHtml(detail.equipment)}</p>
              </section>
              <section>
                <h4>装备分配</h4>
                <p>${escapeHtml(detail.secondary)}</p>
              </section>
              <section>
                <h4>强化符文条件</h4>
                <p>${escapeHtml(detail.conditions)}</p>
              </section>
              <section>
                <h4>羁绊构成</h4>
                <p>${escapeHtml(detail.traits)}</p>
              </section>
              <section class="lineup-detail-wide">
                <h4>成型思路（参考）</h4>
                <p>${escapeHtml(detail.economy)}</p>
              </section>
              <section class="lineup-detail-wide">
                <h4>站位记录</h4>
                <p>${escapeHtml(detail.positioning)}</p>
              </section>
              <section class="lineup-detail-wide">
                <h4>名次分布</h4>
                <p>${escapeHtml(detail.distribution)}</p>
              </section>
            </div>
          </div>
          <div class="lineup-carry-build">
            <div class="lineup-carry-build-head">
              <img src="${escapeHtml(lineup.carry.img)}" alt="" loading="lazy">
              <span><strong>${escapeHtml(lineup.carry.name)}</strong><small>主 C 三件套 · 推荐</small></span>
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
      const count = lineupCatalog.filter((lineup) => lineupCodeFor(lineup)).length;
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
    const code = lineupCodeFor(lineup);
    if (!code || !button) return;
    const card = button.closest("[data-lineup-id]");
    const status = card?.querySelector(".lineup-code-status");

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
      link.addEventListener("click", () => {
        selectNavTarget(link.dataset.navTarget);
        if (document.body.classList.contains("mobile-nav-open")) setMobileNavOpen(false, true);
      });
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
        hex.dataj?.name,
        hex.enName,
        hex.rarity,
        hex.desc,
        (hex.categories || []).join(" "),
        (hex.rounds || []).join(" "),
        (hex.dataj?.rounds || []).join(" "),
        hex.tier,
        (hex.roundVariants || []).map(roundLabel).join(" "),
      ].join(" ")
    );
  }

  function roundLabel(value) {
    return ROUND_LABELS[value] || value;
  }

  function hexIconMarkup(hex, className) {
    return `<span class="${escapeHtml(className || "hex-icon")}">${
      hex.icon ? `<img src="${escapeHtml(hex.icon)}" alt="" loading="lazy">` : '<i aria-hidden="true">?</i>'
    }</span>`;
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
        if (state.cost === "popular") {
          copy.sort(
            (a, b) =>
              (b.stats.count || 0) - (a.stats.count || 0) ||
              (b.stats.top4 || 0) - (a.stats.top4 || 0) ||
              a.name.localeCompare(b.name, "zh-CN")
          );
          break;
        }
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
        if (state.cost === "popular" && !popularHeroIds.has(String(hero.id))) return false;
        if (state.cost === "5-7" && !HIGH_COST_FILTER.has(Number(hero.cost))) return false;
        if (!["all", "popular", "5-7"].includes(state.cost) && String(hero.cost) !== state.cost) return false;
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

  function renderCostFilters() {
    const costCounts = data.meta.costCounts;
    const highCostCount = Object.entries(costCounts).reduce(
      (sum, [cost, count]) => (HIGH_COST_FILTER.has(Number(cost)) ? sum + Number(count || 0) : sum),
      0
    );
    const buttons = [
      `<button class="cost-filter${state.cost === "popular" ? " active" : ""}" type="button" data-cost="popular"
        title="按登场记录排序的前 ${POPULAR_HERO_LIMIT} 名弈子">
        热门 <small>${popularHeroIds.size}</small>
      </button>`,
      `<button class="cost-filter${state.cost === "all" ? " active" : ""}" type="button" data-cost="all">全部 <small>${data.meta.heroCount}</small></button>`,
    ];
    Object.keys(costCounts)
      .filter((cost) => !HIGH_COST_FILTER.has(Number(cost)))
      .sort((a, b) => Number(a) - Number(b))
      .forEach((cost) => {
        buttons.push(`
          <button class="cost-filter${state.cost === cost ? " active" : ""}" type="button" data-cost="${cost}">
            <i class="cost-dot cost-${cost}"></i>${cost}费 <small>${costCounts[cost]}</small>
          </button>`);
      });
    buttons.push(`
      <button class="cost-filter${state.cost === "5-7" ? " active" : ""}" type="button" data-cost="5-7">
        <i class="cost-dot cost-5-7"></i>5–7费 <small>${highCostCount}</small>
      </button>`);
    els.costFilters.innerHTML = buttons.join("");
  }

  function resolveDataJLocalHero(ref) {
    if (!ref) return null;
    if (ref.localHeroKey && heroByKey.has(ref.localHeroKey)) return heroByKey.get(ref.localHeroKey);
    if (ref.datajHeroId && heroByDatajId.has(String(ref.datajHeroId))) {
      return heroByDatajId.get(String(ref.datajHeroId));
    }
    const name = ref.heroName || ref.name;
    return name ? heroByName.get(normalize(name)) || null : null;
  }

  function normalizeTraitName(name) {
    const stripped = String(name || "").replace(/纹章$/, "").trim();
    return SYNTH_TRAIT_ALIASES.get(stripped) || stripped;
  }

  function buildSyntheticTraitCatalog() {
    const catalog = new Map();
    const snapshot = window.JCC_LINEUP_DATA;
    (snapshot?.comps || []).forEach((comp) => {
      (comp.traits || []).forEach((trait) => {
        const name = normalizeTraitName(trait.name);
        const breakpoints = String(trait.numList || "")
          .split("|")
          .map(Number)
          .filter((value) => Number.isFinite(value) && value > 0);
        if (!name || !breakpoints.length || catalog.has(name)) return;
        catalog.set(name, {
          name,
          breakpoints,
          numList: breakpoints.join("|"),
          style: Number(trait.style) || 1,
        });
      });
    });
    return catalog;
  }

  function buildEmblemCatalog() {
    if (!DATAJ || !Array.isArray(DATAJ.specialEquips)) return [];
    return DATAJ.specialEquips
      .filter((item) => item.type === "emblem")
      .map((item) => ({ ...item, key: String(item.equipId), datajComps: item.datajComps || [] }))
      .sort((a, b) => (b.top4 || 0) - (a.top4 || 0) || (b.count || 0) - (a.count || 0));
  }

  function emblemTraitName(emblem) {
    return normalizeTraitName(emblem?.localName || emblem?.datajName || emblem?.name || "");
  }

  function selectedEmblems() {
    return state.emblemSlots.map((key) => emblemByKey.get(key)).filter(Boolean);
  }

  function emblemSearchText(item) {
    const compText = item.datajComps
      .map((comp) =>
        [
          comp.name,
          comp.carrier?.heroName,
          ...(comp.carrier?.items || []).map((equip) => equip.name),
        ].join(" ")
      )
      .join(" ");
    return normalize([item.name, item.datajName, item.localName, item.effect, compText].join(" "));
  }

  function filteredEmblems() {
    const query = normalize(state.emblemQuery);
    return emblemCatalog.filter((item) => !query || emblemSearchText(item).includes(query));
  }

  function emblemSlotMarkup(index) {
    const key = state.emblemSlots[index];
    const item = emblemByKey.get(key);
    const isActive = state.emblemActiveSlot === index;
    return `
      <button class="emblem-slot${isActive ? " active" : ""}${item ? " is-filled" : ""}" type="button"
        data-emblem-slot="${index}" aria-pressed="${isActive}">
        <span class="emblem-slot-order">0${index + 1}</span>
        <span class="emblem-slot-icon">${item ? `<img src="${escapeHtml(item.icon)}" alt="" loading="lazy">` : "<i>+</i>"}</span>
        <span class="emblem-slot-copy">
          <strong>${item ? escapeHtml(item.name) : `选择第 ${index + 1} 个纹章`}</strong>
        </span>
      </button>`;
  }

  function renderEmblemPicker() {
    if (!els.emblemSlots || !els.emblemPickerList) return;
    const selected = selectedEmblems();
    const items = filteredEmblems();
    if (els.emblemSelectedCount) els.emblemSelectedCount.textContent = `${selected.length}/3`;
    if (els.emblemPickerCount) els.emblemPickerCount.textContent = emblemCatalog.length;
    if (els.emblemNavCount) els.emblemNavCount.textContent = emblemCatalog.length;

    els.emblemSlots.innerHTML = [0, 1, 2].map(emblemSlotMarkup).join("");
    els.emblemPickerList.innerHTML = items.length
      ? items
          .map((item) => {
            const usedSlots = state.emblemSlots
              .map((key, index) => (key === item.key ? index : -1))
              .filter((index) => index >= 0);
            const usedOther = usedSlots.some((index) => index !== state.emblemActiveSlot);
            const isCurrent = state.emblemSlots[state.emblemActiveSlot] === item.key;
            return `
              <button class="emblem-list-item${isCurrent ? " active" : ""}${usedOther ? " is-used" : ""}" type="button"
                data-emblem-key="${escapeHtml(item.key)}" aria-pressed="${isCurrent}" ${usedOther ? "disabled" : ""}>
                <span class="emblem-list-icon"><img src="${escapeHtml(item.icon)}" alt="" loading="lazy"></span>
                <span class="emblem-list-copy">
                  <strong>${escapeHtml(item.name)}</strong>
                  ${usedOther ? "<small>已在其他槽位选择</small>" : ""}
                </span>
                <span class="emblem-list-side"><b>${formatPercent(item.top4)}</b><small>前四</small></span>
              </button>`;
          })
          .join("")
      : '<p class="emblem-list-empty">没有找到这个纹章，换个名称试试。</p>';
  }

  function emblemSummaryChip(emblem, index) {
    return `
      <span class="emblem-summary-chip">
        <span class="emblem-summary-order">0${index + 1}</span>
        <img src="${escapeHtml(emblem.icon)}" alt="" loading="lazy">
        <span><strong>${escapeHtml(emblem.name)}</strong></span>
      </span>`;
  }

  function syntheticHeroStrength(hero) {
    const key = String(hero?.id || hero?.key || hero?.name || "");
    if (syntheticStrengthCache.has(key)) return syntheticStrengthCache.get(key);
    const stats = hero?.stats || {};
    const count = Number(stats.count) || 0;
    const confidence = count / (count + 15000);
    const strength = (
      (Number(stats.top4) - 50) * 0.55 +
      (Number(stats.win) - 12.5) * 0.95 +
      (4.5 - (Number(stats.place ?? stats.avg) || 4.5)) * 9
    ) * (0.65 + 0.35 * confidence) + Math.log10(count + 1) * 0.8;
    syntheticStrengthCache.set(key, strength);
    return strength;
  }

  function createSyntheticEvaluator(selected, emblemFocus = false) {
    const selectedTraits = Array.from(new Set(selected.map(emblemTraitName).filter(Boolean)));
    const selectedTraitSet = new Set(selectedTraits);

    return function evaluate(team) {
      const nativeCounts = new Map();
      team.forEach((hero) => {
        (heroTraitNameSets.get(String(hero.id)) || new Set()).forEach((trait) => {
          nativeCounts.set(trait, (nativeCounts.get(trait) || 0) + 1);
        });
      });
      const traitNames = new Set([...nativeCounts.keys(), ...selectedTraitSet]);

      let traitScore = 0;
      const traitStates = [];
      traitNames.forEach((name) => {
        const definition = synthTraitCatalog.get(name) || { breakpoints: [2, 4, 6], style: 1, numList: "2|4|6" };
        const nativeCount = nativeCounts.get(name) || 0;
        const emblemCount = selectedTraitSet.has(name) ? 1 : 0;
        const effectiveCount = nativeCount + emblemCount;
        let nativeLevelIndex = -1;
        let effectiveLevelIndex = -1;
        definition.breakpoints.forEach((breakpoint, index) => {
          if (nativeCount >= breakpoint) nativeLevelIndex = index;
          if (effectiveCount >= breakpoint) effectiveLevelIndex = index;
        });
        const styleWeight = definition.style === 4 ? 0.45 : definition.style === 3 ? 1.05 : 1;
        const active = effectiveLevelIndex >= 0;
        const gainedTier = effectiveLevelIndex > nativeLevelIndex;
        if (active) {
          const maxBreakpoint = definition.breakpoints[definition.breakpoints.length - 1];
          traitScore += (3 + effectiveLevelIndex * 5 + Math.min(effectiveCount, maxBreakpoint) * 0.35) * styleWeight;
        }
        if (selectedTraitSet.has(name)) {
          if (gainedTier) {
            traitScore += 38 + effectiveLevelIndex * 9;
          } else {
            traitScore += emblemFocus ? -105 : -14;
          }
        }
        traitStates.push({
          name,
          count: effectiveCount,
          nativeCount,
          emblemCount,
          effectiveCount,
          active,
          levelIndex: effectiveLevelIndex,
          nativeLevelIndex,
          gainedTier,
          breakpoint: active ? definition.breakpoints[effectiveLevelIndex] : definition.breakpoints[0],
          numList: definition.numList,
          style: definition.style,
          selected: selectedTraitSet.has(name),
        });
      });

      const heroScore = team.reduce((sum, hero) => sum + syntheticHeroStrength(hero), 0);
      const tankCount = team.filter((hero) => String(hero.role || "").includes("坦克")).length;
      const fiveCostCount = team.filter((hero) => Number(hero.cost) === 5).length;
      const sevenCostCount = team.filter((hero) => Number(hero.cost) === 7).length;
      const rolePenalty =
        Math.max(0, 2 - tankCount) * 30 +
        Math.max(0, fiveCostCount - 2) * 15 +
        Math.max(0, sevenCostCount - 1) * 25;
      const costPenalty = team.reduce((sum, hero) => {
        if (Number(hero.cost) === 7) return sum + 8;
        if (Number(hero.cost) === 5) return sum + 2.5;
        if (Number(hero.cost) === 4) return sum + 0.6;
        return sum;
      }, 0);
      const naturalActiveTraits = traitStates.filter((trait) => trait.active && trait.style !== 4);
      const isolatedCount = team.filter((hero) => {
        const traits = heroTraitNameSets.get(String(hero.id)) || new Set();
        return !naturalActiveTraits.some((trait) => traits.has(trait.name));
      }).length;
      const naturalPenalty = isolatedCount * 8;
      const activeTraits = traitStates
        .filter((trait) => trait.active)
        .sort(
          (a, b) =>
            Number(b.selected) - Number(a.selected) ||
            b.levelIndex - a.levelIndex ||
            (b.style === 3) - (a.style === 3) ||
            b.count - a.count
        );

      return {
        selectedTraits,
        score: heroScore + traitScore - rolePenalty - costPenalty - naturalPenalty,
        heroScore,
        traitScore,
        rolePenalty,
        costPenalty,
        naturalPenalty,
        isolatedCount,
        tankCount,
        fiveCostCount,
        sevenCostCount,
        traitStates,
        activeTraits,
        emblemValueCount: traitStates.filter((trait) => trait.selected && trait.gainedTier).length,
      };
    };
  }

  function buildSyntheticTeamForCarry(carry, heroPool, evaluate) {
    let states = [{ team: [carry], score: 0 }];
    for (let depth = 1; depth < SYNTH_ROSTER_SIZE; depth += 1) {
      const next = [];
      states.forEach((state) => {
        const usedIds = new Set(state.team.map((hero) => String(hero.id)));
        const fiveCostCount = state.team.filter((hero) => Number(hero.cost) === 5).length;
        const sevenCostCount = state.team.filter((hero) => Number(hero.cost) === 7).length;
        heroPool.forEach((hero) => {
          if (usedIds.has(String(hero.id))) return;
          if (Number(hero.cost) === 5 && fiveCostCount >= 2) return;
          if (Number(hero.cost) === 7 && sevenCostCount >= 1) return;
          const team = state.team.concat(hero);
          const evaluation = evaluate(team);
          next.push({ team, score: evaluation.score, evaluation });
        });
      });
      next.sort((a, b) => b.score - a.score);
      states = next.slice(0, SYNTH_BEAM_WIDTH);
      if (!states.length) break;
    }
    return states.filter((state) => state.team.length === SYNTH_ROSTER_SIZE);
  }

  function syntheticWeightedStats(team) {
    let weightTotal = 0;
    let top4 = 0;
    let win = 0;
    let place = 0;
    team.forEach((hero) => {
      const stats = hero.stats || {};
      const weight = Math.sqrt(Math.max(1, Number(stats.count) || 1));
      weightTotal += weight;
      top4 += (Number(stats.top4) || 0) * weight;
      win += (Number(stats.win) || 0) * weight;
      place += (Number(stats.place ?? stats.avg) || 4.5) * weight;
    });
    return weightTotal
      ? { top4: top4 / weightTotal, win: win / weightTotal, place: place / weightTotal }
      : { top4: 0, win: 0, place: 4.5 };
  }

  function syntheticTierFor(stats, emblemValueCount) {
    const score = stats.top4 + (stats.win - 12.5) * 1.2 + (4.5 - stats.place) * 6 + emblemValueCount * 1.5;
    return { score, tier: score >= 68 ? "S" : score >= 62 ? "A" : score >= 55 ? "B" : "C" };
  }

  function syntheticDifficulty(team) {
    const highCosts = team.filter((hero) => Number(hero.cost) >= 5).length;
    if (team.some((hero) => Number(hero.cost) === 7) || highCosts >= 3) return "高";
    if (highCosts >= 2 || team.filter((hero) => Number(hero.cost) === 4).length >= 4) return "中";
    return "低";
  }

  function assignSyntheticEmblems(team, selected, mainCarry, evaluation) {
    const usedIds = new Set();
    return selected.map((emblem, index) => {
      const trait = emblemTraitName(emblem);
      const traitState = evaluation.traitStates.find((state) => state.name === trait);
      const candidates = team
        .filter((hero) => !usedIds.has(String(hero.id)))
        .sort((a, b) => {
          const aNative = heroTraitNameSets.get(String(a.id))?.has(trait) ? 1 : 0;
          const bNative = heroTraitNameSets.get(String(b.id))?.has(trait) ? 1 : 0;
          if (aNative !== bNative) return aNative - bNative;
          const aIsCarry = String(a.id) === String(mainCarry.id) ? 1 : 0;
          const bIsCarry = String(b.id) === String(mainCarry.id) ? 1 : 0;
          if (aIsCarry !== bIsCarry) return aIsCarry - bIsCarry;
          return syntheticHeroStrength(b) - syntheticHeroStrength(a);
        });
      const holder = candidates[0] || team[index % team.length];
      if (holder) usedIds.add(String(holder.id));
      return { emblem, trait, traitState, holder };
    });
  }

  function syntheticCombinations(items, size) {
    if (size <= 0) return [[]];
    if (size > items.length) return [];
    const result = [];
    const walk = (start, combo) => {
      if (combo.length === size) {
        result.push(combo.slice());
        return;
      }
      for (let index = start; index <= items.length - (size - combo.length); index += 1) {
        combo.push(items[index]);
        walk(index + 1, combo);
        combo.pop();
      }
    };
    walk(0, []);
    return result;
  }

  function completeSyntheticSeed(seed, heroPool, evaluate) {
    const team = seed.slice();
    const usedIds = new Set(team.map((hero) => String(hero.id)));
    while (team.length < SYNTH_ROSTER_SIZE) {
      const fiveCostCount = team.filter((hero) => Number(hero.cost) === 5).length;
      const sevenCostCount = team.filter((hero) => Number(hero.cost) === 7).length;
      const next = heroPool
        .filter((hero) => !usedIds.has(String(hero.id)))
        .filter((hero) => !(Number(hero.cost) === 5 && fiveCostCount >= 2))
        .filter((hero) => !(Number(hero.cost) === 7 && sevenCostCount >= 1))
        .map((hero) => {
          const nextTeam = team.concat(hero);
          return { hero, evaluation: evaluate(nextTeam) };
        })
        .sort((a, b) => b.evaluation.score - a.evaluation.score)[0];
      if (!next) return null;
      team.push(next.hero);
      usedIds.add(String(next.hero.id));
    }
    const evaluation = evaluate(team);
    return { team, score: evaluation.score, evaluation };
  }

  function buildSyntheticEmblemFocusTeams(selected, heroPool, evaluate) {
    const plans = Array.from(new Set(selected.map(emblemTraitName).filter(Boolean))).map((trait) => {
      const definition = synthTraitCatalog.get(trait) || { breakpoints: [2, 4, 6] };
      const required = Math.max(0, Number(definition.breakpoints[0]) - 1);
      const natives = heroPool
        .filter((hero) => heroTraitNameSets.get(String(hero.id))?.has(trait))
        .sort((a, b) => syntheticHeroStrength(b) - syntheticHeroStrength(a));
      if (required > natives.length) return null;
      return syntheticCombinations(natives, required)
        .sort((a, b) => b.reduce((sum, hero) => sum + syntheticHeroStrength(hero), 0) - a.reduce((sum, hero) => sum + syntheticHeroStrength(hero), 0))
        .slice(0, 24);
    });
    if (plans.some((plan) => !plan)) return [];

    let seeds = [[]];
    plans.forEach((combos) => {
      const next = [];
      seeds.forEach((seed) => {
        combos.forEach((combo) => {
          const byId = new Map(seed.concat(combo).map((hero) => [String(hero.id), hero]));
          if (byId.size <= SYNTH_ROSTER_SIZE) next.push(Array.from(byId.values()));
        });
      });
      seeds = next;
    });

    const uniqueSeeds = new Map();
    seeds.forEach((seed) => {
      const signature = seed.map((hero) => String(hero.id)).sort().join(",");
      if (!uniqueSeeds.has(signature)) uniqueSeeds.set(signature, seed);
    });
    return Array.from(uniqueSeeds.values())
      .sort((a, b) => evaluate(b).score - evaluate(a).score)
      .slice(0, 36)
      .map((seed) => completeSyntheticSeed(seed, heroPool, evaluate))
      .filter(Boolean);
  }

  function buildSyntheticEmblemComps(selected) {
    const cacheKey = selected.map((emblem) => emblem.key).sort().join("|");
    if (syntheticCompCache.has(cacheKey)) return syntheticCompCache.get(cacheKey);
    const carries = SYNTH_HERO_POOL
      .filter((hero) => !String(hero.role || "").includes("坦克") && Number(hero.stats?.count) >= 2000)
      .sort((a, b) => syntheticHeroStrength(b) - syntheticHeroStrength(a))
      .slice(0, SYNTH_CARRY_LIMIT);
    const modes = [
      { key: "max", noSeven: true, emblemFocus: false },
      { key: "stable", noSeven: true, emblemFocus: false },
    ];
    const candidates = [];
    const addCandidate = (state, mode) => {
      const weighted = syntheticWeightedStats(state.team);
      const tier = syntheticTierFor(weighted, state.evaluation.emblemValueCount);
      const mainCarry = state.team
        .filter((hero) => !String(hero.role || "").includes("坦克"))
        .sort((a, b) => syntheticHeroStrength(b) - syntheticHeroStrength(a))[0] || state.team[0];
      const mainTrait =
        state.evaluation.activeTraits.find((trait) => trait.selected && trait.gainedTier) ||
        state.evaluation.activeTraits.find((trait) => trait.selected) ||
        state.evaluation.activeTraits[0] ||
        { name: "混合羁绊" };
      candidates.push({
        ...state,
        mode,
        weighted,
        tierInfo: tier,
        mainCarry,
        mainTrait,
        difficulty: syntheticDifficulty(state.team),
        assignments: assignSyntheticEmblems(state.team, selected, mainCarry, state.evaluation),
      });
    };

    modes.forEach((mode) => {
      const evaluate = createSyntheticEvaluator(selected, mode.emblemFocus);
      const heroPool = SYNTH_HERO_POOL;
      carries.forEach((carry) => {
        if (mode.noSeven && Number(carry.cost) === 7) return;
        buildSyntheticTeamForCarry(carry, heroPool, evaluate).forEach((state) => addCandidate(state, mode.key));
      });
    });

    const focusEvaluate = createSyntheticEvaluator(selected, true);
    buildSyntheticEmblemFocusTeams(selected, SYNTH_HERO_POOL, focusEvaluate).forEach((state) => addCandidate(state, "focus"));

    const seen = new Set();
    const result = candidates
      .sort((a, b) => b.evaluation.score - a.evaluation.score)
      .filter((candidate) => {
        const signature = `${candidate.mode}|${candidate.team.map((hero) => String(hero.id)).sort().join(",")}`;
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
      });
    syntheticCompCache.set(cacheKey, result);
    if (syntheticCompCache.size > 40) syntheticCompCache.delete(syntheticCompCache.keys().next().value);
    return result;
  }

  function syntheticRosterOverlap(a, b) {
    const ids = new Set(b.team.map((hero) => String(hero.id)));
    return a.team.filter((hero) => ids.has(String(hero.id))).length;
  }

  function selectSyntheticVariants(candidates) {
    if (!candidates.length) return [];
    const picks = [];
    const used = new Set();
    const usedRosters = new Set();
    const addPick = (candidate, label) => {
      if (!candidate || used.has(candidate)) return false;
      const signature = candidate.team.map((hero) => String(hero.id)).sort().join(",");
      if (usedRosters.has(signature)) return false;
      picks.push({ ...candidate, variantLabel: label });
      used.add(candidate);
      usedRosters.add(signature);
      return true;
    };

    const best = candidates[0];
    addPick(best, "综合最优");
    const stable = candidates.find(
      (candidate) =>
        !used.has(candidate) &&
        candidate.mode === "stable" &&
        candidate.evaluation.sevenCostCount === 0 &&
        syntheticRosterOverlap(candidate, best) <= 5
    ) || candidates.find(
      (candidate) => !used.has(candidate) && candidate.mode === "stable" && candidate.evaluation.sevenCostCount === 0
    );
    addPick(stable, "稳定成型");

    const bestSelectedTrait = best.mainTrait?.name;
    const focusCandidates = candidates.filter((candidate) => candidate.mode === "focus" && !used.has(candidate));
    const maxFocusValue = focusCandidates.reduce(
      (max, candidate) => Math.max(max, candidate.evaluation.emblemValueCount),
      0
    );
    const emblemFocused = focusCandidates.find(
      (candidate) =>
        candidate.evaluation.emblemValueCount === maxFocusValue &&
        candidate.evaluation.emblemValueCount === 3 &&
        candidate.mainTrait?.name !== bestSelectedTrait &&
        syntheticRosterOverlap(candidate, best) <= 6
    ) || focusCandidates.find(
      (candidate) =>
        candidate.evaluation.emblemValueCount === maxFocusValue &&
        candidate.evaluation.emblemValueCount === 3 &&
        syntheticRosterOverlap(candidate, best) <= 6
    ) || focusCandidates.find((candidate) => candidate.evaluation.emblemValueCount === maxFocusValue);
    addPick(emblemFocused, "自然跨档");

    candidates.forEach((candidate) => {
      if (picks.length >= 3) return;
      if (syntheticRosterOverlap(candidate, best) <= 7) addPick(candidate, "备选拼阵");
    });
    return picks.slice(0, 3);
  }

  function emblemAssignmentChip(assignment) {
    const { emblem, trait, traitState, holder } = assignment;
    const gained = Boolean(traitState?.gainedTier);
    const nativeCount = traitState?.nativeCount || 0;
    const effectiveCount = traitState?.effectiveCount || 0;
    const detail = gained
      ? `原生 ${nativeCount} → ${effectiveCount}，跨过 ${traitState.breakpoint} 档`
      : `原生 ${nativeCount} → ${effectiveCount}，未跨下一档`;
    return `
      <span class="emblem-hit-chip ${gained ? "is-hit" : "is-miss"}">
        <img src="${escapeHtml(emblem.icon)}" alt="" loading="lazy">
        <span>
          <strong>${escapeHtml(emblem.name)} → ${escapeHtml(holder?.name || "待分配")}</strong>
          <small>${escapeHtml(trait)} · ${escapeHtml(detail)}</small>
        </span>
      </span>`;
  }

  function emblemRosterUnit(hero, candidate) {
    const hasHeroDetail = heroById.has(String(hero.id));
    const isCarry = String(hero.id) === String(candidate.mainCarry.id);
    const isEmblemHolder = candidate.assignments.some((assignment) => String(assignment.holder?.id) === String(hero.id));
    const title = [
      hero.name,
      `${hero.cost}费`,
      isCarry ? "主 C" : "",
      `前四 ${formatPercent(hero.stats?.top4)}`,
      `登顶 ${formatPercent(hero.stats?.win)}`,
      isEmblemHolder ? "纹章携带者" : "",
    ].filter(Boolean).join(" · ");
    const inner = `
      <span class="emblem-roster-avatar">
        ${hero.img ? `<img src="${escapeHtml(hero.img)}" alt="" loading="lazy">` : `<i>${escapeHtml(String(hero.name || "?").slice(0, 1))}</i>`}
      </span>
      <strong>${escapeHtml(hero.name)}</strong>
      <small>${isCarry ? "主C · " : ""}前四 ${formatPercent(hero.stats?.top4)}</small>`;
    const className = `emblem-roster-unit${isCarry ? " is-core" : ""}${isEmblemHolder ? " is-emblem-holder" : ""}`;
    if (!hasHeroDetail) {
      return `<div class="${className}" title="${escapeHtml(title)}">${inner}</div>`;
    }
    return `<button class="${className}" type="button" data-hero-id="${escapeHtml(hero.id)}"
      title="${escapeHtml(title)}" aria-label="查看${escapeHtml(hero.name)}">${inner}</button>`;
  }

  function emblemCompCard(candidate, index) {
    const { team, evaluation, mainCarry, mainTrait, weighted, tierInfo, assignments } = candidate;
    const tier = tierInfo.tier;
    const traits = evaluation.activeTraits.slice(0, 4).map(lineupTraitBadge).join("");

    return `
      <article class="emblem-result-card tier-${escapeHtml(tier)}" data-emblem-synth-id="${escapeHtml(team.map((hero) => hero.id).join("-"))}">
        <header class="emblem-result-head">
          <div class="emblem-result-identity">
            <span class="emblem-result-rank">#${String(index + 1).padStart(2, "0")}</span>
            <span class="emblem-tier tier-${escapeHtml(tier)}">${escapeHtml(tier)}</span>
            <div>
              <span class="emblem-result-kicker">${escapeHtml(candidate.variantLabel)} · 算法拼阵 · 成型难度 ${escapeHtml(candidate.difficulty)}</span>
              <h3>${escapeHtml(`${mainTrait.name} · ${mainCarry.name}主C`)}</h3>
            </div>
          </div>
          <div class="emblem-result-stats">
            <span><b>${formatPercent(weighted.top4)}</b><small>单卡加权前四</small></span>
            <span><b>${formatPercent(weighted.win)}</b><small>单卡加权登顶</small></span>
            <span><b>${formatPlace(weighted.place)}</b><small>单卡加权均名</small></span>
            <span><b>${evaluation.emblemValueCount}/3</b><small>纹章跨档收益</small></span>
          </div>
        </header>

        <div class="emblem-result-hits">${assignments.map(emblemAssignmentChip).join("")}</div>

        <div class="emblem-result-body">
          <div class="emblem-roster-panel">
            <div class="emblem-roster-head"><span>算法生成阵容</span><small>${team.length} 人</small></div>
            <div class="emblem-roster-list">${team.map((hero) => emblemRosterUnit(hero, candidate)).join("")}</div>
          </div>
        </div>

        <footer class="emblem-result-foot">
          <div class="emblem-result-traits">${traits}</div>
          <div class="emblem-result-actions">
            <span class="emblem-algo-badge">算法拼阵 · 手动摆盘</span>
          </div>
        </footer>
      </article>`;
  }

  function renderEmblemResults() {
    if (!els.emblemResults) return;
    const selected = selectedEmblems();
    if (!selected.length) {
      els.emblemResults.innerHTML = `
        <div class="emblem-results-empty">
          <span>3</span>
          <h3>输入开局三个纹章</h3>
        </div>`;
      return;
    }

    const summaryChips = selected.map(emblemSummaryChip).join("");
    if (selected.length < 3) {
      els.emblemResults.innerHTML = `
        <section class="emblem-result-summary">
          <div class="emblem-summary-head">
            <div><span>当前选择 · ${selected.length}/3</span><h3>还差 ${3 - selected.length} 个纹章</h3></div>
          </div>
          <div class="emblem-summary-chips">${summaryChips}</div>
        </section>
        <div class="emblem-results-empty is-compact">
          <span>+</span>
          <h3>继续选择纹章</h3>
          <p>选满 3 个后立即按单卡胜率搜索拼阵。</p>
        </div>`;
      return;
    }

    const candidates = selectSyntheticVariants(buildSyntheticEmblemComps(selected));
    const best = candidates[0];
    const bestHitText = best
      ? `算法最优 · ${escapeHtml(best.mainCarry.name)}主C · 纹章跨档 ${best.evaluation.emblemValueCount}/3`
      : "暂无可用拼阵";
    els.emblemResults.innerHTML = `
      <section class="emblem-result-summary">
        <div class="emblem-summary-head">
          <div><span>本局三纹章 · 胜率拼阵</span><h3>胜率驱动拼阵已生成</h3></div>
          <strong class="emblem-best-hit">${bestHitText}</strong>
        </div>
        <div class="emblem-summary-chips">${summaryChips}</div>
      </section>
      ${candidates.length
        ? `<div class="emblem-result-list">${candidates.map(emblemCompCard).join("")}</div>`
        : `<div class="emblem-results-empty is-compact"><span>⌕</span><h3>暂无可用拼阵</h3><p>换一个纹章组合试试，或点击「随机一组」查看其他方向。</p></div>`}`;
  }

  function renderEmblemModule() {
    renderEmblemPicker();
    renderEmblemResults();
  }

  function setEmblemSlot(slotIndex, emblemKey) {
    if (slotIndex < 0 || slotIndex > 2 || !emblemByKey.has(emblemKey)) return;
    if (state.emblemSlots.some((key, index) => index !== slotIndex && key === emblemKey)) return;
    state.emblemSlots[slotIndex] = emblemKey;
    const nextEmpty = state.emblemSlots.findIndex((key) => !key);
    state.emblemActiveSlot = nextEmpty >= 0 ? nextEmpty : slotIndex;
    renderEmblemModule();
  }

  function selectFirstFilteredEmblem() {
    const items = filteredEmblems();
    const slotIndex = state.emblemActiveSlot;
    const available = items.find(
      (item) =>
        !state.emblemSlots.some((key, index) => index !== slotIndex && key === item.key) &&
        state.emblemSlots[slotIndex] !== item.key
    );
    if (available) setEmblemSlot(slotIndex, available.key);
  }

  function resetEmblemSelection() {
    state.emblemSlots = ["", "", ""];
    state.emblemActiveSlot = 0;
    state.emblemQuery = "";
    if (els.emblemSearchInput) els.emblemSearchInput.value = "";
    renderEmblemModule();
  }

  function selectRandomEmblems() {
    if (!emblemCatalog.length) return;
    const pool = emblemCatalog.slice();
    for (let index = pool.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [pool[index], pool[swapIndex]] = [pool[swapIndex], pool[index]];
    }
    state.emblemSlots = pool.slice(0, 3).map((item) => item.key);
    state.emblemActiveSlot = 0;
    state.emblemQuery = "";
    if (els.emblemSearchInput) els.emblemSearchInput.value = "";
    renderEmblemModule();
  }

  function equipFitScoreFor(top4, count) {
    const rate = Number(top4);
    const sample = Number(count);
    if (!Number.isFinite(rate) || !Number.isFinite(sample)) return 0;
    return Math.round((50 + ((rate - 50) * sample) / (sample + 2000)) * 10) / 10;
  }

  function equipFitRatingFor(score) {
    if (score >= 58) return "S+";
    if (score >= 55) return "S";
    if (score >= 52) return "A";
    if (score >= 49) return "B";
    return "C";
  }

  function buildEquipFitItems() {
    const datajItemByNorm = new Map();
    if (DATAJ && DATAJ.items) {
      Object.values(DATAJ.items).forEach((item) => {
        [item.name, item.localName].filter(Boolean).forEach((name) => {
          const key = normalize(name);
          if (!datajItemByNorm.has(key)) datajItemByNorm.set(key, item);
        });
      });
    }
    const datajSpecialByNorm = new Map(
      ((DATAJ && DATAJ.specialEquips) || []).map((item) => [normalize(item.name), item])
    );

    return (equipFitSnapshot.items || [])
      .map((item) => {
        const djItem = datajItemByNorm.get(normalize(item.name)) || null;
        const djSpecial = datajSpecialByNorm.get(normalize(item.name)) || null;
        const merged = { ...item };
        if (djItem) {
          merged.top4 = djItem.top4;
          merged.win = djItem.win;
          merged.avg = djItem.avg;
          merged.pick = djItem.pick;
          merged.count = djItem.count;
          merged.score = equipFitScoreFor(djItem.top4, djItem.count);
          merged.rating = equipFitRatingFor(merged.score);
          merged.source = "DataJ";
          merged.sourceUrl = DATAJ.urls?.specialEquip || DATAJ.urls?.equip || "https://www.dataj.cc/special-equip";
        } else {
          merged.source = "MetaTFT";
          merged.sourceUrl = equipFitSnapshot.meta?.sourceUrl || "https://www.metatft.com/items";
        }

        let heroes = [];
        let heroesSource = "MetaTFT";
        if (djItem && Array.isArray(djItem.recommendedHeroes) && djItem.recommendedHeroes.length) {
          heroes = djItem.recommendedHeroes
            .map((heroRef) => {
              const hero = resolveDataJLocalHero({ datajHeroId: heroRef.datajHeroId, heroName: heroRef.name });
              if (!hero) return null;
              return {
                id: hero.id,
                key: hero.key,
                hero,
                recommendedItems: (hero.items || []).slice(0, 3),
                count: heroRef.count,
              };
            })
            .filter(Boolean);
          if (heroes.length) heroesSource = "DataJ";
        }
        if (!heroes.length) {
          heroes = (item.heroes || [])
            .map((heroRef) => {
              const hero = heroById.get(String(heroRef.id)) || heroByKey.get(heroRef.key);
              if (!hero) return null;
              const recommendedItems = (heroRef.items || [])
                .map((key) => itemByKey.get(key) || equipFitItemByKey.get(key))
                .filter(Boolean)
                .slice(0, 3);
              return { ...heroRef, hero, recommendedItems };
            })
            .filter(Boolean);
          heroesSource = "MetaTFT";
        }
        heroes = heroes.slice(0, 5);

        if (djSpecial) {
          merged.datajComps = (djSpecial.datajComps || [])
            .map((comp) => {
              const lineup = lineupCatalog.find((entry) => String(entry.clusterId) === String(comp.compId));
              if (!lineup) return null;
              return {
                ...comp,
                lineup,
                carrier: comp.carrier
                  ? { ...comp.carrier, hero: resolveDataJLocalHero(comp.carrier) }
                  : null,
              };
            })
            .filter(Boolean);
        }

        return { ...merged, heroes, heroesSource };
      })
      .sort(
        (a, b) =>
          (b.score || 0) - (a.score || 0) ||
          (b.top4 || 0) - (a.top4 || 0) ||
          (b.count || 0) - (a.count || 0)
      );
  }

  function equipFitTypeClass(type) {
    return type === "artifact" ? "is-artifact" : "is-emblem";
  }

  function equipFitRatingBadge(rating) {
    const value = escapeHtml(rating || "C");
    const note = escapeHtml(equipFitSnapshot.meta?.ratingNote || "按前四率并结合样本量收缩评分");
    return `<span class="equip-fit-rating" data-rating="${value}" title="${note}">${value}</span>`;
  }

  function equipFitSourcePill(item) {
    const isDataJ = item.source === "DataJ";
    return `<span class="equip-fit-source-pill ${isDataJ ? "is-dataj" : "is-meta"}"
      title="${isDataJ ? "金铲铲 S19 对局统计" : "该装备暂无对局统计，使用补充样本"}">${isDataJ ? "对局统计" : "补充样本"}</span>`;
  }

  function equipFitSearchText(item) {
    return normalize(
      [
        item.name,
        (item.aliases || []).join(" "),
        item.effect,
        item.tip,
        item.typeLabel,
        item.rating,
        item.source,
        (item.datajComps || [])
          .map((comp) =>
            [
              comp.name,
              comp.lineup?.title,
              comp.lineup?.mainTrait,
              comp.carrier?.heroName,
              ...(comp.lineup?.roster || []).map((hero) => hero.name),
            ].join(" ")
          )
          .join(" "),
        item.heroes
          .map((entry) => [entry.hero.name, entry.hero.nickname, (entry.hero.traits || []).join(" ")].join(" "))
          .join(" "),
      ].join(" ")
    );
  }

  function filteredEquipFitItems() {
    const query = normalize(state.equipFitQuery);
    const list = equipFitItems.filter((item) => {
      if (state.equipFitType !== "all" && item.type !== state.equipFitType) return false;
      return !query || equipFitSearchText(item).includes(query);
    });
    return list.sort((a, b) => {
      if (state.equipFitSort === "pick") {
        return (b.pick || 0) - (a.pick || 0) || (b.count || 0) - (a.count || 0);
      }
      if (state.equipFitSort === "avg") {
        return (a.avg || 99) - (b.avg || 99) || (b.count || 0) - (a.count || 0);
      }
      if (state.equipFitSort === "top4") {
        return (b.top4 || 0) - (a.top4 || 0) || (b.count || 0) - (a.count || 0);
      }
      if (state.equipFitSort === "win") {
        return (b.win || 0) - (a.win || 0) || (b.count || 0) - (a.count || 0);
      }
      if (state.equipFitSort === "name") {
        return a.name.localeCompare(b.name, "zh-CN");
      }
      return (
        (b.score || 0) - (a.score || 0) ||
        (b.top4 || 0) - (a.top4 || 0) ||
        (b.count || 0) - (a.count || 0)
      );
    });
  }

  function renderEquipFitTabs() {
    if (!els.equipFitTypeTabs || !els.equipFitSortTabs) return;
    const counts = {
      all: equipFitItems.length,
      artifact: equipFitItems.filter((item) => item.type === "artifact").length,
      emblem: equipFitItems.filter((item) => item.type === "emblem").length,
    };
    els.equipFitTypeTabs.innerHTML = EQUIP_FIT_TYPE_TABS.map((tab) => {
      const isActive = state.equipFitType === tab.key;
      return `
        <button class="equip-fit-option${isActive ? " active" : ""}" type="button" role="tab"
          aria-selected="${isActive}" data-equip-fit-type="${tab.key}">
          ${escapeHtml(tab.label)} <small>${counts[tab.key]}</small>
        </button>`;
    }).join("");
    els.equipFitSortTabs.innerHTML = EQUIP_FIT_SORT_TABS.map((tab) => {
      const isActive = state.equipFitSort === tab.key;
      return `
        <button class="equip-fit-option${isActive ? " active" : ""}" type="button"
          aria-pressed="${isActive}" data-equip-fit-sort="${tab.key}">
          ${escapeHtml(tab.label)}
        </button>`;
    }).join("");
  }

  function equipFitItemButton(item) {
    const isActive = item.key === state.equipFitKey;
    return `
      <button class="equip-fit-item${isActive ? " active" : ""}" type="button"
        data-equip-fit-key="${escapeHtml(item.key)}" aria-pressed="${isActive}">
        <span class="equip-fit-item-icon"><img src="${escapeHtml(item.icon)}" alt="" loading="lazy"></span>
        <span class="equip-fit-item-copy">
          <strong>${escapeHtml(item.name)}</strong>
          <small><i class="${equipFitTypeClass(item.type)}"></i>${escapeHtml(item.typeLabel)} · ${formatCount(item.count)}</small>
        </span>
        <span class="equip-fit-item-side">
          ${equipFitRatingBadge(item.rating)}
          <small>${formatPercent(item.top4)}</small>
        </span>
      </button>`;
  }

  function equipFitHeroCard(entry, index) {
    const { hero, recommendedItems } = entry;
    const costColor = COST_COLORS[hero.cost] || COST_COLORS[4];
    const buildItems = recommendedItems.length
      ? recommendedItems
          .map(
            (item) => `
              <span class="equip-fit-mini-item" title="${escapeHtml(item.name)}">
                <img src="${escapeHtml(item.icon)}" alt="" loading="lazy">
                <small>${escapeHtml(item.name)}</small>
              </span>`
          )
          .join("")
      : '<span class="equip-fit-mini-empty">暂无匹配推荐</span>';
    return `
      <button class="equip-fit-hero-card" type="button" data-hero-id="${escapeHtml(hero.id)}"
        style="--cost-color: ${costColor}"
        title="点击查看 ${escapeHtml(hero.name)} 完整资料">
        <span class="equip-fit-hero-head">
          <span class="equip-fit-hero-rank">#${index + 1}</span>
          <span class="equip-fit-hero-avatar">
            <img src="${escapeHtml(hero.img)}" alt="" loading="lazy">
          </span>
          <span class="equip-fit-hero-copy">
            <strong>${escapeHtml(hero.name)}<em>${hero.cost}费</em></strong>
            <small>前四 ${formatPercent(hero.stats?.top4)} · 登场 ${formatCount(hero.stats?.count)}</small>
          </span>
          <span class="equip-fit-hero-arrow" aria-hidden="true">›</span>
        </span>
        <span class="equip-fit-hero-build">
          <span class="equip-fit-hero-build-label">推荐三件套</span>
          <span class="equip-fit-hero-build-items">${buildItems}</span>
        </span>
      </button>`;
  }

  function equipFitCompCard(comp) {
    const lineup = comp.lineup;
    if (!lineup) return "";
    const tier = String(comp.tier || lineup.tier || "C").toUpperCase();
    const carrier = comp.carrier?.hero || resolveDataJLocalHero(comp.carrier) || lineup.carry;
    const carrierRef = comp.carrier || {};
    const carrierName = carrier?.name || carrierRef.heroName || lineup.carry?.name || "主 C";
    const carrierImg = carrier?.img || carrierRef.img || lineup.carry?.img || "";
    const carrierItems = (carrierRef.items?.length ? carrierRef.items : lineup.bestBuild?.items || []).slice(0, 3);
    const carrierHasDetail = Boolean(carrier && heroById.has(String(carrier.id)));
    const code = lineupCodeFor(lineup);
    const carrierInner = `
      <span class="equip-fit-comp-avatar">${carrierImg ? `<img src="${escapeHtml(carrierImg)}" alt="" loading="lazy">` : ""}</span>
      <span class="equip-fit-comp-carry-copy">
        <strong>${escapeHtml(carrierName)}</strong>
        <small>主 C${carrier?.cost ? ` · ${carrier.cost}费` : ""}</small>
      </span>
      <span class="equip-fit-comp-items">${carrierItems.map((item) => lineupItemIcon(item, "mini")).join("")}</span>`;

    return `
      <article class="equip-fit-comp-card" data-lineup-id="${escapeHtml(lineup.clusterId)}">
        <header class="equip-fit-comp-head">
          <span class="equip-fit-rating" data-rating="${escapeHtml(tier)}">${escapeHtml(tier)}</span>
          <div class="equip-fit-comp-title">
            <strong>${escapeHtml(lineup.title)}</strong>
            <small>${escapeHtml(lineup.mainTrait || comp.name || "阵容")} · ${formatPercent(comp.top4)} 前四 · ${formatCount(comp.count)} 场</small>
          </div>
          <span class="equip-fit-comp-pick">携带率 ${formatLineupRate(comp.pick)}</span>
        </header>
        <div class="equip-fit-comp-stats">
          <span><b>${formatPercent(comp.top4)}</b>前四率</span>
          <span><b>${formatPercent(comp.win)}</b>登顶率</span>
          <span><b>${formatPlace(comp.avg)}</b>平均名次</span>
          <span><b>${formatCount(comp.count)}</b>样本量</span>
        </div>
        ${carrierHasDetail
          ? `<button class="equip-fit-comp-carrier" type="button" data-hero-id="${escapeHtml(carrier.id)}">${carrierInner}</button>`
          : `<div class="equip-fit-comp-carrier">${carrierInner}</div>`}
        <div class="equip-fit-comp-roster">${lineup.roster.map((hero) => lineupRosterUnit(lineup, hero)).join("")}</div>
        <footer class="equip-fit-comp-foot">
          <span>阵容评级 ${escapeHtml(tier)} · 均名变化 ${formatDelta(comp.delta)}</span>
          <div class="equip-fit-comp-actions">
            ${code ? `<button class="lineup-copy-code" type="button" data-copy-code="${escapeHtml(lineup.clusterId)}">复制阵容码</button>` : ""}
            <span class="lineup-code-status" aria-live="polite"></span>
          </div>
        </footer>
      </article>`;
  }

  function equipFitDetailMarkup(item, rank) {
    if (!item) {
      return `
        <div class="starter-detail-empty">
          <span>⌕</span>
          <h3>没有匹配的神器或纹章</h3>
          <p>换一个装备名、别名或适配弈子关键词试试。</p>
        </div>`;
    }
    const alias = (item.aliases || []).join(" / ");
    const sampleThreshold = item.source === "DataJ" ? 500 : 5000;
    const sampleFlag = item.count < sampleThreshold ? '<span class="equip-fit-sample-flag">样本较少</span>' : "";
    const heroCards = item.heroes.map(equipFitHeroCard).join("");
    const heroSourceText = item.heroesSource === "DataJ"
      ? `按金铲铲 S19 该装备推荐弈子顺序展示前 ${item.heroes.length} 名，并附当前推荐三件套；点击弈子打开完整资料。`
      : `暂无这件装备的适配弈子统计，按推荐顺序展示前 ${item.heroes.length} 名；点击弈子打开完整资料。`;
    const datajComps = item.datajComps || [];
    const datajCompsSection = datajComps.length
      ? `
      <section class="equip-fit-comps" aria-label="推荐阵容">
        <div class="equip-fit-block-head">
          <div>
            <span class="starter-route-label">COMPS</span>
            <h4>推荐阵容</h4>
          </div>
          <p>携带「${escapeHtml(item.name)}」的高胜率阵容，展示主 C 三件套、完整成员与金铲铲阵容码。</p>
        </div>
        <div class="equip-fit-comp-list">${datajComps.slice(0, 4).map(equipFitCompCard).join("")}</div>
      </section>` : "";
    return `
      <header class="equip-fit-detail-head">
        <span class="equip-fit-detail-icon ${equipFitTypeClass(item.type)}">
          <img src="${escapeHtml(item.icon)}" alt="" loading="lazy">
        </span>
        <div class="equip-fit-detail-title">
          <div class="equip-fit-title-meta">
            <span class="equip-fit-type-pill ${equipFitTypeClass(item.type)}">${escapeHtml(item.typeLabel)}</span>
            ${equipFitSourcePill(item)}
            ${equipFitRatingBadge(item.rating)}
            <span class="equip-fit-ranking">装备榜 #${rank}</span>
            <span class="equip-fit-score">综合评分 ${Number(item.score || 0).toFixed(1)}</span>
            ${sampleFlag}
          </div>
          <h3>${escapeHtml(item.name)}${alias ? `<small>${escapeHtml(alias)}</small>` : ""}</h3>
          <p class="equip-fit-effect">${escapeHtml(item.effect || "装备效果以游戏内说明为准。")}</p>
          ${item.tip ? `<p class="equip-fit-tip"><b>适配解读</b>${escapeHtml(item.tip)}</p>` : ""}
        </div>
        <div class="equip-fit-detail-stats">
          <span><b>${formatPercent(item.top4)}</b><small>前四率</small></span>
          <span><b>${formatPercent(item.win)}</b><small>登顶率</small></span>
          <span><b>${formatPlace(item.avg)}</b><small>平均名次</small></span>
          <span><b>${formatCount(item.count)}</b><small>样本量</small></span>
        </div>
      </header>

      <section class="equip-fit-heroes" aria-label="适配英雄">
        <div class="equip-fit-block-head">
          <div>
            <span class="starter-route-label">BEST CARRIERS</span>
            <h4>适配英雄</h4>
          </div>
          <p>${escapeHtml(heroSourceText)}</p>
        </div>
        <div class="equip-fit-hero-grid">
          ${heroCards || '<p class="equip-fit-hero-empty">暂无可对应的适配弈子数据。</p>'}
        </div>
      </section>
      ${datajCompsSection}`;
  }

  function formatEquipPick(item) {
    return Number.isFinite(Number(item.pick)) ? `${Number(item.pick).toFixed(2)}/8` : "--";
  }

  function equipStatsHeroChip(entry) {
    const hero = entry.hero;
    if (!hero) return "";
    const color = COST_COLORS[hero.cost] || COST_COLORS[4];
    const build = (entry.recommendedItems || []).map((item) => item.name).join(" / ");
    const title = [hero.name, `${hero.cost}费`, build ? `推荐三件套：${build}` : ""].filter(Boolean).join(" · ");
    return `
      <button class="equip-stats-hero" type="button" data-hero-id="${escapeHtml(hero.id)}"
        style="--hero-cost:${color}" title="${escapeHtml(title)}" aria-label="查看 ${escapeHtml(hero.name)} 资料">
        <img src="${escapeHtml(hero.img)}" alt="" loading="lazy">
      </button>`;
  }

  function equipStatsRow(item, index, rank) {
    const expanded = state.equipFitExpanded && state.equipFitKey === item.key;
    const heroes = (item.heroes || []).map(equipStatsHeroChip).join("");
    return `
      <tr class="equip-stats-row${expanded ? " is-expanded" : ""}" data-equip-fit-key="${escapeHtml(item.key)}"
        tabindex="0" aria-expanded="${expanded}" aria-label="查看 ${escapeHtml(item.name)} 详情">
        <td class="equip-stats-equip-cell">
          <span class="equip-stats-item-icon ${equipFitTypeClass(item.type)}">
            <img src="${escapeHtml(item.icon)}" alt="" loading="lazy">
            <i>${item.type === "artifact" ? "神" : "纹"}</i>
          </span>
          <span class="equip-stats-copy">
            <strong>${escapeHtml(item.name)}</strong>
            <small>${escapeHtml(item.typeLabel)} · ${formatCount(item.count)} 场</small>
          </span>
        </td>
        <td><b class="equip-stats-pick">${formatEquipPick(item)}</b></td>
        <td>${formatPlace(item.avg)}</td>
        <td>${formatPercent(item.top4)}</td>
        <td>${formatPercent(item.win)}</td>
        <td>
          <span class="equip-stats-heroes">${heroes || '<small class="equip-stats-hero-empty">暂无</small>'}</span>
        </td>
      </tr>
      ${expanded ? `<tr class="equip-stats-detail-row"><td colspan="6"><div class="equip-fit-detail">${equipFitDetailMarkup(item, rank)}</div></td></tr>` : ""}`;
  }

  function renderEquipFitSortState() {
    document.querySelectorAll("[data-equip-fit-sort]").forEach((cell) => {
      const active = cell.dataset.equipFitSort === state.equipFitSort;
      cell.classList.toggle("is-sorted", active);
      cell.setAttribute("aria-sort", active ? (state.equipFitSort === "avg" || state.equipFitSort === "name" ? "ascending" : "descending") : "none");
      const indicator = cell.querySelector("button span");
      if (indicator) {
        indicator.textContent = active
          ? state.equipFitSort === "avg" || state.equipFitSort === "name" ? "↑" : "↓"
          : "↕";
      }
    });
  }

  function renderEquipFit() {
    if (!els.equipFitTableBody) return;
    const items = filteredEquipFitItems();
    if (!items.some((item) => item.key === state.equipFitKey)) {
      state.equipFitKey = items[0]?.key || "";
      state.equipFitExpanded = false;
    }
    if (els.equipFitCount) els.equipFitCount.textContent = items.length;
    els.equipFitTableBody.innerHTML = items.map((item, index) => equipStatsRow(item, index, index + 1)).join("");
    const table = els.equipFitTableBody.closest("table");
    if (table) table.hidden = items.length === 0;
    if (els.equipFitEmpty) els.equipFitEmpty.hidden = items.length !== 0;
    if (els.equipFitTypeSelect) els.equipFitTypeSelect.value = state.equipFitType;
    renderEquipFitSortState();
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
        ${hexIconMarkup(hex, "hex-icon")}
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
    const dataj = hex.dataj;
    const datajAlias = dataj && normalize(dataj.name) !== normalize(hex.name) ? ` · ${dataj.name}` : "";
    const datajBlock = dataj
      ? `
        <div class="hex-preview-dataj">
          <div class="hex-preview-dataj-head">
            <span>金铲铲统计${escapeHtml(datajAlias)}</span>
            <small>${formatCount(dataj.count)} 场</small>
          </div>
          <div class="hex-preview-stats">
            <span><b>${formatPercent(dataj.top4)}</b><small>前四率</small></span>
            <span><b>${formatPercent(dataj.win)}</b><small>登顶率</small></span>
            <span><b>${formatPlace(dataj.avg)}</b><small>平均名次</small></span>
          </div>
          ${(dataj.roundStats || []).length
            ? `<div class="hex-preview-rounds"><span class="hex-preview-rounds-label">分回合</span>${dataj.roundStats
                .map(
                  (stat) => `
                    <span class="hex-preview-round">
                      <b>${escapeHtml(stat.roundLabel || stat.round)}</b>
                      <small>前四 ${formatPercent(stat.top4)} · ${formatCount(stat.count)} 场</small>
                    </span>`
                )
                .join("")}</div>`
            : ""}
        </div>`
      : '<div class="hex-preview-dataj is-meta">暂无这条海克斯的统计记录。</div>';

    return `
      <article class="hex-preview-card tier-${escapeHtml(hex.tier)}" style="--tier-color:${TIER_COLORS[hex.tier] || TIER_COLORS.B}">
        <div class="hex-preview-head">
          ${hexIconMarkup(hex, "hex-preview-icon")}
          <div class="hex-preview-title">
            <span>${escapeHtml(hex.tier)} 级 · 同档第 ${escapeHtml(hex.rank)}</span>
            <strong>${escapeHtml(hex.name)}</strong>
            <small>${escapeHtml(hex.rarity)} · ${escapeHtml(categories)}</small>
          </div>
        </div>
        <p class="hex-preview-desc">${escapeHtml(hex.desc || "当前未返回效果文本，请以游戏内说明为准。")}</p>
        <div class="hex-preview-meta">
          <span>出现：${escapeHtml(rounds)}</span>
          <span>${escapeHtml(variants)}</span>
          <span>综合分 ${Number(hex.hexScore || 0).toFixed(1)}</span>
        </div>
        ${datajBlock}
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
    if (els.hexNavCount) els.hexNavCount.textContent = (data.hexes || []).length;
    if (els.hexDatajHint) {
      const matched = Number(data.meta.hexMatched) || 0;
      els.hexDatajHint.textContent = `· 评级按对局统计${matched ? ` · ${matched} 个含效果文本` : ""}`;
      els.hexDatajHint.title = "S/A/B/C/D 由前四率、登顶率、平均名次与样本量综合计算；效果文本缺失时使用本地资料补齐";
    }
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
    const filterHints = {
      all: "· 全部费用",
      popular: `· 登场次数热门前 ${POPULAR_HERO_LIMIT}`,
      "5-7": "· 5–7费弈子",
    };
    els.filterHint.textContent = filterHints[state.cost] || `· ${state.cost}费弈子`;
    els.heroGrid.innerHTML = heroes.map(heroCard).join("");
    els.heroGrid.hidden = heroes.length === 0;
    els.emptyState.hidden = heroes.length !== 0;
  }

  function renderEquipViewMeta() {
    const heroCount = Number(data.meta.heroCount) || data.heroes.length;
    const equipCount = equipFitItems.length;
    if (els.heroEquipTabMeta) els.heroEquipTabMeta.textContent = `${heroCount} 位 · 5件推荐`;
    if (els.equipFitTabMeta) els.equipFitTabMeta.textContent = `${equipCount} 件 · 推荐英雄`;
    if (els.heroNavCount) {
      els.heroNavCount.textContent = heroCount + equipCount;
      els.heroNavCount.title = `${heroCount} 位弈子 + ${equipCount} 件神器纹章`;
    }
  }

  function syncEquipViewUI() {
    const itemsActive = state.equipView === "items";
    if (els.heroViewPanel) els.heroViewPanel.hidden = itemsActive;
    if (els.equipFitPanel) els.equipFitPanel.hidden = !itemsActive;
    if (!els.equipViewTabs) return;
    els.equipViewTabs.querySelectorAll("[data-equip-view]").forEach((button) => {
      const isActive = button.dataset.equipView === state.equipView;
      button.classList.toggle("active", isActive);
      button.setAttribute("aria-selected", String(isActive));
      button.tabIndex = isActive ? 0 : -1;
    });
  }

  function setEquipView(view, rerender = true) {
    state.equipView = view === "items" ? "items" : "heroes";
    syncEquipViewUI();
    if (!rerender) return;
    if (state.equipView === "items") {
      renderEquipFit();
    } else {
      renderHeroes();
    }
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
    const hasDataJItems = hero.items.some((item) => item.source === "DataJ");
    const itemSectionLabel = hasDataJItems ? "优先推荐 5 件" : "补充推荐 5 件";
    const itemNote = hasDataJItems
      ? "装备顺序与单件胜率来自金铲铲 S19 对局统计；缺失的装备或补齐项使用补充样本。"
      : "暂无该弈子的推荐装备统计，当前装备顺序与胜率使用补充样本。";
    const statsLabel = hero.stats?.source === "DataJ" ? data.meta.statsScope || "金铲铲统计" : data.meta.statsScope || "对局统计";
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
            <span>${escapeHtml(itemSectionLabel)}</span>
          </div>
          <div class="drawer-items">${hero.items.map(drawerItem).join("")}</div>
        </section>
        <section class="drawer-section">
          <div class="drawer-section-head">
            <h3>对局表现</h3>
            <span>${escapeHtml(statsLabel)}</span>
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
        <p class="drawer-note">${escapeHtml(itemNote)} 不同强化符文、站位与对局环境会影响最终选择。</p>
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
    if (els.equipViewTabs) {
      els.equipViewTabs.addEventListener("click", (event) => {
        const button = event.target.closest("[data-equip-view]");
        if (!button) return;
        setEquipView(button.dataset.equipView);
      });

      els.equipViewTabs.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        const tabs = Array.from(els.equipViewTabs.querySelectorAll("[data-equip-view]"));
        const currentIndex = tabs.indexOf(document.activeElement);
        if (currentIndex < 0) return;
        event.preventDefault();
        let nextIndex = currentIndex;
        if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = tabs.length - 1;
        else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
        else if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
        const nextTab = tabs[nextIndex];
        if (!nextTab) return;
        setEquipView(nextTab.dataset.equipView);
        nextTab.focus();
      });
    }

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

    if (els.emblemSlots) {
      els.emblemSlots.addEventListener("click", (event) => {
        const slot = event.target.closest("[data-emblem-slot]");
        if (!slot) return;
        state.emblemActiveSlot = Number(slot.dataset.emblemSlot) || 0;
        renderEmblemPicker();
      });
    }

    if (els.emblemPickerList) {
      els.emblemPickerList.addEventListener("click", (event) => {
        const button = event.target.closest("[data-emblem-key]");
        if (!button || button.disabled) return;
        setEmblemSlot(state.emblemActiveSlot, button.dataset.emblemKey);
      });
    }

    if (els.emblemSearchInput) {
      els.emblemSearchInput.addEventListener("input", (event) => {
        state.emblemQuery = event.target.value.trim();
        renderEmblemPicker();
      });
      els.emblemSearchInput.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        selectFirstFilteredEmblem();
      });
    }

    if (els.emblemReset) els.emblemReset.addEventListener("click", resetEmblemSelection);
    if (els.emblemRandom) els.emblemRandom.addEventListener("click", selectRandomEmblems);

    if (els.emblemResults) {
      els.emblemResults.addEventListener("click", (event) => {
        const copyButton = event.target.closest("[data-copy-code]");
        if (copyButton) {
          event.preventDefault();
          event.stopPropagation();
          copyLineupCode(copyButton.dataset.copyCode, copyButton);
          return;
        }
        handleHeroActivate(event);
      });
    }

    if (els.equipFitTypeSelect) {
      els.equipFitTypeSelect.addEventListener("change", (event) => {
        state.equipFitType = event.target.value;
        renderEquipFit();
      });
    }

    const equipStatsTable = document.querySelector(".equip-stats-table");
    if (equipStatsTable) {
      equipStatsTable.addEventListener("click", (event) => {
        const sortCell = event.target.closest("[data-equip-fit-sort]");
        if (!sortCell) return;
        state.equipFitSort = sortCell.dataset.equipFitSort;
        renderEquipFit();
      });
    }

    if (els.equipFitSearchInput) {
      els.equipFitSearchInput.addEventListener("input", (event) => {
        state.equipFitQuery = event.target.value.trim();
        renderEquipFit();
      });
    }

    if (els.equipFitTableBody) {
      els.equipFitTableBody.addEventListener("click", (event) => {
        const copyButton = event.target.closest("[data-copy-code]");
        if (copyButton) {
          event.preventDefault();
          event.stopPropagation();
          copyLineupCode(copyButton.dataset.copyCode, copyButton);
          return;
        }
        if (event.target.closest("[data-hero-id]")) {
          handleHeroActivate(event);
          return;
        }
        const row = event.target.closest("tr[data-equip-fit-key]");
        if (!row) return;
        const key = row.dataset.equipFitKey;
        state.equipFitExpanded = state.equipFitKey === key ? !state.equipFitExpanded : true;
        state.equipFitKey = key;
        renderEquipFit();
      });
      els.equipFitTableBody.addEventListener("keydown", (event) => {
        if (!["Enter", " "].includes(event.key)) return;
        const row = event.target.closest("tr[data-equip-fit-key]");
        if (!row) return;
        event.preventDefault();
        const key = row.dataset.equipFitKey;
        state.equipFitExpanded = state.equipFitKey === key ? !state.equipFitExpanded : true;
        state.equipFitKey = key;
        renderEquipFit();
      });
    }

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
      els.hexGrid.addEventListener("click", (event) => {
        if (!window.matchMedia || !window.matchMedia("(hover: none)").matches) return;
        showCardPreview(event.target.closest("[data-hex-id]"));
      });
      document.addEventListener("pointerdown", (event) => {
        if (!event.target.closest("[data-hex-id]")) hideHexPreview();
      });
      window.addEventListener("scroll", hideHexPreview, { passive: true });
      window.addEventListener("resize", hideHexPreview);
    }

    if (els.matchupDetail) els.matchupDetail.addEventListener("click", handleHeroActivate);
    els.drawerContent.addEventListener("click", handleHeroActivate);
    els.resetFilters.addEventListener("click", resetFilters);
    if (els.resetHexFilters) els.resetHexFilters.addEventListener("click", resetHexFilters);
    els.drawerClose.addEventListener("click", closeDrawer);
    els.drawerBackdrop.addEventListener("click", closeDrawer);
    if (els.sponsorTrigger) els.sponsorTrigger.addEventListener("click", openSponsorModal);
    if (els.sponsorClose) els.sponsorClose.addEventListener("click", () => closeSponsorModal(true));
    if (els.sponsorBackdrop) els.sponsorBackdrop.addEventListener("click", () => closeSponsorModal(true));

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && document.body.classList.contains("sponsor-open")) {
        closeSponsorModal(true);
        return;
      }
      if (event.key === "Escape" && document.body.classList.contains("drawer-open")) {
        closeDrawer();
        return;
      }
      if (event.key === "Escape" && document.body.classList.contains("mobile-nav-open")) {
        setMobileNavOpen(false, true);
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
        const searchTarget = state.equipView === "items" ? els.equipFitSearchInput : els.searchInput;
        if (searchTarget) searchTarget.focus();
      }
    });

    if (els.mobileMenu) {
      els.mobileMenu.addEventListener("click", () => {
        setMobileNavOpen(!document.body.classList.contains("mobile-nav-open"), true);
      });
    }
    if (els.mobileNavBackdrop) {
      els.mobileNavBackdrop.addEventListener("click", () => setMobileNavOpen(false, true));
    }
    if (els.mobileNavClose) {
      els.mobileNavClose.addEventListener("click", () => setMobileNavOpen(false, true));
    }
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1100 && document.body.classList.contains("mobile-nav-open")) {
        setMobileNavOpen(false);
      }
    });

    if (els.railToggle) {
      els.railToggle.addEventListener("click", () => {
        setRailExpanded(!document.body.classList.contains("rail-expanded"));
      });
    }
  }

  function init() {
    renderCostFilters();
    renderSpotlight();
    renderEquipViewMeta();
    renderLineups();
    renderEmblemModule();
    renderEquipFit();
    renderMatchups();
    renderHexTiers();
    renderHexPropertyFilters();
    renderHexes();
    renderHeroes();
    setEquipView(state.equipView, false);
    bindEvents();
    initNavHighlight();
    setRailExpanded(document.body.classList.contains("rail-expanded"));
  }

  init();
})();
