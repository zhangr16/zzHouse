(function () {
  "use strict";

  const data = window.JCC_DATA;
  if (!data) {
    document.body.innerHTML = '<p style="padding:40px;color:#fff">数据加载失败，请检查 assets/js/data.js。</p>';
    return;
  }

  const DATAJ = window.JCC_DATAJ_DATA || null;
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
      const datajItems = (djHero.equips || [])
        .map((equip) => djEquipById.get(String(equip.equipId)))
        .filter(Boolean)
        .map(datajItemObject);
      const seen = new Set(datajItems.map((item) => normalize(item.name)));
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
  const HERO_RANK_TIER_ORDER = ["S", "A", "B", "C", "D"];
  const HERO_RANK_COST_TABS = [
    { key: "all", label: "全部" },
    { key: "1", label: "1费" },
    { key: "2", label: "2费" },
    { key: "3", label: "3费" },
    { key: "4", label: "4费" },
    { key: "5-7", label: "5–7费" },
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
  const JCC_CODE_EXACT_ROSTER_THRESHOLD = 0.8;
  const JCC_CODE_CARRY_ROSTER_THRESHOLD = 0.5;
  const FAVORITE_COMPS_KEY = "jcc-favorite-lineups-v1";
  const DATAJ_WEB_API = "https://www.dataj.cc/api/web";
  const DATAJ_API_QUERY = `setId=19&gameVersion=${encodeURIComponent(DATAJ?.gameVersion || "19.2")}`;
  const POSITION_ROW_COUNT = 4;
  const POSITION_COL_COUNT = 7;
  const POSITION_MIN_SAMPLE = 20;
  const HEX_RARITIES = [
    { key: "all", label: "全部" },
    { key: "prismatic", label: "彩色", value: "棱彩" },
    { key: "gold", label: "金色", value: "黄金" },
    { key: "silver", label: "银色", value: "白银" },
  ];
  const HEX_ROUNDS = ["all", "2-1", "3-2", "4-2"];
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
    equipFitType: "all",
    equipFitCost: "all",
    equipFitSort: "score",
    equipFitQuery: "",
    equipFitKey: "",
    equipFitExpanded: false,
    lineupTier: "all",
    lineupQuery: "",
    lineupFavoritesOnly: false,
    expandedLineupId: "",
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
  const lineupCatalog = buildLineupCatalog();
  const jccLineupCodeCatalog = buildJccLineupCodeCatalog();
  attachJccLineupCodes(lineupCatalog, jccLineupCodeCatalog);
  const lineupMatchupProfiles = buildLineupMatchupProfiles();
  const lineupMatchupProfileById = new Map(
    lineupMatchupProfiles.map((profile) => [String(profile.lineup.clusterId), profile])
  );
  const equipFitSnapshot = window.JCC_EQUIP_FIT_DATA || { meta: {}, items: [] };
  const equipFitItemByKey = new Map((equipFitSnapshot.items || []).map((item) => [item.key, item]));
  const equipFitItems = buildEquipFitItems();
  const specialEquipTypeByNorm = new Map();
  ((DATAJ && DATAJ.specialEquips) || []).forEach((item) => {
    if (!item?.name || !item.type) return;
    specialEquipTypeByNorm.set(normalize(item.name), item.type);
  });
  (equipFitSnapshot.items || []).forEach((item) => {
    if (!item?.name || !item.type) return;
    specialEquipTypeByNorm.set(normalize(item.name), item.type);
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
  const lineupPositionCache = new Map();
  const lineupPositionPending = new Map();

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
      updatePill.title = displayDate ? `点击同步 DataJ 最新数据 · 当前为 ${displayDate} 数据` : "点击同步 DataJ 最新数据";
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
      const minSample = Number.isFinite(Number(lineup.minSample)) ? Number(lineup.minSample) : 50;
      const version = lineup.gameVersion || data.meta?.datajVersion || "19.2";
      lineupSourceNote.innerHTML = `<i></i>数据口径：${escapeHtml(lineupDate)} · 金铲铲 S19 版本 ${escapeHtml(version)} · ${escapeHtml(formatInteger(lineup.battleCount))} 局样本；展示样本量 ≥ ${escapeHtml(minSample)} 的 ${escapeHtml(compCount)} 套阵容（原始 ${escapeHtml(rawCount)} 套，过滤 ${escapeHtml(excluded)} 套低样本）。评级按梯度分档，默认展示全部阵容并按前四率排序；阵容码随阵容数据直接提供；收藏保存在本机浏览器。`;
    }

    const lineupDescription = document.querySelector("#lineupDescription");
    if (lineupDescription) {
      const version = lineup?.gameVersion || DATAJ?.gameVersion || data.meta?.datajVersion || "19.2";
      lineupDescription.textContent = `按金铲铲 S19 版本 ${version} 的真实对局样本前四率从高到低排列，采用 S/A/B/C/D 评级分组展示；展开阵容可查看完整阵容与站位图，阵容码可直接复制。`;
    }

    const equipSourceNote = document.querySelector("#equipSourceNote");
    if (equipSourceNote && DATAJ) {
      const equipDate = String(DATAJ.updatedAt || updatedAt).replace(/[-/]/g, ".");
      const version = DATAJ.gameVersion || data.meta?.datajVersion || "19.2";
      const battleCount = formatInteger(DATAJ.battleCount);
      const versionLabel = document.querySelector("#equipStatsVersion");
      const battleLabel = document.querySelector("#equipStatsBattleCount");
      if (versionLabel) versionLabel.textContent = version;
      if (battleLabel) battleLabel.textContent = `${battleCount} 局`;
      equipSourceNote.textContent = `数据口径：金铲铲 S19 版本 ${version}（${equipDate}，${formatInteger(DATAJ.battleCount)} 局）装备适配弈子统计；每件装备优先展示评级靠前的适配弈子，选择费用后展示该费用段头部组合。`;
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

  function finiteNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function parseBoardPosition(raw) {
    const match = String(raw || "").trim().match(/^(\d+)\s*,\s*(\d+)$/);
    if (!match) return null;
    const row = Number(match[1]);
    const col = Number(match[2]);
    if (row < 1 || row > POSITION_ROW_COUNT || col < 1 || col > POSITION_COL_COUNT) return null;
    return { row, col, key: `${row},${col}` };
  }

  function lineupHeroDatajId(hero) {
    const localHero = heroById.get(String(hero?.id || ""));
    return String(
      hero?.datajHeroId ||
        localHero?.datajHeroId ||
        (DATAJ && DATAJ.heroes && hero?.key ? DATAJ.heroes[hero.key]?.datajHeroId : "") ||
        ""
    );
  }

  function lineupHeroHref(hero) {
    const params = new URLSearchParams();
    if (hero?.id) params.set("hero", String(hero.id));
    if (hero?.key) params.set("key", String(hero.key));
    const datajHeroId = lineupHeroDatajId(hero);
    if (datajHeroId) params.set("dataj", datajHeroId);
    if (isMiniApp) params.set("miniapp", "1");
    return `hero-detail.html?${params.toString()}`;
  }

  function heroDetailAttrs(hero, customTitle = "") {
    const name = hero?.name || "棋子";
    const title = customTitle || `查看${name}详情页`;
    const heroId = hero?.id ? ` data-hero-id="${escapeHtml(hero.id)}"` : "";
    const heroKey = hero?.key ? ` data-hero-key="${escapeHtml(hero.key)}"` : "";
    const datajHeroId = lineupHeroDatajId(hero);
    const dataj = datajHeroId ? ` data-dataj-hero-id="${escapeHtml(datajHeroId)}"` : "";
    return `href="${escapeHtml(lineupHeroHref(hero))}" data-hero-drawer="1"${heroId}${heroKey}${dataj} title="${escapeHtml(title)}" aria-label="查看${escapeHtml(name)}详情页"`;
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
              lineup.gameCode,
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
    const hasPageDetail = Boolean(heroById.has(String(hero.id)) || lineupHeroDatajId(hero));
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
    const hasPageDetail = Boolean(heroById.has(String(hero.id)) || lineupHeroDatajId(hero));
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

  function lineupCodeFor(lineup) {
    return String(lineup?.gameCode || lineup?.jccCodeMatch?.strategy?.code || "").trim();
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
    const canOpen = Boolean(
      hero && (heroById.has(String(hero.id || "")) || lineupHeroDatajId(hero))
    );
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
      DATAJ?.gameVersion ||
      data.meta?.datajVersion ||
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

  function fetchDataJJson(path) {
    if (typeof window.fetch !== "function") return Promise.reject(new Error("fetch unavailable"));
    const controller = typeof window.AbortController === "function" ? new window.AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 14000) : 0;
    return window
      .fetch(`${DATAJ_WEB_API}${path}`, { mode: "cors", signal: controller?.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .finally(() => {
        if (timer) window.clearTimeout(timer);
      });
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

  function aggregateHeroPositions(builds, hero) {
    const targetId = lineupHeroDatajId(hero);
    const empty = {
      metricKey: "",
      metricLabel: "",
      higherIsBetter: true,
      cellMap: new Map(),
      cells: [],
      bestKey: "",
      totalSamples: 0,
      totalBuilds: 0,
      trustSamples: POSITION_MIN_SAMPLE,
      min: 0,
      max: 0,
    };
    if (!targetId || !builds.length) return empty;

    const matched = builds
      .map((build) => {
        const unit = build.heroes.find((entry) => String(entry.heroBaseId) === targetId);
        const position = parseBoardPosition(unit?.position);
        return position ? { build, position } : null;
      })
      .filter(Boolean);
    if (!matched.length) return empty;

    const poolWith = (field, minSample = 1) =>
      matched.filter((entry) => entry.build.sampleCount >= minSample && finiteNumber(entry.build[field]) !== null);
    let selected = poolWith("top4Rate", POSITION_MIN_SAMPLE);
    let metricKey = "top4Rate";
    let metricLabel = "前四率";
    let higherIsBetter = true;
    if (!selected.length) {
      selected = poolWith("winRate", POSITION_MIN_SAMPLE);
      metricKey = "winRate";
      metricLabel = "回合胜率";
    }
    if (!selected.length) {
      selected = poolWith("avgPlacement", 1);
      metricKey = "avgPlacement";
      metricLabel = "平均名次";
      higherIsBetter = false;
    }
    if (!selected.length) {
      selected = matched;
      metricKey = "samples";
      metricLabel = "构筑样本";
    }

    const cellMap = new Map();
    selected.forEach(({ build, position }) => {
      let cell = cellMap.get(position.key);
      if (!cell) {
        cell = {
          key: position.key,
          row: position.row,
          col: position.col,
          samples: 0,
          builds: 0,
          metricSum: 0,
          metricWeight: 0,
          top4Sum: 0,
          top4Weight: 0,
          topSum: 0,
          topWeight: 0,
          winSum: 0,
          winWeight: 0,
          avgSum: 0,
          avgWeight: 0,
        };
        cellMap.set(position.key, cell);
      }
      cell.samples += build.sampleCount;
      cell.builds += 1;
      const primary = finiteNumber(build[metricKey]);
      if (primary !== null && metricKey !== "samples") {
        cell.metricSum += primary * build.sampleCount;
        cell.metricWeight += build.sampleCount;
      }
      if (build.top4Rate !== null) {
        cell.top4Sum += build.top4Rate * build.sampleCount;
        cell.top4Weight += build.sampleCount;
      }
      if (build.topRate !== null) {
        cell.topSum += build.topRate * build.sampleCount;
        cell.topWeight += build.sampleCount;
      }
      if (build.winRate !== null) {
        cell.winSum += build.winRate * build.sampleCount;
        cell.winWeight += build.sampleCount;
      }
      if (build.avgPlacement !== null) {
        cell.avgSum += build.avgPlacement * build.sampleCount;
        cell.avgWeight += build.sampleCount;
      }
    });

    const cells = Array.from(cellMap.values()).map((cell) => ({
      ...cell,
      value: metricKey === "samples" ? cell.samples : weightedValue(cell.metricSum, cell.metricWeight),
      top4: weightedValue(cell.top4Sum, cell.top4Weight),
      top: weightedValue(cell.topSum, cell.topWeight),
      win: weightedValue(cell.winSum, cell.winWeight),
      avg: weightedValue(cell.avgSum, cell.avgWeight),
    }));
    const enrichedCellMap = new Map(cells.map((cell) => [cell.key, cell]));
    const ranked = cells.filter((cell) => cell.value !== null);
    const values = ranked.map((cell) => cell.value);
    const totalSamples = cells.reduce((sum, cell) => sum + cell.samples, 0);
    const trustSamples = Math.max(POSITION_MIN_SAMPLE, Math.floor(totalSamples * 0.06));
    const best = ranked
      .slice()
      .sort((a, b) => {
        const trustDiff = Number(b.samples >= trustSamples) - Number(a.samples >= trustSamples);
        if (trustDiff) return trustDiff;
        return (higherIsBetter ? b.value - a.value : a.value - b.value) || b.samples - a.samples;
      })[0];

    return {
      metricKey,
      metricLabel,
      higherIsBetter,
      cellMap: enrichedCellMap,
      cells,
      bestKey: best?.key || "",
      totalSamples,
      totalBuilds: selected.length,
      trustSamples,
      min: values.length ? Math.min(...values) : 0,
      max: values.length ? Math.max(...values) : 0,
    };
  }

  function formatPositionValue(value, metricKey) {
    if (!Number.isFinite(Number(value))) return "--";
    const number = Number(value);
    if (metricKey === "samples") return formatCount(number);
    if (metricKey === "avgPlacement") return number.toFixed(2);
    return `${number.toFixed(1)}%`;
  }

  function lineupHeroRoleLabel(lineup, hero) {
    if (!hero) return "弈子";
    if (String(hero.key) === String(lineup.carry?.key || "")) return "主 C";
    if (String(hero.key) === String(lineup.tank?.key || "")) return "主坦";
    if (hero.isSubCarry) return "副 C";
    if (hero.isCore) return "核心";
    return "弈子";
  }

  function lineupRolePriority(roleLabel) {
    if (roleLabel === "主 C") return 0;
    if (roleLabel === "主坦") return 1;
    if (roleLabel === "副 C") return 2;
    if (roleLabel === "核心") return 3;
    return 4;
  }

  function lineupRelevantBuilds(lineup, builds) {
    const list = (Array.isArray(builds) ? builds : []).filter(Boolean);
    if (!list.length) return [];
    const rosterSize = Array.isArray(lineup.roster) ? lineup.roster.length : 0;
    if (!rosterSize) return list;
    const targetSize = Math.min(10, Math.max(1, rosterSize));
    const exact = list.filter((build) => Number(build.peopleNum) === targetSize);
    if (exact.length) return exact;
    const distances = list.map((build) => Math.abs((Number(build.peopleNum) || targetSize) - targetSize));
    const minDistance = Math.min(...distances);
    return list.filter((build, index) => distances[index] === minDistance);
  }

  function lineupHeroPositionEntries(lineup, builds) {
    const roster = Array.isArray(lineup.roster) ? lineup.roster : [];
    const scopedBuilds = lineupRelevantBuilds(lineup, builds);
    return roster
      .map((hero, index) => {
        const targetId = lineupHeroDatajId(hero);
        const hasScopedSamples = Boolean(
          targetId &&
            scopedBuilds.some((build) => build.heroes.some((unit) => String(unit.heroBaseId) === targetId))
        );
        return {
          hero,
          index,
          roleLabel: lineupHeroRoleLabel(lineup, hero),
          stats: aggregateHeroPositions(hasScopedSamples ? scopedBuilds : builds, hero),
        };
      })
      .sort((a, b) => {
        const priorityDiff = lineupRolePriority(a.roleLabel) - lineupRolePriority(b.roleLabel);
        if (priorityDiff) return priorityDiff;
        const costDiff = (Number(b.hero.cost) || 0) - (Number(a.hero.cost) || 0);
        if (costDiff) return costDiff;
        return a.index - b.index;
      });
  }

  function lineupPositionCellsByRank(stats) {
    if (!stats || !Array.isArray(stats.cells)) return [];
    const trustSamples = stats.trustSamples || POSITION_MIN_SAMPLE;
    return stats.cells
      .filter((cell) => cell && cell.value !== null && Number.isFinite(Number(cell.value)))
      .slice()
      .sort((a, b) => {
        const trustDiff = Number(b.samples >= trustSamples) - Number(a.samples >= trustSamples);
        if (trustDiff) return trustDiff;
        const valueDiff = stats.higherIsBetter
          ? Number(b.value) - Number(a.value)
          : Number(a.value) - Number(b.value);
        return valueDiff || b.samples - a.samples;
      })
      .map((cell) => cell.key);
  }

  function lineupPreferredPosition(hero, roleLabel, stats) {
    const fromStats = parseBoardPosition(stats?.bestKey);
    if (fromStats) return fromStats;
    const fromHero = parseBoardPosition(hero?.position);
    if (fromHero) return fromHero;
    if (roleLabel === "主坦") return { row: 1, col: 4, key: "1,4" };
    if (roleLabel === "主 C" || roleLabel === "副 C") return { row: 4, col: 4, key: "4,4" };
    return { row: 2, col: 4, key: "2,4" };
  }

  function nearestFreeBoardPosition(preferred, occupied) {
    const anchor = preferred || { row: 4, col: 4 };
    let best = null;
    for (let row = 1; row <= POSITION_ROW_COUNT; row += 1) {
      for (let col = 1; col <= POSITION_COL_COUNT; col += 1) {
        const key = `${row},${col}`;
        if (occupied.has(key)) continue;
        const distance = Math.abs(row - anchor.row) * 1.15 + Math.abs(col - anchor.col);
        const centerDistance = Math.abs(col - 4);
        if (
          !best ||
          distance < best.distance - 1e-9 ||
          (Math.abs(distance - best.distance) < 1e-9 && centerDistance < best.centerDistance)
        ) {
          best = { row, col, key, distance, centerDistance };
        }
      }
    }
    return best;
  }

  function buildLineupTeamFormation(entries) {
    const occupied = new Map();
    return entries
      .map(({ hero, roleLabel, stats }) => {
        const preferred = lineupPreferredPosition(hero, roleLabel, stats);
        const declared = parseBoardPosition(hero?.position);
        const candidateKeys = [];
        const addCandidate = (key) => {
          if (key && !candidateKeys.includes(key)) candidateKeys.push(key);
        };
        addCandidate(stats?.bestKey);
        lineupPositionCellsByRank(stats).forEach(addCandidate);
        addCandidate(declared?.key);

        let position = null;
        for (const key of candidateKeys) {
          if (occupied.has(key)) continue;
          position = parseBoardPosition(key);
          if (position) break;
        }
        if (!position) position = nearestFreeBoardPosition(preferred, occupied);
        if (!position) return null;

        const stat = stats?.cellMap?.get(position.key) || null;
        const placement = {
          hero,
          roleLabel,
          position,
          stat,
          stats,
          isBest: Boolean(stats?.bestKey && stats.bestKey === position.key),
        };
        occupied.set(position.key, placement);
        return placement;
      })
      .filter(Boolean);
  }

  function lineupPositionHeat(stat, stats) {
    if (!stat || !stats) return 0;
    const rawNormalized =
      stats.max === stats.min || stat.value === null
        ? 0.68
        : 0.3 + ((stat.value - stats.min) / (stats.max - stats.min)) * 0.7;
    const lowSample = stats.cells.length > 1 && stat.samples < stats.trustSamples;
    const confidence = lowSample ? Math.max(0.25, stat.samples / Math.max(stats.trustSamples, 1)) : 1;
    return rawNormalized * (0.55 + confidence * 0.45);
  }

  function lineupTeamRoleMark(roleLabel) {
    if (roleLabel === "主 C") return "C";
    if (roleLabel === "主坦") return "坦";
    if (roleLabel === "副 C") return "副";
    if (roleLabel === "核心") return "核";
    return "";
  }

  function lineupTeamPositionCell(placement) {
    if (!placement) return `<div class="lineup-team-cell is-empty" aria-hidden="true"></div>`;
    const { hero, roleLabel, position, stat, stats, isBest } = placement;
    const openable = Boolean(heroById.has(String(hero.id)) || lineupHeroDatajId(hero));
    const avatar = hero.img
      ? `<span class="lineup-team-avatar"><img src="${escapeHtml(hero.img)}" alt="" loading="lazy"></span>`
      : `<span class="lineup-team-avatar is-fallback" aria-hidden="true">${escapeHtml((hero.name || "?").slice(0, 1))}</span>`;
    const titleLines = [`${roleLabel} ${hero.name} · ${position.row}排${position.col}列`];
    if (stat) {
      titleLines.push(`${stats.metricLabel} ${formatPositionValue(stat.value, stats.metricKey)}`);
      if (stat.top4 !== null) titleLines.push(`前四率 ${formatPercent(stat.top4)}`);
      if (stat.top !== null) titleLines.push(`登顶率 ${formatPercent(stat.top)}`);
      if (stat.win !== null) titleLines.push(`回合胜率 ${formatPercent(stat.win)}`);
      titleLines.push(`样本 ${formatInteger(stat.samples)} · ${stat.builds} 套构筑`);
    } else {
      titleLines.push("暂无位置样本，按推荐/初始站位展示");
    }
    const title = titleLines.join("\n");
    const classes = ["lineup-team-cell", "has-unit"];
    if (roleLabel === "主 C") classes.push("is-carry");
    else if (roleLabel === "主坦") classes.push("is-tank");
    if (stat) classes.push("has-data");
    if (isBest) classes.push("is-best");
    const style = stat ? ` style="--position-heat:${lineupPositionHeat(stat, stats).toFixed(2)}"` : "";
    const roleMark = lineupTeamRoleMark(roleLabel);
    const unit = openable
      ? `<a class="lineup-team-unit" ${heroDetailAttrs(hero, `${title.replace(/\n/g, " · ")} · 查看详情页`)}>${avatar}</a>`
      : `<span class="lineup-team-unit">${avatar}</span>`;
    return `
      <div class="${classes.join(" ")}"${style} title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">
        ${unit}${roleMark ? `<em>${escapeHtml(roleMark)}</em>` : ""}
      </div>`;
  }

  function lineupTeamPositionBoard(lineup, entries) {
    const placements = buildLineupTeamFormation(entries);
    const cellMap = new Map(placements.map((placement) => [placement.position.key, placement]));
    const rows = [];
    for (let row = 1; row <= POSITION_ROW_COUNT; row += 1) {
      const cells = [];
      for (let col = 1; col <= POSITION_COL_COUNT; col += 1) {
        cells.push(lineupTeamPositionCell(cellMap.get(`${row},${col}`) || null));
      }
      rows.push(
        `<div class="lineup-hex-row${row % 2 === 0 ? " is-right" : ""}" role="row">${cells.join("")}</div>`
      );
    }
    return `
      <div class="lineup-position-frame lineup-team-position-frame">
        <span class="position-axis">前排</span>
        <div class="lineup-position-board lineup-team-board" role="grid" aria-label="${escapeHtml(lineup.title)} 4×7 全队站位图">${rows.join("")}</div>
        <span class="position-axis">后排</span>
      </div>`;
  }

  function lineupPositionAnalysis(lineup, cached) {
    if (!cached) return lineupHeroPositionEntries(lineup, []);
    if (!cached.analysis) {
      cached.analysis = lineupHeroPositionEntries(lineup, cached.builds || []);
    }
    return cached.analysis;
  }

  function lineupPositionMetricSummary(entries) {
    const labels = Array.from(new Set(entries.map((entry) => entry.stats?.metricLabel).filter(Boolean)));
    if (!labels.length) return "前四率";
    return labels.length === 1 ? labels[0] : "综合指标";
  }

  function lineupTeamPositionContent(lineup) {
    const cached = lineupPositionCache.get(String(lineup.clusterId));
    const builds = cached?.builds || [];
    const entries = lineupPositionAnalysis(lineup, cached);
    const totalBuilds = builds.length;
    const metricLabel = lineupPositionMetricSummary(entries);
    let note = "初始站位 · 正在读取真实样本";
    if (cached) {
      if (totalBuilds) note = `真实构筑加权 · ${metricLabel} · 点击头像看详情`;
      else if (cached.error) note = "样本未取到 · 当前显示初始站位";
      else note = "暂无站位样本 · 当前显示初始站位";
    }
    return `
      <header class="lineup-team-position-head">
        <div>
          <h4>全队站位图</h4>
          <p>${escapeHtml(note)}</p>
        </div>
        <span class="lineup-position-total">${lineup.roster.length} 人</span>
      </header>
      ${lineupTeamPositionBoard(lineup, entries)}`;
  }

  function lineupTeamPositionCard(lineup) {
    return `
      <aside class="lineup-team-position" data-lineup-team-position="${escapeHtml(lineup.clusterId)}">
        ${lineupTeamPositionContent(lineup)}
      </aside>`;
  }

  function updateLineupPositionPanels(lineup) {
    const clusterId = String(lineup.clusterId);
    document.querySelectorAll("[data-lineup-team-position]").forEach((panel) => {
      if (panel.dataset.lineupTeamPosition === clusterId) panel.innerHTML = lineupTeamPositionContent(lineup);
    });
  }

  function ensureLineupPositionData(lineup) {
    const key = String(lineup.clusterId);
    if (lineupPositionCache.has(key)) return Promise.resolve(lineupPositionCache.get(key));
    if (lineupPositionPending.has(key)) return lineupPositionPending.get(key);

    const request = fetchDataJJson(`/comp/${encodeURIComponent(key)}/battle-builds?${DATAJ_API_QUERY}`)
      .then((payload) => {
        const entry = {
          builds: flattenBattleBuilds(Array.isArray(payload?.data) ? payload.data : []),
          error: false,
          analysis: null,
        };
        lineupPositionCache.set(key, entry);
        updateLineupPositionPanels(lineup);
        return entry;
      })
      .catch(() => {
        const entry = { builds: [], error: true, analysis: null };
        lineupPositionCache.set(key, entry);
        updateLineupPositionPanels(lineup);
        return entry;
      })
      .finally(() => {
        lineupPositionPending.delete(key);
      });
    lineupPositionPending.set(key, request);
    return request;
  }

  function hydrateExpandedLineupPositions() {
    if (!state.expandedLineupId) return;
    const detail = els.lineupGrid?.querySelector(`[data-lineup-detail="${state.expandedLineupId}"]`);
    if (!detail) return;
    const lineup = lineupCatalog.find((item) => String(item.clusterId) === state.expandedLineupId);
    if (lineup) ensureLineupPositionData(lineup);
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
                data-copy-label="码" data-copied-label="✓" aria-label="复制${escapeHtml(lineup.title)}阵容码" title="复制阵容码">码</button>`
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
                      data-copy-label="复制阵容码" data-copied-label="已复制 ✓">复制阵容码</button>`
                  : ""
              }
              <button class="lineup-detail-close" type="button" data-lineup-close="${escapeHtml(lineup.clusterId)}" aria-label="收起${escapeHtml(lineup.title)}详情" title="收起">×</button>
            </div>
          </div>
          <div class="lineup-detail-traits">${traits}</div>
          <div class="lineup-detail-roster">${lineup.roster.map((hero) => lineupDetailUnit(lineup, hero)).join("")}</div>
          <span class="lineup-code-status" role="status"></span>
          <div class="lineup-detail-body">
            ${lineupTeamPositionCard(lineup)}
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
    const groups = LINEUP_TIER_ORDER.map((tier) => ({
      tier,
      lineups: lineups.filter((lineup) => lineup.tier === tier),
    })).filter((group) => group.lineups.length);
    els.lineupGrid.innerHTML = groups.map((group) => lineupTierRow(group.tier, group.lineups)).join("");
    els.lineupGrid.hidden = lineups.length === 0;
    hydrateExpandedLineupPositions();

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
        if (status) status.textContent = "阵容码已复制，可前往金铲铲阵容工具导入。";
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
      const datajHeroId = lineupHeroDatajId(hero);
      if (datajHeroId) els.spotlightLink.dataset.datajHeroId = datajHeroId;
      else delete els.spotlightLink.dataset.datajHeroId;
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
    return /纹章|转职/.test([item.name, item.datajName, item.localName].filter(Boolean).join(" "));
  }

  function buildEmblemCatalog() {
    if (!DATAJ) return [];
    const catalog = new Map();
    Object.values(DATAJ.items || {}).forEach((item) => {
      if (!isEmblemEquipment(item)) return;
      const key = String(item.equipId || item.id || "");
      if (!key) return;
      catalog.set(key, {
        ...item,
        key,
        type: "emblem",
        typeLabel: "纹章",
        datajComps: [],
      });
    });
    (DATAJ.specialEquips || []).forEach((item) => {
      if (!isEmblemEquipment(item)) return;
      const key = String(item.equipId || item.id || "");
      if (!key) return;
      const existing = catalog.get(key) || {};
      catalog.set(key, {
        ...existing,
        ...item,
        key,
        type: "emblem",
        typeLabel: "纹章",
        datajComps: Array.isArray(item.datajComps) ? item.datajComps : existing.datajComps || [],
      });
    });
    return Array.from(catalog.values()).sort(
      (a, b) => (b.top4 || 0) - (a.top4 || 0) || (b.count || 0) - (a.count || 0)
    );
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
    const hasPageDetail = Boolean(heroById.has(String(hero.id)) || lineupHeroDatajId(hero));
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
        [item.name, item.localName, item.datajName].filter(Boolean).forEach((name) => {
          const key = normalize(name);
          if (!datajItemByNorm.has(key)) datajItemByNorm.set(key, item);
        });
      });
    }
    const datajSpecialByNorm = new Map(
      ((DATAJ && DATAJ.specialEquips) || []).map((item) => [normalize(item.name), item])
    );
    const localItemByKey = new Map((data.items || []).map((item) => [String(item.key || ""), item]));
    const EQUIP_FIT_TIER_RANK = { "S+": 6, S: 5, A: 4, B: 3, C: 2, D: 1 };
    const heroLineupBuilds = new Map();
    lineupCatalog.forEach((lineup) => {
      (lineup.builds || []).forEach((build) => {
        if (!build.unitKey || !Array.isArray(build.items) || !build.items.length) return;
        if (!heroLineupBuilds.has(String(build.unitKey))) heroLineupBuilds.set(String(build.unitKey), []);
        heroLineupBuilds.get(String(build.unitKey)).push({ build, lineup });
      });
    });

    const itemMatchesCurrent = (item, currentItem) => {
      if (!item) return false;
      const currentId = String(
        currentItem?.equipId || currentItem?.datajEquipId || currentItem?.id || ""
      );
      const itemId = String(item.datajEquipId || item.equipId || item.id || "");
      if (currentId && itemId && currentId === itemId) return true;
      const currentNames = [currentItem?.name, currentItem?.datajName, currentItem?.localName]
        .filter(Boolean)
        .map((value) => normalize(value));
      const itemNames = [item.name, item.localName, item.datajName]
        .filter(Boolean)
        .map((value) => normalize(value));
      return currentNames.some((name) => itemNames.includes(name));
    };

    const findHeroLineupBuildItems = (hero, currentItem) => {
      const candidates = (heroLineupBuilds.get(String(hero?.key || "")) || []).filter(({ build }) =>
        build.items.some((item) => itemMatchesCurrent(item, currentItem))
      );
      if (!candidates.length) return null;
      candidates.sort(
        (a, b) =>
          (EQUIP_FIT_TIER_RANK[String(b.lineup.tier || "").toUpperCase()] || 0) -
            (EQUIP_FIT_TIER_RANK[String(a.lineup.tier || "").toUpperCase()] || 0) ||
          Number(b.lineup.count || 0) - Number(a.lineup.count || 0) ||
          Number(b.build.items.length || 0) - Number(a.build.items.length || 0) ||
          Number(a.lineup.lineupRank || 999) - Number(b.lineup.lineupRank || 999)
      );
      return candidates[0].build.items;
    };

    const equipHeroBuildItems = (hero, currentItem, buildItems = null) => {
      const currentNameKeys = new Set(
        [currentItem?.name, currentItem?.datajName, currentItem?.localName]
          .filter(Boolean)
          .map((value) => normalize(value))
      );
      const currentId = String(currentItem?.equipId || currentItem?.datajEquipId || currentItem?.id || "");
      const current = {
        id: currentId,
        key: currentItem?.key || `DJ_${currentId}`,
        name: currentItem?.name || "",
        icon: currentItem?.icon || currentItem?.picture || "",
        top4: currentItem?.top4,
        win: currentItem?.win,
        count: currentItem?.count,
        place: currentItem?.avg ?? currentItem?.place,
        isCurrent: true,
      };
      const resolvedBuild = (Array.isArray(buildItems) ? buildItems : [])
        .filter((item) => item && (item.name || item.localName || item.datajName))
        .map((item) => ({
          ...item,
          id: String(item.datajEquipId || item.equipId || item.id || ""),
          name: item.name || item.localName || item.datajName || "",
          icon: item.icon || item.picture || "",
        }));
      if (resolvedBuild.length) {
        let currentMarked = false;
        const merged = resolvedBuild.map((item) => {
          const isCurrent = !currentMarked && itemMatchesCurrent(item, currentItem);
          if (isCurrent) currentMarked = true;
          return { ...item, isCurrent };
        });
        if (!currentMarked) merged.unshift({ ...current, isCurrent: true });
        return merged.slice(0, 3);
      }
      let skippedCurrent = false;
      const others = (hero.items || [])
        .filter((item) => {
          if (!item || !item.name) return false;
          const matchesCurrent =
            (currentId && String(item.id || "") === currentId) ||
            currentNameKeys.has(normalize(item.name));
          if (matchesCurrent && !skippedCurrent) {
            skippedCurrent = true;
            return false;
          }
          return true;
        })
        .slice()
        .sort(
          (a, b) =>
            (Number(b.win) || 0) - (Number(a.win) || 0) ||
            (Number(b.top4) || 0) - (Number(a.top4) || 0) ||
            (Number(b.count) || 0) - (Number(a.count) || 0)
        )
        .slice(0, 2)
        .map((item) => ({ ...item, isCurrent: false }));
      return [current, ...others].filter((item) => item.name);
    };

    const dedupeHeroEntries = (entries) => {
      const seen = new Set();
      return entries.filter((entry) => {
        if (!entry) return false;
        const key = String(entry.key || entry.id || normalize(entry.hero?.name || ""));
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    };

    const buildEquipHeroEntries = (djItem, currentItem) => {
      if (!djItem || !Array.isArray(djItem.equipHeroes)) return [];
      return dedupeHeroEntries(
        djItem.equipHeroes
          .map((row) => {
            if (!Array.isArray(row) || !row.length) return null;
            const hero = resolveDataJLocalHero({ datajHeroId: String(row[0]), heroName: row[1] });
            if (!hero) return null;
            const count = Number(row[3]) || 0;
            const top4 = Number(row[4]);
            const win = Number(row[5]);
            const place = Number(row[6]);
            return {
              id: hero.id,
              key: hero.key,
              hero,
              cost: Number(hero.cost) || Number(row[2]),
              count,
              rating: String(row[7] || "").toUpperCase(),
              placementDelta: row[8],
              stats: {
                count,
                top4: Number.isFinite(top4) ? top4 : null,
                win: Number.isFinite(win) ? win : null,
                place: Number.isFinite(place) ? place : null,
              },
              recommendedItems: equipHeroBuildItems(
                hero,
                currentItem,
                findHeroLineupBuildItems(hero, currentItem)
              ),
            };
          })
          .filter(Boolean)
      );
    };

    const buildFallbackHeroEntries = (heroRefs, currentItem, limit = 5) =>
      dedupeHeroEntries(
        (heroRefs || [])
          .map((heroRef) => {
            const hero = resolveDataJLocalHero({ datajHeroId: heroRef.datajHeroId, heroName: heroRef.name });
            if (!hero) return null;
            return {
              id: hero.id,
              key: hero.key,
              hero,
              cost: hero.cost,
              count: Number(heroRef.count) || 0,
              rating: "",
              stats: { count: Number(heroRef.count) || 0, top4: hero.stats?.top4, win: hero.stats?.win, place: hero.stats?.place },
              recommendedItems: equipHeroBuildItems(
                hero,
                currentItem,
                findHeroLineupBuildItems(hero, currentItem)
              ),
            };
          })
          .filter(Boolean)
      )
        .slice(0, limit);

    const ARTIFACT_COMP_LIMIT = 4;
    const ARTIFACT_TIER_SCORE = { S: 5, A: 4, B: 3, C: 2, D: 1 };
    const ARTIFACT_MATCH_SCORE = { carry: 3, core: 2, roster: 1 };

    const buildArtifactLineupComps = (heroes, officialComps = []) => {
      const official = [];
      const seenCompIds = new Set();
      (officialComps || []).forEach((comp) => {
        const compId = String(comp?.compId || comp?.lineup?.clusterId || "");
        if (!compId || seenCompIds.has(compId)) return;
        seenCompIds.add(compId);
        official.push(comp);
      });
      if (official.length >= ARTIFACT_COMP_LIMIT) return official.slice(0, ARTIFACT_COMP_LIMIT);

      const adaptedHeroRank = new Map();
      const ratedHeroes = (heroes || []).filter((entry) => String(entry?.rating || "").trim());
      const adaptedPool = ratedHeroes.length >= 2 ? ratedHeroes : heroes || [];
      adaptedPool.forEach((entry) => {
        const key = String(entry?.key || entry?.hero?.key || "");
        if (!key || adaptedHeroRank.has(key) || adaptedHeroRank.size >= 6) return;
        adaptedHeroRank.set(key, adaptedHeroRank.size);
      });
      if (!adaptedHeroRank.size) return official;

      const candidates = lineupCatalog
        .map((lineup) => {
          const clusterId = String(lineup?.clusterId || "");
          if (!clusterId || seenCompIds.has(clusterId)) return null;
          const carryKey = String(lineup.carry?.key || "");
          let match = null;
          if (adaptedHeroRank.has(carryKey)) {
            match = {
              heroKey: carryKey,
              heroRank: adaptedHeroRank.get(carryKey),
              matchType: "carry",
              priority: 0,
            };
          } else {
            (lineup.roster || []).forEach((hero) => {
              const heroKey = String(hero.key || "");
              if (!adaptedHeroRank.has(heroKey)) return;
              const isCore = Boolean(hero.isCore || hero.isSubCarry);
              const candidate = {
                heroKey,
                heroRank: adaptedHeroRank.get(heroKey),
                matchType: isCore ? "core" : "roster",
                priority: isCore ? 1 : 2,
              };
              if (
                !match ||
                candidate.priority < match.priority ||
                (candidate.priority === match.priority && candidate.heroRank < match.heroRank)
              ) {
                match = candidate;
              }
            });
          }
          if (!match) return null;

          const matchedHero = (lineup.roster || []).find((hero) => String(hero.key || "") === match.heroKey);
          if (!matchedHero) return null;
          const matchedBuild = (lineup.builds || []).find((build) => String(build.unitKey || "") === match.heroKey);
          const tier = String(lineup.tier || "D").toUpperCase();
          const matchLabel = match.matchType === "carry" ? "主 C" : match.matchType === "core" ? "核心适配" : "阵中适配";
          const score =
            (ARTIFACT_TIER_SCORE[tier] || 0) * 2 +
            (ARTIFACT_MATCH_SCORE[match.matchType] || 0) +
            Math.max(0, 6 - match.heroRank) * 0.2;

          return {
            score,
            priority: match.priority,
            heroRank: match.heroRank,
            comp: {
              compId: clusterId,
              name: lineup.title,
              tier,
              count: lineup.count,
              pick: null,
              avg: lineup.avg,
              top4: lineup.top4,
              win: lineup.win,
              delta: null,
              derived: true,
              matchType: match.matchType,
              matchLabel,
              lineup,
              carrier: {
                hero: matchedHero,
                matchLabel,
                items: (matchedBuild?.items || lineup.bestBuild?.items || []).slice(0, 3),
              },
            },
          };
        })
        .filter(Boolean);
      const sortCandidates = (entries) =>
        entries
          .sort(
            (a, b) =>
              b.score - a.score ||
              a.priority - b.priority ||
              a.heroRank - b.heroRank ||
              Number(a.comp.lineup?.lineupRank || 999) - Number(b.comp.lineup?.lineupRank || 999)
          )
          .map((entry) => entry.comp);
      const strong = sortCandidates(candidates.filter((entry) => entry.priority < 2));
      const fallback = sortCandidates(candidates.filter((entry) => entry.priority === 2));

      return official.concat(strong, fallback).slice(0, ARTIFACT_COMP_LIMIT);
    };

    const snapshotItems = (equipFitSnapshot.items || [])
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
        heroes = buildEquipHeroEntries(djItem, merged);
        if (heroes.length) {
          heroesSource = "DataJ";
        } else if (djItem && Array.isArray(djItem.recommendedHeroes) && djItem.recommendedHeroes.length) {
          heroes = buildFallbackHeroEntries(djItem.recommendedHeroes, merged);
          if (heroes.length) heroesSource = "DataJ";
        }
        if (!heroes.length) {
          heroes = (item.heroes || [])
            .map((heroRef) => {
              const hero = heroById.get(String(heroRef.id)) || heroByKey.get(heroRef.key);
              if (!hero) return null;
              return {
                ...heroRef,
                id: hero.id,
                key: hero.key,
                hero,
                cost: hero.cost,
                count: Number(heroRef.count) || 0,
                rating: "",
                stats: {
                  count: Number(heroRef.count) || 0,
                  top4: hero.stats?.top4,
                  win: hero.stats?.win,
                  place: hero.stats?.place,
                },
                recommendedItems: equipHeroBuildItems(
                  hero,
                  merged,
                  (heroRef.items || []).map((key) => localItemByKey.get(String(key))).filter(Boolean)
                ),
              };
            })
            .filter(Boolean);
          heroesSource = "MetaTFT";
        }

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
        if (merged.type === "artifact") {
          merged.datajComps = buildArtifactLineupComps(heroes, merged.datajComps || []);
        }

        return { ...merged, heroes, heroesSource };
      });

    const standardItems = Object.values(DATAJ?.items || {})
      .filter((item) => item.type === "standard" && !EQUIP_COMPONENT_IDS.has(String(item.equipId || "")))
      .map((item) => {
        const displayName = item.name || item.datajName || item.localName || "";
        const isRadiant = displayName.startsWith("光明版") || displayName.startsWith("光明");
        const currentItem = {
          key: `DJ_${item.equipId}`,
          equipId: String(item.equipId),
          name: displayName,
          datajName: item.datajName || item.name || displayName,
          localName: item.localName || displayName,
          icon: item.icon || item.picture || "",
          top4: item.top4,
          win: item.win,
          count: item.count,
          avg: item.avg,
          pick: item.pick,
        };
        const equipHeroes = buildEquipHeroEntries(item, currentItem);
        const heroes = equipHeroes.length
          ? equipHeroes
          : buildFallbackHeroEntries(item.recommendedHeroes, currentItem);
        const score = equipFitScoreFor(item.top4, item.count);
        const aliases = Array.from(new Set([item.localName, item.datajName, item.name].filter(Boolean)));
        return {
          ...currentItem,
          aliases,
          type: isRadiant ? "radiant" : "standard",
          typeLabel: isRadiant ? "光明" : "基础",
          effect: item.effect || "",
          tip: "",
          score,
          rating: equipFitRatingFor(score),
          source: "DataJ",
          sourceUrl: DATAJ.urls?.equip || DATAJ.sourceUrl || "",
          heroes,
          heroesSource: heroes.length ? "DataJ" : "MetaTFT",
        };
      });

    return snapshotItems.concat(standardItems).sort(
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
    const isDataJ = item.source === "DataJ";
    return `<span class="equip-fit-source-pill ${isDataJ ? "is-dataj" : "is-meta"}"
      title="${isDataJ ? "金铲铲 S19 对局统计" : "该装备暂无对局统计，使用补充样本"}">${isDataJ ? "对局统计" : "补充样本"}</span>`;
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
        (item.datajComps || [])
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

  const EQUIP_FIT_WIN_BASELINE = 16;
  const EQUIP_FIT_WIN_PRIOR = 200;

  function equipFitHeroStat(entry, key) {
    return [entry?.stats?.[key], entry?.[key], entry?.hero?.stats?.[key]]
      .filter((value) => value !== null && value !== undefined && value !== "")
      .map(Number)
      .find((value) => Number.isFinite(value) && (key !== "count" || value > 0));
  }

  function equipFitHeroCompositeScore(entry) {
    const count = equipFitHeroStat(entry, "count") || 0;
    const win = equipFitHeroStat(entry, "win") || 0;
    if (!count) return 0;
    return (
      (win * count + EQUIP_FIT_WIN_BASELINE * EQUIP_FIT_WIN_PRIOR) /
      (count + EQUIP_FIT_WIN_PRIOR)
    );
  }

  function compareEquipFitHeroEntries(a, b) {
    return (
      equipFitHeroCompositeScore(b) - equipFitHeroCompositeScore(a) ||
      (equipFitHeroStat(b, "count") || 0) - (equipFitHeroStat(a, "count") || 0) ||
      (equipFitHeroStat(b, "win") || 0) - (equipFitHeroStat(a, "win") || 0) ||
      (equipFitHeroStat(b, "top4") || 0) - (equipFitHeroStat(a, "top4") || 0) ||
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
      let heroes;
      if (selectedCost !== "all") {
        heroes = costHeroes.slice(0, 4);
      } else if (query && matchedHeroes.length && !itemMatches) {
        heroes = matchedHeroes.slice(0, 6);
      } else {
        heroes = costHeroes.slice(0, 6);
      }
      const sCount = costHeroes.filter((entry) => /^S/i.test(String(entry.rating || "").trim())).length;
      list.push({ ...item, heroes, sCount });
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

  function equipFitHeroRow(entry, currentItem) {
    const { hero } = entry;
    const cost = Number(entry.cost) || Number(hero.cost) || 0;
    const costColor = COST_COLORS[cost] || COST_COLORS[4];
    const rating = String(entry.rating || "").trim().toUpperCase();
    const place = equipFitNumericValue(entry.stats?.place ?? hero.stats?.place);
    const win = equipFitNumericValue(entry.stats?.win ?? hero.stats?.win);
    const count = equipFitNumericValue(entry.stats?.count ?? entry.count ?? hero.stats?.count);
    const itemCount = equipFitNumericValue(currentItem?.count);
    const placementDelta = equipFitNumericValue(entry.placementDelta);
    const hasFrequency = count !== null && count > 0 && itemCount !== null && itemCount > 0;
    const frequency = hasFrequency ? (count / itemCount) * 100 : null;
    const frequencyText =
      frequency !== null ? formatPercent(frequency) : count !== null && count > 0 ? formatCount(count) : "--";
    const frequencyTitle = hasFrequency
      ? `携带样本 ${formatInteger(count)}，占装备样本 ${formatInteger(itemCount)}`
      : count !== null && count > 0
        ? `携带样本 ${formatInteger(count)}`
        : "暂无频率数据";
    const deltaClass =
      placementDelta === null
        ? ""
        : placementDelta < 0
          ? "equip-fit-delta-better"
          : placementDelta > 0
            ? "equip-fit-delta-worse"
            : "";
    const ratingMarkup = rating
      ? `<span class="equip-fit-rating" data-rating="${escapeHtml(rating)}">${escapeHtml(rating)}</span>`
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
        <td class="${deltaClass}">${placementDelta !== null ? formatDelta(placementDelta) : "--"}</td>
        <td>${win !== null ? formatPercent(win) : "--"}</td>
        <td title="${escapeHtml(frequencyTitle)}">${escapeHtml(frequencyText)}</td>
      </tr>`;
  }

  function equipFitHeroTable(entries, currentItem) {
    if (!entries.length) {
      return '<p class="equip-fit-hero-empty">暂无可对应的适配弈子数据。</p>';
    }
    return `
      <table class="equip-fit-hero-table">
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
    const carrier = comp.carrier?.hero || resolveDataJLocalHero(comp.carrier) || lineup.carry;
    const carrierRef = comp.carrier || {};
    const carrierName = carrier?.name || carrierRef.heroName || lineup.carry?.name || "主 C";
    const carrierImg = carrier?.img || carrierRef.img || lineup.carry?.img || "";
    const carrierItems = (carrierRef.items?.length ? carrierRef.items : lineup.bestBuild?.items || []).slice(0, 3);
    const carrierHasDetail = Boolean(carrier && (heroById.has(String(carrier.id)) || lineupHeroDatajId(carrier)));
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
          <span>${derived ? `神器定阵 · ${escapeHtml(matchLabel)}` : `阵容评级 ${escapeHtml(tier)} · 均名变化 ${formatDelta(comp.delta)}`}</span>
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
          <h3>没有匹配的装备</h3>
          <p>换一个装备名、别名或适配弈子关键词试试。</p>
        </div>`;
    }
    const alias = (item.aliases || []).join(" / ");
    const sampleThreshold = item.source === "DataJ" ? 500 : 5000;
    const sampleFlag = item.count < sampleThreshold ? '<span class="equip-fit-sample-flag">样本较少</span>' : "";
    const heroTable = equipFitHeroTable(item.heroes, item);
    const heroSourceText = item.heroesSource === "DataJ"
      ? `按样本量与胜率综合排序展示前 ${item.heroes.length} 名，小样本按基准胜率平滑；频率按携带样本占装备样本计算，点击弈子打开完整资料。`
      : `按样本量与胜率综合排序展示前 ${item.heroes.length} 名；点击弈子打开完整资料。`;
    const datajComps = item.datajComps || [];
    const isArtifact = item.type === "artifact";
    const compsTitle = isArtifact ? "神器定阵" : "推荐阵容";
    const compsKicker = isArtifact ? "ARTIFACT LINEUPS" : "COMPS";
    const compsIntro = isArtifact
      ? `结合「${escapeHtml(item.name)}」的适配弈子与阵容强度匹配；带“携带率”的为 DataJ 实战样本，其余为定阵参考。`
      : `携带「${escapeHtml(item.name)}」的高胜率阵容，展示主 C 三件套、完整成员与金铲铲阵容码。`;
    const datajCompsSection = datajComps.length
      ? `
      <section class="equip-fit-comps" aria-label="${escapeHtml(compsTitle)}">
        <div class="equip-fit-block-head">
          <div>
            <span class="starter-route-label">${escapeHtml(compsKicker)}</span>
            <h4>${escapeHtml(compsTitle)}</h4>
          </div>
          <p>${compsIntro}</p>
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

      ${isArtifact ? datajCompsSection : ""}
      <section class="equip-fit-heroes" aria-label="适配弈子">
        <div class="equip-fit-block-head">
          <div>
            <span class="starter-route-label">BEST CARRIERS</span>
            <h4>适配弈子</h4>
          </div>
          <p>${escapeHtml(heroSourceText)}</p>
        </div>
        <div class="equip-fit-hero-grid">
          ${heroTable}
        </div>
      </section>
      ${isArtifact ? "" : datajCompsSection}`;
  }

  function equipBestHeroChip(entry) {
    const hero = entry.hero;
    if (!hero) return "";
    const cost = Number(entry.cost) || hero.cost;
    const color = COST_COLORS[cost] || COST_COLORS[4];
    const rating = String(entry.rating || "").toUpperCase();
    const top4 = entry.stats?.top4 ?? hero.stats?.top4;
    const count = entry.stats?.count ?? hero.stats?.count;
    const hasTop4 = top4 !== null && top4 !== undefined && top4 !== "" && Number.isFinite(Number(top4));
    const title = [
      hero.name,
      `${cost}费`,
      rating ? `${rating} 级` : "样本不足暂无评级",
      hasTop4 ? `前四 ${formatPercent(top4)}` : "",
      Number.isFinite(Number(count)) ? `样本 ${formatCount(count)}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return `
      <a class="equip-best-hero" ${heroDetailAttrs(hero, `${title} · 查看详情`)}
        style="--hero-cost:${color}">
        <img src="${escapeHtml(hero.img)}" alt="${escapeHtml(hero.name)}" loading="lazy">
        <i class="equip-best-tier equip-fit-rating${rating ? "" : " is-unrated"}"
          data-rating="${escapeHtml(rating)}">${escapeHtml(rating || "—")}</i>
      </a>`;
  }

  function equipBestCard(item, rank) {
    const expanded = state.equipFitExpanded && state.equipFitKey === item.key;
    const heroes = (item.heroes || []).filter((entry) => entry.hero).map(equipBestHeroChip).join("");
    const toggleLabel = `${expanded ? "收起" : "展开"}${item.name}详情`;
    return `
      <article class="equip-best-card${expanded ? " is-expanded" : ""}" data-equip-fit-key="${escapeHtml(item.key)}">
        <div class="equip-best-main">
          <button class="equip-best-toggle" type="button" data-equip-fit-toggle
            aria-expanded="${expanded}" aria-label="${escapeHtml(toggleLabel)}">
            <span class="equip-best-icon ${equipFitTypeClass(item.type)}">
              <img src="${escapeHtml(item.icon)}" alt="" loading="lazy">
              <i>${equipFitTypeBadge(item.type)}</i>
            </span>
            <span class="equip-best-copy">
              <strong>${escapeHtml(item.name)}</strong>
              <small>${escapeHtml(item.typeLabel)} · ${formatCount(item.count)} 场</small>
            </span>
            <span class="equip-best-chevron" aria-hidden="true">›</span>
          </button>
          <div class="equip-best-avatars" aria-label="适配弈子">
            ${heroes || '<span class="equip-best-empty">暂无适配弈子</span>'}
          </div>
        </div>
        ${expanded ? `<div class="equip-best-detail"><div class="equip-fit-detail">${equipFitDetailMarkup(item, rank)}</div></div>` : ""}
      </article>`;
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
    }
    if (els.equipFitCount) els.equipFitCount.textContent = items.length;
    els.equipFitGrid.innerHTML = items.map((item, index) => equipBestCard(item, index + 1)).join("");
    els.equipFitGrid.hidden = items.length === 0;
    if (els.equipFitEmpty) els.equipFitEmpty.hidden = items.length !== 0;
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
    if (!els.hexHoverPreview || els.hexHoverPreview.hidden) return;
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
        datajHeroId: params.get("dataj") || "",
      };
      return ref.id || ref.key || ref.datajHeroId ? ref : null;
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
        heroByDatajId.get(input) ||
        heroRefFromHref(input)
      );
    }
    if (typeof input === "object") {
      if (input.hero && typeof input.hero === "object") return input.hero;
      return (
        heroById.get(String(input.id || "")) ||
        heroByKey.get(String(input.key || "")) ||
        heroByDatajId.get(String(input.datajHeroId || input.dataj || "")) ||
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
      datajHeroId: dataset.datajHeroId || hrefRef.datajHeroId || "",
    };
    if (!ref.id && !ref.key && !ref.datajHeroId) return null;
    return resolveHeroRef(ref) || ref;
  }

  function openDrawer(heroOrRef, trigger) {
    if (!els.drawer || !els.drawerContent) return;
    const heroRef = resolveHeroRef(heroOrRef);
    if (!heroRef) return;
    const fromEmblemModal = Boolean(trigger && els.emblemModal?.contains(trigger));
    const returnTrigger = fromEmblemModal ? els.emblemTrigger : trigger || document.activeElement;
    if (document.body.classList.contains("emblem-open")) closeEmblemModal();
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
        const copyButton = event.target.closest("[data-copy-code]");
        if (copyButton) {
          event.preventDefault();
          event.stopPropagation();
          copyLineupCode(copyButton.dataset.copyCode, copyButton);
          return;
        }
        if (event.target.closest("a, button:not([data-equip-fit-toggle])")) return;
        const card = event.target.closest(".equip-best-card[data-equip-fit-key]");
        if (!card || event.target.closest(".equip-best-detail")) return;
        const key = card.dataset.equipFitKey;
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
        const closeButton = event.target.closest("[data-lineup-close]");
        if (closeButton) {
          event.preventDefault();
          event.stopPropagation();
          state.expandedLineupId = "";
          renderLineups();
          return;
        }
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

    els.drawerContent.addEventListener("click", handleHeroActivate);
    els.resetFilters.addEventListener("click", resetFilters);
    if (els.resetHexFilters) els.resetHexFilters.addEventListener("click", resetHexFilters);
    els.drawerClose.addEventListener("click", closeDrawer);
    els.drawerBackdrop.addEventListener("click", closeDrawer);
    if (els.sponsorTrigger) els.sponsorTrigger.addEventListener("click", openSponsorModal);
    if (els.sponsorClose) els.sponsorClose.addEventListener("click", () => closeSponsorModal(true));
    if (els.sponsorBackdrop) els.sponsorBackdrop.addEventListener("click", () => closeSponsorModal(true));
    if (els.emblemTrigger) els.emblemTrigger.addEventListener("click", openEmblemModal);
    if (els.emblemClose) els.emblemClose.addEventListener("click", () => closeEmblemModal(true));
    if (els.emblemBackdrop) els.emblemBackdrop.addEventListener("click", () => closeEmblemModal(true));

    document.addEventListener("keydown", (event) => {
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
    renderCostFilters();
    renderSpotlight();
    renderEquipViewMeta();
    renderNoteCategories();
    renderNotes();
    renderLineups();
    renderEmblemModule();
    renderEquipFit();
    renderHexTiers();
    renderHexPropertyFilters();
    renderHexes();
    renderHeroes();
    renderHeroRankTiers();
    renderHeroRankCosts();
    renderHeroRank();
    setEquipView(state.equipView, false);
    bindEvents();
    initNavHighlight();
    setRailExpanded(document.body.classList.contains("rail-expanded"));
  }

  init();
})();
