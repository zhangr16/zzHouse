(function () {
  "use strict";

  const data = window.JCC_DATA;
  if (!data) {
    document.body.innerHTML = '<p style="padding:40px;color:#fff">数据加载失败，请检查 assets/js/data.js。</p>';
    return;
  }

  const PAGE = document.body.dataset.jccPage || "home";
  const MAOMI = window.JCC_MAOMI_DATA || null;
  const NOTES_DATA = window.JCC_NOTES_DATA || { categories: [], notes: [] };
  const NOTE_CATEGORIES = (Array.isArray(NOTES_DATA.categories) ? NOTES_DATA.categories : []).filter(
    (category) => category && category.key && category.label
  );
  const NOTE_CATEGORY_LABELS = new Map(
    NOTE_CATEGORIES.map((category) => [String(category.key), String(category.label)])
  );
  const NOTE_ITEMS = (Array.isArray(NOTES_DATA.notes) ? NOTES_DATA.notes : [])
    .filter((note) => note && note.title)
    .map((note, index) => ({
      ...note,
      _order: index + 1,
      _categoryLabel: NOTE_CATEGORY_LABELS.get(String(note.category || "")) || "上分理解",
    }));
  const SYNTH_ROSTER_SIZE = 8;
  const SYNTH_BEAM_WIDTH = 32;
  const SYNTH_CARRY_LIMIT = 10;
  const SYNTH_TRAIT_ALIASES = new Map([
    ["音乐制作人", "制作人"],
    ["8比特音乐", "8比特"],
  ]);
  const SYNTH_JAZZ_TRAIT = "爵士乐";
  const SYNTH_JAZZ_ACTIVE_TRAIT_VALUE = 2.6;
  const SYNTH_JAZZ_LEVEL_STEP = 1.8;
  const SYNTH_EMBLEM_TIER_BONUS = 20;
  const SYNTH_UNUSED_EMBLEM_PENALTY = 14;
  const SYNTH_FOCUS_UNUSED_EMBLEM_PENALTY = 105;
  const MINIAPP_STORAGE_KEY = "jcc-miniapp-mode";

  function detectMiniAppMode() {
    let mini = false;
    try {
      const params = new URLSearchParams(window.location.search);
      mini = params.get("miniapp") === "1" || /miniprogram/i.test(navigator.userAgent);
      if (mini) window.sessionStorage.setItem(MINIAPP_STORAGE_KEY, "1");
      else mini = window.sessionStorage.getItem(MINIAPP_STORAGE_KEY) === "1";
    } catch (error) {
      mini = /[?&]miniapp=1(?:&|$)/.test(window.location.search) || /miniprogram/i.test(navigator.userAgent);
    }
    document.documentElement.classList.toggle("is-miniapp", mini);
    return mini;
  }

  const isMiniApp = detectMiniAppMode();
  const HEX_TIER_ORDER = ["S", "A", "B", "C", "D"];

  applyMaomiOverrides(data);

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

  function maomiRarityLabel(value) {
    const raw = String(value || "").toLowerCase();
    if (raw === "prismatic") return "棱彩";
    if (raw === "gold") return "黄金";
    if (raw === "silver") return "白银";
    return String(value || "黄金");
  }

  function maomiItemType(category) {
    if (category === "artifact" || category === "special") return "artifact";
    if (category === "emblem") return "emblem";
    if (category === "radiant") return "radiant";
    if (category === "component") return "component";
    return "standard";
  }

  function applyMaomiOverrides(target) {
    if (!MAOMI) return;
    const catalog = MAOMI.catalog || {};
    const stats = MAOMI.stats || {};
    const catalogItems = Array.isArray(catalog.items) ? catalog.items : [];
    const catalogItemById = new Map(catalogItems.map((item) => [String(item.id), item]));
    const catalogItemByName = new Map(catalogItems.map((item) => [normalize(item.name), item]));
    const statsItems = Array.isArray(stats.items) ? stats.items : [];
    const statsItemById = new Map(statsItems.map((item) => [String(item.entity_id), item]));
    const statsItemByName = new Map(statsItems.map((item) => [normalize(item.name), item]));
    const findByName = (map, name) => {
      for (const candidate of [name, maomiItemName(name)]) {
        const key = normalize(candidate);
        if (key && map.has(key)) return map.get(key);
      }
      return null;
    };
    const findCatalogItem = (id, name) =>
      (id && catalogItemById.get(String(id))) || findByName(catalogItemByName, name);
    const findStatsItem = (id, name) =>
      (id && statsItemById.get(String(id))) || findByName(statsItemByName, name);
    const toPercent = (value) => {
      const number = finiteNumber(value);
      return number === null ? null : number * 100;
    };
    const maomiItemObject = (raw = {}) => {
      const catalogItem = findCatalogItem(raw.id, raw.name);
      const statsItem = findStatsItem(raw.id || catalogItem?.id, raw.name || catalogItem?.name);
      const category = catalogItem?.category || statsItem?.category || "combined";
      const name = catalogItem?.name || raw.name || statsItem?.name || "装备";
      const id = String(raw.id || catalogItem?.id || statsItem?.entity_id || "");
      return {
        id,
        key: `MAOMI_${id || normalize(name)}`,
        name,
        baseName: name,
        effect: catalogItem?.desc || "",
        icon: catalogItem?.icon || "",
        type: maomiItemType(category),
        typeLabel: catalogItem?.type || "",
        category,
        top4: finiteNumber(raw.top4, toPercent(statsItem?.top4_rate)),
        win: finiteNumber(raw.win, toPercent(statsItem?.win_rate)),
        count: finiteNumber(raw.count, finiteNumber(raw.samples, statsItem?.samples)),
        place: finiteNumber(raw.place, finiteNumber(raw.avg_placement, statsItem?.avg_placement)),
        pick: finiteNumber(raw.pick, toPercent(raw.rate), toPercent(statsItem?.appearance_rate)),
        source: "MaomiTFT",
      };
    };

    target.items = catalogItems.map((item) => maomiItemObject(item));
    const equipMatched = target.items.filter((item) => finiteNumber(item.count) !== null).length;

    const localHeroes = Array.isArray(target.heroes) ? target.heroes : [];
    const localHeroesByName = new Map();
    localHeroes.forEach((hero) => {
      const key = normalize(hero?.name);
      if (!key) return;
      if (!localHeroesByName.has(key)) localHeroesByName.set(key, []);
      localHeroesByName.get(key).push(hero);
    });
    const findLocalHero = (unit) => {
      const nameKey = normalize(unit?.name);
      const candidates = localHeroesByName.get(nameKey) || localHeroesByName.get(normalize(maomiHeroName(unit?.name))) || [];
      if (!candidates.length) return null;
      if (candidates.length === 1) return candidates[0];
      const traitSet = new Set((unit?.traits || []).map(normalize));
      return (
        candidates
          .slice()
          .sort((a, b) => {
            const aOverlap = (a.traits || []).filter((trait) => traitSet.has(normalize(trait))).length;
            const bOverlap = (b.traits || []).filter((trait) => traitSet.has(normalize(trait))).length;
            return bOverlap - aOverlap;
          })[0] || candidates[0]
      );
    };

    const unitStatsByName = new Map();
    (Array.isArray(stats.units) ? stats.units : []).forEach((entry) => {
      [entry.name, entry.entity_id, maomiHeroName(entry.name)].filter(Boolean).forEach((name) => {
        const key = normalize(name);
        if (key && !unitStatsByName.has(key)) unitStatsByName.set(key, entry);
      });
    });
    const findUnitStat = (unit) =>
      unitStatsByName.get(normalize(unit?.name)) ||
      unitStatsByName.get(normalize(maomiHeroName(unit?.name))) ||
      (unit?.id ? unitStatsByName.get(normalize(unit.id)) : null) ||
      null;

    let heroMatched = 0;
    const catalogUnits = Array.isArray(catalog.units) ? catalog.units : [];
    target.heroes = catalogUnits.map((unit) => {
      const localHero = findLocalHero(unit);
      const entry = findUnitStat(unit);
      if (entry) heroMatched += 1;
      const name = unit.name || localHero?.name || "棋子";
      const id = String(localHero?.id || unit.id || `MAOMI_${normalize(name)}`);
      const maomiItems = (Array.isArray(entry?.top_items) ? entry.top_items : [])
        .map(maomiItemObject)
        .slice(0, 5);
      return {
        id,
        key: String(localHero?.key || `MAOMI_${unit.id || normalize(name)}`),
        name,
        nickname: localHero?.nickname || "",
        title: localHero?.title || "",
        cost: finiteNumber(unit.cost, localHero?.cost, 0),
        role: localHero?.role || `${finiteNumber(unit.cost, 0)}费${unit.traits?.[0] || "弈子"}`,
        roleKey: localHero?.roleKey || "",
        traits: Array.isArray(unit.traits) ? unit.traits.slice() : [],
        skillName: unit.skillName || "",
        skill: unit.skillDesc || "",
        stats: {
          top4: toPercent(entry?.top4_rate),
          win: toPercent(entry?.win_rate),
          count: finiteNumber(entry?.samples),
          place: finiteNumber(entry?.avg_placement),
          pick: toPercent(entry?.appearance_rate),
          threeStarRate: toPercent(entry?.three_star_rate),
          source: "MaomiTFT",
        },
        items: maomiItems,
        itemsSource: "MaomiTFT",
        img: localHero?.img || unit.icon || "",
        maomiId: String(entry?.entity_id || unit.id || ""),
        source: "MaomiTFT",
      };
    });

    target.topItems = target.items
      .slice()
      .sort((a, b) => (b.top4 || 0) - (a.top4 || 0) || (b.count || 0) - (a.count || 0));
    target.topHeroes = target.heroes
      .slice()
      .sort((a, b) => (b.stats.top4 || 0) - (a.stats.top4 || 0) || (b.stats.count || 0) - (a.stats.count || 0));

    const catalogAugments = Array.isArray(catalog.augments) ? catalog.augments : [];
    const catalogAugmentByName = new Map(catalogAugments.map((item) => [normalize(item.name), item]));
    const augmentGroups = new Map();
    (Array.isArray(stats.augments) ? stats.augments : []).forEach((entry) => {
      const key = normalize(entry.name);
      if (!key) return;
      if (!augmentGroups.has(key)) augmentGroups.set(key, { all: null, rounds: [] });
      const group = augmentGroups.get(key);
      if (entry.round === "all") group.all = entry;
      else group.rounds.push(entry);
    });
    let hexMatched = 0;
    let hexRated = 0;
    const hexes = Array.from(augmentGroups.values())
      .filter((group) => group.all)
      .map((group, index) => {
        const entry = group.all;
        const meta = catalogAugmentByName.get(normalize(entry.name)) || null;
        if (meta) hexMatched += 1;
        if (entry.rated) hexRated += 1;
        const roundRows = group.rounds.slice().sort((a, b) => String(a.round).localeCompare(String(b.round), "zh-CN"));
        const maomi = {
          name: entry.name,
          count: finiteNumber(entry.samples),
          pick: finiteNumber(entry.play_rate) * 100,
          top4: finiteNumber(entry.top4_rate) * 100,
          win: finiteNumber(entry.win_rate) * 100,
          avg: finiteNumber(entry.avg_placement),
          strength: finiteNumber(entry.strength),
          rated: Boolean(entry.rated),
          rounds: roundRows.map((row) => String(row.round || "")),
          roundStats: roundRows.map((row) => ({
            round: String(row.round || ""),
            roundLabel: String(row.round || ""),
            count: finiteNumber(row.samples),
            top4: finiteNumber(row.top4_rate) * 100,
            win: finiteNumber(row.win_rate) * 100,
            avg: finiteNumber(row.avg_placement),
            pick: finiteNumber(row.play_rate) * 100,
            tier: String(row.tier || ""),
          })),
        };
        return {
          id: `MAOMI_AUG_${meta?.id || index + 1}`,
          name: entry.name,
          enName: "",
          nickname: "",
          icon: meta?.icon || "",
          rarity: maomiRarityLabel(meta?.rarity || entry.rarity),
          desc: meta?.desc || "",
          categories: ["强化符文"],
          rounds: maomi.rounds.slice(),
          roundVariants: [],
          tier: HEX_TIER_ORDER.includes(String(entry.tier)) ? String(entry.tier) : "D",
          rank: 0,
          hexScore: finiteNumber(entry.strength, finiteNumber(entry.top4_rate) * 100),
          localMatched: Boolean(meta),
          maomi,
        };
      });
    hexes.sort(
      (a, b) =>
        (b.hexScore || 0) - (a.hexScore || 0) ||
        (b.maomi.top4 || 0) - (a.maomi.top4 || 0) ||
        (b.maomi.count || 0) - (a.maomi.count || 0)
    );
    const tierCounters = { S: 0, A: 0, B: 0, C: 0, D: 0 };
    hexes.forEach((hex) => {
      tierCounters[hex.tier] += 1;
      hex.rank = tierCounters[hex.tier];
    });
    target.hexes = hexes;

    const meta = MAOMI.meta || {};
    const scope = `金铲铲 S${meta.setNumber || 19} 版本 ${meta.gameVersion || "19.2d"} · ${meta.rank || "高分玩家社群"} · ${formatInteger(meta.matchCount)} 局 / ${formatInteger(meta.recordCount)} 条记录`;
    const costCounts = {};
    target.heroes.forEach((hero) => {
      const cost = String(hero.cost ?? "");
      if (!cost) return;
      costCounts[cost] = (costCounts[cost] || 0) + 1;
    });
    Object.assign(target.meta, {
      updatedAt: meta.updatedAt || target.meta.updatedAt,
      source: meta.source || "MaomiTFT 金铲铲大数据",
      sourceUrl: meta.sourceUrl || "https://maomitft.com/index.html",
      statsScope: scope,
      heroSource: scope,
      sampleCount: meta.recordCount || meta.sampleCount || target.meta.sampleCount,
      heroCount: target.heroes.length,
      itemCount: target.items.length,
      costCounts,
      hexCount: hexes.length,
      hexSource: "MaomiTFT 强化符文统计",
      hexSourceUrl: meta.sourceUrl || "https://maomitft.com/index.html",
      hexUpdatedAt: meta.updatedAt || target.meta.updatedAt,
      hexMatched,
      hexTotal: hexes.length,
      hexRated,
      maomiEquipMatched: equipMatched,
      maomiHeroMatched: heroMatched,
      maomiVersion: meta.gameVersion || "19.2d",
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

  const LINEUP_TIER_ORDER = ["S", "A", "B", "C", "D"];
  const HERO_RANK_TIER_ORDER = ["S", "A", "B", "C", "D"];
  const HERO_RANK_COST_TABS = [
    { key: "all", label: "全部" },
    { key: "1", label: "1费" },
    { key: "2", label: "2费" },
    { key: "3", label: "3费" },
    { key: "4", label: "4费" },
    { key: "5-7", label: "5费" },
  ];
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
  const LINEUP_TRAIT_ICONS = {
    "8比特音乐": "assets/traits/s19_trait_icon_8_bit.png",
    "安可": "assets/traits/s19_trait_icon_encore.png",
    "编舞师": "assets/traits/s19_trait_icon_choreographer.png",
    "唱片大亨": "assets/traits/s19_trait_icon_recordmogul.png",
    "大触打击乐": "assets/traits/s19_trait_icon_illbeats.png",
    "迪斯科": "assets/traits/s19_trait_icon_disco.png",
    "电子舞曲": "assets/traits/s19_trait_icon_edm.png",
    "独立音乐人": "assets/traits/s19_trait_icon_indie.png",
    "法师": "assets/traits/s19_trait_icon_arcanist.png",
    "非主流": "assets/traits/s19_trait_icon_renegade.png",
    "高能流行": "assets/traits/s19_trait_icon_hyperpop.png",
    "哥特": "assets/traits/s19_trait_icon_goth.png",
    "古典乐": "assets/traits/s19_trait_icon_classical.png",
    "国风": "assets/traits/s19_trait_icon_gufeng.png",
    "海之歌": "assets/traits/s19_trait_icon_oceansong.png",
    "合成器浪潮": "assets/traits/s19_trait_icon_synthwave.png",
    "护卫": "assets/traits/s19_trait_icon_bodyguard.png",
    "花式射手": "assets/traits/s19_trait_icon_trickshot.png",
    "节奏大师": "assets/traits/s19_trait_icon_synchmancer.png",
    "经纪人": "assets/traits/s19_trait_icon_manager.png",
    "爵士乐": "assets/traits/s19_trait_icon_jazz.png",
    "乐风仙子": "assets/traits/s19_trait_icon_windblessed.png",
    "离子火花": "assets/traits/s19_trait_icon_ionicspark.png",
    "灵罗吉他": "assets/traits/s19_trait_icon_melodicheart.png",
    "马里亚奇": "assets/traits/s19_trait_icon_mariachi.png",
    "气氛大王": "assets/traits/s19_trait_icon_hypeman.png",
    "说唱女王": "assets/traits/s19_trait_icon_freestyle.png",
    "探戈": "assets/traits/s19_trait_icon_tango.png",
    "天才": "assets/traits/s19_trait_icon_tradigy.png",
    "五杀乐队": "assets/traits/s19_trait_icon_pentakill.png",
    "舞者": "assets/traits/s19_trait_icon_slayer.png",
    "乡村音乐": "assets/traits/s19_trait_icon_country.png",
    "心之钢": "assets/traits/s19_trait_icon_heartsteel.png",
    "迅击鼓手": "assets/traits/s19_trait_icon_swiftstriker.png",
    "摇滚恶魔": "assets/traits/s19_trait_icon_rock.png",
    "一只怪乐团": "assets/traits/s19_trait_icon_onemonsterband.png",
    "音乐制作人": "assets/traits/s19_trait_icon_hitmaker.png",
    "音乐总监": "assets/traits/s19_trait_icon_producer.png",
    "真实伤害": "assets/traits/s19_trait_icon_truedamage.png",
    "主唱": "assets/traits/s19_trait_icon_frontman.png",
    "主宰": "assets/traits/s19_trait_icon_juggernaut.png",
    "作曲家": "assets/traits/s19_trait_icon_composer.png",
    "K/DA": "assets/traits/s19_trait_icon_kda.png",
    "R&B": "assets/traits/s19_trait_icon_r_b.png",
  };
  const MATCHUP_FEATURE_KEYS = [
    "front",
    "dive",
    "aoe",
    "burst",
    "sustain",
    "control",
    "antiFront",
    "antiHeal",
    "tempo",
  ];
  const MATCHUP_REASON_LABELS = {
    strength: "版本强度与成型稳定性更高",
    front: "前排更厚，更能拖住爆发与切入",
    dive: "切入后排威胁更大",
    aoe: "范围伤害更容易清场",
    burst: "爆发更容易击穿前排",
    sustain: "治疗与减伤更能续航",
    control: "控制链更能限制核心",
    antiFront: "破甲减抗更克制高坦度",
    antiHeal: "重伤更克制回复体系",
    tempo: "成型节奏更快",
  };
  const MATCHUP_ROLE_PATTERNS = {
    tank: /Tank/i,
    fighter: /Fighter/i,
    dive: /Reaper|Assassin/i,
    carry: /Carry|Caster/i,
  };
  const MATCHUP_SKILL_PATTERNS = {
    front: /最大生命|获得.{0,8}生命|护盾|伤害减免|治疗/,
    dive: /相距最远|冲刺|跃向|传送至.{0,12}背后|不可被选取|突进|跃击/,
    aoe: /邻格|附近的敌人|所有敌人|半径|直线|范围内|多个敌人|每.{0,4}敌人|3\/3\/10个|区域/,
    burst: /暴击|额外造成|伤害提升|处决|斩杀|最大生命值.{0,6}伤害/,
    sustain: /治疗|回复|护盾|全能吸血|伤害减免|最大生命值/,
    control: /晕眩|击飞|减速|禁锢|嘲讽|冰冻|沉醉|拉向|击退|沉默|定身/,
    antiFront: /护甲|魔抗|真实伤害|额外造成50%伤害|破甲|减抗/,
    antiHeal: /重伤/,
  };
  const MATCHUP_ITEM_PATTERNS = {
    tank: /狂徒铠甲|石像鬼石板甲|振奋盔甲|圣盾使的誓约|日炎斗篷|薄暮法袍|泰坦的坚决|冕卫|斯特拉克的挑战护手|适应性头盔|巨龙之爪|荆棘背心/,
    damage: /无尽之刃|珠光护手|班克斯的魔法帽|锐利之刃|巨人杀手|强袭者的链枷|大天使之杖|正义之手|鬼索的狂暴之刃/,
    sustain: /狂徒铠甲|振奋盔甲|巨龙之爪|荆棘背心|汲取剑|海克斯科技枪刃|正义之手|泰坦的坚决|斯特拉克的挑战护手|圣盾使的誓约|适应性头盔/,
    antiFront: /最后的轻语|虚空之杖|离子火花|薄暮法袍|巨人杀手|破防者/,
    antiHeal: /莫雷洛秘典|日炎斗篷|红霸符/,
  };
  const FAVORITE_COMPS_KEY = "jcc-favorite-lineups-v1";
  const POSITION_ROW_COUNT = 4;
  const POSITION_COL_COUNT = 7;
  const HEX_RARITIES = [
    { key: "all", label: "全部" },
    { key: "prismatic", label: "彩色", value: "棱彩" },
    { key: "gold", label: "金色", value: "黄金" },
    { key: "silver", label: "银色", value: "白银" },
  ];
  const HEX_ROUNDS = ["all", "2-1", "3-2", "4-2"];
  const EQUIP_FIT_TOP4_BASELINE = 50;
  const EQUIP_FIT_TOP4_PRIOR = 200;
  const EQUIP_FIT_TYPE_TABS = [
    { key: "all", label: "全部装备" },
    { key: "artifact", label: "奥恩神器" },
    { key: "standard", label: "普通装备" },
    { key: "emblem", label: "转职纹章" },
    { key: "radiant", label: "光明装备" },
  ];
  const EQUIP_FIT_COST_TABS = [
    { key: "all", label: "全部费用" },
    { key: "1", label: "1费" },
    { key: "2", label: "2费" },
    { key: "3", label: "3费" },
    { key: "4", label: "4费" },
    { key: "5", label: "5费" },
  ];
  const EQUIP_COMPONENT_IDS = new Set([
    "1001",
    "1002",
    "1003",
    "1004",
    "1005",
    "1006",
    "1007",
    "1008",
    "1009",
    "1010",
  ]);
  const SYNTH_EXCLUDED_TRAITS = new Set(["高能流行"]);
  const SYNTH_HERO_POOL = data.heroes.filter(
    (hero) =>
      Number(hero.cost) !== 7 &&
      !(hero.traits || []).some((trait) => SYNTH_EXCLUDED_TRAITS.has(normalizeTraitName(trait)))
  );
  const SYNTH_HERO_BIT_BY_KEY = new Map(
    SYNTH_HERO_POOL.map((hero, index) => [String(hero.id), 1n << BigInt(index)])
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
    equipFitTypeTabs: document.querySelector("#equipFitTypeTabs"),
    equipFitCostTabs: document.querySelector("#equipFitCostTabs"),
    equipFitSortTabs: document.querySelector("#equipFitSortTabs"),
    equipFitSearchInput: document.querySelector("#equipFitSearchInput"),
    equipFitCount: document.querySelector("#equipFitCount"),
    equipFitGrid: document.querySelector("#equipFitGrid"),
    equipFitEmpty: document.querySelector("#equipFitEmpty"),
    notesNavCount: document.querySelector("#notesNavCount"),
    notesCategoryTabs: document.querySelector("#notesCategoryTabs"),
    notesSearchInput: document.querySelector("#notesSearchInput"),
    notesResultCount: document.querySelector("#notesResultCount"),
    notesGrid: document.querySelector("#notesGrid"),
    notesEmptyState: document.querySelector("#notesEmptyState"),
    resetNoteFilters: document.querySelector("#resetNoteFilters"),
    heroRankNavCount: document.querySelector("#heroRankNavCount"),
    heroRankTiers: document.querySelector("#heroRankTiers"),
    heroRankCosts: document.querySelector("#heroRankCosts"),
    heroRankSearchInput: document.querySelector("#heroRankSearchInput"),
    heroRankResultCount: document.querySelector("#heroRankResultCount"),
    heroRankTableWrap: document.querySelector(".hero-rank-table-wrap"),
    heroRankBody: document.querySelector("#heroRankBody"),
    heroRankEmpty: document.querySelector("#heroRankEmpty"),
    resetHeroRankFilters: document.querySelector("#resetHeroRankFilters"),
    lineupNavCount: document.querySelector("#lineupNavCount"),
    lineupTiers: document.querySelector("#lineupTiers"),
    lineupSearchInput: document.querySelector("#lineupSearchInput"),
    lineupFavoriteFilter: document.querySelector("#lineupFavoriteFilter"),
    lineupFavoriteCount: document.querySelector("#lineupFavoriteCount"),
    lineupResultCount: document.querySelector("#lineupResultCount"),
    lineupCodeCount: document.querySelector("#lineupCodeCount"),
    lineupGrid: document.querySelector("#lineupGrid"),
    lineupEmptyState: document.querySelector("#lineupEmptyState"),
    hexTiers: document.querySelector("#hexTiers"),
    hexRarityFilters: document.querySelector("#hexRarityFilters"),
    hexRoundFilters: document.querySelector("#hexRoundFilters"),
    hexGrid: document.querySelector("#hexGrid"),
    hexSearchInput: document.querySelector("#hexSearchInput"),
    hexResultCount: document.querySelector("#hexResultCount"),
    hexStatHint: document.querySelector("#hexStatHint"),
    hexFilterHint: document.querySelector("#hexFilterHint"),
    hexEmptyState: document.querySelector("#hexEmptyState"),
    resetHexFilters: document.querySelector("#resetHexFilters"),
    hexHoverPreview: document.querySelector("#hexHoverPreview"),
    hexLineupBackdrop: document.querySelector("#hexLineupBackdrop"),
    hexLineupModal: document.querySelector("#hexLineupModal"),
    hexLineupClose: document.querySelector("#hexLineupClose"),
    hexLineupContent: document.querySelector("#hexLineupContent"),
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
    emblemTrigger: document.querySelector("#emblemTrigger"),
    emblemModal: document.querySelector("#emblemModal"),
    emblemBackdrop: document.querySelector("#emblemBackdrop"),
    emblemClose: document.querySelector("#emblemClose"),
    spotlightLink: document.querySelector("#spotlightLink"),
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
  let navActiveTarget = "";
  let navTopbarThreshold = 109;
  let navSmoothFrame = 0;
  let navSmoothStart = 0;
  let navSmoothFrom = 0;
  let navSmoothTo = 0;
  let navSmoothDuration = 0;

  const state = {
    cost: DEFAULT_HERO_COST_FILTER,
    query: "",
    sort: "default",
    hexTier: "all",
    hexRarity: "all",
    hexRound: "all",
    hexQuery: "",
    noteCategory: "all",
    noteQuery: "",
    heroRankTier: "all",
    heroRankCost: "all",
    heroRankQuery: "",
    emblemQuery: "",
    emblemSlots: ["", "", ""],
    emblemActiveSlot: 0,
    equipView: "items",
    equipFitType: "artifact",
    equipFitCost: "all",
    equipFitSort: "score",
    equipFitQuery: "",
    equipFitKey: "",
    equipFitExpanded: false,
    equipFitHeroQuery: "",
    lineupTier: "all",
    lineupQuery: "",
    lineupFavoritesOnly: false,
    expandedLineupId: "",
    lineupDetailTab: "equip",
    lineupEquipUnit: "",
    lineupPositionUnit: "",
    lineupAugmentRound: "all",
    hexLineupTrigger: null,
    lastTrigger: null,
  };

  const heroById = new Map(data.heroes.map((hero) => [String(hero.id), hero]));
  const heroByKey = new Map(data.heroes.map((hero) => [hero.key, hero]));
  const heroByName = new Map();
  data.heroes.forEach((hero) => {
    const nameKey = normalize(hero.name);
    if (!heroByName.has(nameKey)) heroByName.set(nameKey, hero);
  });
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
  const lineupCatalog = buildLineupCatalog();
  const lineupMatchupProfiles = buildLineupMatchupProfiles();
  const lineupMatchupProfileById = new Map(
    lineupMatchupProfiles.map((profile) => [String(profile.lineup.clusterId), profile])
  );
  const equipFitSnapshot = {
    meta: {
      source: MAOMI?.meta?.source || "MaomiTFT 金铲铲大数据",
      sourceUrl: MAOMI?.meta?.sourceUrl || "https://maomitft.com/index.html",
      ratingNote: "按 MaomiTFT 前四率与样本量计算装备适配评分",
      minSamples: finiteNumber(MAOMI?.meta?.ratingMinSamples, 300) || 300,
    },
    items: [],
  };
  const equipFitItems = buildEquipFitItems();
  const maomiCatalogItemsById = new Map(
    ((MAOMI && MAOMI.catalog && MAOMI.catalog.items) || []).map((item) => [String(item.id), item])
  );
  const maomiCatalogItemsByName = new Map(
    ((MAOMI && MAOMI.catalog && MAOMI.catalog.items) || []).map((item) => [normalize(item.name), item])
  );
  const maomiCatalogAugmentsByName = new Map(
    ((MAOMI && MAOMI.catalog && MAOMI.catalog.augments) || []).map((item) => [normalize(item.name), item])
  );
  const maomiStatsAugmentsByName = new Map();
  ((MAOMI && MAOMI.stats && MAOMI.stats.augments) || []).forEach((entry) => {
    const key = normalize(entry.name);
    if (!key) return;
    if (!maomiStatsAugmentsByName.has(key)) maomiStatsAugmentsByName.set(key, {});
    maomiStatsAugmentsByName.get(key)[entry.round || "all"] = entry;
  });
  const specialEquipTypeByNorm = new Map();
  ((MAOMI && MAOMI.catalog && MAOMI.catalog.items) || []).forEach((item) => {
    if (!item?.name) return;
    const type = maomiItemType(item.category);
    if (type !== "standard") specialEquipTypeByNorm.set(normalize(item.name), type);
  });
  const heroRankItems = buildHeroRankItems();
  const emblemCatalog = buildEmblemCatalog();
  const emblemByKey = new Map(emblemCatalog.map((item) => [item.key, item]));
  const synthTraitCatalog = buildSyntheticTraitCatalog();
  const heroTraitNameSets = new Map(
    data.heroes.map((hero) => [String(hero.id), new Set((hero.traits || []).map(normalizeTraitName))])
  );
  const syntheticHeroMetaCache = new Map();
  const syntheticCompCache = new Map();
  state.emblemSlots = ["", "", ""];
  state.equipFitKey = equipFitItems[0]?.key || "";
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

  function formatNumber(value, digits = 1) {
    return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "--";
  }

  function formatDelta(value) {
    if (!Number.isFinite(Number(value))) return "--";
    const number = Number(value);
    return `${number > 0 ? "+" : ""}${number.toFixed(2)}`;
  }

  function formatCount(value) {
    return Number.isFinite(Number(value)) ? compactNumber.format(Number(value)) : "--";
  }

  function formatUpdatedDate(value) {
    const match = String(value || "")
      .trim()
      .match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    if (!match) return String(value || "").trim();
    return `${match[1]}.${match[2].padStart(2, "0")}.${match[3].padStart(2, "0")}`;
  }

  function renderDataFreshness() {
    const updatedAt = String(data.meta?.updatedAt || "").trim();
    const displayDate = formatUpdatedDate(updatedAt);
    const updatePill = document.querySelector("#updatePill");
    const updatePillDate = document.querySelector("#updatePillDate");
    if (updatePillDate && displayDate) updatePillDate.textContent = displayDate;
    if (updatePill) {
      const title = displayDate
        ? `点击同步 MaomiTFT 最新快照 · 当前为 ${displayDate} 数据`
        : "点击同步 MaomiTFT 最新快照";
      updatePill.title = title;
      updatePill.setAttribute("aria-label", title);
    }

    const lineup = window.JCC_LINEUP_DATA;
    const lineupSourceNote = document.querySelector("#lineupSourceNote");
    if (lineupSourceNote && lineup) {
      const lineupDate = formatUpdatedDate(lineup.updatedAt || updatedAt);
      const compCount = Number(lineup.compCount) || (lineup.comps || []).length;
      const rawCount = Number(lineup.rawCompCount) || compCount;
      const excluded = Number.isFinite(Number(lineup.excludedLowSample))
        ? Number(lineup.excludedLowSample)
        : Math.max(0, rawCount - compCount);
      const minSample = Number.isFinite(Number(lineup.minSample)) ? Number(lineup.minSample) : 300;
      const version = lineup.gameVersion || data.meta?.maomiVersion || "19.2d";
      const matchCount = formatInteger(lineup.matchCount || lineup.battleCount);
      const codeCount = Number.isFinite(Number(lineup.lineupCodeCount))
        ? Number(lineup.lineupCodeCount)
        : (lineup.comps || []).filter((comp) => Boolean(comp.gameCode)).length;
      lineupSourceNote.innerHTML = `<i></i>数据口径：${escapeHtml(lineupDate)} · 金铲铲 S19 版本 ${escapeHtml(version)} · 高分玩家社群 · ${escapeHtml(matchCount)} 局样本；展示样本量 ≥ ${escapeHtml(minSample)} 的 ${escapeHtml(compCount)} 套阵容（原始 ${escapeHtml(rawCount)} 套，过滤 ${escapeHtml(excluded)} 套低样本）。评级沿用 MaomiTFT 梯度，默认按前四率排序；${escapeHtml(codeCount)} 套已收录 MaomiTFT 金铲铲游戏内阵容码；收藏保存在本机浏览器。`;
    }

    const lineupDescription = document.querySelector("#lineupDescription");
    if (lineupDescription) {
      const version = lineup?.gameVersion || data.meta?.maomiVersion || "19.2d";
      lineupDescription.textContent = `按金铲铲 S19 版本 ${version} 的 MaomiTFT 高分玩家社群样本前四率排序，采用 S/A/B/C/D 评级分组展示；展开阵容可查看核心出装、强化概览，以及装备数据、站位、过渡、伤害承伤与强化符文页签，已收录的阵容支持一键复制游戏内阵容码。`;
    }

    const equipSourceNote = document.querySelector("#equipSourceNote");
    if (equipSourceNote && MAOMI) {
      const meta = MAOMI.meta || {};
      const equipDate = String(meta.updatedAt || updatedAt).replace(/[-/]/g, ".");
      const version = meta.gameVersion || "19.2d";
      const battleCount = formatInteger(meta.matchCount);
      const versionLabel = document.querySelector("#equipStatsVersion");
      const battleLabel = document.querySelector("#equipStatsBattleCount");
      if (versionLabel) versionLabel.textContent = version;
      if (battleLabel) battleLabel.textContent = `${battleCount} 局`;
      equipSourceNote.textContent = `数据口径：金铲铲 S19 版本 ${version}（${equipDate}，${battleCount} 局 / ${formatInteger(meta.recordCount)} 条记录）MaomiTFT 装备适配弈子统计；每件装备优先展示适配靠前的弈子，选择费用后展示该费用段头部组合。`;
    }
  }

  function normalize(value) {
    return String(value == null ? "" : value)
      .toLocaleLowerCase("zh-CN")
      .replace(/[\s·_/|'"`，,。.-]+/g, "");
  }

  function setActiveNav(targetId) {
    if (navActiveTarget === targetId) return;
    navActiveTarget = targetId;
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
    if (isMiniApp) return;
    if (!els.sponsorModal || !els.sponsorBackdrop) return;
    if (document.body.classList.contains("emblem-open")) closeEmblemModal();
    if (document.body.classList.contains("hex-lineup-open")) closeHexLineupModal();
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

  function openEmblemModal() {
    if (!els.emblemModal || !els.emblemBackdrop) return;
    if (document.body.classList.contains("sponsor-open")) closeSponsorModal();
    if (document.body.classList.contains("hex-lineup-open")) closeHexLineupModal();
    renderEmblemModule();
    els.emblemModal.hidden = false;
    els.emblemBackdrop.hidden = false;
    els.emblemModal.setAttribute("aria-hidden", "false");
    els.emblemTrigger?.setAttribute("aria-expanded", "true");
    document.body.classList.add("emblem-open");
    window.requestAnimationFrame(() => els.emblemSearchInput?.focus({ preventScroll: true }));
  }

  function closeEmblemModal(restoreFocus = false) {
    if (!els.emblemModal || !els.emblemBackdrop) return;
    els.emblemModal.hidden = true;
    els.emblemBackdrop.hidden = true;
    els.emblemModal.setAttribute("aria-hidden", "true");
    els.emblemTrigger?.setAttribute("aria-expanded", "false");
    document.body.classList.remove("emblem-open");
    if (restoreFocus) els.emblemTrigger?.focus({ preventScroll: true });
  }

  function hashNavTarget() {
    const targetId = window.location.hash.replace(/^#/, "");
    const target = navTargets.get(targetId);
    return target && !target.hidden ? targetId : "";
  }

  function selectNavTarget(targetId) {
    if (!navTargets.has(targetId)) return;
    navLockedTarget = targetId;
    setActiveNav(targetId);
  }

  function focusNavSearchInput(targetId) {
    const inputByTarget = {
      notes: els.notesSearchInput,
      "hero-rank": els.heroRankSearchInput,
      hexes: els.hexSearchInput,
      heroes: state.equipView === "items" ? els.equipFitSearchInput : els.searchInput,
      lineups: els.lineupSearchInput,
    };
    const input = inputByTarget[targetId];
    if (!input || input.disabled) return;
    input.focus({ preventScroll: true });
  }

  function updateActiveNav() {
    navScrollFrame = 0;
    if (navLockedTarget) return;
    let activeTarget = "lineups";

    ["lineups", "hexes", "heroes", "notes", "hero-rank"].forEach((targetId) => {
      const section = navTargets.get(targetId);
      if (section && !section.hidden && section.getBoundingClientRect().top <= navTopbarThreshold) {
        activeTarget = targetId;
      }
    });

    setActiveNav(activeTarget);
  }

  function lineupTierFor(avg) {
    if (avg < 4.25) return "S";
    if (avg < 4.5) return "A";
    if (avg < 4.75) return "B";
    if (avg < 5) return "C";
    return "D";
  }

  function finiteNumber(value, ...fallbacks) {
    for (const candidate of [value, ...fallbacks]) {
      if (candidate === null || candidate === undefined || candidate === "") continue;
      const number = Number(candidate);
      if (Number.isFinite(number)) return number;
    }
    return null;
  }

  function parseBoardPosition(raw) {
    const match = String(raw || "").trim().match(/^(\d+)\s*,\s*(\d+)$/);
    if (!match) return null;
    const row = Number(match[1]);
    const col = Number(match[2]);
    if (row < 1 || row > POSITION_ROW_COUNT || col < 1 || col > POSITION_COL_COUNT) return null;
    return { row, col, key: `${row},${col}` };
  }

  function lineupHeroHref(hero) {
    const params = new URLSearchParams();
    if (hero?.id) params.set("hero", String(hero.id));
    if (hero?.key) params.set("key", String(hero.key));
    if (isMiniApp) params.set("miniapp", "1");
    return `hero-detail.html?${params.toString()}`;
  }

  function heroDetailAttrs(hero, customTitle = "") {
    const name = hero?.name || "棋子";
    const title = customTitle || `查看${name}详情页`;
    const heroId = hero?.id ? ` data-hero-id="${escapeHtml(hero.id)}"` : "";
    const heroKey = hero?.key ? ` data-hero-key="${escapeHtml(hero.key)}"` : "";
    return `href="${escapeHtml(lineupHeroHref(hero))}" data-hero-drawer="1"${heroId}${heroKey} title="${escapeHtml(title)}" aria-label="查看${escapeHtml(name)}详情页"`;
  }

  function isTankRole(hero) {
    const localHero = heroById.get(String(hero?.id || ""));
    return /Tank/i.test(String(localHero?.roleKey || "")) || /坦克/.test(String(localHero?.role || ""));
  }

  function findLineupTank(roster, carry) {
    const candidates = roster.filter((hero) => hero.key !== carry.key && Number(hero.cost) > 0);
    if (!candidates.length) return null;
    const tankCandidates = candidates.filter(isTankRole);
    const pool = tankCandidates.length ? tankCandidates : candidates;
    return (
      pool
        .slice()
        .sort((a, b) => {
          const coreDiff = Number(Boolean(b.isCore)) - Number(Boolean(a.isCore));
          if (coreDiff) return coreDiff;
          const aRow = parseBoardPosition(a.position)?.row ?? POSITION_ROW_COUNT;
          const bRow = parseBoardPosition(b.position)?.row ?? POSITION_ROW_COUNT;
          if (aRow !== bRow) return aRow - bRow;
          return Number(b.cost) - Number(a.cost);
        })[0] || null
    );
  }

  function buildLineupTraitEntries(compTraits, roster) {
    const traitCounts = new Map();
    roster.forEach((hero) => {
      const localHero =
        heroByKey.get(String(hero.key || "")) ||
        heroById.get(String(hero.id || "")) ||
        heroByName.get(normalize(hero.name || ""));
      (localHero?.traits || []).forEach((traitName) => {
        const key = normalizeTraitName(traitName);
        traitCounts.set(key, (traitCounts.get(key) || 0) + 1);
      });
    });

    return (Array.isArray(compTraits) ? compTraits : []).map((trait) => {
      const breakpoints = String(trait.numList || "")
        .split("|")
        .map(Number)
        .filter((value) => Number.isFinite(value) && value > 0);
      const levelIndex = Math.max(0, (Number(trait.level) || 1) - 1);
      const activeBreakpoint =
        breakpoints[Math.min(levelIndex, breakpoints.length - 1)] || breakpoints[0] || 0;
      const nativeCount = traitCounts.get(normalizeTraitName(trait.name)) || 0;
      const count = activeBreakpoint ? Math.max(nativeCount, activeBreakpoint) : nativeCount;
      const nextBreakpoint = breakpoints[levelIndex + 1] || 0;
      const breakpoint =
        count > activeBreakpoint && nextBreakpoint && count < nextBreakpoint
          ? nextBreakpoint
          : activeBreakpoint;
      return { ...trait, count, breakpoint };
    });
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
      const tank = findLineupTank(roster, carry);

      const bestBuild = buildByUnit.get(carry.key) || null;
      const traits = buildLineupTraitEntries(comp.traits, roster);
      const conditions = Array.isArray(comp.conditions) ? comp.conditions : [];
      const rawTier = String(comp.tier || "").toUpperCase();
      const tier = LINEUP_TIER_ORDER.includes(rawTier) ? rawTier : lineupTierFor(comp.avg);
      const insight = (MAOMI && MAOMI.insights && comp.insightKey && MAOMI.insights[comp.insightKey]) || null;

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
        tank,
        mainTrait: comp.mainTrait || traits[0]?.name || "混合阵容",
        placementDistribution: Array.isArray(comp.placementDistribution) ? comp.placementDistribution : [],
        overallAvg: comp.avg,
        overallCount: comp.count,
        adjustedAvg: comp.avg,
        lineupRank: Number(comp.rank) || index + 1,
        tier,
        insight,
      };
    }).filter(Boolean);
  }

  function lineupCodeFor(lineup) {
    return String(lineup?.gameCode || "").trim();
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
    state.lineupDetailTab = "equip";
    state.lineupEquipUnit = "";
    state.lineupPositionUnit = "";
    state.lineupAugmentRound = "all";
    renderLineups();
  }

  function filteredLineups() {
    const query = normalize(state.lineupQuery);
    return lineupCatalog
      .filter((lineup) => {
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
            ].join(" ")
          );
          if (!searchText.includes(query)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          (Number(b.top4) || 0) - (Number(a.top4) || 0) ||
          (Number(b.pickRate) || 0) - (Number(a.pickRate) || 0) ||
          (Number(b.count) || 0) - (Number(a.count) || 0) ||
          (Number(a.avg) || 99) - (Number(b.avg) || 99)
      );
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
    const count = Math.max(0, Number(trait.count) || 0);
    const breakpoint = Math.max(0, Number(trait.breakpoint) || 0);
    const ratio = breakpoint ? `${count}/${breakpoint}` : count ? String(count) : "";
    const thresholds = String(trait.numList || "")
      .split("|")
      .filter(Boolean)
      .join("/");
    const label = [trait.name, ratio || thresholds ? `（${ratio ? ratio.replace("/", " / ") : thresholds}）` : ""]
      .filter(Boolean)
      .join(" ");
    return `
      <span class="lineup-trait has-ratio trait-style-${Number(trait.style) || 1}" title="${escapeHtml(label)}">
        <i></i>
        <span>${escapeHtml(trait.name)}</span>
        ${ratio ? `<b>${escapeHtml(ratio)}</b>` : ""}
      </span>`;
  }

  function emblemTraitBadge(trait) {
    const count = Math.max(0, Number(trait?.count ?? trait?.effectiveCount) || 0);
    const breakpoint = Math.max(0, Number(trait?.breakpoint) || 0);
    const ratio = breakpoint ? `${count}/${breakpoint}` : String(count);
    const name = trait?.name || "羁绊";
    return `
      <span class="lineup-trait emblem-trait trait-style-${Number(trait?.style) || 1}" title="${escapeHtml(`${name} ${ratio}`)}">
        <i></i>
        <span>${escapeHtml(name)}</span>
        <b>${escapeHtml(ratio)}</b>
      </span>`;
  }

  function lineupTraitIcon(trait) {
    const name = trait?.name || "羁绊";
    const icon = LINEUP_TRAIT_ICONS[name];
    if (icon) {
      return `<img src="${escapeHtml(icon)}" alt="" loading="lazy">`;
    }
    return `<span class="lineup-tile-trait-fallback" aria-hidden="true">${escapeHtml(name.slice(0, 1))}</span>`;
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
    const hasPageDetail = heroById.has(String(hero.id));
    const avatar = hero.img
      ? `<span class="lineup-unit-avatar"><img src="${escapeHtml(hero.img)}" alt="" loading="lazy"></span>`
      : `<span class="lineup-unit-avatar is-fallback" aria-hidden="true">${escapeHtml((hero.name || "?").slice(0, 1))}</span>`;
    const className = `lineup-roster-unit${hero.key === lineup.carry.key ? " core" : ""}${hasPageDetail ? "" : " is-static"}`;
    if (hasPageDetail) {
      return `
        <a class="${className}" ${heroDetailAttrs(hero, `${unitTitle} · 查看详情页`)}>
          ${avatar}
          <strong>${escapeHtml(hero.name)}</strong>
          <span class="lineup-unit-items">${items}</span>
        </a>`;
    }
    return `
      <div class="${className}" title="${escapeHtml(unitTitle)}">
        ${avatar}
        <strong>${escapeHtml(hero.name)}</strong>
        <span class="lineup-unit-items">${items}</span>
      </div>`;
  }

  function lineupDetailUnit(lineup, hero) {
    const build = lineup.buildByUnit.get(hero.key);
    const items = (build?.items || []).slice(0, 3);
    const buildNames = items.map((item) => item.name).join(" / ");
    const cost = Number(hero.cost) || 0;
    const starLabel = Number(hero.star) === 3 ? "三星" : "";
    const isCarry = hero.key === lineup.carry.key;
    const title = [
      hero.name,
      cost > 0 ? `${cost}费` : "特殊单位",
      starLabel,
      isCarry ? "主 C" : "",
      buildNames ? `装备：${buildNames}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const avatar = hero.img
      ? `<img src="${escapeHtml(hero.img)}" alt="" loading="lazy">`
      : `<span class="lineup-detail-unit-fallback" aria-hidden="true">${escapeHtml((hero.name || "?").slice(0, 1))}</span>`;
    const itemMarkup = items.map((item) => lineupItemIcon(item, "detail")).join("");
    const className = `lineup-detail-unit cost-${cost}${isCarry ? " is-carry" : ""}`;
    const hasPageDetail = heroById.has(String(hero.id));
    const content = `
      <span class="lineup-detail-unit-portrait">${avatar}</span>
      <span class="lineup-detail-unit-name">${escapeHtml(hero.name)}</span>
      <span class="lineup-detail-unit-items">${itemMarkup}</span>`;
    if (hasPageDetail) {
      return `<a class="${className}" ${heroDetailAttrs(hero, `${title} · 查看详情页`)} title="${escapeHtml(title)}">${content}</a>`;
    }
    return `<div class="${className}" title="${escapeHtml(title)}">${content}</div>`;
  }

  function lineupOperationGuides(lineup) {
    const carry = lineup.carry || lineup.roster[0] || { name: "主 C", cost: 0 };
    const carryName = carry.name || "主 C";
    const carryCost = Number(carry.cost) || 4;
    const mainTrait = lineup.mainTrait || lineup.traits[0]?.name || "核心羁绊";
    const combatUnits = lineup.roster.filter((hero) => Number(hero.cost) > 0);
    const nonCarryUnits = combatUnits.filter((hero) => hero.name !== carryName);
    const earlyUnits = combatUnits
      .slice()
      .sort(
        (a, b) =>
          Number(a.cost) - Number(b.cost) ||
          Number(Boolean(b.isCore)) - Number(Boolean(a.isCore)) ||
          a.name.localeCompare(b.name, "zh-CN")
      )
      .slice(0, 4)
      .map((hero) => hero.name);
    const earlyText = earlyUnits.length ? earlyUnits.join("、") : "低费弈子";
    const threeStarUnits = combatUnits
      .filter((hero) => Number(hero.star) === 3)
      .map((hero) => hero.name);
    const fourCostUnits = nonCarryUnits.filter((hero) => Number(hero.cost) === 4).map((hero) => hero.name);
    const highCostUnits = nonCarryUnits.filter((hero) => Number(hero.cost) >= 5).map((hero) => hero.name);
    const coreUnits = nonCarryUnits
      .filter((hero) => hero.isCore && hero.name !== carryName)
      .map((hero) => hero.name);
    const subCarries = nonCarryUnits
      .filter((hero) => hero.isSubCarry && hero.name !== carryName)
      .map((hero) => hero.name);
    const traitPlan = lineup.traits
      .slice(0, 3)
      .map((trait) => {
        const count = lineup.roster.filter((hero) =>
          heroTraitNameSets.get(String(hero.id))?.has(normalizeTraitName(trait.name))
        ).length;
        return `${trait.name}${count ? ` ${count} 人` : ""}`;
      })
      .join("、");
    const traitGoal = traitPlan ? `最终羁绊：${traitPlan}` : `围绕${mainTrait}补齐羁绊`;
    const fourCostHint = fourCostUnits.length ? fourCostUnits.slice(0, 4).join("、") : "四费功能卡";
    const highCostHint = highCostUnits.length ? highCostUnits.slice(0, 5).join("、") : "高费功能卡";
    const rerollHint = threeStarUnits.length
      ? `优先追三${threeStarUnits.slice(0, 5).join("、")}`
      : "没有明确三星标记，优先保经济上人口";
    const subCarryHint = subCarries.length
      ? subCarries.slice(0, 3).join("、")
      : coreUnits.slice(0, 3).join("、");
    const conditionNames = lineup.conditions.map((condition) => condition.name).filter(Boolean);
    const conditionLead = conditionNames.length ? `拿到「${conditionNames.join("、")}」时按本阵容定阵；` : "";

    if (carryCost >= 5) {
      return [
        {
          label: "前期过渡",
          text: `${conditionLead}用${earlyText}围绕${mainTrait}撑前期，优先连胜保血并合成${carryName}核心装；低费牌只作过渡，不恋战。`,
        },
        {
          label: "中期成型",
          text: `常规 2-1 升 4、2-5 升 5、3-2 升 6，4-1 前后尽快升 8；用${fourCostHint}和高费打工卡稳血，${traitGoal}。`,
        },
        {
          label: "搜牌节奏",
          text: `主 C 为 ${carryCost} 费，走速 8 稳血、速 9 找核心的节奏：8 级只小 D 补质量，经济允许后再上 9 搜${carryName}，避免提前梭哈。`,
        },
        {
          label: "后期上限",
          text: `9 级完成最终阵，补${highCostHint}；装备按${carryName} → ${subCarryHint || "副 C"} → 前排顺序分配，主 C 二星后再补高费功能位。`,
        },
      ];
    }

    if (carryCost === 4) {
      return [
        {
          label: "前期过渡",
          text: `${conditionLead}用${earlyText}围绕${mainTrait}过渡，优先保血和吃利息；提前留${carryName}主装散件，打工位二星即可，不追无关低费。`,
        },
        {
          label: "中期成型",
          text: `4-2 前后完成第一轮搜牌；${traitGoal}。血量健康再存钱，血量告急则在 8 级继续补质量。`,
        },
        {
          label: "搜牌节奏",
          text: `主 C 为 4 费，标准运营走 8 级启动：3-5 至 4-1 升 8，预留 30–40 金搜${carryName}与${fourCostHint}，先保证主 C 二星稳血。`,
        },
        {
          label: "后期上限",
          text: `经济允许再上 9 补${highCostHint}，多余装备交给${subCarryHint || "副 C"}；后期核心是主 C 二星/三星与高费控制位，不要盲目空搜。`,
        },
      ];
    }

    if (carryCost === 3) {
      return [
        {
          label: "前期过渡",
          text: `${conditionLead}用${earlyText}围绕${mainTrait}过渡，尽量保血；${carryName}装备到位后即可上场，不为低费牌过度搜牌。`,
        },
        {
          label: "中期成型",
          text: `质量稳住后升 8，补${fourCostHint}；${traitGoal}。`,
        },
        {
          label: "搜牌节奏",
          text: `主 C 为 3 费，7 级是主要窗口：4-1 前后升 7，用 20–30 金慢 D，${rerollHint}；同行多或来牌少时及时停手。`,
        },
        {
          label: "后期上限",
          text: `上 8/9 补${highCostHint}，装备优先${carryName}三件套，再由${subCarryHint || "副 C"}补输出或给前排做功能装。`,
        },
      ];
    }

    if (carryCost === 2) {
      return [
        {
          label: "前期过渡",
          text: `${conditionLead}2-1 升 4、2-5 升 5，用${earlyText}围绕${mainTrait}过渡；提前留${carryName}与目标三星牌，尽量保持连胜或小连胜。`,
        },
        {
          label: "中期成型",
          text: `三星或质量稳定后升 7，补${fourCostHint}并开始换入高费功能位；${traitGoal}。`,
        },
        {
          label: "搜牌节奏",
          text: `主 C 为 2 费，核心搜牌窗口在 6 级：3-2 后攒 40–50 金慢 D，${rerollHint}；数量顺再继续，数量差就尽快停手转运营。`,
        },
        {
          label: "后期上限",
          text: `稳住血量后上 8 补${highCostHint}，多余装备给${subCarryHint || "副 C"}；主 C 三星优先，后期不要把经济锁死在低人口。`,
        },
      ];
    }

    return [
      {
        label: "前期过渡",
        text: `${conditionLead}用${earlyText}围绕${mainTrait}过渡，优先留${carryName}装备散件；低费牌可留二星与三星位，无关牌及时卖出吃利息。`,
      },
      {
        label: "中期成型",
        text: `核心三星后停手升 6/7，围绕${mainTrait}补功能位，换上${fourCostHint}；${traitGoal}。`,
      },
      {
        label: "搜牌节奏",
        text: `主 C 为 ${carryCost} 费，走低费追三节奏：2 阶段尽量保血攒钱，3-1 前后用 40–50 金慢 D，${rerollHint}；卡格紧张再小搜，不提前梭哈。`,
      },
      {
        label: "后期上限",
        text: `尽快上 8 补${highCostHint}，由${subCarryHint || "高费副 C"}承接多余输出装；主 C 三件套优先，前排补功能装，后期再考虑 9 级。`,
      },
    ];
  }

  function countPatternMatches(pattern, text) {
    const matches = String(text || "").match(new RegExp(pattern.source, "g"));
    return matches ? matches.length : 0;
  }

  function buildLineupMatchupProfile(lineup) {
    const roster = lineup.roster || [];
    const carryKey = String(lineup.carry?.key || "");
    const buildItems = [];
    (lineup.builds || []).forEach((build) => {
      const weight = String(build.unitKey || "") === carryKey ? 1.35 : 1;
      (build.items || []).forEach((item) => {
        buildItems.push({ name: item.name || "", weight });
      });
    });
    const itemScore = (pattern) =>
      buildItems.reduce((sum, item) => sum + (pattern.test(item.name) ? item.weight : 0), 0);

    const raw = {
      front: 0,
      dive: 0,
      aoe: 0,
      burst: 0,
      sustain: 0,
      control: 0,
      antiFront: 0,
      antiHeal: 0,
      tempo: 0,
    };

    roster.forEach((unit) => {
      const meta = heroByKey.get(String(unit.key || "")) || {};
      const role = String(meta.roleKey || "");
      const skill = String(meta.skill || "");
      const unitKey = String(unit.key || "");
      let weight = 0.85;
      if (unitKey === carryKey) weight = 2;
      else if (unit.isCarry) weight = 1.6;
      else if (unit.isSubCarry) weight = 1.35;
      else if (unit.isCore) weight = 1.1;

      if (MATCHUP_ROLE_PATTERNS.tank.test(role)) raw.front += 1.25 * weight;
      else if (MATCHUP_ROLE_PATTERNS.fighter.test(role)) raw.front += 0.8 * weight;
      if (MATCHUP_SKILL_PATTERNS.front.test(skill)) raw.front += 0.28 * weight;

      if (MATCHUP_ROLE_PATTERNS.dive.test(role)) raw.dive += 1.3 * weight;
      if (MATCHUP_SKILL_PATTERNS.dive.test(skill)) raw.dive += 0.85 * weight;
      if (MATCHUP_ROLE_PATTERNS.carry.test(role)) raw.dive += 0.18 * weight;

      if (MATCHUP_SKILL_PATTERNS.aoe.test(skill)) {
        raw.aoe +=
          (0.55 + Math.min(countPatternMatches(MATCHUP_SKILL_PATTERNS.aoe, skill), 2) * 0.15) *
          weight;
      }
      if (MATCHUP_ROLE_PATTERNS.tank.test(role)) raw.aoe += 0.15 * weight;

      if (MATCHUP_SKILL_PATTERNS.burst.test(skill)) raw.burst += 0.35 * weight;
      if (MATCHUP_ROLE_PATTERNS.carry.test(role)) raw.burst += 0.14 * weight;
      if (MATCHUP_SKILL_PATTERNS.sustain.test(skill)) raw.sustain += 0.45 * weight;
      if (MATCHUP_ROLE_PATTERNS.tank.test(role)) raw.sustain += 0.12 * weight;
      if (MATCHUP_SKILL_PATTERNS.control.test(skill)) {
        raw.control +=
          (0.65 + Math.min(countPatternMatches(MATCHUP_SKILL_PATTERNS.control, skill), 2) * 0.15) *
          weight;
      }
      if (MATCHUP_SKILL_PATTERNS.antiFront.test(skill)) raw.antiFront += 0.35 * weight;
      if (MATCHUP_SKILL_PATTERNS.antiHeal.test(skill)) raw.antiHeal += 0.9 * weight;
    });

    raw.front += itemScore(MATCHUP_ITEM_PATTERNS.tank) * 0.42;
    raw.burst += itemScore(MATCHUP_ITEM_PATTERNS.damage) * 0.4;
    raw.sustain += itemScore(MATCHUP_ITEM_PATTERNS.sustain) * 0.36;
    raw.antiFront += itemScore(MATCHUP_ITEM_PATTERNS.antiFront) * 0.55;
    raw.antiHeal += itemScore(MATCHUP_ITEM_PATTERNS.antiHeal) * 0.95;

    const carry = roster.find((unit) => String(unit.key || "") === carryKey) || roster[0];
    const carryCost = Number(carry?.cost) || 0;
    const carryMeta = carry ? heroByKey.get(String(carry.key || "")) || {} : {};
    const threeStars = roster.filter((unit) => Number(unit.star) === 3).length;
    const avgCost =
      roster.reduce((sum, unit) => sum + (Number(unit.cost) || 0), 0) / Math.max(roster.length, 1);
    raw.burst +=
      Math.min(carryCost, 5) * 0.22 +
      (MATCHUP_ROLE_PATTERNS.carry.test(String(carryMeta.roleKey || "")) ? 0.45 : 0.15) +
      (Number(carry?.star) === 3 ? 0.45 : 0);
    raw.dive += Math.min(carryCost, 5) * 0.06;
    raw.tempo = Math.max(
      10,
      Math.min(110, 112 - carryCost * 15 - avgCost * 3.2 + threeStars * 4.8)
    ) + 0.8;

    const traitLevels = new Map(
      (lineup.traits || []).map((trait) => [
        normalizeTraitName(trait.name),
        Number(trait.level) || 0,
      ])
    );
    const traitLevel = (name) => traitLevels.get(normalizeTraitName(name)) || 0;
    if (traitLevel("护卫")) {
      raw.front += 0.5;
      raw.sustain += 0.2;
    }
    if (traitLevel("主宰")) {
      raw.front += 0.35;
      raw.sustain += 0.25;
    }
    if (traitLevel("真实伤害")) raw.antiFront += 0.65;
    if (traitLevel("古典乐")) raw.sustain += 0.2;

    return {
      lineup,
      raw,
      norm: {},
      top4: Number(lineup.top4) || 0,
      avg: Number(lineup.avg) || 5,
      win: Number(lineup.win) || 0,
    };
  }

  function buildLineupMatchupProfiles() {
    const profiles = lineupCatalog.map(buildLineupMatchupProfile);
    if (!profiles.length) return profiles;

    MATCHUP_FEATURE_KEYS.forEach((key) => {
      const values = profiles.map((profile) => profile.raw[key]);
      const min = Math.min(...values);
      const max = Math.max(...values);
      const span = max - min || 1;
      profiles.forEach((profile) => {
        profile.norm[key] = ((profile.raw[key] - min) / span) * 100;
      });
    });

    const top4Values = profiles.map((profile) => profile.top4);
    const avgValues = profiles.map((profile) => profile.avg);
    const winValues = profiles.map((profile) => profile.win);
    const minTop4 = Math.min(...top4Values);
    const maxTop4 = Math.max(...top4Values);
    const minAvg = Math.min(...avgValues);
    const maxAvg = Math.max(...avgValues);
    const minWin = Math.min(...winValues);
    const maxWin = Math.max(...winValues);
    const top4Span = maxTop4 - minTop4 || 1;
    const avgSpan = maxAvg - minAvg || 1;
    const winSpan = maxWin - minWin || 1;
    profiles.forEach((profile) => {
      profile.norm.strength = Math.max(
        0,
        Math.min(
          100,
          (0.52 * ((profile.top4 - minTop4) / top4Span) +
            0.28 * ((maxAvg - profile.avg) / avgSpan) +
            0.2 * ((profile.win - minWin) / winSpan)) *
            100
        )
      );
    });
    return profiles;
  }

  function lineupMatchupEdge(left, right) {
    const leftKeys = new Set(left.lineup.roster.map((hero) => String(hero.key || "")));
    let shared = 0;
    right.lineup.roster.forEach((hero) => {
      if (leftKeys.has(String(hero.key || ""))) shared += 1;
    });
    const sameCarry =
      String(left.lineup.carry?.key || "") === String(right.lineup.carry?.key || "");
    const smallerRoster = Math.max(
      1,
      Math.min(left.lineup.roster.length, right.lineup.roster.length)
    );
    const mirror = sameCarry || shared >= 4 || shared / smallerRoster >= 0.62;
    const a = left.norm;
    const b = right.norm;
    const pair = (aValue, bValue, aWeight, bWeight) =>
      aValue * aWeight - bValue * bWeight;
    const components = {
      strength: 0.38 * (a.strength - b.strength),
      front: pair(
        a.front,
        b.front,
        0.22 * (0.48 + (0.52 * Math.max(b.dive, b.burst)) / 100),
        0.22 * (0.48 + (0.52 * Math.max(a.dive, a.burst)) / 100)
      ),
      dive: pair(
        a.dive,
        b.dive,
        0.17 * (0.45 + (0.55 * (100 - b.front)) / 100),
        0.17 * (0.45 + (0.55 * (100 - a.front)) / 100)
      ),
      aoe: 0.11 * (a.aoe - b.aoe),
      burst: pair(
        a.burst,
        b.burst,
        0.19 * (0.5 + (0.5 * b.front) / 100),
        0.19 * (0.5 + (0.5 * a.front) / 100)
      ),
      sustain: pair(
        a.sustain,
        b.sustain,
        0.15 * (0.55 + (0.45 * b.burst) / 100),
        0.15 * (0.55 + (0.45 * a.burst) / 100)
      ),
      control: pair(
        a.control,
        b.control,
        0.14 * (0.55 + (0.45 * b.dive) / 100),
        0.14 * (0.55 + (0.45 * a.dive) / 100)
      ),
      antiFront: pair(
        a.antiFront,
        b.antiFront,
        0.17 * (0.45 + (0.55 * b.front) / 100),
        0.17 * (0.45 + (0.55 * a.front) / 100)
      ),
      antiHeal: pair(
        a.antiHeal,
        b.antiHeal,
        0.15 * (0.45 + (0.55 * b.sustain) / 100),
        0.15 * (0.45 + (0.55 * a.sustain) / 100)
      ),
      tempo: 0.07 * (a.tempo - b.tempo),
    };
    let edge = Object.values(components).reduce((sum, value) => sum + value, 0);
    if (mirror) edge *= 0.32;
    return { edge, components, shared, sameCarry, mirror };
  }

  function lineupMatchupReasons(components, side) {
    const direction = side === "advantage" ? 1 : -1;
    const prefix = side === "advantage" ? "我方" : "对手";
    const reasons = Object.entries(components)
      .map(([key, value]) => ({ key, value: value * direction }))
      .sort((a, b) => b.value - a.value)
      .filter((item) => item.value > 0.6)
      .slice(0, 2)
      .map((item) => `${prefix}${MATCHUP_REASON_LABELS[item.key]}`);
    if (reasons.length) return reasons;
    return [side === "advantage" ? "综合模型略占优势" : "综合模型略处下风"];
  }

  function matchupHeroAvatar(hero, className = "") {
    const cost = Math.max(0, Number(hero?.cost) || 0);
    const name = hero?.name || "弈子";
    const content = hero?.img
      ? `<img src="${escapeHtml(hero.img)}" alt="${escapeHtml(name)}" loading="lazy">`
      : `<span class="matchup-avatar-fallback" aria-hidden="true">${escapeHtml(name.slice(0, 1))}</span>`;
    const canOpen = Boolean(hero && heroById.has(String(hero.id || "")));
    if (!canOpen) {
      return `<span class="${className} cost-${cost}" aria-hidden="true">${content}</span>`;
    }
    return `<a class="${className} cost-${cost}" ${heroDetailAttrs(hero, `查看${name}详情页`)}>${content}</a>`;
  }

  function formatMatchupIndex(value) {
    const rounded = Math.round(Number(value) || 0);
    return `${rounded > 0 ? "+" : ""}${rounded}`;
  }

  function lineupMatchupCard(row, side) {
    const lineup = row.profile.lineup;
    const carry = lineup.carry || lineup.roster[0] || { name: "主 C", cost: 0, img: "" };
    const reasons = lineupMatchupReasons(row.components, side);
    const indexText = formatMatchupIndex(row.edge);
    const meter = Math.min(100, Math.max(8, Math.round(Math.abs(row.edge))));
    return `
      <article class="matchup-card is-${side}" aria-label="${escapeHtml(lineup.title)}，推演指数 ${escapeHtml(indexText)}">
        ${matchupHeroAvatar(carry, "matchup-card-avatar")}
        <span class="matchup-card-body">
          <span class="matchup-card-head">
            <span class="matchup-card-name">${escapeHtml(lineup.title)}</span>
            <span class="matchup-card-tier tier-${escapeHtml(lineup.tier)}">${escapeHtml(lineup.tier)}</span>
            <span class="matchup-card-index"><small>指数</small><b>${escapeHtml(indexText)}</b></span>
          </span>
          <span class="matchup-card-reasons">
            ${reasons.map((reason) => `<span>${escapeHtml(reason)}</span>`).join("")}
          </span>
          <span class="matchup-card-meter" aria-hidden="true"><i style="width:${meter}%"></i></span>
        </span>
      </article>`;
  }

  function lineupMatchupColumn(side, rows) {
    const isGood = side === "advantage";
    const emptyText = isGood
      ? "当前推演中暂未发现明显优势对位。"
      : "暂未发现明显劣势对位，重点防同行抢牌与站位针对。";
    return `
      <section class="matchup-column is-${side}">
        <header class="matchup-column-head">
          <span class="matchup-column-sign" aria-hidden="true">${isGood ? "↗" : "↘"}</span>
          <div>
            <h4>${isGood ? "优势对位" : "劣势对位"}</h4>
            <p>${isGood ? "更容易打出上限" : "需要提前避坑或调整"}</p>
          </div>
          <b>${rows.length}</b>
        </header>
        <div class="matchup-column-list">
          ${
            rows.length
              ? rows.map((row) => lineupMatchupCard(row, side)).join("")
              : `<div class="matchup-empty"><span aria-hidden="true">${isGood ? "◎" : "✓"}</span><p>${emptyText}</p></div>`
          }
        </div>
      </section>`;
  }

  function lineupMatchupDetail(lineup) {
    const current = lineupMatchupProfileById.get(String(lineup.clusterId));
    if (!current) return "";
    const version =
      current.lineup.gameVersion ||
      window.JCC_LINEUP_DATA?.gameVersion ||
      MAOMI?.meta?.gameVersion ||
      data.meta?.maomiVersion ||
      "19.2";
    const rows = lineupMatchupProfiles
      .filter((profile) => profile !== current)
      .map((profile) => ({ profile, ...lineupMatchupEdge(current, profile) }));
    const comparableRows = rows.filter((row) => !row.mirror);
    const advantages = comparableRows
      .filter((row) => row.edge >= 3)
      .sort((a, b) => b.edge - a.edge)
      .slice(0, 2);
    const disadvantages = comparableRows
      .filter((row) => row.edge <= -3)
      .sort((a, b) => a.edge - b.edge)
      .slice(0, 2);
    const mirrors = rows
      .filter((row) => row.mirror)
      .sort((a, b) => b.shared - a.shared || Math.abs(b.edge) - Math.abs(a.edge))
      .slice(0, 2);

    let verdict = "对位面相对均衡";
    if (advantages.length >= disadvantages.length + 2) verdict = "对位面明显偏优";
    else if (advantages.length > disadvantages.length) verdict = "对位面略占优势";
    else if (disadvantages.length >= advantages.length + 2) verdict = "对位面压力较大";
    else if (disadvantages.length > advantages.length) verdict = "需要留意劣势对位";
    const mirrorNote = mirrors.length
      ? `<div class="lineup-detail-matchup-mirror"><span>同行提醒</span>${mirrors
          .map((row) => {
            const detail = row.sameCarry
              ? `同主 C${row.shared ? ` · ${row.shared} 人重合` : ""}`
              : `${row.shared} 人重合`;
            return `${escapeHtml(row.profile.lineup.title)}（${escapeHtml(detail)}）`;
          })
          .join("、")}</div>`
      : "";
    const titleId = `lineup-matchup-title-${escapeHtml(lineup.clusterId)}`;
    return `
      <section class="lineup-detail-matchup" aria-labelledby="${titleId}">
        <header class="lineup-detail-matchup-head">
          <div class="lineup-detail-matchup-copy">
            <span class="lineup-detail-matchup-kicker"><i></i> 对位推演</span>
            <h4 id="${titleId}">阵容对局优劣势</h4>
            <p>基于版本 ${escapeHtml(version)} 的阵容强度、羁绊、弈子技能与装备构成做模型推演；非直接同局对位统计。</p>
          </div>
          <div class="lineup-detail-matchup-verdict">
            <span class="is-good"><b>${advantages.length}</b> 优势</span>
            <span class="is-bad"><b>${disadvantages.length}</b> 劣势</span>
            <strong>${escapeHtml(verdict)}</strong>
          </div>
        </header>
        ${mirrorNote}
        <div class="matchup-columns">
          ${lineupMatchupColumn("advantage", advantages)}
          ${lineupMatchupColumn("disadvantage", disadvantages)}
        </div>
        <p class="lineup-detail-matchup-foot">推演指数 -100 ~ +100，同行/同主 C 阵容已降权。</p>
      </section>`;
  }

  function lineupInsight(lineup) {
    if (!lineup) return null;
    if (lineup.insight) return lineup.insight;
    return (MAOMI && MAOMI.insights && lineup.insightKey && MAOMI.insights[lineup.insightKey]) || null;
  }

  function lineupRosterUnitByName(lineup, name) {
    const normalized = normalize(name);
    return (lineup?.roster || []).find((hero) => normalize(hero.name) === normalized) || null;
  }

  function maomiLineupItemMeta(id, name) {
    const catalogItem =
      maomiCatalogItemsById.get(String(id || "")) ||
      maomiCatalogItemsByName.get(normalize(maomiItemName(name))) ||
      null;
    const localItem = (data.items || []).find((item) =>
      [item.name, item.baseName].filter(Boolean).some((value) => normalize(value) === normalize(maomiItemName(name || catalogItem?.name || "")))
    );
    const finalName = catalogItem?.name || name || localItem?.name || "装备";
    return {
      id: String(id || catalogItem?.id || ""),
      name: finalName,
      icon: localItem?.icon || catalogItem?.icon || "",
      effect: catalogItem?.desc || localItem?.effect || "装备效果以游戏内说明为准。",
      category: catalogItem?.category || "combined",
      type: maomiItemType(catalogItem?.category),
    };
  }

  function lineupEquipRows(lineup, unitName) {
    const insight = lineupInsight(lineup);
    const insightRows = insight?.equip?.[unitName];
    if (Array.isArray(insightRows) && insightRows.length) {
      return insightRows.map((item) => ({
        ...maomiLineupItemMeta(item.id, item.name),
        play: finiteNumber(item.play, 0) * 100,
        avg: finiteNumber(item.avg, 0),
        delta: finiteNumber(item.delta, 0),
      }));
    }
    const unit = lineupRosterUnitByName(lineup, unitName);
    const build = (lineup.builds || []).find(
      (entry) => String(entry.unitKey || "") === String(unit?.key || "") || normalize(entry.unitName) === normalize(unitName)
    );
    return (build?.items || []).map((item) => ({
      ...maomiLineupItemMeta(item.id, item.name),
      play: finiteNumber(item.playRate, finiteNumber(item.play_rate) * 100),
      avg: finiteNumber(item.avgPlacement, finiteNumber(item.avg_rank)),
      delta: finiteNumber(item.placementDelta, finiteNumber(item.delta)),
    }));
  }

  function lineupEquipUnitCandidates(lineup) {
    const order = new Map((lineup?.roster || []).map((hero, index) => [String(hero.key), index]));
    return (lineup?.roster || [])
      .filter((hero) => lineupEquipRows(lineup, hero.name).length)
      .slice()
      .sort((a, b) => {
        const aCarry = Number(Boolean(a.isCarry)) * 100 + Number(Boolean(a.isCore)) * 20 + Number(a.cost);
        const bCarry = Number(Boolean(b.isCarry)) * 100 + Number(Boolean(b.isCore)) * 20 + Number(b.cost);
        return bCarry - aCarry || (order.get(String(a.key)) || 0) - (order.get(String(b.key)) || 0);
      });
  }

  function lineupAugmentsFor(lineup, round = "all") {
    const insight = lineupInsight(lineup);
    const insightRows = insight?.augments?.[round];
    if (Array.isArray(insightRows) && insightRows.length) {
      return insightRows.map((augment) => {
        const meta = maomiCatalogAugmentsByName.get(normalize(augment.name)) || null;
        return {
          name: augment.name,
          icon: meta?.icon || augment.icon || "",
          rarity: String(augment.tier || meta?.rarity || "gold"),
          desc: meta?.desc || augment.desc || "",
          avg: finiteNumber(augment.avg, 0),
          rate: finiteNumber(augment.rate, 0),
          delta: finiteNumber(augment.delta, 0),
        };
      });
    }
    return (lineup.topAugments || [])
      .map((entry) => {
        const meta = maomiCatalogAugmentsByName.get(normalize(entry.name)) || null;
        const stat = maomiStatsAugmentsByName.get(normalize(entry.name))?.[round] || maomiStatsAugmentsByName.get(normalize(entry.name))?.all || null;
        return {
          name: entry.name,
          icon: meta?.icon || entry.icon || "",
          rarity: String(meta?.rarity || entry.rarity || "gold"),
          desc: meta?.desc || entry.desc || "",
          avg: finiteNumber(stat?.avg_placement, 0),
          rate: finiteNumber(stat?.play_rate, 0) * 100,
          delta: 0,
        };
      })
      .filter((augment) => round === "all" || maomiStatsAugmentsByName.get(normalize(augment.name))?.[round]);
  }

  function lineupAugmentRarityClass(value) {
    const raw = String(value || "").toLowerCase();
    if (raw === "prismatic" || raw === "棱彩") return "is-prismatic";
    if (raw === "silver" || raw === "白银") return "is-silver";
    return "is-gold";
  }

  function lineupAugmentRarityLabel(value) {
    const raw = String(value || "").toLowerCase();
    if (raw === "prismatic" || raw === "棱彩") return "棱彩";
    if (raw === "silver" || raw === "白银") return "白银";
    return "黄金";
  }

  function lineupCoreOverview(lineup) {
    const insight = lineupInsight(lineup);
    const units = lineupEquipUnitCandidates(lineup)
      .sort((a, b) => {
        const aCarry = Number(Boolean(a.isCarry)) * 100 + Number(Boolean(a.isCore)) * 20 + Number(a.cost);
        const bCarry = Number(Boolean(b.isCarry)) * 100 + Number(Boolean(b.isCore)) * 20 + Number(b.cost);
        return bCarry - aCarry;
      })
      .slice(0, 4);
    if (!units.length) return "";
    const cards = units.map((hero) => {
      const rows = lineupEquipRows(lineup, hero.name).slice(0, 3);
      const cost = Number(hero.cost) || 0;
      const avatar = hero.img
        ? `<img src="${escapeHtml(hero.img)}" alt="${escapeHtml(hero.name)}" loading="lazy">`
        : `<span>${escapeHtml(hero.name.slice(0, 1))}</span>`;
      return `
        <article class="lineup-core-unit cost-${cost}${hero.isCarry ? " is-carry" : ""}">
          <header>
            <span class="lineup-core-avatar">${avatar}</span>
            <div>
              <strong>${escapeHtml(hero.name)}</strong>
              <small>${cost ? `${cost}费` : "特殊"}${hero.star === 3 ? " · 三星" : ""}${hero.isCarry ? " · 主 C" : ""}</small>
            </div>
          </header>
          <div class="lineup-core-equips">
            ${rows
              .map(
                (item) => `
                  <span class="lineup-core-equip" title="${escapeHtml(`${item.name} · 出场率 ${formatPercent(item.play)} · 平均名次 ${formatPlace(item.avg)}`)}">
                    ${item.icon ? `<img src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" loading="lazy">` : `<i>${escapeHtml(item.name.slice(0, 1))}</i>`}
                    <b>${escapeHtml(formatPercent(item.play))}</b>
                  </span>`
              )
              .join("")}
          </div>
        </article>`;
    });
    return `
      <section class="lineup-detail-block lineup-core-block">
        <header class="lineup-block-head">
          <div><span>核心出装</span><h4>主力弈子装备</h4></div>
          <small>${insight ? "来自 MaomiTFT 阵容洞察" : "来自阵容推荐构筑"}</small>
        </header>
        <div class="lineup-core-grid">${cards.join("")}</div>
      </section>`;
  }

  function lineupAugmentOverview(lineup) {
    const augments = lineupAugmentsFor(lineup, "all").slice(0, 6);
    if (!augments.length) return "";
    return `
      <section class="lineup-detail-block lineup-augment-overview">
        <header class="lineup-block-head">
          <div><span>强化概览</span><h4>高出场强化符文</h4></div>
          <small>点击下方「强化符文」查看分回合数据</small>
        </header>
        <div class="lineup-augment-grid">
          ${augments
            .map(
              (augment) => `
                <span class="lineup-augment-chip ${lineupAugmentRarityClass(augment.rarity)}" title="${escapeHtml(`${augment.name} · ${augment.desc}`)}">
                  <i>${augment.icon ? `<img src="${escapeHtml(augment.icon)}" alt="" loading="lazy">` : ""}</i>
                  <span><b>${escapeHtml(augment.name)}</b><small>均名 ${formatPlace(augment.avg)} · 出场 ${formatPercent(augment.rate)}</small></span>
                </span>`
            )
            .join("")}
        </div>
      </section>`;
  }

  function lineupInsightEmpty(text) {
    return `<div class="lineup-insight-empty"><span>◎</span><strong>${escapeHtml(text || "当前阵容暂无 MaomiTFT 洞察样本")}</strong><p>可先查看上方核心出装与强化概览；样本积累后会补充更细的装备、站位与过渡数据。</p></div>`;
  }

  function lineupEquipTabContent(lineup) {
    const candidates = lineupEquipUnitCandidates(lineup);
    if (!candidates.length) return lineupInsightEmpty();
    const active =
      candidates.find((hero) => String(hero.key) === String(state.lineupEquipUnit)) || candidates[0];
    state.lineupEquipUnit = String(active.key);
    const rows = lineupEquipRows(lineup, active.name);
    return `
      <div class="lineup-equip-layout">
        <aside class="lineup-unit-picker" aria-label="选择弈子查看装备数据">
          <span class="lineup-picker-label">选择弈子</span>
          <div class="lineup-unit-picker-grid">
            ${candidates
              .map((hero) => {
                const selected = String(hero.key) === String(active.key);
                const avatar = hero.img ? `<img src="${escapeHtml(hero.img)}" alt="" loading="lazy">` : `<i>${escapeHtml(hero.name.slice(0, 1))}</i>`;
                return `
                  <button class="lineup-unit-pick${selected ? " is-active" : ""}" type="button"
                    data-lineup-equip-unit="${escapeHtml(hero.key)}" aria-pressed="${selected}">
                    <span class="cost-${Number(hero.cost) || 0}">${avatar}</span>
                    <b>${escapeHtml(hero.name)}</b>
                  </button>`;
              })
              .join("")}
          </div>
        </aside>
        <div class="lineup-equip-table-wrap">
          <header class="lineup-insight-pane-head">
            <div>
              <h4>${escapeHtml(active.name)} · 装备数据</h4>
              <p>${active.isCarry ? "主 C 装备优先级" : "该弈子常用装备与平均名次"}</p>
            </div>
            <span>${rows.length} 件</span>
          </header>
          <table class="lineup-equip-table">
            <thead><tr><th>装备</th><th>平均名次</th><th>出场率</th><th>差值</th></tr></thead>
            <tbody>
              ${rows
                .map(
                  (item) => `
                    <tr>
                      <td><span class="lineup-equip-name">${item.icon ? `<img src="${escapeHtml(item.icon)}" alt="" loading="lazy">` : ""}${escapeHtml(item.name)}</span></td>
                      <td>${escapeHtml(formatPlace(item.avg))}</td>
                      <td><b>${escapeHtml(formatPercent(item.play))}</b></td>
                      <td class="${item.delta < 0 ? "is-good" : item.delta > 0 ? "is-bad" : ""}">${escapeHtml(formatDelta(item.delta))}</td>
                    </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function lineupPositionHeatFor(insight, unitName) {
    const board = (insight?.board || []).find((entry) => normalize(entry.unit) === normalize(unitName));
    if (!board) return null;
    const heat = {};
    Object.entries(board.heat || {}).forEach(([key, value]) => {
      const match = key.match(/^(\d+),(\d+)$/);
      if (!match) return;
      heat[`${Number(match[2]) + 1},${Number(match[1]) + 1}`] = finiteNumber(value);
    });
    const top = Object.entries(heat)
      .map(([key, rate]) => {
        const position = parseBoardPosition(key);
        return position ? { ...position, rate } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.rate - a.rate);
    return { board, heat, top };
  }

  function lineupPositionTabContent(lineup) {
    const insight = lineupInsight(lineup);
    const roster = lineup.roster || [];
    if (!roster.length) return lineupInsightEmpty();
    const active =
      roster.find((hero) => String(hero.key) === String(state.lineupPositionUnit)) ||
      roster.find((hero) => hero.isCarry) ||
      roster[0];
    state.lineupPositionUnit = String(active.key);
    const positionData = lineupPositionHeatFor(insight, active.name);
    const fallbackPosition = parseBoardPosition(active.position);
    const best = positionData?.top?.[0] || (fallbackPosition ? { ...fallbackPosition, rate: 1 } : null);
    const rows = [];
    for (let row = 1; row <= POSITION_ROW_COUNT; row += 1) {
      const cells = [];
      for (let col = 1; col <= POSITION_COL_COUNT; col += 1) {
        const key = `${row},${col}`;
        const rate = positionData?.heat?.[key] || (fallbackPosition?.key === key ? 1 : 0);
        const isPeak = best?.key === key;
        const pct = Math.round(rate * 100);
        const alpha = Math.min(0.88, 0.16 + Math.pow(rate, 0.56) * 0.76);
        cells.push(`
          <div class="lineup-maomi-hex-cell${isPeak ? " is-peak" : ""}${rate > 0 ? " has-heat" : ""}"
            style="${rate > 0 ? `--heat-alpha:${alpha.toFixed(2)}` : ""}" title="${row}排${col}列 · ${pct}%">
            ${
              isPeak
                ? `<span class="lineup-heat-anchor">${active.img ? `<img src="${escapeHtml(active.img)}" alt="${escapeHtml(active.name)}" loading="lazy">` : ""}<b>${pct}%</b></span>`
                : rate >= 0.01
                  ? `<span>${pct}%</span>`
                  : ""
            }
          </div>`);
      }
      rows.push(`<div class="lineup-maomi-hex-row${row % 2 === 0 ? " is-right" : ""}">${cells.join("")}</div>`);
    }
    return `
      <div class="lineup-position-layout">
        <aside class="lineup-unit-picker" aria-label="选择弈子查看站位热力图">
          <span class="lineup-picker-label">选择弈子</span>
          <div class="lineup-unit-picker-grid">
            ${roster
              .map((hero) => {
                const selected = String(hero.key) === String(active.key);
                const avatar = hero.img ? `<img src="${escapeHtml(hero.img)}" alt="" loading="lazy">` : `<i>${escapeHtml(hero.name.slice(0, 1))}</i>`;
                return `
                  <button class="lineup-unit-pick${selected ? " is-active" : ""}" type="button"
                    data-lineup-position-unit="${escapeHtml(hero.key)}" aria-pressed="${selected}">
                    <span class="cost-${Number(hero.cost) || 0}">${avatar}</span>
                    <b>${escapeHtml(hero.name)}</b>
                  </button>`;
              })
              .join("")}
          </div>
          <div class="lineup-position-peak">
            <span>最佳位置</span>
            <strong>${best ? `${best.row}排${best.col}列 · ${Math.round(best.rate * 100)}%` : "暂无"}</strong>
          </div>
          <div class="lineup-position-tops">
            ${(positionData?.top || [])
              .slice(0, 3)
              .map((item, index) => `<span class="${index === 0 ? "is-best" : ""}">${item.row}排${item.col}列 <b>${Math.round(item.rate * 100)}%</b></span>`)
              .join("")}
          </div>
        </aside>
        <div class="lineup-position-stage">
          <header class="lineup-insight-pane-head">
            <div>
              <h4>${escapeHtml(active.name)} · 站位热力图</h4>
              <p>${positionData ? "4×7 棋盘热点，颜色越亮代表该位置出现率越高" : "暂无 MaomiTFT 热力图，展示阵容参考站位"}</p>
            </div>
            <span>${positionData ? "真实样本" : "参考站位"}</span>
          </header>
          <div class="lineup-maomi-pos-board-wrap">
            <span class="position-axis">前排</span>
            <div class="lineup-maomi-pos-board" role="grid" aria-label="${escapeHtml(active.name)} 4×7 站位热力图">${rows.join("")}</div>
            <span class="position-axis">后排</span>
          </div>
          <div class="lineup-heat-scale"><span>1%</span><i></i><span>80%+</span></div>
        </div>
      </div>`;
  }

  function lineupTransitionTabContent(lineup) {
    const insight = lineupInsight(lineup);
    const transitions = insight?.transitions || {};
    const rounds = [
      { key: "2-5", label: "前期打工" },
      { key: "3-2", label: "中期过渡" },
      { key: "4-2", label: "启动换阵" },
    ].filter((entry) => transitions[entry.key]);
    if (rounds.length) {
      return `
        <div class="lineup-transition-grid">
          ${rounds
            .map(({ key, label }) => {
              const transition = transitions[key];
              return `
                <article class="lineup-transition-card">
                  <header>
                    <div><b>${escapeHtml(key)}</b><span>${escapeHtml(label)}</span></div>
                    <small>${formatInteger(transition.n)} 样本</small>
                  </header>
                  <div class="lineup-transition-meta">
                    <span><small>人口</small><b>${escapeHtml(formatNumber(transition.pop, 1))}</b></span>
                    <span><small>金币</small><b>${escapeHtml(formatInteger(transition.gold))}</b></span>
                    <span><small>血量</small><b>${escapeHtml(formatInteger(transition.hp))}</b></span>
                    <span><small>胜率</small><b>${escapeHtml(formatPercent(transition.wr))}</b></span>
                  </div>
                  <div class="lineup-transition-units">
                    ${(transition.units || [])
                      .slice(0, 6)
                      .map((unit) => {
                        const local = lineupRosterUnitByName(lineup, unit.unit);
                        const img = local?.img || unit.icon;
                        return `<span title="${escapeHtml(`${unit.unit} ${unit.rate}%`)}">${img ? `<img src="${escapeHtml(img)}" alt="" loading="lazy">` : ""}<b>${escapeHtml(String(unit.rate || 0))}%</b></span>`;
                      })
                      .join("")}
                  </div>
                  <div class="lineup-transition-holders">
                    ${(transition.holders || [])
                      .slice(0, 2)
                      .map(
                        (holder) => `
                          <div>
                            <span>${holder.icon ? `<img src="${escapeHtml(holder.icon)}" alt="" loading="lazy">` : ""}<b>${escapeHtml(holder.unit)}</b></span>
                            <i>${(holder.items || []).slice(0, 3).map((item) => item.icon ? `<img src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" title="${escapeHtml(item.name)}" loading="lazy">` : "").join("")}</i>
                          </div>`
                      )
                      .join("")}
                  </div>
                </article>`;
            })
            .join("")}
        </div>`;
    }
    const earlyBoards = Array.isArray(lineup.detailEarlyBoards) ? lineup.detailEarlyBoards : [];
    if (earlyBoards.length) {
      return `
        <div class="lineup-early-boards">
          ${earlyBoards
            .map(
              (board) => `
                <div class="lineup-early-board">
                  <b>${escapeHtml(String(board.level))} 级过渡</b>
                  <div>${(board.units || [])
                    .map((unit) => {
                      const local = lineupRosterUnitByName(lineup, unit.name || unit.api_name);
                      const img = local?.img || unit.avatar;
                      return `<span title="${escapeHtml(unit.name || unit.api_name)}">${img ? `<img src="${escapeHtml(img)}" alt="" loading="lazy">` : ""}</span>`;
                    })
                    .join("")}</div>
                </div>`
            )
            .join("")}
        </div>`;
    }
    return lineupInsightEmpty("当前阵容暂无过渡数据");
  }

  function lineupDamageTabContent(lineup) {
    const board = lineupInsight(lineup)?.board || [];
    if (!board.length) return lineupInsightEmpty("当前阵容暂无伤害 / 承伤样本");
    const maxDmg = Math.max(1, ...board.map((entry) => finiteNumber(entry.dmg)));
    const maxTank = Math.max(1, ...board.map((entry) => finiteNumber(entry.tank)));
    const sortedByDmg = board.slice().sort((a, b) => finiteNumber(b.dmg) - finiteNumber(a.dmg));
    const sortedByTank = board.slice().sort((a, b) => finiteNumber(b.tank) - finiteNumber(a.tank));
    const list = (rows, field, max) => rows
      .slice(0, 8)
      .map((entry) => {
        const local = lineupRosterUnitByName(lineup, entry.unit);
        const img = local?.img || entry.icon;
        const value = finiteNumber(entry[field]);
        return `
          <div class="lineup-damage-row">
            <span class="lineup-damage-unit">${img ? `<img src="${escapeHtml(img)}" alt="" loading="lazy">` : ""}<b>${escapeHtml(entry.unit)}</b></span>
            <i><em style="width:${Math.max(4, Math.min(100, (value / max) * 100)).toFixed(1)}%"></em></i>
            <strong>${escapeHtml(formatInteger(Math.round(value)))}</strong>
          </div>`;
      })
      .join("");
    return `
      <div class="lineup-damage-grid">
        <section class="lineup-damage-card">
          <header><h4>伤害排行</h4><small>单局平均伤害</small></header>
          ${list(sortedByDmg, "dmg", maxDmg)}
        </section>
        <section class="lineup-damage-card">
          <header><h4>承伤排行</h4><small>单局平均承伤</small></header>
          ${list(sortedByTank, "tank", maxTank)}
        </section>
        <section class="lineup-damage-split">
          <header><h4>伤害构成</h4><small>物理 / 魔法 / 真实</small></header>
          ${board
            .slice()
            .sort((a, b) => finiteNumber(b.dmg) - finiteNumber(a.dmg))
            .slice(0, 6)
            .map((entry) => {
              const split = Array.isArray(entry.split) ? entry.split.map((value) => finiteNumber(value) * 100) : [0, 0, 0];
              return `
                <div class="lineup-split-row">
                  <span>${escapeHtml(entry.unit)}</span>
                  <i class="is-phys" style="width:${Math.max(0, Math.min(100, split[0])).toFixed(1)}%"></i>
                  <i class="is-magic" style="width:${Math.max(0, Math.min(100, split[1])).toFixed(1)}%"></i>
                  <i class="is-true" style="width:${Math.max(0, Math.min(100, split[2])).toFixed(1)}%"></i>
                  <small>${Math.round(split[0])}% / ${Math.round(split[1])}% / ${Math.round(split[2])}%</small>
                </div>`;
            })
            .join("")}
        </section>
      </div>`;
  }

  function lineupAugmentTabContent(lineup) {
    const rounds = ["all", "2-1", "3-2", "4-2"];
    const activeRound = rounds.includes(state.lineupAugmentRound) ? state.lineupAugmentRound : "all";
    state.lineupAugmentRound = activeRound;
    const rows = lineupAugmentsFor(lineup, activeRound);
    if (!rows.length) return lineupInsightEmpty("当前回合并无强化符文样本");
    return `
      <div class="lineup-augment-tab">
        <header class="lineup-augment-toolbar">
          <div class="lineup-round-tabs" role="tablist" aria-label="强化符文回合">
            ${rounds
              .map(
                (round) => `
                  <button class="${activeRound === round ? "is-active" : ""}" type="button" role="tab"
                    aria-selected="${activeRound === round}" data-lineup-aug-round="${round}">${round === "all" ? "全部" : round}</button>`
              )
              .join("")}
          </div>
          <small>出场率为阵容内选择占比；差值越小越优</small>
        </header>
        <div class="lineup-augment-table-wrap">
          <table class="lineup-augment-table">
            <thead><tr><th>强化符文</th><th>品质</th><th>平均名次</th><th>出场率</th><th>差值</th></tr></thead>
            <tbody>
              ${rows
                .map(
                  (augment) => `
                    <tr title="${escapeHtml(augment.desc)}">
                      <td><span class="lineup-augment-name ${lineupAugmentRarityClass(augment.rarity)}">${augment.icon ? `<img src="${escapeHtml(augment.icon)}" alt="" loading="lazy">` : ""}<b>${escapeHtml(augment.name)}</b></span></td>
                      <td><span class="lineup-augment-rarity ${lineupAugmentRarityClass(augment.rarity)}">${escapeHtml(lineupAugmentRarityLabel(augment.rarity))}</span></td>
                      <td>${escapeHtml(formatPlace(augment.avg))}</td>
                      <td><b>${escapeHtml(formatPercent(augment.rate))}</b></td>
                      <td class="${augment.delta < 0 ? "is-good" : augment.delta > 0 ? "is-bad" : ""}">${escapeHtml(formatDelta(augment.delta))}</td>
                    </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>`;
  }

  function lineupDetailTabs(lineup) {
    const tabs = [
      { key: "equip", label: "装备数据" },
      { key: "pos", label: "站位" },
      { key: "trans", label: "过渡" },
      { key: "dmg", label: "伤害 / 承伤" },
      { key: "aug", label: "强化符文" },
    ];
    const active = tabs.some((tab) => tab.key === state.lineupDetailTab) ? state.lineupDetailTab : "equip";
    state.lineupDetailTab = active;
    let content = "";
    if (active === "equip") content = lineupEquipTabContent(lineup);
    else if (active === "pos") content = lineupPositionTabContent(lineup);
    else if (active === "trans") content = lineupTransitionTabContent(lineup);
    else if (active === "dmg") content = lineupDamageTabContent(lineup);
    else content = lineupAugmentTabContent(lineup);
    return `
      <section class="lineup-insight-tabs">
        <div class="lineup-insight-tabbar" role="tablist" aria-label="${escapeHtml(lineup.title)}数据页签">
          ${tabs
            .map(
              (tab) => `
                <button class="${active === tab.key ? "is-active" : ""}" type="button" role="tab"
                  aria-selected="${active === tab.key}" data-lineup-tab="${tab.key}">${escapeHtml(tab.label)}</button>`
            )
            .join("")}
        </div>
        <div class="lineup-insight-pane" role="tabpanel">${content}</div>
      </section>`;
  }

  function lineupTileTrait(lineup) {
    const title = normalize(lineup.title || "");
    let titleTrait = null;
    let bestScore = 0;
    if (title) {
      (lineup.traits || []).forEach((trait) => {
        const name = normalize(trait.name || "");
        if (!name) return;
        let score = 0;
        if (title.includes(name)) {
          score = name.length + 10;
        } else {
          const limit = Math.min(title.length, name.length);
          let common = 0;
          while (common < limit && title[common] === name[common]) common += 1;
          if (common >= 2) score = common;
        }
        if (score > bestScore) {
          bestScore = score;
          titleTrait = trait;
        }
      });
    }
    if (titleTrait) return titleTrait;
    const mainName = normalizeTraitName(lineup.mainTrait || "");
    return (
      lineup.traits.find((trait) => normalizeTraitName(trait.name) === mainName) ||
      lineup.traits[0] || { name: lineup.mainTrait || "混合阵容", count: 0, breakpoint: 0, style: 1 }
    );
  }

  function lineupTile(lineup) {
    const isFavorite = favoriteCompIds.has(String(lineup.clusterId));
    const isExpanded = state.expandedLineupId === String(lineup.clusterId);
    const carry = lineup.carry || lineup.roster[0];
    const tileTrait = lineupTileTrait(lineup);
    const code = lineupCodeFor(lineup);
    const cost = Number(carry?.cost) || 0;
    const avatar = carry?.img
      ? `<img src="${escapeHtml(carry.img)}" alt="${escapeHtml(carry.name || "主 C")}" loading="lazy">`
      : `<span class="lineup-tile-fallback" aria-hidden="true">${escapeHtml((carry?.name || "?").slice(0, 1))}</span>`;
    const traitRatio = tileTrait.breakpoint ? `${tileTrait.count}/${tileTrait.breakpoint}` : tileTrait.count || "";
    const traitLabel = [tileTrait.name, traitRatio].filter(Boolean).join(" ");
    return `
      <article class="lineup-tile tier-${lineup.tier} cost-${cost}${isExpanded ? " is-expanded" : ""}${isFavorite ? " is-favorite" : ""}"
        data-lineup-id="${escapeHtml(lineup.clusterId)}" data-lineup-name="${escapeHtml(lineup.title)}"
        tabindex="0" role="button" aria-expanded="${isExpanded}"
        aria-label="${escapeHtml(`${lineup.title}，主 C ${carry?.name || "未知"}，${lineup.tier} 级，点击查看完整阵容`)}">
        <span class="lineup-tile-trait" title="${escapeHtml(traitLabel)}">${lineupTraitIcon(tileTrait)}</span>
        <span class="lineup-tile-hex">${avatar}</span>
        ${
          code
            ? `<button class="lineup-tile-code" type="button" data-copy-code="${escapeHtml(lineup.clusterId)}"
                data-copy-label="码" data-copied-label="✓" aria-label="复制${escapeHtml(lineup.title)}阵容码" title="复制 MaomiTFT 金铲铲阵容码">码</button>`
            : ""
        }
        ${isFavorite ? `<span class="lineup-tile-favorite" aria-hidden="true">★</span>` : ""}
      </article>`;
  }

  function lineupDetailPanel(lineup) {
    const isFavorite = favoriteCompIds.has(String(lineup.clusterId));
    const code = lineupCodeFor(lineup);
    const traits = lineup.traits.map(lineupTraitBadge).join("");
    const stats = [
      ["平均名次", formatPlace(lineup.avg)],
      ["前四率", formatPercent(lineup.top4)],
      ["登顶率", formatPercent(lineup.win)],
      ["出场率", formatLineupRate(lineup.pickRate)],
      ["样本", formatInteger(lineup.count)],
    ];
    return `
      <div class="lineup-tier-detail-wrap" data-lineup-detail="${escapeHtml(lineup.clusterId)}">
        <section class="lineup-tier-detail tier-${lineup.tier}" aria-label="${escapeHtml(lineup.title)}详情">
          <div class="lineup-detail-head">
            <div class="lineup-detail-title">
              <span class="lineup-detail-tier-badge">${lineup.tier}</span>
              <div>
                <h3>${escapeHtml(lineup.title)}</h3>
                <p>${escapeHtml(lineup.mainTrait || "混合阵容")} · 主 C ${escapeHtml(lineup.carry.name)} · ${lineup.roster.length} 人</p>
              </div>
            </div>
            <div class="lineup-detail-actions">
              <div class="lineup-detail-stats">
                ${stats.map(([label, value]) => `<span><small>${escapeHtml(label)}</small><b>${escapeHtml(String(value))}</b></span>`).join("")}
              </div>
              <button class="lineup-favorite${isFavorite ? " is-active" : ""}" type="button" data-favorite-comp="${escapeHtml(lineup.clusterId)}"
                aria-pressed="${isFavorite}" aria-label="${isFavorite ? "取消收藏" : "收藏"}${escapeHtml(lineup.title)}阵容" title="${isFavorite ? "取消收藏" : "收藏阵容"}">
                <span aria-hidden="true">${isFavorite ? "★" : "☆"}</span>
              </button>
              ${
                code
                  ? `<button class="lineup-copy-code" type="button" data-copy-code="${escapeHtml(lineup.clusterId)}"
                      data-copy-label="复制阵容码" data-copied-label="已复制 ✓" title="复制 MaomiTFT 金铲铲游戏内阵容码">复制阵容码</button>`
                  : `<button class="lineup-copy-code" type="button" disabled
                      aria-label="MaomiTFT 暂未收录${escapeHtml(lineup.title)}阵容码"
                      title="MaomiTFT 暂未收录这套阵容的阵容码">暂无阵容码</button>`
              }
              <button class="lineup-detail-close" type="button" data-lineup-close="${escapeHtml(lineup.clusterId)}" aria-label="收起${escapeHtml(lineup.title)}详情" title="收起">×</button>
            </div>
          </div>
          <div class="lineup-detail-traits">${traits}</div>
          <div class="lineup-detail-roster">${lineup.roster.map((hero) => lineupDetailUnit(lineup, hero)).join("")}</div>
          <span class="lineup-code-status" role="status"></span>
          <div class="lineup-detail-body">
            ${lineupCoreOverview(lineup)}
            ${lineupAugmentOverview(lineup)}
            ${lineupDetailTabs(lineup)}
          </div>
        </section>
      </div>`;
  }

  function lineupTierRow(tier, lineups) {
    const expanded = lineups.find((lineup) => state.expandedLineupId === String(lineup.clusterId));
    return `
      <section class="lineup-tier-row tier-${tier}" data-lineup-tier-row="${tier}">
        <div class="lineup-tier-main">
          <div class="lineup-tier-band" title="${escapeHtml(`${tier} 级 · ${LINEUP_TIER_LABELS[tier]} · ${lineups.length} 套`)}">
            <strong>${tier}</strong>
          </div>
          <div class="lineup-tier-tiles">${lineups.map(lineupTile).join("")}</div>
        </div>
        ${expanded ? lineupDetailPanel(expanded) : ""}
      </section>`;
  }

  function noteCategoryCount(key) {
    if (key === "all") return NOTE_ITEMS.length;
    return NOTE_ITEMS.filter((note) => String(note.category || "") === key).length;
  }

  function renderNoteCategories() {
    if (!els.notesCategoryTabs) return;
    const categories = [{ key: "all", label: "全部" }, ...NOTE_CATEGORIES];
    els.notesCategoryTabs.innerHTML = categories
      .map((category) => {
        const key = String(category.key);
        const active = state.noteCategory === key;
        return `<button class="notes-tab${active ? " active" : ""}" type="button" data-note-category="${escapeHtml(key)}" aria-pressed="${active}">${escapeHtml(category.label)}<small>${noteCategoryCount(key)}</small></button>`;
      })
      .join("");
  }

  function syncNoteCategoryTabs() {
    if (!els.notesCategoryTabs) return;
    els.notesCategoryTabs.querySelectorAll("[data-note-category]").forEach((button) => {
      const active = button.dataset.noteCategory === state.noteCategory;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function filteredNotes() {
    const query = normalize(state.noteQuery);
    return NOTE_ITEMS.filter((note) => {
      if (state.noteCategory !== "all" && String(note.category || "") !== state.noteCategory) return false;
      if (!query) return true;
      const searchText = normalize(
        [
          note.title,
          note.summary,
          note._categoryLabel,
          note.source,
          ...(Array.isArray(note.points) ? note.points : []),
          ...(Array.isArray(note.tags) ? note.tags : []),
          ...(Array.isArray(note.related)
            ? note.related.flatMap((item) => [item?.label, item?.query]).filter(Boolean)
            : []),
        ]
          .filter(Boolean)
          .join(" ")
      );
      return searchText.includes(query);
    });
  }

  function noteCardHTML(note) {
    const category = String(note.category || "pace");
    const points = (Array.isArray(note.points) ? note.points : []).filter(Boolean);
    const tags = (Array.isArray(note.tags) ? note.tags : []).filter(Boolean);
    const related = (Array.isArray(note.related) ? note.related : []).filter((item) => item && item.query);
    const titleId = `note-title-${escapeHtml(note.id || note._order)}`;
    const relatedMarkup = related.length
      ? `<div class="note-card-links">${related
          .map((item) => {
            const label = item.label || item.query;
            return `<button class="note-lineup-link" type="button" data-note-lineup-search="${escapeHtml(item.query)}" aria-label="在阵容榜中查看${escapeHtml(label)}">${escapeHtml(label)} <span>→</span></button>`;
          })
          .join("")}</div>`
      : "";
    return `
      <article class="note-card${note.featured ? " is-featured" : ""}" data-note-category="${escapeHtml(category)}" aria-labelledby="${titleId}">
        <div class="note-card-head">
          <span class="note-card-number">${String(note._order).padStart(2, "0")}</span>
          <span class="note-card-category">${escapeHtml(note._categoryLabel)}</span>
          ${note.source ? `<span class="note-card-source">${escapeHtml(note.source)}</span>` : ""}
        </div>
        <h3 id="${titleId}">${escapeHtml(note.title)}</h3>
        ${note.summary ? `<p class="note-card-summary">${escapeHtml(note.summary)}</p>` : ""}
        ${
          points.length
            ? `<ul class="note-card-points">${points.map((point) => `<li>${escapeHtml(point)}</li>`).join("")}</ul>`
            : ""
        }
        <footer class="note-card-foot">
          <div class="note-card-tags">${tags.map((tag) => `<span>#${escapeHtml(tag)}</span>`).join("")}</div>
          ${relatedMarkup}
        </footer>
      </article>`;
  }

  function renderNotes() {
    if (!els.notesGrid) return;
    syncNoteCategoryTabs();
    const notes = filteredNotes();
    if (els.notesNavCount) els.notesNavCount.textContent = NOTE_ITEMS.length;
    if (els.notesResultCount) els.notesResultCount.textContent = notes.length;
    els.notesGrid.innerHTML = notes.map(noteCardHTML).join("");
    els.notesGrid.hidden = notes.length === 0;
    els.notesGrid.classList.toggle("is-single", notes.length === 1);
    if (els.notesEmptyState) els.notesEmptyState.hidden = notes.length !== 0;
  }

  function resetNoteFilters() {
    state.noteCategory = "all";
    state.noteQuery = "";
    if (els.notesSearchInput) els.notesSearchInput.value = "";
    renderNotes();
  }

  function openLineupFromNote(query) {
    const keyword = String(query || "").trim();
    if (!keyword) return;
    state.lineupTier = "all";
    state.lineupFavoritesOnly = false;
    state.lineupQuery = keyword;
    state.expandedLineupId = "";
    if (els.lineupSearchInput) els.lineupSearchInput.value = keyword;
    renderLineups();
    navLockedTarget = "";
    setActiveNav("lineups");
    document.getElementById("lineups")?.scrollIntoView({ behavior: "smooth", block: "start" });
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
      const codeCount = lineupCatalog.filter((lineup) => Boolean(lineupCodeFor(lineup))).length;
      const value = els.lineupCodeCount.querySelector("b");
      if (value) value.textContent = codeCount;
      const label = els.lineupCodeCount.querySelector(".lineup-code-count-label");
      if (label) label.textContent = "套可复制";
      els.lineupCodeCount.title = `${codeCount} 套阵容已收录 MaomiTFT 金铲铲游戏内阵容码`;
    }
  }

  function renderLineups() {
    if (!els.lineupGrid) return;
    const lineups = filteredLineups();
    renderLineupFilters();
    if (els.lineupResultCount) els.lineupResultCount.textContent = lineups.length;
    const groups = LINEUP_TIER_ORDER.map((tier) => ({
      tier,
      lineups: lineups.filter((lineup) => lineup.tier === tier),
    })).filter((group) => group.lineups.length);
    els.lineupGrid.innerHTML = groups.map((group) => lineupTierRow(group.tier, group.lineups)).join("");
    els.lineupGrid.hidden = lineups.length === 0;

    if (els.lineupEmptyState) {
      els.lineupEmptyState.hidden = lineups.length !== 0;
      if (!lineups.length) {
        const favoritesOnly = state.lineupFavoritesOnly;
        els.lineupEmptyState.innerHTML = `
          <span>${favoritesOnly ? "☆" : "⌕"}</span>
          <h3>${favoritesOnly ? "还没有收藏阵容" : "这个评级暂无阵容"}</h3>
          <p>${favoritesOnly ? "点击阵容右侧的星标，就能在这里快速找到。" : "切换其他评级或清空筛选条件试试。"}</p>
          <button type="button" id="lineupEmptyReset">查看全部阵容</button>`;
        document.querySelector("#lineupEmptyReset")?.addEventListener("click", () => {
          state.lineupTier = "all";
          state.lineupQuery = "";
          state.lineupFavoritesOnly = false;
          if (els.lineupSearchInput) els.lineupSearchInput.value = "";
          renderLineups();
        });
      }
    }
  }

  function legacyCopyText(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "0";
    textarea.style.width = "1px";
    textarea.style.height = "1px";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    let copied = false;
    try {
      copied = Boolean(document.execCommand && document.execCommand("copy"));
    } catch (error) {
      copied = false;
    }
    document.body.removeChild(textarea);
    return copied;
  }

  function copyTextToClipboard(text) {
    const legacyFallback = () => {
      if (legacyCopyText(text)) return Promise.resolve();
      return Promise.reject(new Error("copy failed"));
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).catch(legacyFallback);
    }
    return legacyFallback();
  }

  function closeCopyFallbackModal() {
    const modal = document.querySelector("#lineupCodeFallback");
    if (!modal) return;
    modal.hidden = true;
    document.body.classList.remove("copy-fallback-open");
  }

  function ensureCopyFallbackModal() {
    let modal = document.querySelector("#lineupCodeFallback");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "lineupCodeFallback";
    modal.className = "copy-fallback";
    modal.hidden = true;
    modal.innerHTML = `
      <div class="copy-fallback-backdrop" data-copy-fallback-close></div>
      <section class="copy-fallback-dialog" role="dialog" aria-modal="true" aria-labelledby="copyFallbackTitle">
        <button class="copy-fallback-close" type="button" data-copy-fallback-close aria-label="关闭">×</button>
        <span class="copy-fallback-kicker">JCC LINEUP CODE</span>
        <h2 id="copyFallbackTitle">长按选择阵容码</h2>
        <p>当前环境无法自动复制，请长按下方文本全选后复制。</p>
        <textarea id="copyFallbackText" readonly spellcheck="false"></textarea>
        <button class="copy-fallback-select" id="copyFallbackSelect" type="button">全选阵容码</button>
      </section>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (event) => {
      if (event.target.closest("[data-copy-fallback-close]")) {
        closeCopyFallbackModal();
        return;
      }
      if (!event.target.closest("#copyFallbackSelect")) return;
      const input = modal.querySelector("#copyFallbackText");
      if (!input) return;
      input.focus();
      input.select();
      input.setSelectionRange(0, input.value.length);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !modal.hidden) closeCopyFallbackModal();
    });
    return modal;
  }

  function showLineupCodeFallback(code) {
    const modal = ensureCopyFallbackModal();
    const input = modal.querySelector("#copyFallbackText");
    if (!input) return;
    input.value = code;
    modal.hidden = false;
    document.body.classList.add("copy-fallback-open");
    const selectCode = () => {
      input.focus();
      input.select();
      input.setSelectionRange(0, input.value.length);
    };
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(selectCode);
    } else {
      window.setTimeout(selectCode, 0);
    }
  }

  function copyLineupCode(clusterId, button) {
    const lineup = lineupCatalog.find((item) => String(item.clusterId) === String(clusterId));
    const code = lineupCodeFor(lineup);
    if (!code || !button) return;
    const card = button.closest("[data-lineup-id], [data-lineup-detail]");
    const status = card?.querySelector(".lineup-code-status");
    const defaultLabel = button.dataset.copyLabel || "复制阵容码";
    const copiedLabel = button.dataset.copiedLabel || "已复制 ✓";

    copyTextToClipboard(code)
      .then(() => {
        button.textContent = copiedLabel;
        button.classList.add("is-copied");
        if (status) status.textContent = "阵容码已复制，可在金铲铲游戏内「新建阵容 → 导入代码」粘贴使用。";
        window.setTimeout(() => {
          if (!document.contains(button)) return;
          button.textContent = defaultLabel;
          button.classList.remove("is-copied");
          if (status) status.textContent = "";
        }, 1800);
      })
      .catch(() => {
        if (status) status.textContent = "自动复制失败，已打开可长按复制的阵容码。";
        showLineupCodeFallback(code);
      });
  }

  function scheduleActiveNavUpdate() {
    if (navScrollFrame || navLockedTarget) return;
    const raf = window.requestAnimationFrame || ((callback) => window.setTimeout(callback, 16));
    navScrollFrame = raf(updateActiveNav);
  }

  function navNow() {
    return window.performance && typeof window.performance.now === "function"
      ? window.performance.now()
      : Date.now();
  }

  function requestNavFrame(callback) {
    if (typeof window.requestAnimationFrame === "function") {
      return window.requestAnimationFrame(callback);
    }
    return window.setTimeout(() => callback(navNow()), 16);
  }

  function cancelNavFrame(frame) {
    if (!frame) return;
    if (typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(frame);
    } else {
      window.clearTimeout(frame);
    }
  }

  function cancelNavScroll() {
    if (navSmoothFrame) {
      cancelNavFrame(navSmoothFrame);
      navSmoothFrame = 0;
    }
    document.documentElement.classList.remove("is-nav-scrolling");
  }

  function measureNavThreshold() {
    const topbar = document.querySelector(".topbar");
    navTopbarThreshold = (topbar ? topbar.offsetHeight : 67) + 42;
  }

  function scrollToNavTarget(targetId) {
    const target = navTargets.get(targetId);
    if (!target || target.hidden) return;
    cancelNavScroll();

    if (window.history && typeof window.history.pushState === "function" && window.location.hash !== `#${targetId}`) {
      try {
        window.history.pushState(null, "", `#${targetId}`);
      } catch (error) {
        // Keep the current URL when history updates are unavailable.
      }
    }

    const root = document.scrollingElement || document.documentElement;
    const scrollMargin = Number.parseFloat(window.getComputedStyle(target).scrollMarginTop) || 84;
    const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight);
    const from = window.scrollY || window.pageYOffset || 0;
    const to = Math.max(0, Math.min(maxScroll, target.getBoundingClientRect().top + from - scrollMargin));
    const distance = Math.abs(to - from);
    const reduceMotion =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduceMotion || distance < 2) {
      window.scrollTo({ top: to, left: 0, behavior: "auto" });
      return;
    }

    navSmoothFrom = from;
    navSmoothTo = to;
    navSmoothStart = navNow();
    navSmoothDuration = Math.min(620, Math.max(340, 280 + Math.sqrt(distance) * 4.2));
    document.documentElement.classList.add("is-nav-scrolling");

    const step = (frameTime) => {
      const now = typeof frameTime === "number" ? frameTime : navNow();
      const progress = Math.min(1, Math.max(0, (now - navSmoothStart) / navSmoothDuration));
      const eased = progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      window.scrollTo(0, navSmoothFrom + (navSmoothTo - navSmoothFrom) * eased);
      if (progress >= 1) {
        navSmoothFrame = 0;
        document.documentElement.classList.remove("is-nav-scrolling");
        window.scrollTo(0, navSmoothTo);
        return;
      }
      navSmoothFrame = requestNavFrame(step);
    };

    navSmoothFrame = requestNavFrame(step);
  }

  function releaseNavLock() {
    cancelNavScroll();
    if (!navLockedTarget) return;
    navLockedTarget = "";
    scheduleActiveNavUpdate();
  }

  function initNavHighlight() {
    if (!navLinks.length) return;
    navLinks.forEach((link) => {
      link.addEventListener("click", (event) => {
        const targetId = link.dataset.navTarget;
        const target = navTargets.get(targetId);
        if (!target || target.hidden) return;
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const mobileOpen = document.body.classList.contains("mobile-nav-open");
        selectNavTarget(targetId);
        if (mobileOpen) setMobileNavOpen(false, false);
        scrollToNavTarget(targetId);
        window.requestAnimationFrame(() => focusNavSearchInput(targetId));
        if (mobileOpen) window.setTimeout(() => focusNavSearchInput(targetId), 260);
      });
    });

    measureNavThreshold();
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
    window.addEventListener("resize", () => {
      measureNavThreshold();
      scheduleActiveNavUpdate();
    });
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
        hex.maomi?.name,
        hex.enName,
        hex.rarity,
        hex.desc,
        (hex.categories || []).join(" "),
        (hex.rounds || []).join(" "),
        (hex.maomi?.rounds || []).join(" "),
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
    const spotlightPool = data.heroes.filter(
      (item) => item && item.name && item.img && Array.isArray(item.items) && item.items.length
    );
    const hero =
      spotlightPool[Math.floor(Math.random() * spotlightPool.length)] ||
      data.topHeroes[0] ||
      data.heroes[0];
    const color = COST_COLORS[hero.cost] || COST_COLORS[4];
    if (els.spotlightLink) {
      els.spotlightLink.href = lineupHeroHref(hero);
      els.spotlightLink.dataset.heroDrawer = "1";
      els.spotlightLink.dataset.heroId = String(hero.id || "");
      els.spotlightLink.dataset.heroKey = String(hero.key || "");
      els.spotlightLink.title = `查看${hero.name}详情页`;
      els.spotlightLink.setAttribute("aria-label", `查看${hero.name}详情页`);
    }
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
        <i class="cost-dot cost-5-7"></i>5费 <small>${highCostCount}</small>
      </button>`);
    els.costFilters.innerHTML = buttons.join("");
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
    const heroTraitCounts = new Map();
    data.heroes.forEach((hero) => {
      (hero.traits || []).forEach((trait) => {
        const name = normalizeTraitName(trait);
        if (!name) return;
        heroTraitCounts.set(name, (heroTraitCounts.get(name) || 0) + 1);
      });
    });
    heroTraitCounts.forEach((heroCount, name) => {
      if (catalog.has(name)) return;
      const breakpoints = heroCount <= 1 ? [1] : [2, 4, 6];
      catalog.set(name, {
        name,
        breakpoints,
        numList: breakpoints.join("|"),
        style: heroCount <= 1 ? 4 : 1,
      });
    });
    return catalog;
  }

  function isEmblemEquipment(item) {
    if (!item) return false;
    if (item.type === "emblem") return true;
    return /纹章|转职/.test([item.name, item.localName].filter(Boolean).join(" "));
  }

  function buildEmblemCatalog() {
    if (!MAOMI) return [];
    const statsByName = new Map(
      ((MAOMI.stats && MAOMI.stats.items) || []).map((item) => [normalize(item.name), item])
    );
    const catalog = new Map();
    ((MAOMI.catalog && MAOMI.catalog.items) || []).forEach((item) => {
      if (!item || item.category !== "emblem" || /纹章之书/.test(String(item.name || ""))) return;
      const key = String(item.id || "");
      if (!key) return;
      const stat = statsByName.get(normalize(item.name)) || null;
      catalog.set(key, {
        ...item,
        key,
        type: "emblem",
        typeLabel: "纹章",
        effect: item.desc || "",
        localName: item.name,
        top4: finiteNumber(stat?.top4_rate, 0) * 100,
        count: finiteNumber(stat?.samples, 0),
        source: "MaomiTFT",
      });
    });
    return Array.from(catalog.values()).sort(
      (a, b) => (b.top4 || 0) - (a.top4 || 0) || (b.count || 0) - (a.count || 0)
    );
  }

  function emblemTraitName(emblem) {
    return normalizeTraitName(emblem?.localName || emblem?.name || "");
  }

  function selectedEmblems() {
    return state.emblemSlots.map((key) => emblemByKey.get(key)).filter(Boolean);
  }

  function emblemSearchText(item) {
    return normalize([item.name, item.localName, item.effect, item.desc].join(" "));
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

  function syntheticClamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function syntheticHeroMeta(hero) {
    const key = String(hero?.id || hero?.key || hero?.name || "");
    if (syntheticHeroMetaCache.has(key)) return syntheticHeroMetaCache.get(key);
    const role = String(hero?.role || "");
    const cost = Number(hero?.cost) || 1;
    const isTank = /坦克/.test(role);
    const isCarryRole = !isTank && /射手|术师|刺客|专家|战士/.test(role);
    const roleTemplate = isTank
      ? 7.5
      : /射手|术师|刺客|专家/.test(role)
        ? 9.5
        : /战士/.test(role)
          ? 8.5
          : 6.5;
    const costTemplate =
      cost === 1 ? 6.5 : cost === 2 ? 8 : cost === 3 ? 9.2 : cost === 4 ? 8.6 : cost === 5 ? 6.8 : 3.5;
    const meta = {
      cost,
      role,
      isTank,
      isCarryRole,
      templateValue: roleTemplate + costTemplate,
    };
    syntheticHeroMetaCache.set(key, meta);
    return meta;
  }

  function syntheticHeroTemplateValue(hero) {
    return syntheticHeroMeta(hero).templateValue;
  }

  function syntheticCarryValue(hero, selectedTraits = []) {
    const meta = syntheticHeroMeta(hero);
    if (meta.isTank) return -100;
    const roleBonus = /射手|术师|刺客|专家/.test(meta.role) ? 9 : /战士/.test(meta.role) ? 6 : 3.5;
    const costBonus = meta.cost >= 5 ? 13 : meta.cost === 4 ? 15 : meta.cost === 3 ? 12 : meta.cost === 2 ? 9 : 6;
    const traits = heroTraitNameSets.get(String(hero?.id || ""));
    let affinity = 0;
    if (traits && selectedTraits.length) {
      selectedTraits.forEach((trait) => {
        if (traits.has(trait)) affinity += 2.5;
      });
    }
    return roleBonus + costBonus + affinity;
  }

  function syntheticPickMainCarry(team, selectedTraits = []) {
    let best = null;
    let bestValue = -Infinity;
    (Array.isArray(team) ? team : []).forEach((hero) => {
      const value = syntheticCarryValue(hero, selectedTraits);
      if (
        !best ||
        value > bestValue ||
        (value === bestValue && syntheticHeroMeta(hero).cost > syntheticHeroMeta(best).cost)
      ) {
        best = hero;
        bestValue = value;
      }
    });
    return best;
  }

  function syntheticSynergyScore(traitScore) {
    return syntheticClamp(18 + (Number(traitScore) || 0) * 0.28, 0, 100);
  }

  function syntheticBalanceScore(summary, isolatedCount) {
    const tankScore =
      summary.tankCount === 0 ? 20 : summary.tankCount === 1 ? 48 : summary.tankCount <= 4 ? 100 : 68;
    const coreCount = summary.coreCount;
    const coreScore =
      coreCount >= 2 ? Math.min(100, 78 + (coreCount - 2) * 8) : coreCount === 1 ? 55 : 25;
    const mixScore = summary.damageProfileCount >= 2 ? 100 : 72;
    const cohesionScore = syntheticClamp(100 - (Number(isolatedCount) || 0) * 14, 35, 100);
    return syntheticClamp(
      tankScore * 0.34 + coreScore * 0.24 + mixScore * 0.16 + cohesionScore * 0.26,
      0,
      100
    );
  }

  function syntheticEaseScore(summary, maxBreakpoint, emblemValueCount) {
    let difficulty = 0;
    difficulty += summary.sevenCostCount * 30 + Math.max(0, summary.sevenCostCount - 1) * 18;
    difficulty +=
      summary.fiveCostSixCount * 16 + Math.max(0, summary.fiveCostSixCount - 1) * 10;
    difficulty += summary.fourCostCount * 4;
    difficulty += Math.max(0, summary.fourCostCount - 2) * 6;
    if (maxBreakpoint >= 7) difficulty += 12;
    else if (maxBreakpoint >= 6) difficulty += 7;
    else if (maxBreakpoint >= 5) difficulty += 4;
    difficulty += Math.max(0, 3 - Number(emblemValueCount || 0)) * 5;
    if (summary.carryCost >= 5) difficulty += 8;
    else if (summary.carryCost === 4) difficulty += 4;
    if (summary.lowCostCount >= 5) difficulty -= 10;
    else if (summary.lowCostCount >= 3) difficulty -= 5;
    return syntheticClamp(88 - difficulty, 15, 88);
  }

  function syntheticDifficultyLabel(easeScore) {
    const score = Number(easeScore) || 0;
    if (score >= 78) return "低";
    if (score >= 46) return "中";
    return "高";
  }

  function syntheticCeilingScore(summary, maxBreakpoint) {
    let ceiling = 48;
    const topCost = summary.topCost;
    ceiling += topCost >= 5 ? 18 : topCost === 4 ? 20 : topCost === 3 ? 12 : 5;
    ceiling += Math.min(2, summary.fiveCostSixCount) * 7;
    ceiling += Math.min(3, summary.midCostCount) * 3;
    ceiling += Math.min(2, summary.fourCostCount) * 4;
    if (maxBreakpoint >= 5) ceiling += 5;
    if (maxBreakpoint >= 6) ceiling += 5;
    if (summary.lowCostCount >= 6) ceiling -= 12;
    else if (summary.lowCostCount >= 4) ceiling -= 5;
    if (summary.fiveCostSixCount >= 3) ceiling -= 10;
    return syntheticClamp(ceiling, 25, 100);
  }

  function syntheticTraitStyleWeight(definition) {
    if (definition?.style === 4) return 0.4;
    if (definition?.style === 3) return 1.18;
    if (definition?.style === 2) return 1.04;
    return 0.96;
  }

  function syntheticTraitTierValue(definition, levelIndex, count) {
    if (!definition || levelIndex < 0) return 0;
    const breakpoints = definition.breakpoints || [];
    const breakpoint = Number(breakpoints[levelIndex]) || 0;
    const maxBreakpoint = Number(breakpoints[breakpoints.length - 1]) || breakpoint;
    const highBreakpointBonus =
      breakpoint >= 7 ? 42 : breakpoint >= 6 ? 18 : breakpoint >= 5 ? 8 : 0;
    const tierBase = 9 + levelIndex * 6 + breakpoint * 0.75 + highBreakpointBonus;
    const countBonus = Math.min(Math.max(0, count), maxBreakpoint) * 0.25;
    return (tierBase + countBonus) * syntheticTraitStyleWeight(definition);
  }

  function createSyntheticEvaluator(selected, emblemFocus = false) {
    const selectedTraits = Array.from(new Set(selected.map(emblemTraitName).filter(Boolean)));
    const fallbackDefinition = { breakpoints: [2, 4, 6], style: 1, numList: "2|4|6" };
    const traitNameSet = new Set(synthTraitCatalog.keys());
    heroTraitNameSets.forEach((traits) => traits.forEach((trait) => traitNameSet.add(trait)));
    selectedTraits.forEach((trait) => traitNameSet.add(trait));
    const traitNames = Array.from(traitNameSet);
    const traitCount = traitNames.length;
    const traitIndexByName = new Map(traitNames.map((name, index) => [name, index]));
    const selectedTraitFlags = new Uint8Array(traitCount);
    const selectedTraitIndexes = selectedTraits.map((name) => traitIndexByName.get(name));
    selectedTraitIndexes.forEach((index) => {
      selectedTraitFlags[index] = 1;
    });
    const jazzTraitIndex = traitIndexByName.get(SYNTH_JAZZ_TRAIT) ?? -1;
    const maxTraitCount = SYNTH_ROSTER_SIZE + 1;
    const traitMetrics = traitNames.map((name) => {
      const definition = synthTraitCatalog.get(name) || fallbackDefinition;
      const breakpoints = definition.breakpoints || [];
      const levelByCount = new Int8Array(maxTraitCount + 1);
      const valueByCount = new Float64Array(maxTraitCount + 1);
      const breakpointByCount = new Int16Array(maxTraitCount + 1);
      levelByCount.fill(-1);
      let levelIndex = -1;
      for (let count = 0; count <= maxTraitCount; count += 1) {
        while (
          levelIndex + 1 < breakpoints.length &&
          count >= Number(breakpoints[levelIndex + 1])
        ) {
          levelIndex += 1;
        }
        levelByCount[count] = levelIndex;
        if (levelIndex >= 0) {
          valueByCount[count] = syntheticTraitTierValue(definition, levelIndex, count);
          breakpointByCount[count] = Number(breakpoints[levelIndex]) || 0;
        } else {
          breakpointByCount[count] = Number(breakpoints[0]) || 0;
        }
      }
      return {
        name,
        definition,
        levelByCount,
        valueByCount,
        breakpointByCount,
        natural: Number(definition.style) !== 4,
      };
    });
    const profileByKey = new Map();
    SYNTH_HERO_POOL.forEach((hero) => {
      const key = String(hero.id);
      const meta = syntheticHeroMeta(hero);
      const role = meta.role;
      const damage = meta.isTank
        ? ""
        : /物理/.test(role)
          ? "physical"
          : /魔法/.test(role)
            ? "magic"
            : "mixed";
      profileByKey.set(key, {
        meta,
        damage,
        traitIndexes: Array.from(heroTraitNameSets.get(key) || [])
          .map((trait) => traitIndexByName.get(trait))
          .filter((index) => index !== undefined),
        carryValue: syntheticCarryValue(hero, selectedTraits),
      });
    });
    const evaluationCache = new Map();

    function getProfile(hero) {
      const key = String(hero.id);
      let profile = profileByKey.get(key);
      if (profile) return profile;
      const meta = syntheticHeroMeta(hero);
      const role = meta.role;
      profile = {
        meta,
        damage: meta.isTank
          ? ""
          : /物理/.test(role)
            ? "physical"
            : /魔法/.test(role)
              ? "magic"
              : "mixed",
        traitIndexes: Array.from(heroTraitNameSets.get(key) || [])
          .map((trait) => traitIndexByName.get(trait))
          .filter((index) => index !== undefined),
        carryValue: syntheticCarryValue(hero, selectedTraits),
      };
      profileByKey.set(key, profile);
      return profile;
    }

    function collectTraitCounts(team) {
      const counts = new Uint8Array(traitCount);
      const touched = [];
      for (let index = 0; index < team.length; index += 1) {
        const profile = getProfile(team[index]);
        for (
          let traitPosition = 0;
          traitPosition < profile.traitIndexes.length;
          traitPosition += 1
        ) {
          const traitIndex = profile.traitIndexes[traitPosition];
          if (counts[traitIndex] === 0) touched.push(traitIndex);
          counts[traitIndex] += 1;
        }
      }
      selectedTraitIndexes.forEach((traitIndex) => {
        if (counts[traitIndex] === 0) touched.push(traitIndex);
      });
      return { counts, touched };
    }

    function buildTraitDetails(team) {
      const { counts, touched } = collectTraitCounts(team);
      const traitStates = [];
      touched.forEach((traitIndex) => {
        const metric = traitMetrics[traitIndex];
        const definition = metric.definition;
        const nativeCount = counts[traitIndex];
        const selected = selectedTraitFlags[traitIndex] === 1;
        const emblemCount = selected ? 1 : 0;
        const effectiveCount = nativeCount + emblemCount;
        const nativeLevelIndex = metric.levelByCount[nativeCount];
        const effectiveLevelIndex = metric.levelByCount[effectiveCount];
        const active = effectiveLevelIndex >= 0;
        const gainedTier = effectiveLevelIndex > nativeLevelIndex;
        const nativeValue = metric.valueByCount[nativeCount];
        const effectiveValue = active ? metric.valueByCount[effectiveCount] : 0;
        const emblemGain = Math.max(0, effectiveValue - nativeValue);
        const breakpoint = metric.breakpointByCount[effectiveCount];
        traitStates.push({
          name: metric.name,
          count: effectiveCount,
          nativeCount,
          emblemCount,
          effectiveCount,
          active,
          levelIndex: effectiveLevelIndex,
          nativeLevelIndex,
          gainedTier,
          breakpoint,
          numList: definition.numList,
          style: definition.style,
          selected,
          tierValue: effectiveValue,
          emblemGain: gainedTier ? emblemGain : 0,
        });
      });
      return { traitStates, activeTraits: traitStates.filter((trait) => trait.active) };
    }

    function evaluateTeam(team) {
      const traitCounts = new Uint8Array(traitCount);
      const touchedTraitIndexes = [];
      const profiles = [];
      const summary = {
        tankCount: 0,
        coreCount: 0,
        sevenCostCount: 0,
        exactSevenCostCount: 0,
        fiveCostSixCount: 0,
        exactFiveCostCount: 0,
        fourCostCount: 0,
        midCostCount: 0,
        lowCostCount: 0,
        topCost: 1,
        damageProfileCount: 0,
        carryCost: 0,
      };
      let provisionalCarry = null;
      let provisionalCarryValue = -Infinity;
      let hasPhysical = false;
      let hasMagic = false;
      let hasMixed = false;

      for (let index = 0; index < team.length; index += 1) {
        const profile = getProfile(team[index]);
        profiles.push(profile);
        for (
          let traitPosition = 0;
          traitPosition < profile.traitIndexes.length;
          traitPosition += 1
        ) {
          const traitIndex = profile.traitIndexes[traitPosition];
          if (traitCounts[traitIndex] === 0) touchedTraitIndexes.push(traitIndex);
          traitCounts[traitIndex] += 1;
        }

        const meta = profile.meta;
        if (meta.cost >= 7) summary.sevenCostCount += 1;
        if (meta.cost === 7) summary.exactSevenCostCount += 1;
        if (meta.cost === 5 || meta.cost === 6) summary.fiveCostSixCount += 1;
        if (meta.cost === 5) summary.exactFiveCostCount += 1;
        if (meta.cost === 4) summary.fourCostCount += 1;
        if (meta.cost === 3) summary.midCostCount += 1;
        if (meta.cost <= 2) summary.lowCostCount += 1;
        if (meta.cost > summary.topCost) summary.topCost = meta.cost;
        if (meta.isTank) summary.tankCount += 1;
        if (meta.isCarryRole) summary.coreCount += 1;
        if (profile.damage === "physical") hasPhysical = true;
        else if (profile.damage === "magic") hasMagic = true;
        else if (profile.damage === "mixed") hasMixed = true;

        if (
          !provisionalCarry ||
          profile.carryValue > provisionalCarryValue ||
          (profile.carryValue === provisionalCarryValue &&
            meta.cost > provisionalCarry.meta.cost)
        ) {
          provisionalCarry = profile;
          provisionalCarryValue = profile.carryValue;
        }
      }
      summary.damageProfileCount =
        Number(hasPhysical) + Number(hasMagic) + Number(hasMixed);
      if (provisionalCarry) summary.carryCost = provisionalCarry.meta.cost;
      selectedTraitIndexes.forEach((traitIndex) => {
        if (traitCounts[traitIndex] === 0) touchedTraitIndexes.push(traitIndex);
      });

      let traitScore = 0;
      let activeTraitCount = 0;
      let emblemValueCount = 0;
      let jazzLevelIndex = -1;
      let maxBreakpoint = 0;
      let selectedActiveCount = 0;
      let selectedNativeCount = 0;
      const naturalActiveFlags = new Uint8Array(traitCount);
      touchedTraitIndexes.forEach((traitIndex) => {
        const metric = traitMetrics[traitIndex];
        const selected = selectedTraitFlags[traitIndex] === 1;
        const nativeCount = traitCounts[traitIndex];
        const emblemCount = selected ? 1 : 0;
        const effectiveCount = nativeCount + emblemCount;
        const nativeLevelIndex = metric.levelByCount[nativeCount];
        const effectiveLevelIndex = metric.levelByCount[effectiveCount];
        const active = effectiveLevelIndex >= 0;
        const gainedTier = effectiveLevelIndex > nativeLevelIndex;
        const nativeValue = metric.valueByCount[nativeCount];
        const effectiveValue = active ? metric.valueByCount[effectiveCount] : 0;
        const emblemGain = Math.max(0, effectiveValue - nativeValue);
        const breakpoint = metric.breakpointByCount[effectiveCount];
        if (active) {
          traitScore += effectiveValue;
          activeTraitCount += 1;
          if (breakpoint > maxBreakpoint) maxBreakpoint = breakpoint;
          if (metric.natural) naturalActiveFlags[traitIndex] = 1;
          if (traitIndex === jazzTraitIndex) jazzLevelIndex = effectiveLevelIndex;
        }
        if (selected) {
          if (nativeCount > 0) selectedNativeCount += 1;
          if (active) selectedActiveCount += 1;
          if (gainedTier) {
            traitScore += SYNTH_EMBLEM_TIER_BONUS + emblemGain;
            emblemValueCount += 1;
          } else {
            traitScore += emblemFocus
              ? -SYNTH_FOCUS_UNUSED_EMBLEM_PENALTY
              : -SYNTH_UNUSED_EMBLEM_PENALTY;
          }
        }
      });

      const jazzBonus =
        jazzLevelIndex >= 0 && activeTraitCount > 1
          ? (activeTraitCount - 1) *
            (SYNTH_JAZZ_ACTIVE_TRAIT_VALUE + jazzLevelIndex * SYNTH_JAZZ_LEVEL_STEP)
          : 0;
      traitScore += jazzBonus;

      let isolatedCount = 0;
      profiles.forEach((profile) => {
        let connected = false;
        for (let index = 0; index < profile.traitIndexes.length; index += 1) {
          if (naturalActiveFlags[profile.traitIndexes[index]]) {
            connected = true;
            break;
          }
        }
        if (!connected) isolatedCount += 1;
      });
      const fiveCostCount = summary.exactFiveCostCount;
      const sevenCostCount = summary.exactSevenCostCount;
      const synergyScore = syntheticSynergyScore(traitScore);
      const balanceScore = syntheticBalanceScore(summary, isolatedCount);
      const easeScore = syntheticEaseScore(summary, maxBreakpoint, emblemValueCount);
      const emblemScore = syntheticClamp(
        (emblemValueCount / 3) * 68 +
          (selectedNativeCount / 3) * 20 +
          (selectedActiveCount / 3) * 12,
        0,
        100
      );
      const ceilingScore = syntheticCeilingScore(summary, maxBreakpoint);
      const totalScore =
        synergyScore * 0.34 +
        balanceScore * 0.18 +
        easeScore * 0.18 +
        emblemScore * 0.14 +
        ceilingScore * 0.16;

      let detailsCache = null;
      const getDetails = () => detailsCache || (detailsCache = buildTraitDetails(team));
      const result = {
        selectedTraits,
        score: totalScore,
        totalScore,
        synergyScore,
        balanceScore,
        easeScore,
        emblemScore,
        ceilingScore,
        difficulty: syntheticDifficultyLabel(easeScore),
        traitScore,
        jazzBonus,
        isolatedCount,
        tankCount: summary.tankCount,
        fiveCostCount,
        sevenCostCount,
        activeTraitCount,
        emblemValueCount,
        emblemNativeCount: selectedNativeCount,
      };
      Object.defineProperties(result, {
        traitStates: {
          enumerable: true,
          get: () => getDetails().traitStates,
        },
        activeTraits: {
          enumerable: true,
          get: () => getDetails().activeTraits,
        },
      });
      return result;
    }

    return function evaluate(team, presetMask) {
      let cacheKey = presetMask;
      if (cacheKey === undefined) {
        let signature = 0n;
        let canMask = true;
        for (let index = 0; index < team.length; index += 1) {
          const bit = SYNTH_HERO_BIT_BY_KEY.get(String(team[index].id));
          if (!bit) {
            canMask = false;
            break;
          }
          signature |= bit;
        }
        cacheKey = canMask
          ? signature
          : team.map((hero) => String(hero.id)).sort().join("|");
      }
      if (evaluationCache.has(cacheKey)) return evaluationCache.get(cacheKey);
      const result = evaluateTeam(team);
      evaluationCache.set(cacheKey, result);
      return result;
    };
  }

  function buildSyntheticTeamForCarry(carry, heroPool, evaluate) {
    const carryFiveCostCount = Number(carry.cost) === 5 ? 1 : 0;
    let states = [
      {
        team: [carry],
        score: 0,
        mask: SYNTH_HERO_BIT_BY_KEY.get(String(carry.id)) || 0n,
        fiveCostCount: carryFiveCostCount,
        sevenCostCount: Number(carry.cost) === 7 ? 1 : 0,
      },
    ];
    for (let depth = 1; depth < SYNTH_ROSTER_SIZE; depth += 1) {
      const next = [];
      states.forEach((state) => {
        heroPool.forEach((hero) => {
          const heroBit = SYNTH_HERO_BIT_BY_KEY.get(String(hero.id));
          if (!heroBit || (state.mask & heroBit) !== 0n) return;
          const cost = Number(hero.cost);
          if (cost === 5 && state.fiveCostCount >= 2) return;
          if (cost === 7 && state.sevenCostCount >= 1) return;
          const nextMask = state.mask | heroBit;
          const team = state.team.concat(hero);
          const evaluation = evaluate(team, nextMask);
          next.push({
            team,
            score: evaluation.score,
            evaluation,
            mask: nextMask,
            fiveCostCount: state.fiveCostCount + (cost === 5 ? 1 : 0),
            sevenCostCount: state.sevenCostCount + (cost === 7 ? 1 : 0),
          });
        });
      });
      next.sort((a, b) => b.score - a.score);
      states = next.slice(0, SYNTH_BEAM_WIDTH);
      if (!states.length) break;
    }
    return states.filter((state) => state.team.length === SYNTH_ROSTER_SIZE);
  }

  function syntheticTierFor(evaluation) {
    const score = Number(evaluation?.totalScore ?? evaluation?.score) || 0;
    return {
      score,
      tier: score >= 86 ? "S" : score >= 80 ? "A" : score >= 73 ? "B" : score >= 65 ? "C" : "D",
    };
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
          const aIsCarry = String(a.id) === String(mainCarry?.id || "") ? 1 : 0;
          const bIsCarry = String(b.id) === String(mainCarry?.id || "") ? 1 : 0;
          if (aIsCarry !== bIsCarry) return aIsCarry - bIsCarry;
          return (
            syntheticHeroTemplateValue(b) - syntheticHeroTemplateValue(a) ||
            String(a.id).localeCompare(String(b.id))
          );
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
    const traits = Array.from(new Set(selected.map(emblemTraitName).filter(Boolean)));
    const firstPlans = traits.map((trait) => {
      const definition = synthTraitCatalog.get(trait) || { breakpoints: [2, 4, 6] };
      const required = Math.max(0, Number(definition.breakpoints[0]) - 1);
      const natives = heroPool
        .filter((hero) => heroTraitNameSets.get(String(hero.id))?.has(trait))
        .sort((a, b) => syntheticHeroTemplateValue(b) - syntheticHeroTemplateValue(a));
      if (required > natives.length) return null;
      return syntheticCombinations(natives, required)
        .sort(
          (a, b) =>
            b.reduce((sum, hero) => sum + syntheticHeroTemplateValue(hero), 0) -
            a.reduce((sum, hero) => sum + syntheticHeroTemplateValue(hero), 0)
        )
        .slice(0, 24);
    });

    const seeds = [];
    if (!firstPlans.some((plan) => !plan)) {
      let combined = [[]];
      firstPlans.forEach((combos) => {
        const next = [];
        combined.forEach((seed) => {
          combos.forEach((combo) => {
            const byId = new Map(seed.concat(combo).map((hero) => [String(hero.id), hero]));
            if (byId.size <= SYNTH_ROSTER_SIZE) next.push(Array.from(byId.values()));
          });
        });
        combined = next;
      });
      seeds.push(...combined);
    }

    const uniqueSeeds = new Map();
    seeds.forEach((seed) => {
      if (!seed.length) return;
      const signature = seed.map((hero) => String(hero.id)).sort().join(",");
      if (!uniqueSeeds.has(signature)) uniqueSeeds.set(signature, seed);
    });
    return Array.from(uniqueSeeds.values())
      .sort((a, b) => evaluate(b).score - evaluate(a).score)
      .slice(0, 48)
      .map((seed) => completeSyntheticSeed(seed, heroPool, evaluate))
      .filter(Boolean);
  }

  function buildSyntheticVerticalTeams(selected, heroPool, evaluate) {
    const traits = Array.from(new Set(selected.map(emblemTraitName).filter(Boolean)));
    const seeds = [];
    traits.forEach((trait) => {
      const definition = synthTraitCatalog.get(trait) || { breakpoints: [2, 4, 6] };
      const natives = heroPool
        .filter((hero) => heroTraitNameSets.get(String(hero.id))?.has(trait))
        .sort((a, b) => syntheticHeroTemplateValue(b) - syntheticHeroTemplateValue(a));
      definition.breakpoints.slice(1).forEach((breakpoint) => {
        const required = Math.max(0, Number(breakpoint) - 1);
        if (!required || required > SYNTH_ROSTER_SIZE || required > natives.length) return;
        syntheticCombinations(natives, required)
          .sort(
            (a, b) =>
              b.reduce((sum, hero) => sum + syntheticHeroTemplateValue(hero), 0) -
              a.reduce((sum, hero) => sum + syntheticHeroTemplateValue(hero), 0)
          )
          .slice(0, 10)
          .forEach((combo) => seeds.push(combo));
      });
    });

    const uniqueSeeds = new Map();
    seeds.forEach((seed) => {
      if (!seed.length) return;
      const signature = seed.map((hero) => String(hero.id)).sort().join(",");
      if (!uniqueSeeds.has(signature)) uniqueSeeds.set(signature, seed);
    });
    return Array.from(uniqueSeeds.values())
      .sort((a, b) => evaluate(b).score - evaluate(a).score)
      .slice(0, 48)
      .map((seed) => completeSyntheticSeed(seed, heroPool, evaluate))
      .filter(Boolean);
  }

  function buildSyntheticEmblemComps(selected) {
    const cacheKey = selected.map((emblem) => emblem.key).sort().join("|");
    if (syntheticCompCache.has(cacheKey)) return syntheticCompCache.get(cacheKey);
    const selectedTraits = Array.from(new Set(selected.map(emblemTraitName).filter(Boolean)));
    const carryEligible = SYNTH_HERO_POOL
      .filter((hero) => syntheticHeroMeta(hero).isCarryRole)
      .sort(
        (a, b) =>
          syntheticCarryValue(b, selectedTraits) - syntheticCarryValue(a, selectedTraits) ||
          syntheticHeroMeta(b).cost - syntheticHeroMeta(a).cost ||
          String(a.id).localeCompare(String(b.id))
      );
    const carrySeeds = [];
    const addCarrySeed = (hero) => {
      if (!hero || carrySeeds.some((item) => String(item.id) === String(hero.id))) return;
      carrySeeds.push(hero);
    };
    [5, 4, 3, 2, 1].forEach((cost) =>
      addCarrySeed(carryEligible.find((hero) => syntheticHeroMeta(hero).cost === cost))
    );
    carryEligible.slice(0, 6).forEach(addCarrySeed);
    carryEligible.forEach((hero) => {
      if (carrySeeds.length < SYNTH_CARRY_LIMIT) addCarrySeed(hero);
    });
    const carries = carrySeeds.slice(0, SYNTH_CARRY_LIMIT);
    const candidates = [];
    const addCandidate = (state, mode) => {
      const tier = syntheticTierFor(state.evaluation);
      const activeTraits = state.evaluation.activeTraits.slice().sort(
        (a, b) =>
          Number(b.selected) - Number(a.selected) ||
          b.levelIndex - a.levelIndex ||
          (b.breakpoint || 0) - (a.breakpoint || 0) ||
          (b.style === 3) - (a.style === 3) ||
          b.count - a.count
      );
      const evaluation = { ...state.evaluation, activeTraits };
      const mainCarry = syntheticPickMainCarry(state.team, evaluation.selectedTraits) || state.team[0];
      const mainTrait =
        activeTraits.find((trait) => trait.selected && trait.gainedTier) ||
        activeTraits.find((trait) => trait.selected) ||
        activeTraits[0] ||
        { name: "混合羁绊" };
      candidates.push({
        ...state,
        evaluation,
        mode,
        tierInfo: tier,
        mainCarry,
        mainTrait,
        difficulty: evaluation.difficulty || syntheticDifficultyLabel(evaluation.easeScore),
        assignments: assignSyntheticEmblems(state.team, selected, mainCarry, evaluation),
      });
    };

    const evaluate = createSyntheticEvaluator(selected, false);
    carries.forEach((carry) => {
      buildSyntheticTeamForCarry(carry, SYNTH_HERO_POOL, evaluate).forEach((state) =>
        addCandidate(state, "max")
      );
    });

    const focusEvaluate = createSyntheticEvaluator(selected, true);
    buildSyntheticEmblemFocusTeams(selected, SYNTH_HERO_POOL, focusEvaluate).forEach((state) => addCandidate(state, "focus"));

    buildSyntheticVerticalTeams(selected, SYNTH_HERO_POOL, evaluate).forEach((state) =>
      addCandidate(state, "vertical")
    );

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
    const stableThreshold = best.evaluation.score - 12;
    const stableCandidates = candidates.filter((candidate) => !used.has(candidate));
    const stablePool = stableCandidates.filter(
      (candidate) =>
        candidate.evaluation.score >= stableThreshold &&
        syntheticRosterOverlap(candidate, best) <= 6
    );
    const easyPool = stablePool.filter((candidate) => candidate.evaluation.fiveCostCount <= 1);
    const differentCarryPool = (easyPool.length ? easyPool : stablePool).filter(
      (candidate) => String(candidate.mainCarry?.id || "") !== String(best.mainCarry?.id || "")
    );
    const stableSelectionPool = differentCarryPool.length
      ? differentCarryPool
      : easyPool.length
        ? easyPool
        : stablePool;
    const stable =
      stableSelectionPool
        .slice()
        .sort(
          (a, b) =>
            b.evaluation.easeScore - a.evaluation.easeScore ||
            b.evaluation.balanceScore - a.evaluation.balanceScore ||
            b.evaluation.score - a.evaluation.score
        )[0] ||
      stableCandidates.find((candidate) => syntheticRosterOverlap(candidate, best) <= 6) ||
      stableCandidates[0];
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

    const highCeilingCandidates = candidates.filter(
      (candidate) =>
        !used.has(candidate) &&
        candidate.evaluation.emblemValueCount === 3 &&
        syntheticRosterOverlap(candidate, best) <= 6 &&
        candidate.evaluation.score >= best.evaluation.score - 6 &&
        candidate.evaluation.ceilingScore >= Math.max(88, best.evaluation.ceilingScore + 6)
    );
    const highCeiling = highCeilingCandidates
      .slice()
      .sort(
        (a, b) =>
          b.evaluation.ceilingScore - a.evaluation.ceilingScore ||
          b.evaluation.score - a.evaluation.score
      )[0];
    if (highCeiling) addPick(highCeiling, "高上限拼阵");
    else addPick(emblemFocused, "自然跨档");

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
    const hasPageDetail = heroById.has(String(hero.id));
    const isCarry = String(hero.id) === String(candidate.mainCarry?.id || "");
    const isEmblemHolder = candidate.assignments.some((assignment) => String(assignment.holder?.id) === String(hero.id));
    const title = [
      hero.name,
      `${hero.cost}费`,
      hero.role,
      isCarry ? "主 C" : "",
      isEmblemHolder ? "纹章携带者" : "",
    ].filter(Boolean).join(" · ");
    const inner = `
      <span class="emblem-roster-avatar">
        ${hero.img ? `<img src="${escapeHtml(hero.img)}" alt="" loading="lazy">` : `<i>${escapeHtml(String(hero.name || "?").slice(0, 1))}</i>`}
      </span>
      <strong>${escapeHtml(hero.name)}</strong>
      ${isCarry ? "<small>主C</small>" : ""}`;
    const className = `emblem-roster-unit${isCarry ? " is-core" : ""}${isEmblemHolder ? " is-emblem-holder" : ""}`;
    if (!hasPageDetail) {
      return `<div class="${className}" title="${escapeHtml(title)}">${inner}</div>`;
    }
    return `<a class="${className}" ${heroDetailAttrs(hero, `${title} · 查看详情页`)}>${inner}</a>`;
  }

  function formatSyntheticScore(value) {
    return Number.isFinite(Number(value)) ? String(Math.round(Number(value))) : "--";
  }

  function emblemCompCard(candidate, index) {
    const { team, evaluation, mainCarry, mainTrait, tierInfo, assignments } = candidate;
    const tier = tierInfo.tier;
    const traits = evaluation.activeTraits.slice(0, 4).map(emblemTraitBadge).join("");

    return `
      <article class="emblem-result-card tier-${escapeHtml(tier)}" data-emblem-synth-id="${escapeHtml(team.map((hero) => hero.id).join("-"))}">
        <header class="emblem-result-head">
          <div class="emblem-result-identity">
            <span class="emblem-result-rank">#${String(index + 1).padStart(2, "0")}</span>
            <span class="emblem-tier tier-${escapeHtml(tier)}">${escapeHtml(tier)}</span>
            <div>
              <span class="emblem-result-kicker">${escapeHtml(candidate.variantLabel)} · 多维拼阵</span>
              <h3>${escapeHtml(`${mainTrait.name} · ${mainCarry.name}主C`)}</h3>
            </div>
          </div>
          <div class="emblem-result-stats">
            <span><b>${formatSyntheticScore(evaluation.totalScore)}</b><small>综合评分</small></span>
            <span><b>${formatSyntheticScore(evaluation.synergyScore)}</b><small>羁绊质量</small></span>
            <span><b>${escapeHtml(candidate.difficulty)}</b><small>成型难度</small></span>
            <span><b>${evaluation.emblemValueCount}/3</b><small>纹章跨档</small></span>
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
          <p>选满 3 个后立即按羁绊质量、阵容均衡与成型难度搜索拼阵。</p>
        </div>`;
      return;
    }

    const candidates = selectSyntheticVariants(buildSyntheticEmblemComps(selected));
    const best = candidates[0];
    const bestHitText = best
      ? `算法最优 · ${escapeHtml(best.mainCarry.name)}主C · 综合 ${formatSyntheticScore(best.evaluation.totalScore)} 分`
      : "暂无可用拼阵";
    els.emblemResults.innerHTML = `
      <section class="emblem-result-summary">
        <div class="emblem-summary-head">
          <div><span>本局三纹章 · 多维拼阵</span><h3>羁绊与成型度综合评估</h3></div>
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
    if (score >= 58) return "S";
    if (score >= 55) return "A";
    if (score >= 52) return "B";
    if (score >= 49) return "C";
    return "D";
  }

  function equipHeroRatingFor(place, count) {
    const average = finiteNumber(place);
    const samples = finiteNumber(count) || 0;
    if (average === null) return "D";
    if (samples < 15) return average <= 4.2 ? "C" : "D";
    if (average <= 3.85) return "S";
    if (average <= 4.08) return "A";
    if (average <= 4.3) return "B";
    if (average <= 4.55) return "C";
    return "D";
  }

  function equipFitDeltaText(value) {
    const number = finiteNumber(value);
    if (number === null) return "--";
    return `${number > 0 ? "+" : ""}${number.toFixed(2)}`;
  }

  function equipFitWeightedAverage(rows, valueKey) {
    let totalWeight = 0;
    let weightedTotal = 0;
    rows.forEach((row) => {
      const value = finiteNumber(row?.[valueKey]);
      const weight = finiteNumber(row?.count) || 0;
      if (value === null || weight <= 0) return;
      totalWeight += weight;
      weightedTotal += value * weight;
    });
    return totalWeight > 0 ? weightedTotal / totalWeight : null;
  }

  function buildEquipFitItems() {
    if (!MAOMI) return [];
    const catalogItems = (MAOMI.catalog && MAOMI.catalog.items) || [];
    const statsItems = (MAOMI.stats && MAOMI.stats.items) || [];
    const statsById = new Map(statsItems.map((item) => [String(item.entity_id || ""), item]));
    const statsByName = new Map(statsItems.map((item) => [normalize(item.name), item]));
    const localItemByName = new Map();
    (data.items || []).forEach((item) => {
      [item.name, item.baseName, item.localName].filter(Boolean).forEach((name) => {
        const key = normalize(name);
        if (key && !localItemByName.has(key)) localItemByName.set(key, item);
      });
    });
    const localHeroByName = new Map();
    (data.heroes || []).forEach((hero) => {
      [hero.name, maomiHeroName(hero.name)].filter(Boolean).forEach((name) => {
        const key = normalize(name);
        if (key && !localHeroByName.has(key)) localHeroByName.set(key, hero);
      });
    });
    const resolveLocalHero = (name) => {
      const raw = String(name || "");
      const simplified = raw.replace(/[（(][^)）]*[）)]/g, "").trim();
      return (
        localHeroByName.get(normalize(raw)) ||
        localHeroByName.get(normalize(maomiHeroName(raw))) ||
        localHeroByName.get(normalize(simplified)) ||
        localHeroByName.get(normalize(maomiHeroName(simplified))) ||
        null
      );
    };
    const unitEquip = MAOMI.unitEquip || {};
    const unitEquipIds = Array.isArray(unitEquip.items) ? unitEquip.items.map(String) : [];
    const unitEquipIndexById = new Map(unitEquipIds.map((id, index) => [String(id), index]));
    const unitEquipRowsByIndex = new Map();
    Object.entries(unitEquip.units || {}).forEach(([unitName, unitData]) => {
      const hero = resolveLocalHero(unitName);
      if (!hero || !Array.isArray(unitData?.s)) return;
      unitData.s.forEach((row) => {
        if (!Array.isArray(row) || row.length < 5) return;
        const index = finiteNumber(row[0]);
        const count = finiteNumber(row[1], 0);
        if (index === null || count <= 0) return;
        const selectRate = finiteNumber(row[3]);
        if (!unitEquipRowsByIndex.has(index)) unitEquipRowsByIndex.set(index, []);
        unitEquipRowsByIndex.get(index).push({
          hero,
          cost: Number(hero.cost) || 0,
          count,
          place: finiteNumber(row[2]),
          selectRate: selectRate === null ? null : selectRate * 100,
          placementDelta: finiteNumber(row[4]),
        });
      });
    });
    const buildHeroEntries = (statItem) => {
      const seen = new Set();
      return (Array.isArray(statItem?.top_units) ? statItem.top_units : [])
        .map((unit) => {
          const hero = resolveLocalHero(unit?.name);
          if (!hero || seen.has(String(hero.id))) return null;
          seen.add(String(hero.id));
          const count = finiteNumber(unit.samples) || 0;
          const top4Rate = finiteNumber(unit.top4_rate);
          const top4 = top4Rate === null ? finiteNumber(hero.stats?.top4) : top4Rate * 100;
          const place = finiteNumber(unit.avg_placement, finiteNumber(hero.stats?.place));
          const score = equipFitScoreFor(top4, count);
          const heroCount = finiteNumber(hero.stats?.count);
          return {
            id: String(hero.id),
            key: String(hero.key),
            hero,
            cost: Number(hero.cost) || 0,
            count,
            rating: equipFitRatingFor(score),
            placementDelta: null,
            selectRate: heroCount && heroCount > 0 ? (count / heroCount) * 100 : null,
            stats: { count, top4, win: finiteNumber(hero.stats?.win), place },
          };
        })
        .filter(Boolean)
        .sort(
          (a, b) =>
            equipFitHeroCompositeScore(b) - equipFitHeroCompositeScore(a) ||
            b.count - a.count ||
            String(a.hero.name).localeCompare(String(b.hero.name), "zh-CN")
        );
    };
    const buildUnitEquipHeroEntries = (rawRows) => {
      const merged = new Map();
      rawRows.forEach((row) => {
        const key = String(row.hero.key || row.hero.id);
        const existing = merged.get(key);
        if (!existing) {
          merged.set(key, { ...row });
          return;
        }
        const previousCount = finiteNumber(existing.count) || 0;
        const nextCount = finiteNumber(row.count) || 0;
        const total = previousCount + nextCount;
        const mergeValue = (left, right) => {
          const leftNumber = finiteNumber(left);
          const rightNumber = finiteNumber(right);
          if (leftNumber === null) return rightNumber;
          if (rightNumber === null) return leftNumber;
          return total > 0
            ? (leftNumber * previousCount + rightNumber * nextCount) / total
            : leftNumber;
        };
        existing.count = total;
        existing.place = mergeValue(existing.place, row.place);
        existing.selectRate = mergeValue(existing.selectRate, row.selectRate);
        existing.placementDelta = mergeValue(existing.placementDelta, row.placementDelta);
      });
      const tierOrder = { S: 5, A: 4, B: 3, C: 2, D: 1 };
      return Array.from(merged.values())
        .map((entry) => ({
          id: String(entry.hero.id),
          key: String(entry.hero.key),
          hero: entry.hero,
          cost: Number(entry.hero.cost) || 0,
          count: entry.count,
          rating: equipHeroRatingFor(entry.place, entry.count),
          placementDelta: entry.placementDelta,
          selectRate: entry.selectRate,
          stats: {
            count: entry.count,
            top4: null,
            win: finiteNumber(entry.hero.stats?.win),
            place: entry.place,
          },
        }))
        .sort(
          (a, b) =>
            (tierOrder[b.rating] || 0) - (tierOrder[a.rating] || 0) ||
            (finiteNumber(a.stats.place) ?? 99) - (finiteNumber(b.stats.place) ?? 99) ||
            (b.count || 0) - (a.count || 0) ||
            String(a.hero.name).localeCompare(String(b.hero.name), "zh-CN")
        );
    };
    const buildLineupComps = (heroes) => {
      const adaptedRank = new Map();
      (heroes || []).slice(0, 6).forEach((entry, index) => {
        const key = String(entry?.key || "");
        if (key && !adaptedRank.has(key)) adaptedRank.set(key, index);
      });
      if (!adaptedRank.size) return [];
      const tierScore = { S: 5, A: 4, B: 3, C: 2, D: 1 };
      const matchScore = { carry: 3, core: 2, roster: 1 };
      const candidates = [];
      lineupCatalog.forEach((lineup) => {
        const carryKey = String(lineup.carry?.key || "");
        let match = null;
        if (adaptedRank.has(carryKey)) {
          match = { key: carryKey, rank: adaptedRank.get(carryKey), type: "carry", priority: 0, label: "主 C" };
        } else {
          (lineup.roster || []).forEach((hero) => {
            const key = String(hero.key || "");
            if (!adaptedRank.has(key)) return;
            const core = Boolean(hero.isCore || hero.isSubCarry);
            const candidate = {
              key,
              rank: adaptedRank.get(key),
              type: core ? "core" : "roster",
              priority: core ? 1 : 2,
              label: core ? "核心适配" : "阵中适配",
            };
            if (!match || candidate.priority < match.priority || (candidate.priority === match.priority && candidate.rank < match.rank)) {
              match = candidate;
            }
          });
        }
        if (!match) return;
        const matchedHero = (lineup.roster || []).find((hero) => String(hero.key) === match.key);
        if (!matchedHero) return;
        const matchedBuild = (lineup.builds || []).find((build) => String(build.unitKey) === match.key);
        const tier = String(lineup.tier || "D").toUpperCase();
        const score =
          (tierScore[tier] || 0) * 10 +
          (matchScore[match.type] || 0) * 3 +
          Math.max(0, 6 - match.rank) * 0.2;
        candidates.push({
          score,
          comp: {
            compId: String(lineup.clusterId),
            name: lineup.title,
            tier,
            count: lineup.count,
            pick: null,
            avg: lineup.avg,
            top4: lineup.top4,
            win: lineup.win,
            delta: null,
            derived: true,
            matchType: match.type,
            matchLabel: match.label,
            lineup,
            carrier: {
              hero: matchedHero,
              matchLabel: match.label,
              items: (matchedBuild?.items || lineup.bestBuild?.items || []).slice(0, 3),
            },
          },
        });
      });
      return candidates
        .sort(
          (a, b) =>
            b.score - a.score ||
            Number(a.comp.lineup.lineupRank || 999) - Number(b.comp.lineup.lineupRank || 999)
        )
        .map((entry) => entry.comp)
        .slice(0, 4);
    };

    const items = [];
    catalogItems.forEach((catalogItem) => {
      if (!catalogItem || !catalogItem.id || !catalogItem.name) return;
      if (catalogItem.category === "component") return;
      const statItem =
        statsById.get(String(catalogItem.id)) || statsByName.get(normalize(catalogItem.name)) || null;
      if (catalogItem.category === "other" && !statItem) return;
      if (catalogItem.category === "other" && !/基克|兰顿|圣杯|传送门/.test(catalogItem.name)) return;
      const localItem =
        localItemByName.get(normalize(catalogItem.name)) ||
        localItemByName.get(normalize(maomiItemName(catalogItem.name))) ||
        null;
      const type = maomiItemType(catalogItem.category);
      const typeLabel =
        type === "artifact"
          ? catalogItem.category === "special"
            ? "特殊"
            : "神器"
          : type === "emblem"
            ? "纹章"
            : type === "radiant"
              ? "光明"
              : catalogItem.type && catalogItem.type !== "-1"
                ? catalogItem.type
                : "成型装备";
      const count = finiteNumber(statItem?.samples, 0);
      const top4 = finiteNumber(statItem?.top4_rate, 0) * 100;
      const win = finiteNumber(statItem?.win_rate, 0) * 100;
      const avg = finiteNumber(statItem?.avg_placement, 0);
      const pick = finiteNumber(statItem?.appearance_rate, 0) * 100;
      const score = equipFitScoreFor(top4, count);
      const unitIndex = unitEquipIndexById.get(String(catalogItem.id));
      const unitRows = unitIndex === undefined ? [] : unitEquipRowsByIndex.get(unitIndex) || [];
      const fallbackHeroes = buildHeroEntries(statItem);
      let heroes = buildUnitEquipHeroEntries(unitRows);
      if (heroes.length) {
        const seen = new Set(heroes.map((entry) => String(entry.key)));
        fallbackHeroes.forEach((entry) => {
          if (!seen.has(String(entry.key))) heroes.push(entry);
        });
      } else {
        heroes = fallbackHeroes;
      }
      const tierOrder = { S: 5, A: 4, B: 3, C: 2, D: 1 };
      heroes.sort(
        (a, b) =>
          (tierOrder[b.rating] || 0) - (tierOrder[a.rating] || 0) ||
          (finiteNumber(a.stats?.place) ?? 99) - (finiteNumber(b.stats?.place) ?? 99) ||
          (b.count || 0) - (a.count || 0)
      );
      const compHeroes = heroes.slice().sort((a, b) => (b.count || 0) - (a.count || 0));
      const name = catalogItem.name;
      items.push({
        key: `MAOMI_${catalogItem.id}`,
        id: String(catalogItem.id),
        equipId: String(catalogItem.id),
        name,
        localName: localItem?.name || name,
        aliases: Array.from(new Set([localItem?.name, localItem?.baseName, name].filter(Boolean))),
        icon: localItem?.icon || catalogItem.icon || "",
        type,
        typeLabel,
        effect: catalogItem.desc || localItem?.effect || "装备效果以游戏内说明为准。",
        tip: "",
        top4,
        win,
        avg,
        count,
        pick,
        placementDelta: equipFitWeightedAverage(heroes, "placementDelta"),
        score,
        rating: equipFitRatingFor(score),
        source: "MaomiTFT",
        sourceUrl: MAOMI.meta?.sourceUrl || "https://maomitft.com/index.html",
        heroes,
        heroCount: heroes.length,
        heroesSource: "MaomiTFT",
        lineupComps: buildLineupComps(compHeroes),
      });
    });

    return items.sort(
      (a, b) =>
        (b.score || 0) - (a.score || 0) ||
        (b.top4 || 0) - (a.top4 || 0) ||
        (b.count || 0) - (a.count || 0)
    );
  }

  function equipFitTypeClass(type) {
    if (type === "artifact") return "is-artifact";
    if (type === "emblem") return "is-emblem";
    if (type === "radiant") return "is-radiant";
    return "is-standard";
  }

  function equipFitTypeBadge(type) {
    if (type === "artifact") return "神";
    if (type === "emblem") return "纹";
    if (type === "radiant") return "光";
    return "基";
  }

  function equipFitRatingBadge(rating) {
    const value = escapeHtml(rating || "C");
    const note = escapeHtml(equipFitSnapshot.meta?.ratingNote || "按前四率并结合样本量收缩评分");
    return `<span class="equip-fit-rating" data-rating="${value}" title="${note}">${value}</span>`;
  }

  function equipFitSourcePill(item) {
    const hasStats = Number(item.count) > 0;
    return `<span class="equip-fit-source-pill ${hasStats ? "is-maomi" : "is-meta"}"
      title="${hasStats ? "MaomiTFT 金铲铲 S19 对局统计" : "该装备暂无 MaomiTFT 对局统计"}">${hasStats ? "MaomiTFT" : "暂无统计"}</span>`;
  }

  function equipFitItemSearchText(item) {
    return normalize(
      [
        item.name,
        (item.aliases || []).join(" "),
        item.effect,
        item.tip,
        item.typeLabel,
        item.rating,
        (item.lineupComps || [])
          .map((comp) =>
            [
              comp.name,
              comp.lineup?.title,
              comp.lineup?.mainTrait,
            ].join(" ")
          )
          .join(" "),
      ].join(" ")
    );
  }

  function equipFitHeroSearchText(entry) {
    const hero = entry?.hero;
    if (!hero) return "";
    return normalize(
      [
        hero.name,
        hero.nickname,
        ...(hero.traits || []),
        entry.rating,
        entry.cost ? `${entry.cost}费` : "",
      ].join(" ")
    );
  }

  function filteredEquipFitHeroEntries(entries, query) {
    const normalized = normalize(query);
    const list = entries || [];
    if (!normalized) return list.slice();
    return list.filter((entry) => equipFitHeroSearchText(entry).includes(normalized));
  }

  function equipFitHeroStat(entry, key) {
    return [entry?.stats?.[key], entry?.[key], entry?.hero?.stats?.[key]]
      .filter((value) => value !== null && value !== undefined && value !== "")
      .map(Number)
      .find((value) => Number.isFinite(value) && (key !== "count" || value > 0));
  }

  function equipFitHeroCompositeScore(entry) {
    const count = equipFitHeroStat(entry, "count") || 0;
    const top4 = equipFitHeroStat(entry, "top4") || 0;
    if (!count) return 0;
    return (
      (top4 * count + EQUIP_FIT_TOP4_BASELINE * EQUIP_FIT_TOP4_PRIOR) /
      (count + EQUIP_FIT_TOP4_PRIOR)
    );
  }

  function compareEquipFitHeroEntries(a, b) {
    return (
      equipFitHeroCompositeScore(b) - equipFitHeroCompositeScore(a) ||
      (equipFitHeroStat(b, "count") || 0) - (equipFitHeroStat(a, "count") || 0) ||
      (equipFitHeroStat(b, "top4") || 0) - (equipFitHeroStat(a, "top4") || 0) ||
      (equipFitHeroStat(a, "place") || 99) - (equipFitHeroStat(b, "place") || 99) ||
      String(a?.hero?.name || "").localeCompare(String(b?.hero?.name || ""), "zh-CN")
    );
  }

  function filteredEquipFitItems() {
    const query = normalize(state.equipFitQuery);
    const selectedCost = state.equipFitCost === "7" ? "all" : state.equipFitCost;
    const list = [];
    equipFitItems.forEach((item) => {
      if (state.equipFitType !== "all" && item.type !== state.equipFitType) return;
      const availableHeroes = (item.heroes || []).filter(
        (entry) => Number(entry?.cost ?? entry?.hero?.cost) !== 7
      );
      const costHeroes = (
        selectedCost === "all"
          ? availableHeroes
          : availableHeroes.filter((entry) => String(entry.cost) === selectedCost)
      )
        .slice()
        .sort(compareEquipFitHeroEntries);
      if (selectedCost !== "all" && !costHeroes.length) return;
      const itemText = equipFitItemSearchText(item);
      const itemMatches = Boolean(query && itemText.includes(query));
      const matchedHeroes = query
        ? costHeroes.filter((entry) => equipFitHeroSearchText(entry).includes(query))
        : [];
      if (query && !itemMatches && !matchedHeroes.length) return;
      const displayPool = query && matchedHeroes.length && !itemMatches ? matchedHeroes : costHeroes;
      const displayHeroes = displayPool
        .slice()
        .sort(
          (a, b) =>
            (equipFitHeroStat(b, "count") || 0) - (equipFitHeroStat(a, "count") || 0) ||
            (equipFitHeroStat(a, "place") || 99) - (equipFitHeroStat(b, "place") || 99) ||
            String(a?.hero?.name || "").localeCompare(String(b?.hero?.name || ""), "zh-CN")
        )
        .slice(0, 5);
      const sCount = costHeroes.filter((entry) => /^S/i.test(String(entry.rating || "").trim())).length;
      list.push({ ...item, displayHeroes, sCount });
    });
    return list.sort((a, b) => {
      if (state.equipFitSort === "pick") {
        return (
          (b.pick || 0) - (a.pick || 0) ||
          (b.count || 0) - (a.count || 0)
        );
      }
      if (state.equipFitType === "artifact") {
        return (
          (b.sCount || 0) - (a.sCount || 0) ||
          (b.score || 0) - (a.score || 0) ||
          (b.top4 || 0) - (a.top4 || 0) ||
          (b.count || 0) - (a.count || 0)
        );
      }
      return (
        (b.score || 0) - (a.score || 0) ||
        (b.top4 || 0) - (a.top4 || 0) ||
        (b.count || 0) - (a.count || 0)
      );
    });
  }

  function renderEquipFitTypeTabs() {
    if (!els.equipFitTypeTabs) return;
    const counts = {
      all: equipFitItems.length,
      standard: equipFitItems.filter((item) => item.type === "standard").length,
      radiant: equipFitItems.filter((item) => item.type === "radiant").length,
      artifact: equipFitItems.filter((item) => item.type === "artifact").length,
      emblem: equipFitItems.filter((item) => item.type === "emblem").length,
    };
    els.equipFitTypeTabs.innerHTML = EQUIP_FIT_TYPE_TABS.map((tab) => {
      const isActive = state.equipFitType === tab.key;
      return `
        <button class="equip-best-option${isActive ? " active" : ""}" type="button"
          aria-pressed="${isActive}" data-equip-fit-type="${tab.key}">
          ${escapeHtml(tab.label)} <small>${counts[tab.key] || 0}</small>
        </button>`;
    }).join("");
  }

  function renderEquipFitCostTabs() {
    if (!els.equipFitCostTabs) return;
    els.equipFitCostTabs.innerHTML = EQUIP_FIT_COST_TABS.map((tab) => {
      const isActive = state.equipFitCost === tab.key;
      return `
        <button class="equip-best-option${isActive ? " active" : ""}" type="button"
          aria-pressed="${isActive}" data-equip-fit-cost="${tab.key}">
          ${escapeHtml(tab.label)}
        </button>`;
    }).join("");
  }

  function renderEquipFitSortTabs() {
    if (!els.equipFitSortTabs) return;
    els.equipFitSortTabs.querySelectorAll("[data-equip-fit-sort-option]").forEach((button) => {
      const isActive = button.dataset.equipFitSortOption === state.equipFitSort;
      button.classList.toggle("active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });
  }

  function equipFitNumericValue(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function equipRankHeroChip(entry) {
    const hero = entry?.hero;
    if (!hero) return "";
    const cost = Number(entry.cost) || Number(hero.cost) || 0;
    const color = COST_COLORS[cost] || COST_COLORS[4];
    const rating = String(entry.rating || "").trim().toUpperCase();
    const place = equipFitNumericValue(entry.stats?.place ?? hero.stats?.place);
    const delta = equipFitNumericValue(entry.placementDelta);
    const count = equipFitNumericValue(entry.stats?.count ?? entry.count);
    const title = [
      hero.name,
      cost ? `${cost}费` : "",
      rating ? `${rating} 段` : "",
      place !== null ? `平均名次 ${formatPlace(place)}` : "",
      delta !== null ? `名次变化 ${equipFitDeltaText(delta)}` : "",
      count !== null ? `携带样本 ${formatInteger(count)}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return `
      <a class="equip-rank-hero" ${heroDetailAttrs(hero, `${title} · 查看详情`)} style="--hero-cost:${color}">
        <img src="${escapeHtml(hero.img)}" alt="${escapeHtml(hero.name)}" loading="lazy">
      </a>`;
  }

  function equipFitHeroRow(entry, currentItem) {
    const { hero } = entry;
    const cost = Number(entry.cost) || Number(hero.cost) || 0;
    const costColor = COST_COLORS[cost] || COST_COLORS[4];
    const rating = String(entry.rating || "").trim().toUpperCase();
    const place = equipFitNumericValue(entry.stats?.place ?? hero.stats?.place);
    const delta = equipFitNumericValue(entry.placementDelta);
    const win = equipFitNumericValue(entry.stats?.win ?? hero.stats?.win);
    const count = equipFitNumericValue(entry.stats?.count ?? entry.count ?? hero.stats?.count);
    const itemCount = equipFitNumericValue(currentItem?.count);
    const hasFrequency = count !== null && count > 0 && itemCount !== null && itemCount > 0;
    const frequency = hasFrequency ? (count / itemCount) * 100 : null;
    const selectRate = equipFitNumericValue(entry.selectRate);
    const frequencyTitle = hasFrequency
      ? [
          `携带样本 ${formatInteger(count)}`,
          `占装备样本 ${formatInteger(itemCount)}`,
          selectRate !== null ? `该弈子选择率 ${formatPercent(selectRate)}` : "",
        ]
          .filter(Boolean)
          .join("，")
      : count !== null && count > 0
        ? `携带样本 ${formatInteger(count)}`
        : "暂无频率数据";
    const deltaClass = delta === null ? "" : delta < 0 ? "equip-fit-delta-better" : delta > 0 ? "equip-fit-delta-worse" : "";
    const ratingMarkup = rating
      ? `<span class="hero-rank-tier" data-tier="${escapeHtml(rating)}">${escapeHtml(rating)}</span>`
      : '<span class="equip-fit-table-empty">--</span>';
    return `
      <tr class="equip-fit-hero-row">
        <td class="equip-fit-hero-unit-cell">
          <a class="equip-fit-hero-unit" ${heroDetailAttrs(hero)}>
            <span class="equip-fit-hero-avatar" style="--cost-color: ${costColor}">
              <img src="${escapeHtml(hero.img)}" alt="" loading="lazy">
            </span>
            <span class="equip-fit-hero-copy">
              <strong>${escapeHtml(hero.name)}</strong>
              <small>${cost ? `${cost}费` : "费用未知"}</small>
            </span>
          </a>
        </td>
        <td class="equip-fit-hero-rating-cell">${ratingMarkup}</td>
        <td>${place !== null ? formatPlace(place) : "--"}</td>
        <td class="${deltaClass}" title="负值表示携带该装备后平均名次更优，正值表示更差">${equipFitDeltaText(delta)}</td>
        <td title="该弈子整体胜率；MaomiTFT 当前未提供单弈子单装备胜率">${win !== null ? formatPercent(win) : "--"}</td>
        <td title="${escapeHtml(frequencyTitle)}">
          <span class="equip-rank-frequency"><b>${count !== null ? formatInteger(count) : "--"}</b><small>${frequency !== null ? formatPercent(frequency) : "--"}</small></span>
        </td>
      </tr>`;
  }

  function equipFitHeroTable(entries, currentItem, query = "") {
    if (!entries.length) {
      const message = query
        ? `没有匹配「${escapeHtml(query)}」的弈子。`
        : "暂无可对应的适配弈子数据。";
      return `<p class="equip-fit-hero-empty">${message}</p>`;
    }
    return `
      <table class="equip-fit-hero-table equip-rank-hero-table">
        <thead>
          <tr>
            <th scope="col">单位</th>
            <th scope="col">段位</th>
            <th scope="col">平均名次</th>
            <th scope="col">名次变化</th>
            <th scope="col">胜率</th>
            <th scope="col">频率</th>
          </tr>
        </thead>
        <tbody>
          ${entries.map((entry) => equipFitHeroRow(entry, currentItem)).join("")}
        </tbody>
      </table>`;
  }

  function equipFitCompCard(comp) {
    const lineup = comp.lineup;
    if (!lineup) return "";
    const tier = String(comp.tier || lineup.tier || "C").toUpperCase();
    const derived = Boolean(comp.derived);
    const matchLabel = comp.matchLabel || comp.carrier?.matchLabel || "阵中适配";
    const carrier = comp.carrier?.hero || lineup.carry;
    const carrierRef = comp.carrier || {};
    const carrierName = carrier?.name || carrierRef.heroName || lineup.carry?.name || "主 C";
    const carrierImg = carrier?.img || carrierRef.img || lineup.carry?.img || "";
    const carrierItems = (carrierRef.items?.length ? carrierRef.items : lineup.bestBuild?.items || []).slice(0, 3);
    const carrierHasDetail = Boolean(carrier && heroById.has(String(carrier.id)));
    const carrierRoleLabel = derived ? matchLabel : comp.carrier ? "携带者" : "主 C";
    const code = lineupCodeFor(lineup);
    const carrierInner = `
      <span class="equip-fit-comp-avatar">${carrierImg ? `<img src="${escapeHtml(carrierImg)}" alt="" loading="lazy">` : ""}</span>
      <span class="equip-fit-comp-carry-copy">
        <strong>${escapeHtml(carrierName)}</strong>
        <small>${escapeHtml(carrierRoleLabel)}${carrier?.cost ? ` · ${carrier.cost}费` : ""}</small>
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
          <span class="equip-fit-comp-pick">${derived ? "定阵参考" : `携带率 ${formatLineupRate(comp.pick)}`}</span>
        </header>
        <div class="equip-fit-comp-stats">
          <span><b>${formatPercent(comp.top4)}</b>前四率</span>
          <span><b>${formatPercent(comp.win)}</b>登顶率</span>
          <span><b>${formatPlace(comp.avg)}</b>平均名次</span>
          <span><b>${formatCount(comp.count)}</b>样本量</span>
        </div>
        ${carrierHasDetail
          ? `<a class="equip-fit-comp-carrier" ${heroDetailAttrs(carrier)}>${carrierInner}</a>`
          : `<div class="equip-fit-comp-carrier">${carrierInner}</div>`}
        <div class="equip-fit-comp-roster">${lineup.roster.map((hero) => lineupRosterUnit(lineup, hero)).join("")}</div>
        <footer class="equip-fit-comp-foot">
          <span>${derived ? `MaomiTFT 定阵 · ${escapeHtml(matchLabel)}` : `阵容评级 ${escapeHtml(tier)} · 平均名次 ${formatPlace(comp.avg)}`}</span>
          <div class="equip-fit-comp-actions">
            ${
              code
                ? `<button class="lineup-copy-code" type="button" data-copy-code="${escapeHtml(lineup.clusterId)}"
                     data-copy-label="复制阵容码" data-copied-label="已复制 ✓">复制阵容码</button>`
                : ""
            }
            <span class="lineup-code-status" aria-live="polite"></span>
          </div>
        </footer>
      </article>`;
  }

  function equipFitDetailMarkup(item) {
    if (!item) {
      return `
        <div class="starter-detail-empty">
          <span>⌕</span>
          <h3>没有匹配的装备</h3>
          <p>换一个装备名、别名或适配弈子关键词试试。</p>
        </div>`;
    }
    const heroQuery = state.equipFitHeroQuery.trim();
    const heroEntries = filteredEquipFitHeroEntries(item.heroes, heroQuery);
    const heroTable = equipFitHeroTable(heroEntries, item, heroQuery);
    const lineupComps = item.lineupComps || [];
    const isArtifact = item.type === "artifact";
    const compsTitle = isArtifact ? "神器定阵" : "推荐阵容";
    const compsKicker = isArtifact ? "ARTIFACT LINEUPS" : "COMPS";
    const compsIntro = isArtifact
      ? `结合「${escapeHtml(item.name)}」的适配弈子与 MaomiTFT 阵容强度匹配，展示可参考的定阵阵容。`
      : `携带「${escapeHtml(item.name)}」的高适配阵容，展示主 C 三件套、完整成员与 MaomiTFT 阵容数据。`;
    const compsSection = lineupComps.length
      ? `
      <section class="equip-fit-comps" aria-label="${escapeHtml(compsTitle)}">
        <div class="equip-fit-block-head">
          <div>
            <span class="starter-route-label">${escapeHtml(compsKicker)}</span>
            <h4>${escapeHtml(compsTitle)}</h4>
          </div>
          <p>${compsIntro}</p>
        </div>
        <div class="equip-fit-comp-list">${lineupComps.slice(0, 4).map(equipFitCompCard).join("")}</div>
      </section>` : "";
    return `
      <div class="equip-fit-hero-grid" data-equip-rank-hero-grid>
        ${heroTable}
      </div>
      ${compsSection}`;
  }

  function equipRankDetailRow(item) {
    const heroCount = Number(item.heroCount) || (item.heroes || []).length;
    const heroQuery = state.equipFitHeroQuery.trim();
    const heroEntries = filteredEquipFitHeroEntries(item.heroes, heroQuery);
    const heroCountText = heroQuery
      ? `匹配 ${heroEntries.length} / ${heroCount} 位弈子数据`
      : `共 ${heroCount} 位弈子数据`;
    return `
      <tr class="equip-rank-detail-row" data-equip-fit-detail-key="${escapeHtml(item.key)}">
        <td colspan="7">
          <div class="equip-rank-detail-shell">
            <div class="equip-rank-detail-bar">
              <span><b>${escapeHtml(item.name)}</b> · <span data-equip-rank-hero-count>${heroCountText}</span></span>
              <div class="equip-rank-detail-actions">
                <label class="search-box equip-rank-hero-search">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>
                  <input type="search" data-equip-rank-hero-search placeholder="搜索弈子" value="${escapeHtml(state.equipFitHeroQuery)}"
                    autocomplete="off" aria-label="搜索${escapeHtml(item.name)}下的弈子">
                </label>
                <button class="equip-rank-detail-close" type="button" data-equip-fit-close aria-label="收起${escapeHtml(item.name)}明细">收起明细 ×</button>
              </div>
            </div>
            <div class="equip-fit-detail">${equipFitDetailMarkup(item)}</div>
          </div>
        </td>
      </tr>`;
  }

  function equipRankRow(item) {
    const expanded = state.equipFitExpanded && state.equipFitKey === item.key;
    const toggleLabel = `${expanded ? "收起" : "展开"}${item.name}详情`;
    const heroes = (item.displayHeroes || item.heroes || []).filter((entry) => entry.hero).map(equipRankHeroChip).join("");
    const rating = String(item.rating || "D").trim().toUpperCase();
    const delta = equipFitNumericValue(item.placementDelta);
    const deltaClass = delta === null ? "" : delta < 0 ? "equip-fit-delta-better" : delta > 0 ? "equip-fit-delta-worse" : "";
    return `
      <tr class="equip-rank-row${expanded ? " is-expanded" : ""}" data-equip-fit-key="${escapeHtml(item.key)}"
        tabindex="0" aria-expanded="${expanded}">
        <td class="equip-rank-item-cell">
          <button class="equip-rank-toggle" type="button" data-equip-fit-toggle
            aria-expanded="${expanded}" aria-label="${escapeHtml(toggleLabel)}">
            <span class="equip-best-icon ${equipFitTypeClass(item.type)}">
              <img src="${escapeHtml(item.icon)}" alt="" loading="lazy">
              <i>${equipFitTypeBadge(item.type)}</i>
            </span>
            <span class="equip-rank-item-copy">
              <strong>${escapeHtml(item.name)}</strong>
              <small>${escapeHtml(item.typeLabel)} · 综合评分 ${Number(item.score || 0).toFixed(1)}</small>
            </span>
            <span class="equip-best-chevron" aria-hidden="true">›</span>
          </button>
        </td>
        <td class="equip-rank-tier-cell"><span class="hero-rank-tier" data-tier="${escapeHtml(rating)}">${escapeHtml(rating)}</span></td>
        <td class="equip-rank-place">${formatPlace(item.avg)}</td>
        <td class="equip-rank-delta ${deltaClass}" title="按适配弈子携带样本加权的平均名次变化，负值更优">${equipFitDeltaText(delta)}</td>
        <td class="equip-rank-win">${formatPercent(item.win)}</td>
        <td class="equip-rank-frequency-cell">
          <span class="equip-rank-frequency"><b>${formatInteger(item.count)}</b><small>${formatPercent(item.pick)}</small></span>
        </td>
        <td class="equip-rank-heroes-cell">
          <div class="equip-rank-heroes" aria-label="热门弈子">
            ${heroes || '<span class="equip-best-empty">暂无适配弈子</span>'}
          </div>
        </td>
      </tr>
      ${expanded ? equipRankDetailRow(item) : ""}`;
  }

  function renderEquipFit() {
    if (!els.equipFitGrid) return;
    renderEquipFitTypeTabs();
    renderEquipFitCostTabs();
    renderEquipFitSortTabs();
    const items = filteredEquipFitItems();
    if (!items.some((item) => item.key === state.equipFitKey)) {
      state.equipFitKey = items[0]?.key || "";
      state.equipFitExpanded = false;
      state.equipFitHeroQuery = "";
    }
    if (els.equipFitCount) els.equipFitCount.textContent = items.length;
    els.equipFitGrid.innerHTML = items.map((item) => equipRankRow(item)).join("");
    els.equipFitGrid.hidden = items.length === 0;
    const tableWrap = els.equipFitGrid.closest(".equip-rank-table-wrap");
    if (tableWrap) tableWrap.hidden = items.length === 0;
    if (els.equipFitEmpty) els.equipFitEmpty.hidden = items.length !== 0;
  }

  function toggleEquipFitItem(key) {
    const target = String(key || "");
    if (!target) return;
    const sameItem = state.equipFitKey === target;
    if (!sameItem) state.equipFitHeroQuery = "";
    state.equipFitExpanded = sameItem ? !state.equipFitExpanded : true;
    if (!state.equipFitExpanded) state.equipFitHeroQuery = "";
    state.equipFitKey = target;
    renderEquipFit();
    if (!state.equipFitExpanded) return;
    window.requestAnimationFrame(() => {
      const detailRow = document.querySelector("#equipFitGrid .equip-rank-detail-row");
      detailRow?.scrollIntoView({ block: "nearest" });
      detailRow?.querySelector("[data-equip-rank-hero-search]")?.focus();
    });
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
      <a class="hero-card cost-${hero.cost}" ${heroDetailAttrs(hero)}>
        <div class="hero-identity">
          <div class="portrait-wrap">
            <img src="${escapeHtml(hero.img)}" alt="${escapeHtml(hero.name)}" loading="lazy">
          </div>
          <h3 class="hero-name">${escapeHtml(hero.name)}</h3>
        </div>
        <div class="build-block">
          <div class="card-items">${items}</div>
        </div>
      </a>`;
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

  function hexCard(hex, searchState = "") {
    const searchClass = searchState ? ` ${searchState}` : "";
    return `
      <article class="hex-card tier-${escapeHtml(hex.tier)}${searchClass}" tabindex="0" role="button"
        data-hex-id="${escapeHtml(hex.id)}" aria-label="${escapeHtml(`${hex.name}，${hex.tier} 级，${hex.rarity}。点击查看高出场强化符文阵容推荐`)}">
        ${hexIconMarkup(hex, "hex-icon")}
        <div class="hex-copy"><h3>${escapeHtml(hex.name)}</h3></div>
      </article>`;
  }

  function hexTierRow(tier, hexes, matchedIds = null) {
    return `
      <section class="hex-tier-row tier-${escapeHtml(tier)}" aria-label="${escapeHtml(tier)} 级海克斯">
        <div class="hex-tier-label">
          <strong>${escapeHtml(tier)}</strong>
          <span>${hexes.length} 个</span>
        </div>
        <div class="hex-tier-items">${hexes
          .map((hex) => {
            if (!matchedIds) return hexCard(hex);
            const stateClass = matchedIds.has(String(hex.id)) ? "is-search-match" : "is-search-dim";
            return hexCard(hex, stateClass);
          })
          .join("")}</div>
      </section>`;
  }

  function hexPreviewContent(hex) {
    const categories = (hex.categories || []).length ? hex.categories.join(" / ") : "其他";
    const rounds = (hex.rounds || []).length ? hex.rounds.join(" / ") : "以游戏内出现规则为准";
    const variants = (hex.roundVariants || []).map(roundLabel).join(" / ") || "未标注";
    const maomi = hex.maomi;
    const maomiBlock = maomi
      ? `
        <div class="hex-preview-maomi">
          <div class="hex-preview-maomi-head">
            <span>MaomiTFT 强化统计</span>
            <small>${formatCount(maomi.count)} 场 · 出场 ${formatPercent(maomi.pick)}</small>
          </div>
          <div class="hex-preview-stats">
            <span><b>${formatPercent(maomi.top4)}</b><small>前四率</small></span>
            <span><b>${formatPercent(maomi.win)}</b><small>登顶率</small></span>
            <span><b>${formatPlace(maomi.avg)}</b><small>平均名次</small></span>
          </div>
          ${(maomi.roundStats || []).length
            ? `<div class="hex-preview-rounds"><span class="hex-preview-rounds-label">分回合</span>${maomi.roundStats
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
      : '<div class="hex-preview-maomi is-empty">暂无这条强化符文的 MaomiTFT 统计记录。</div>';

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
        ${maomiBlock}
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
    if (!els.hexHoverPreview || els.hexHoverPreview.hidden) return;
    els.hexHoverPreview.hidden = true;
    els.hexHoverPreview.innerHTML = "";
  }

  let lineupHighPlayAugmentIndex = null;

  function lineupHighPlayAugmentsFor(lineup) {
    const result = new Map();
    const insight = lineupInsight(lineup);
    const insightRows = Array.isArray(insight?.augments?.all) ? insight.augments.all : [];
    const insightByName = new Map();
    insightRows.forEach((entry, index) => {
      const key = normalize(entry?.name);
      if (key && !insightByName.has(key)) insightByName.set(key, { entry, index });
    });

    const put = (raw, position = {}) => {
      const key = normalize(raw?.name);
      if (!key) return;
      const insightMatch = insightByName.get(key) || null;
      const meta = maomiCatalogAugmentsByName.get(key) || null;
      const current = result.get(key) || {};
      const topRank = finiteNumber(position.topRank, current.topRank);
      const insightRank = finiteNumber(position.insightRank, current.insightRank, insightMatch ? insightMatch.index + 1 : null);
      result.set(key, {
        name: current.name || raw?.name || insightMatch?.entry?.name || meta?.name || "",
        icon: current.icon || raw?.icon || insightMatch?.entry?.icon || meta?.icon || "",
        rarity:
          current.rarity ||
          raw?.rarity ||
          insightMatch?.entry?.tier ||
          insightMatch?.entry?.rarity ||
          meta?.rarity ||
          "gold",
        desc: current.desc || raw?.desc || insightMatch?.entry?.desc || meta?.desc || "",
        topRank,
        insightRank,
        rate: finiteNumber(insightMatch?.entry?.rate, current.rate),
        avg: finiteNumber(insightMatch?.entry?.avg, current.avg),
        delta: finiteNumber(insightMatch?.entry?.delta, current.delta),
      });
    };

    (Array.isArray(lineup.topAugments) ? lineup.topAugments : [])
      .slice(0, 6)
      .forEach((entry, index) => put(entry, { topRank: index + 1 }));
    insightRows
      .slice(0, 6)
      .forEach((entry, index) => put(entry, { insightRank: index + 1 }));
    return result;
  }

  function getLineupHighPlayAugmentIndex() {
    if (lineupHighPlayAugmentIndex) return lineupHighPlayAugmentIndex;
    lineupHighPlayAugmentIndex = new Map(
      lineupCatalog.map((lineup) => [String(lineup.clusterId), lineupHighPlayAugmentsFor(lineup)])
    );
    return lineupHighPlayAugmentIndex;
  }

  function lineupMatchesForHex(hex) {
    const key = normalize(hex?.name);
    if (!key) return [];
    const augmentIndex = getLineupHighPlayAugmentIndex();
    const tierOrder = { S: 0, A: 1, B: 2, C: 3, D: 4 };
    return lineupCatalog
      .map((lineup) => ({
        lineup,
        augment: augmentIndex.get(String(lineup.clusterId))?.get(key) || null,
      }))
      .filter((entry) => Boolean(entry.augment))
      .sort((a, b) => {
        const tierDiff = (tierOrder[a.lineup.tier] ?? 9) - (tierOrder[b.lineup.tier] ?? 9);
        if (tierDiff) return tierDiff;
        const aPosition = finiteNumber(a.augment.topRank, a.augment.insightRank, 99);
        const bPosition = finiteNumber(b.augment.topRank, b.augment.insightRank, 99);
        if (aPosition !== bPosition) return aPosition - bPosition;
        const rateDiff = finiteNumber(b.augment.rate, 0) - finiteNumber(a.augment.rate, 0);
        if (rateDiff) return rateDiff;
        return (
          finiteNumber(b.lineup.top4, 0) - finiteNumber(a.lineup.top4, 0) ||
          finiteNumber(b.lineup.count, 0) - finiteNumber(a.lineup.count, 0)
        );
      });
  }

  function hexLineupAugmentMeta(augment) {
    const parts = [];
    if (augment.rate !== null) parts.push(`出场 ${formatPercent(augment.rate)}`);
    if (augment.avg !== null) parts.push(`均名 ${formatPlace(augment.avg)}`);
    if (augment.topRank !== null) parts.push(`高出场第 ${augment.topRank} 位`);
    else if (augment.insightRank !== null) parts.push(`阵容洞察第 ${augment.insightRank} 位`);
    return parts.join(" · ") || "MaomiTFT 高出场强化符文";
  }

  function hexLineupCardMarkup({ lineup, augment }) {
    const code = lineupCodeFor(lineup);
    const carry = lineup.carry || lineup.roster[0] || { name: "主 C" };
    const stats = [
      ["前四率", formatPercent(lineup.top4)],
      ["登顶率", formatPercent(lineup.win)],
      ["平均名次", formatPlace(lineup.avg)],
      ["出场率", formatLineupRate(lineup.pickRate)],
      ["样本", formatInteger(lineup.count)],
    ];
    const copyMarkup = code
      ? `<button class="hex-lineup-copy" type="button" data-copy-code="${escapeHtml(lineup.clusterId)}"
          data-copy-label="复制阵容码" data-copied-label="已复制 ✓" title="复制 MaomiTFT 金铲铲游戏内阵容码">复制阵容码</button>`
      : '<span class="hex-lineup-no-code">暂无阵容码</span>';
    return `
      <article class="hex-lineup-card tier-${escapeHtml(lineup.tier)}" data-lineup-id="${escapeHtml(lineup.clusterId)}"
        data-lineup-detail="${escapeHtml(lineup.clusterId)}">
        <header class="hex-lineup-card-head">
          <span class="lineup-detail-tier-badge">${escapeHtml(lineup.tier)}</span>
          <div class="hex-lineup-card-title">
            <h3>${escapeHtml(lineup.title)}</h3>
            <p>${escapeHtml(lineup.mainTrait || "混合阵容")} · 主 C ${escapeHtml(carry.name || "未知")} · ${lineup.roster.length} 人</p>
          </div>
          ${copyMarkup}
        </header>
        <div class="hex-lineup-augment ${lineupAugmentRarityClass(augment.rarity)}">
          <span class="hex-lineup-augment-icon">${augment.icon ? `<img src="${escapeHtml(augment.icon)}" alt="" loading="lazy">` : `<i>${escapeHtml((augment.name || "强").slice(0, 1))}</i>`}</span>
          <span class="hex-lineup-augment-copy">
            <strong>${escapeHtml(augment.name)}</strong>
            <small>${escapeHtml(hexLineupAugmentMeta(augment))}</small>
          </span>
          <span class="hex-lineup-augment-tag">高出场</span>
        </div>
        <div class="lineup-detail-stats hex-lineup-stats">
          ${stats.map(([label, value]) => `<span><small>${escapeHtml(label)}</small><b>${escapeHtml(String(value))}</b></span>`).join("")}
        </div>
        <div class="lineup-detail-roster hex-lineup-roster">
          ${lineup.roster.map((hero) => lineupDetailUnit(lineup, hero)).join("")}
        </div>
        <footer class="hex-lineup-card-foot">
          <span class="lineup-code-status" role="status"></span>
          <button class="hex-lineup-open" type="button" data-hex-open-lineup="${escapeHtml(lineup.clusterId)}">展开完整阵容 →</button>
        </footer>
      </article>`;
  }

  function hexLineupModalContent(hex) {
    const matches = lineupMatchesForHex(hex);
    const categories = (hex.categories || []).length ? hex.categories.join(" / ") : "强化符文";
    const maomi = hex.maomi || null;
    const tierColor = TIER_COLORS[hex.tier] || TIER_COLORS.B;
    const overviewStats = maomi
      ? `
        <div class="hex-lineup-overview-stats">
          <span><b>${formatPercent(maomi.top4)}</b><small>前四率</small></span>
          <span><b>${formatPercent(maomi.win)}</b><small>登顶率</small></span>
          <span><b>${formatPlace(maomi.avg)}</b><small>平均名次</small></span>
          <span><b>${formatPercent(maomi.pick)}</b><small>出场率</small></span>
        </div>`
      : "";
    const listMarkup = matches.length
      ? `<div class="hex-lineup-grid">${matches.map(hexLineupCardMarkup).join("")}</div>`
      : `
        <div class="hex-lineup-empty">
          <span>⌕</span>
          <h3>暂无高出场阵容</h3>
          <p>当前收录的 ${lineupCatalog.length} 套阵容里，还没有把「${escapeHtml(hex.name)}」列入高出场强化符文。</p>
          <small>可以点击其他海克斯查看对应阵容，或在阵容评级榜浏览全部阵容。</small>
        </div>`;

    return `
      <section class="hex-lineup-overview" style="--tier-color:${escapeHtml(tierColor)}">
        ${hexIconMarkup(hex, "hex-lineup-icon")}
        <div class="hex-lineup-overview-copy">
          <span class="hex-lineup-overview-kicker">${escapeHtml(hex.tier)} 级 · 同档第 ${escapeHtml(hex.rank)} · ${escapeHtml(hex.rarity)} · ${escapeHtml(categories)}</span>
          <h2 id="hexLineupTitle">${escapeHtml(hex.name)}</h2>
          <p>${escapeHtml(hex.desc || "当前未返回效果文本，请以游戏内说明为准。")}</p>
          ${overviewStats}
        </div>
      </section>
      <section class="hex-lineup-results">
        <header class="hex-lineup-results-head">
          <div>
            <span class="section-kicker">HIGH-PLAY AUGMENT · LINEUP MATCH</span>
            <h3>高出场强化符文 · 阵容推荐</h3>
          </div>
          <p>${matches.length ? `${matches.length} 套阵容在 MaomiTFT 样本中把该强化符文列为高出场选择，按评级与出场表现排序。` : "当前没有匹配到高出场阵容。"}</p>
        </header>
        ${listMarkup}
      </section>`;
  }

  function openHexLineupModal(hexOrId, trigger) {
    const hex = typeof hexOrId === "string" ? hexById.get(String(hexOrId)) : hexOrId;
    if (!hex || !els.hexLineupModal || !els.hexLineupBackdrop || !els.hexLineupContent) return;
    if (document.body.classList.contains("sponsor-open")) closeSponsorModal();
    if (document.body.classList.contains("emblem-open")) closeEmblemModal();
    hideHexPreview();
    state.hexLineupTrigger = trigger || null;
    els.hexLineupContent.innerHTML = hexLineupModalContent(hex);
    els.hexLineupContent.scrollTop = 0;
    els.hexLineupBackdrop.hidden = false;
    els.hexLineupModal.hidden = false;
    els.hexLineupModal.setAttribute("aria-hidden", "false");
    document.body.classList.add("hex-lineup-open");
    window.requestAnimationFrame(() => els.hexLineupClose?.focus({ preventScroll: true }));
  }

  function closeHexLineupModal(restoreFocus = false) {
    if (!els.hexLineupModal) return;
    els.hexLineupModal.hidden = true;
    if (els.hexLineupBackdrop) els.hexLineupBackdrop.hidden = true;
    els.hexLineupModal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("hex-lineup-open");
    const trigger = state.hexLineupTrigger;
    state.hexLineupTrigger = null;
    if (restoreFocus && trigger && document.contains(trigger)) {
      trigger.focus({ preventScroll: true });
    }
  }

  function openLineupFromHex(lineupId) {
    const id = String(lineupId || "");
    if (!id || !els.lineupGrid || !lineupCatalog.some((lineup) => String(lineup.clusterId) === id)) return;
    closeHexLineupModal();
    state.lineupTier = "all";
    state.lineupFavoritesOnly = false;
    state.lineupQuery = "";
    state.expandedLineupId = id;
    state.lineupDetailTab = "aug";
    state.lineupEquipUnit = "";
    state.lineupPositionUnit = "";
    state.lineupAugmentRound = "all";
    if (els.lineupSearchInput) els.lineupSearchInput.value = "";
    renderLineups();
    navLockedTarget = "";
    setActiveNav("lineups");
    window.requestAnimationFrame(() => {
      document.querySelector(".lineup-tier-detail")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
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
      return tierMatch && rarityMatch && roundMatch;
    });
    const matchedIds = query
      ? new Set(
          hexes
            .filter((hex) => hexSearchText(hex).includes(query))
            .map((hex) => String(hex.id))
        )
      : null;
    const tiers = state.hexTier === "all" ? HEX_TIER_ORDER : [state.hexTier];
    els.hexGrid.innerHTML = tiers
      .map((tier) => ({
        tier,
        hexes: hexes
          .filter((hex) => hex.tier === tier)
          .sort((a, b) => Number(a.rank) - Number(b.rank) || a.name.localeCompare(b.name, "zh-CN")),
      }))
      .filter((group) => group.hexes.length > 0)
      .map((group) => hexTierRow(group.tier, group.hexes, matchedIds))
      .join("");
    els.hexGrid.hidden = hexes.length === 0;
    if (els.hexEmptyState) els.hexEmptyState.hidden = hexes.length !== 0;
    if (els.hexResultCount) els.hexResultCount.textContent = hexes.length;
    if (els.hexNavCount) els.hexNavCount.textContent = (data.hexes || []).length;
    if (els.hexStatHint) {
      const matched = Number(data.meta.hexMatched) || 0;
      els.hexStatHint.textContent = `· 评级按 MaomiTFT 对局统计${matched ? ` · ${matched} 个含效果文本` : ""}`;
      els.hexStatHint.title = "S/A/B/C/D 由 MaomiTFT 前四率、登顶率、平均名次与样本量综合计算；效果文本缺失时使用本地资料补齐";
    }
    if (els.hexFilterHint) {
      const tierText = state.hexTier === "all" ? "S–D 全部评级" : `${state.hexTier} 级`;
      const rarityText = rarity && rarity.value ? rarity.label : "";
      const roundText = state.hexRound === "all" ? "" : `${state.hexRound} 回合`;
      const queryText = query ? `高亮 ${matchedIds ? matchedIds.size : 0} 个` : "";
      const hintParts = [tierText, rarityText, roundText, queryText].filter(Boolean);
      els.hexFilterHint.textContent = `· ${hintParts.join(" · ")}`;
    }
  }

  function renderHeroes() {
    const heroes = filteredHeroes();
    els.resultCount.textContent = heroes.length;
    const filterHints = {
      all: "· 全部费用",
      popular: `· 登场次数热门前 ${POPULAR_HERO_LIMIT}`,
      "5-7": "· 5费弈子",
    };
    els.filterHint.textContent = filterHints[state.cost] || `· ${state.cost}费弈子`;
    els.heroGrid.innerHTML = heroes.map(heroCard).join("");
    els.heroGrid.hidden = heroes.length === 0;
    els.emptyState.hidden = heroes.length !== 0;
  }

  function heroRankTierFor(place) {
    const value = finiteNumber(place);
    if (value === null) return "";
    if (value <= 4.05) return "S";
    if (value <= 4.25) return "A";
    if (value <= 4.5) return "B";
    if (value <= 4.8) return "C";
    return "D";
  }

  function heroRankItemType(item) {
    const name = String(item?.name || "");
    const knownType = specialEquipTypeByNorm.get(normalize(name));
    if (knownType === "artifact" || knownType === "emblem" || knownType === "radiant") return knownType;
    if (/纹章$/.test(name)) return "emblem";
    if (/^光明/.test(name)) return "radiant";
    return "standard";
  }

  function buildHeroRankItems() {
    const totalCount = data.heroes.reduce(
      (sum, hero) => sum + (finiteNumber(hero?.stats?.count) || 0),
      0
    );
    return data.heroes.map((hero) => {
      const place = finiteNumber(hero?.stats?.place);
      const count = finiteNumber(hero?.stats?.count);
      return {
        hero,
        place,
        count,
        frequency: totalCount > 0 && count !== null ? (count / totalCount) * 100 : null,
        tier: heroRankTierFor(place),
        items: (hero.items || []).slice(0, 5),
      };
    });
  }

  function heroRankSearchText(entry) {
    const hero = entry.hero;
    return normalize(
      [
        hero.name,
        hero.nickname,
        hero.title,
        hero.role,
        ...(hero.traits || []),
        entry.tier,
        ...(entry.items || []).map((item) => item.name),
      ].join(" ")
    );
  }

  function filteredHeroRankItems() {
    const query = normalize(state.heroRankQuery);
    return heroRankItems
      .filter((entry) => {
        if (state.heroRankTier !== "all" && entry.tier !== state.heroRankTier) return false;
        const cost = Number(entry.hero.cost) || 0;
        if (state.heroRankCost === "5-7" && !HIGH_COST_FILTER.has(cost)) return false;
        if (
          !["all", "5-7"].includes(state.heroRankCost) &&
          String(cost) !== String(state.heroRankCost)
        ) {
          return false;
        }
        return !query || heroRankSearchText(entry).includes(query);
      })
      .sort(
        (a, b) =>
          (a.place === null ? 99 : a.place) - (b.place === null ? 99 : b.place) ||
          (b.hero.stats?.top4 || 0) - (a.hero.stats?.top4 || 0) ||
          (b.count || 0) - (a.count || 0) ||
          a.hero.name.localeCompare(b.hero.name, "zh-CN")
      );
  }

  function renderHeroRankTiers() {
    if (!els.heroRankTiers) return;
    const counts = { all: heroRankItems.length, S: 0, A: 0, B: 0, C: 0, D: 0 };
    heroRankItems.forEach((entry) => {
      if (entry.tier && counts[entry.tier] !== undefined) counts[entry.tier] += 1;
    });
    els.heroRankTiers.innerHTML = ["all", ...HERO_RANK_TIER_ORDER]
      .map((tier) => {
        const active = state.heroRankTier === tier;
        const label = tier === "all" ? "全部" : tier;
        const title = tier === "all" ? "全部弈子" : `${tier} 段 · 按平均名次分档`;
        return `
          <button class="lineup-tier-filter${active ? " active" : ""}" type="button"
            data-hero-rank-tier="${tier}" aria-pressed="${active}" title="${escapeHtml(title)}">
            ${escapeHtml(label)}<small>${counts[tier] || 0}</small>
          </button>`;
      })
      .join("");
  }

  function renderHeroRankCosts() {
    if (!els.heroRankCosts) return;
    els.heroRankCosts.innerHTML = HERO_RANK_COST_TABS.map((tab) => {
      const active = state.heroRankCost === tab.key;
      return `
        <button class="equip-best-option${active ? " active" : ""}" type="button"
          data-hero-rank-cost="${tab.key}" aria-pressed="${active}">
          ${escapeHtml(tab.label)}
        </button>`;
    }).join("");
  }

  function syncHeroRankFilterUI() {
    els.heroRankTiers?.querySelectorAll("[data-hero-rank-tier]").forEach((button) => {
      const active = button.dataset.heroRankTier === state.heroRankTier;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    els.heroRankCosts?.querySelectorAll("[data-hero-rank-cost]").forEach((button) => {
      const active = button.dataset.heroRankCost === state.heroRankCost;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function heroRankItemMarkup(item) {
    const type = heroRankItemType(item);
    const className = `hero-rank-item${type === "standard" ? "" : ` is-${type}`}`;
    const title = [
      item.name,
      item.top4 !== null && item.top4 !== undefined ? `前四 ${formatPercent(item.top4)}` : "",
      item.win !== null && item.win !== undefined ? `登顶 ${formatPercent(item.win)}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const inner = item.icon
      ? `<img src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" loading="lazy">`
      : `<i aria-hidden="true">${escapeHtml(String(item.name || "?").slice(0, 1))}</i>`;
    return `<span class="${className}" title="${escapeHtml(title)}">${inner}</span>`;
  }

  function heroRankRow(entry) {
    const hero = entry.hero;
    const cost = Number(hero.cost) || 0;
    const costColor = COST_COLORS[cost] || COST_COLORS[4];
    const tier = entry.tier;
    const tierMarkup = tier
      ? `<span class="hero-rank-tier" data-tier="${escapeHtml(tier)}">${escapeHtml(tier)}</span>`
      : '<span class="hero-rank-muted">--</span>';
    const win = finiteNumber(hero.stats?.win);
    const countText = entry.count !== null ? formatInteger(entry.count) : "--";
    const frequencyText = entry.frequency !== null ? formatPercent(entry.frequency) : "--";
    const items = entry.items.length
      ? entry.items.map(heroRankItemMarkup).join("")
      : '<span class="hero-rank-muted">暂无</span>';
    return `
      <tr class="hero-rank-table-row">
        <td class="hero-rank-unit-cell">
          <a class="hero-rank-unit" ${heroDetailAttrs(hero, `查看${hero.name}详情与出装`)}>
            <span class="hero-rank-avatar" style="--cost-color: ${costColor}">
              ${hero.img ? `<img src="${escapeHtml(hero.img)}" alt="" loading="lazy">` : `<i>${escapeHtml(String(hero.name || "?").slice(0, 1))}</i>`}
            </span>
            <span class="hero-rank-unit-copy">
              <strong>${escapeHtml(hero.name)}</strong>
              <small>${cost ? `${cost}费` : "费用未知"}${hero.role ? ` · ${escapeHtml(hero.role)}` : ""}</small>
            </span>
          </a>
        </td>
        <td class="hero-rank-tier-cell">${tierMarkup}</td>
        <td class="hero-rank-place${tier === "S" ? " is-top" : ""}">${entry.place !== null ? formatPlace(entry.place) : "--"}</td>
        <td class="hero-rank-win${tier === "S" ? " is-top" : ""}">${win !== null ? formatPercent(win) : "--"}</td>
        <td class="hero-rank-frequency"><b>${escapeHtml(countText)}</b><small>${escapeHtml(frequencyText)}</small></td>
        <td class="hero-rank-items-cell"><span class="hero-rank-items">${items}</span></td>
      </tr>`;
  }

  function renderHeroRank() {
    if (!els.heroRankBody) return;
    syncHeroRankFilterUI();
    const entries = filteredHeroRankItems();
    els.heroRankBody.innerHTML = entries.map(heroRankRow).join("");
    if (els.heroRankTableWrap) els.heroRankTableWrap.hidden = entries.length === 0;
    if (els.heroRankEmpty) els.heroRankEmpty.hidden = entries.length !== 0;
    if (els.heroRankResultCount) els.heroRankResultCount.textContent = entries.length;
    if (els.heroRankNavCount) els.heroRankNavCount.textContent = heroRankItems.length;
  }

  function resetHeroRankFilters() {
    state.heroRankTier = "all";
    state.heroRankCost = "all";
    state.heroRankQuery = "";
    if (els.heroRankSearchInput) els.heroRankSearchInput.value = "";
    renderHeroRank();
  }

  function renderEquipViewMeta() {
    const equipCount = equipFitItems.length;
    if (els.heroNavCount) {
      els.heroNavCount.textContent = equipCount;
      els.heroNavCount.title = `${equipCount} 件装备`;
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

  function heroRefFromHref(href) {
    try {
      const raw = String(href || "");
      const queryIndex = raw.indexOf("?");
      const query = queryIndex >= 0 ? raw.slice(queryIndex + 1) : raw;
      const params = new URLSearchParams(query);
      const ref = {
        id: params.get("hero") || "",
        key: params.get("key") || "",
      };
      return ref.id || ref.key ? ref : null;
    } catch (error) {
      return null;
    }
  }

  function resolveHeroRef(input) {
    if (!input) return null;
    if (typeof input === "string") {
      return (
        heroById.get(input) ||
        heroByKey.get(input) ||
        heroRefFromHref(input)
      );
    }
    if (typeof input === "object") {
      if (input.hero && typeof input.hero === "object") return input.hero;
      return (
        heroById.get(String(input.id || "")) ||
        heroByKey.get(String(input.key || "")) ||
        input
      );
    }
    return null;
  }

  function heroRefFromElement(element) {
    if (!element || typeof element.getAttribute !== "function") return null;
    const dataset = element.dataset || {};
    const hrefRef = heroRefFromHref(element.getAttribute("href") || "") || {};
    const ref = {
      id: dataset.heroId || hrefRef.id || "",
      key: dataset.heroKey || hrefRef.key || "",
    };
    if (!ref.id && !ref.key) return null;
    return resolveHeroRef(ref) || ref;
  }

  function openDrawer(heroOrRef, trigger) {
    if (!els.drawer || !els.drawerContent) return;
    const heroRef = resolveHeroRef(heroOrRef);
    if (!heroRef) return;
    const fromEmblemModal = Boolean(trigger && els.emblemModal?.contains(trigger));
    const returnTrigger = fromEmblemModal ? els.emblemTrigger : trigger || document.activeElement;
    if (document.body.classList.contains("emblem-open")) closeEmblemModal();
    if (document.body.classList.contains("hex-lineup-open")) closeHexLineupModal();
    const detailApi = window.JCC_HERO_DETAIL;
    state.lastTrigger = returnTrigger;
    els.drawerBackdrop.hidden = false;
    els.drawer.setAttribute("aria-hidden", "false");
    document.body.classList.add("drawer-open");
    els.drawer.scrollTop = 0;
    if (detailApi && typeof detailApi.mount === "function") {
      detailApi.mount(els.drawerContent, heroRef, { mode: "drawer" });
    } else {
      els.drawerContent.innerHTML = `
        <div class="hd-page-empty">
          <h1>详情模块加载失败</h1>
          <p>请刷新页面后重试。</p>
        </div>`;
    }
    window.requestAnimationFrame(() => els.drawerClose.focus());
  }

  function closeDrawer() {
    if (window.JCC_HERO_DETAIL && typeof window.JCC_HERO_DETAIL.cancel === "function") {
      window.JCC_HERO_DETAIL.cancel();
    }
    document.body.classList.remove("drawer-open");
    els.drawer.setAttribute("aria-hidden", "true");
    const lastTrigger = state.lastTrigger;
    window.setTimeout(() => {
      if (!document.body.classList.contains("drawer-open")) {
        els.drawerBackdrop.hidden = true;
        els.drawerContent.innerHTML = "";
      }
    }, 310);
    if (lastTrigger && document.contains(lastTrigger)) {
      window.setTimeout(() => {
        if (!document.body.classList.contains("drawer-open")) lastTrigger.focus();
      }, 320);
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

  function openHeroDetail(heroOrId, trigger) {
    const heroRef = resolveHeroRef(heroOrId);
    if (!heroRef) return;
    openDrawer(heroRef, trigger);
  }

  function handleHeroActivate(event) {
    const card = event.target?.closest?.(
      'a[href*="hero-detail.html"], [data-hero-drawer="1"], [data-hero-id]'
    );
    if (!card) return false;
    const heroRef = heroRefFromElement(card);
    if (!heroRef) return false;
    event.preventDefault();
    event.stopPropagation();
    openHeroDetail(heroRef, card);
    return true;
  }

  function bindEvents() {
    document.addEventListener(
      "click",
      (event) => {
        if (event.defaultPrevented) return;
        const target = event.target?.closest?.(
          'a[href*="hero-detail.html"], [data-hero-drawer="1"], [data-hero-id]'
        );
        if (target) handleHeroActivate(event);
      },
      true
    );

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

    if (els.costFilters) {
      els.costFilters.addEventListener("click", (event) => {
        const button = event.target.closest(".cost-filter");
        if (button) setCost(button.dataset.cost);
      });
    }

    if (els.searchInput) {
      els.searchInput.addEventListener("input", (event) => {
        state.query = event.target.value.trim();
        renderHeroes();
      });
    }

    if (els.sortSelect) {
      els.sortSelect.addEventListener("change", (event) => {
        state.sort = event.target.value;
        renderHeroes();
      });
    }

    if (els.hexSearchInput) {
      els.hexSearchInput.addEventListener("input", (event) => {
        state.hexQuery = event.target.value.trim();
        renderHexes();
      });
    }

    if (els.notesCategoryTabs) {
      els.notesCategoryTabs.addEventListener("click", (event) => {
        const button = event.target.closest("[data-note-category]");
        if (!button) return;
        state.noteCategory = button.dataset.noteCategory || "all";
        renderNotes();
      });
    }

    if (els.notesSearchInput) {
      els.notesSearchInput.addEventListener("input", (event) => {
        state.noteQuery = event.target.value.trim();
        renderNotes();
      });
    }

    if (els.notesGrid) {
      els.notesGrid.addEventListener("click", (event) => {
        const button = event.target.closest("[data-note-lineup-search]");
        if (!button) return;
        openLineupFromNote(button.dataset.noteLineupSearch);
      });
    }

    if (els.resetNoteFilters) els.resetNoteFilters.addEventListener("click", resetNoteFilters);

    if (els.heroRankTiers) {
      els.heroRankTiers.addEventListener("click", (event) => {
        const button = event.target.closest("[data-hero-rank-tier]");
        if (!button) return;
        state.heroRankTier = button.dataset.heroRankTier || "all";
        renderHeroRank();
      });
    }

    if (els.heroRankCosts) {
      els.heroRankCosts.addEventListener("click", (event) => {
        const button = event.target.closest("[data-hero-rank-cost]");
        if (!button) return;
        state.heroRankCost = button.dataset.heroRankCost || "all";
        renderHeroRank();
      });
    }

    if (els.heroRankSearchInput) {
      els.heroRankSearchInput.addEventListener("input", (event) => {
        state.heroRankQuery = event.target.value.trim();
        renderHeroRank();
      });
    }

    if (els.resetHeroRankFilters) els.resetHeroRankFilters.addEventListener("click", resetHeroRankFilters);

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
        handleHeroActivate(event);
      });
    }

    if (els.equipFitTypeTabs) {
      els.equipFitTypeTabs.addEventListener("click", (event) => {
        const button = event.target.closest("[data-equip-fit-type]");
        if (!button) return;
        state.equipFitType = button.dataset.equipFitType;
        renderEquipFit();
      });
    }

    if (els.equipFitCostTabs) {
      els.equipFitCostTabs.addEventListener("click", (event) => {
        const button = event.target.closest("[data-equip-fit-cost]");
        if (!button) return;
        state.equipFitCost = button.dataset.equipFitCost;
        renderEquipFit();
      });
    }

    if (els.equipFitSortTabs) {
      els.equipFitSortTabs.addEventListener("click", (event) => {
        const button = event.target.closest("[data-equip-fit-sort-option]");
        if (!button) return;
        const nextSort = button.dataset.equipFitSortOption;
        if (!nextSort || state.equipFitSort === nextSort) return;
        state.equipFitSort = nextSort;
        renderEquipFit();
      });
    }

    if (els.equipFitSearchInput) {
      els.equipFitSearchInput.addEventListener("input", (event) => {
        state.equipFitQuery = event.target.value.trim();
        renderEquipFit();
      });
    }

    if (els.equipFitGrid) {
      els.equipFitGrid.addEventListener("click", (event) => {
        const closeButton = event.target.closest("[data-equip-fit-close]");
        if (closeButton) {
          event.preventDefault();
          event.stopPropagation();
          state.equipFitExpanded = false;
          state.equipFitHeroQuery = "";
          renderEquipFit();
          return;
        }
        const copyButton = event.target.closest("[data-copy-code]");
        if (copyButton) {
          event.preventDefault();
          event.stopPropagation();
          copyLineupCode(copyButton.dataset.copyCode, copyButton);
          return;
        }
        if (event.target.closest("a, button:not([data-equip-fit-toggle])")) return;
        const row = event.target.closest(".equip-rank-row[data-equip-fit-key]");
        if (!row) return;
        toggleEquipFitItem(row.dataset.equipFitKey);
      });
      els.equipFitGrid.addEventListener("input", (event) => {
        const input = event.target.closest("[data-equip-rank-hero-search]");
        if (!input) return;
        const detailRow = input.closest(".equip-rank-detail-row[data-equip-fit-detail-key]");
        const itemKey = detailRow?.dataset.equipFitDetailKey || "";
        const item = equipFitItems.find((entry) => entry.key === itemKey);
        if (!detailRow || !item) return;
        const query = input.value.trim();
        state.equipFitHeroQuery = query;
        const heroEntries = filteredEquipFitHeroEntries(item.heroes, query);
        const heroGrid = detailRow.querySelector("[data-equip-rank-hero-grid]");
        if (heroGrid) heroGrid.innerHTML = equipFitHeroTable(heroEntries, item, query);
        const count = detailRow.querySelector("[data-equip-rank-hero-count]");
        if (count) {
          const total = Number(item.heroCount) || (item.heroes || []).length;
          count.textContent = query
            ? `匹配 ${heroEntries.length} / ${total} 位弈子数据`
            : `共 ${total} 位弈子数据`;
        }
      });
      els.equipFitGrid.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const row = event.target.closest(".equip-rank-row[data-equip-fit-key]");
        if (!row || event.target.closest("a, button")) return;
        event.preventDefault();
        toggleEquipFitItem(row.dataset.equipFitKey);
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
        const closeButton = event.target.closest("[data-lineup-close]");
        if (closeButton) {
          event.preventDefault();
          event.stopPropagation();
          state.expandedLineupId = "";
          renderLineups();
          return;
        }
        const tabButton = event.target.closest("[data-lineup-tab]");
        if (tabButton) {
          event.preventDefault();
          event.stopPropagation();
          state.lineupDetailTab = tabButton.dataset.lineupTab;
          renderLineups();
          return;
        }
        const equipUnitButton = event.target.closest("[data-lineup-equip-unit]");
        if (equipUnitButton) {
          event.preventDefault();
          event.stopPropagation();
          state.lineupEquipUnit = equipUnitButton.dataset.lineupEquipUnit;
          renderLineups();
          return;
        }
        const positionUnitButton = event.target.closest("[data-lineup-position-unit]");
        if (positionUnitButton) {
          event.preventDefault();
          event.stopPropagation();
          state.lineupPositionUnit = positionUnitButton.dataset.lineupPositionUnit;
          renderLineups();
          return;
        }
        const augmentRoundButton = event.target.closest("[data-lineup-aug-round]");
        if (augmentRoundButton) {
          event.preventDefault();
          event.stopPropagation();
          state.lineupAugmentRound = augmentRoundButton.dataset.lineupAugRound;
          renderLineups();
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

    if (els.heroGrid) {
      els.heroGrid.addEventListener("click", handleHeroActivate);
      els.heroGrid.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          const card = event.target.closest('a[href*="hero-detail.html"], [data-hero-drawer="1"], [data-hero-id]');
          if (card) {
            event.preventDefault();
            openHeroDetail(heroRefFromElement(card), card);
          }
        }
      });
    }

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
        const card = event.target.closest("[data-hex-id]");
        if (!card) return;
        hideHexPreview();
        openHexLineupModal(card.dataset.hexId, card);
      });
      els.hexGrid.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const card = event.target.closest("[data-hex-id]");
        if (!card) return;
        event.preventDefault();
        hideHexPreview();
        openHexLineupModal(card.dataset.hexId, card);
      });
      document.addEventListener("pointerdown", (event) => {
        if (!event.target.closest("[data-hex-id]")) hideHexPreview();
      });
      window.addEventListener("scroll", hideHexPreview, { passive: true });
      window.addEventListener("resize", hideHexPreview);
    }

    if (els.drawerContent) els.drawerContent.addEventListener("click", handleHeroActivate);
    if (els.resetFilters) els.resetFilters.addEventListener("click", resetFilters);
    if (els.resetHexFilters) els.resetHexFilters.addEventListener("click", resetHexFilters);
    if (els.drawerClose) els.drawerClose.addEventListener("click", closeDrawer);
    if (els.drawerBackdrop) els.drawerBackdrop.addEventListener("click", closeDrawer);
    if (els.sponsorTrigger) els.sponsorTrigger.addEventListener("click", openSponsorModal);
    if (els.sponsorClose) els.sponsorClose.addEventListener("click", () => closeSponsorModal(true));
    if (els.sponsorBackdrop) els.sponsorBackdrop.addEventListener("click", () => closeSponsorModal(true));
    if (els.emblemTrigger) els.emblemTrigger.addEventListener("click", openEmblemModal);
    if (els.emblemClose) els.emblemClose.addEventListener("click", () => closeEmblemModal(true));
    if (els.emblemBackdrop) els.emblemBackdrop.addEventListener("click", () => closeEmblemModal(true));
    if (els.hexLineupBackdrop) els.hexLineupBackdrop.addEventListener("click", () => closeHexLineupModal(true));
    if (els.hexLineupClose) els.hexLineupClose.addEventListener("click", () => closeHexLineupModal(true));
    if (els.hexLineupContent) {
      els.hexLineupContent.addEventListener("click", (event) => {
        const copyButton = event.target.closest("[data-copy-code]");
        if (copyButton) {
          event.preventDefault();
          event.stopPropagation();
          copyLineupCode(copyButton.dataset.copyCode, copyButton);
          return;
        }
        const openButton = event.target.closest("[data-hex-open-lineup]");
        if (!openButton) return;
        event.preventDefault();
        event.stopPropagation();
        openLineupFromHex(openButton.dataset.hexOpenLineup);
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && document.body.classList.contains("hex-lineup-open")) {
        closeHexLineupModal(true);
        return;
      }
      if (event.key === "Escape" && document.body.classList.contains("emblem-open")) {
        closeEmblemModal(true);
        return;
      }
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
    renderDataFreshness();
    renderEquipViewMeta();
    if (PAGE === "home") {
      renderSpotlight();
      renderNoteCategories();
      renderNotes();
      renderLineups();
      renderEmblemModule();
      renderHexTiers();
      renderHexPropertyFilters();
      renderHexes();
    } else if (PAGE === "heroes") {
      renderEquipFit();
      setEquipView(state.equipView, false);
    } else if (PAGE === "ranking") {
      renderHeroRankTiers();
      renderHeroRankCosts();
      renderHeroRank();
    }
    bindEvents();
    initNavHighlight();
    setRailExpanded(document.body.classList.contains("rail-expanded"));
  }

  init();
})();
