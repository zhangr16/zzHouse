(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.JCC_SYNC_CORE = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const API_BASE = "https://www.dataj.cc/api/web";
  const SET_ID = 19;
  const MIN_COMP_SAMPLE = 50;
  const REQUEST_TIMEOUT_MS = 45000;
  const REQUEST_RETRIES = 3;
  const DETAIL_CONCURRENCY = 4;

  const SUPPORT_SPECIAL_IDS = new Set([
    "6019",
    "6020",
    "6021",
    "6022",
    "9474",
    "9475",
    "9481",
  ]);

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

  const EQUIP_HERO_TIER_RANK = {
    "S+": 6,
    S: 5,
    A: 4,
    B: 3,
    C: 2,
    D: 1,
  };

  const ITEM_NAME_ALIASES = new Map([
    [normalizeName("制作人纹章"), "音乐制作人纹章"],
    [normalizeName("音乐制作人纹章"), "制作人纹章"],
    [normalizeName("死亡之蔑"), "死亡蔑视"],
    [normalizeName("死亡蔑视"), "死亡之蔑"],
    [normalizeName("巨人捕手"), "巨人杀手"],
    [normalizeName("巨人杀手"), "巨人捕手"],
  ]);

  const HERO_NAME_ALIASES = new Map([
    [normalizeName("塔莉娅"), "塔莉垭"],
    [normalizeName("塔莉垭"), "塔莉娅"],
  ]);

  function normalizeName(value) {
    return String(value == null ? "" : value)
      .normalize("NFKC")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .replace(/[\s·・_/|'"`，,。.\-]+/g, "")
      .toLowerCase();
  }

  function splitHeroName(value) {
    const full = String(value == null ? "" : value).trim();
    const match = full.match(/^(.+?)[(（]([^)）]+)[)）]$/);
    if (!match) return { base: full, tag: "", full };
    return { base: match[1].trim(), tag: match[2].trim(), full };
  }

  function expandedItemNames(value) {
    const names = [];
    const seen = new Set();
    const add = (name) => {
      const normalized = normalizeName(name);
      if (!normalized || seen.has(normalized)) return;
      seen.add(normalized);
      names.push(String(name));
    };
    add(value);
    let cursor = value;
    for (let depth = 0; depth < 2; depth += 1) {
      const alias = ITEM_NAME_ALIASES.get(normalizeName(cursor));
      if (!alias) break;
      add(alias);
      cursor = alias;
    }
    return names;
  }

  function addNameToMap(map, name, value) {
    const normalized = normalizeName(name);
    if (!normalized) return;
    if (!map.has(normalized)) map.set(normalized, value);
  }

  function lookupByNames(map, names) {
    for (const name of names) {
      const normalized = normalizeName(name);
      if (normalized && map.has(normalized)) return map.get(normalized);
    }
    return null;
  }

  function finiteNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function shanghaiDate(input) {
    const date = input ? new Date(input) : new Date();
    if (Number.isNaN(date.getTime())) return shanghaiDate();
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const get = (type) => parts.find((part) => part.type === type)?.value || "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  }

  function lineupTierFor(avg) {
    const number = finiteNumber(avg, 9);
    if (number < 4.25) return "S";
    if (number < 4.5) return "A";
    if (number < 4.75) return "B";
    if (number < 5) return "C";
    return "D";
  }

  function uniqueBy(items, keyFn) {
    const seen = new Set();
    return items.filter((item) => {
      const key = keyFn(item);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function buildNameMap(entries) {
    const map = new Map();
    for (const { names, value } of entries) {
      for (const name of names) addNameToMap(map, name, value);
    }
    return map;
  }

  async function fetchJson(pathname, options = {}) {
    const {
      timeoutMs = REQUEST_TIMEOUT_MS,
      retries = REQUEST_RETRIES,
      retryDelayMs = 1200,
      label = pathname,
      fetchImpl = globalThis.fetch,
    } = options;
    if (typeof fetchImpl !== "function") {
      throw new Error("当前环境不支持网络请求");
    }
    const url = pathname.startsWith("http") ? pathname : `${API_BASE}${pathname}`;
    let lastError = null;
    for (let attempt = 1; attempt <= retries; attempt += 1) {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
      try {
        const response = await fetchImpl(url, {
          headers: { accept: "application/json" },
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (payload && payload.success === false) {
          throw new Error(payload.message || "DataJ 返回失败");
        }
        return payload && Object.prototype.hasOwnProperty.call(payload, "data") ? payload.data : payload;
      } catch (error) {
        lastError = error && error.name === "AbortError" ? new Error("请求超时") : error;
        if (attempt < retries) await sleep(retryDelayMs * attempt);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    throw new Error(`请求 DataJ 失败（${label}）：${lastError ? lastError.message : "unknown error"}`);
  }

  function datajPath(pathname, gameVersion) {
    const separator = pathname.includes("?") ? "&" : "?";
    const versionQuery = gameVersion ? `&gameVersion=${encodeURIComponent(gameVersion)}` : "";
    return `${pathname}${separator}setId=${SET_ID}${versionQuery}`;
  }

  async function mapLimit(items, limit, worker, delayMs = 120) {
    const results = new Array(items.length);
    let cursor = 0;
    const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await worker(items[index], index);
        if (delayMs > 0) await sleep(delayMs);
      }
    });
    await Promise.all(runners);
    return results;
  }

  function compactEquipHeroRows(rows) {
    const sorted = (Array.isArray(rows) ? rows : [])
      .slice()
      .sort(
        (a, b) =>
          (EQUIP_HERO_TIER_RANK[String(b?.tier || "").toUpperCase()] || 0) -
            (EQUIP_HERO_TIER_RANK[String(a?.tier || "").toUpperCase()] || 0) ||
          finiteNumber(b?.top4Rate) - finiteNumber(a?.top4Rate) ||
          finiteNumber(b?.sampleCount) - finiteNumber(a?.sampleCount)
      );
    const picked = [];
    const seenHeroIds = new Set();
    const seenHeroNames = new Set();
    const add = (row) => {
      const heroId = String(row?.heroId || "");
      const nameKey = normalizeName(row?.name);
      if (!heroId || seenHeroIds.has(heroId) || (nameKey && seenHeroNames.has(nameKey))) return;
      seenHeroIds.add(heroId);
      if (nameKey) seenHeroNames.add(nameKey);
      picked.push([
        heroId,
        String(row.name || ""),
        finiteNumber(row.price),
        finiteNumber(row.sampleCount),
        finiteNumber(row.top4Rate),
        finiteNumber(row.topRate),
        finiteNumber(row.avgPlacement),
        String(row.tier || "").toUpperCase(),
        Number.isFinite(Number(row.placementDelta)) ? Number(row.placementDelta) : null,
      ]);
    };
    sorted.slice(0, 6).forEach(add);
    [1, 2, 3, 4, 5, 7].forEach((cost) => {
      sorted.filter((row) => finiteNumber(row?.price) === cost).slice(0, 4).forEach(add);
    });
    return picked;
  }

  function dedupeHeroRows(rows) {
    const seenHeroIds = new Set();
    const seenHeroNames = new Set();
    return (Array.isArray(rows) ? rows : []).filter((hero) => {
      const heroId = String(hero?.heroId || "");
      const nameKey = normalizeName(hero?.name);
      if (!heroId && !nameKey) return false;
      if ((heroId && seenHeroIds.has(heroId)) || (nameKey && seenHeroNames.has(nameKey))) return false;
      if (heroId) seenHeroIds.add(heroId);
      if (nameKey) seenHeroNames.add(nameKey);
      return true;
    });
  }

  async function fetchEquipHeroRankings(liveItems, gameVersion, options = {}) {
    const equipIds = uniqueBy(
      (liveItems || [])
        .map((row) => String(row?.equipId || ""))
        .filter((equipId) => equipId && !EQUIP_COMPONENT_IDS.has(equipId)),
      (equipId) => equipId
    );
    const rows = await mapLimit(
      equipIds,
      6,
      async (equipId) => {
        try {
          const data = await fetchJson(
            datajPath(`/stats/equip/${encodeURIComponent(equipId)}/heroes`, gameVersion),
            {
              ...options,
              timeoutMs: Math.min(options.timeoutMs || REQUEST_TIMEOUT_MS, 20000),
              retries: Math.min(options.retries || REQUEST_RETRIES, 2),
              label: `equip/${equipId}/heroes`,
            }
          );
          return [equipId, compactEquipHeroRows(data)];
        } catch (error) {
          return [equipId, []];
        }
      },
      40
    );
    return Object.fromEntries(rows.filter(([, list]) => list.length));
  }

  function buildOldItemContext(oldDataJ, oldLineup, localData, fitData) {
    const oldItemById = new Map();
    const oldSpecialById = new Map();
    const oldBuildItemById = new Map();
    const oldHeroEquipById = new Map();
    const localItemEntries = [];
    const fitItemEntries = [];

    Object.values(oldDataJ.items || {}).forEach((item) => {
      oldItemById.set(String(item.equipId), item);
      localItemEntries.push({
        names: [item.name, item.localName, item.datajName].filter(Boolean),
        value: item,
      });
    });
    (oldDataJ.specialEquips || []).forEach((item) => {
      oldSpecialById.set(String(item.equipId), item);
      localItemEntries.push({
        names: [item.name, item.localName, item.datajName].filter(Boolean),
        value: item,
      });
    });
    Object.values(oldDataJ.heroes || {}).forEach((hero) => {
      (hero.equips || []).forEach((item) => {
        const id = String(item.equipId);
        if (!oldHeroEquipById.has(id)) oldHeroEquipById.set(id, item);
      });
    });
    (oldLineup.comps || []).forEach((comp) => {
      (comp.builds || []).forEach((build) => {
        (build.items || []).forEach((item) => {
          const id = String(item.datajEquipId || item.equipId || "");
          if (!id) return;
          if (!oldBuildItemById.has(id)) oldBuildItemById.set(id, item);
          localItemEntries.push({ names: [item.name, item.key].filter(Boolean), value: item });
        });
      });
    });
    (localData.items || []).forEach((item) => {
      localItemEntries.push({
        names: [item.name, item.baseName, item.key].filter(Boolean),
        value: item,
      });
    });
    (fitData.items || []).forEach((item) => {
      fitItemEntries.push({
        names: [item.name, ...(item.aliases || [])].filter(Boolean),
        value: item,
      });
    });

    return {
      oldItemById,
      oldSpecialById,
      oldBuildItemById,
      oldHeroEquipById,
      localItemByNorm: buildNameMap(localItemEntries),
      fitItemByNorm: buildNameMap(fitItemEntries),
    };
  }

  function findItemMetadata(itemContext, equipId, datajName, oldItem) {
    const old = oldItem || itemContext.oldItemById.get(equipId) || itemContext.oldSpecialById.get(equipId);
    const names = uniqueBy(
      [
        old?.name,
        old?.localName,
        old?.datajName,
        datajName,
        ...expandedItemNames(old?.name),
        ...expandedItemNames(datajName),
      ].filter(Boolean),
      (value) => normalizeName(value)
    );
    return {
      old,
      fit: lookupByNames(itemContext.fitItemByNorm, names),
      local: lookupByNames(itemContext.localItemByNorm, names),
      names,
    };
  }

  function buildDataJItems(liveItems, itemContext, gameData) {
    const gdEquipById = new Map((gameData?.equip || []).map((item) => [String(item.id), item]));
    const items = {};
    const itemsById = new Map();

    liveItems.forEach((row) => {
      const equipId = String(row.equipId);
      const { old, fit, local } = findItemMetadata(itemContext, equipId, row.name);
      let type = old?.type;
      if (!type) {
        const gdEquip = gdEquipById.get(equipId);
        const gdType = String(gdEquip?.type || "");
        type = !SUPPORT_SPECIAL_IDS.has(equipId) && /神器|转职|特殊/.test(gdType) ? "special" : "standard";
      }
      const item = {
        equipId: row.equipId,
        name: old?.name || fit?.name || local?.name || row.name,
        datajName: row.name,
        localName: old?.localName || old?.name || fit?.name || local?.name || row.name,
        icon: old?.icon || fit?.icon || local?.icon || row.picture || "",
        picture: row.picture || "",
        effect: old?.effect || fit?.effect || local?.effect || "",
        type,
        count: finiteNumber(row.sampleCount),
        pick: finiteNumber(row.playRate),
        avg: finiteNumber(row.avgPlacement),
        top4: finiteNumber(row.top4Rate),
        win: finiteNumber(row.topRate),
        recommendedHeroes: dedupeHeroRows(row.recommendedHeroes).map((hero) => ({
          datajHeroId: String(hero.heroId),
          name: hero.name,
          count: finiteNumber(hero.sampleCount),
        })),
      };
      items[equipId] = item;
      itemsById.set(equipId, item);
    });

    return { items, itemsById };
  }

  function buildDataJHeroes(localData, oldDataJ, liveHeroes, itemsById) {
    const liveById = new Map(liveHeroes.map((hero) => [String(hero.heroId), hero]));
    const liveByNormName = new Map();
    liveHeroes.forEach((hero) => {
      const key = normalizeName(hero.name);
      if (!liveByNormName.has(key)) liveByNormName.set(key, []);
      liveByNormName.get(key).push(hero);
    });
    const oldHeroByKey = oldDataJ.heroes || {};

    function findLiveHero(localHero) {
      const old = oldHeroByKey[localHero.key];
      if (old?.datajHeroId) {
        const exact = liveById.get(String(old.datajHeroId));
        if (exact) return exact;
      }
      const { base, tag } = splitHeroName(localHero.name);
      const aliasedBase = HERO_NAME_ALIASES.get(normalizeName(base)) || base;
      const direct = liveByNormName.get(normalizeName(localHero.name)) || [];
      if (direct.length === 1) return direct[0];
      if (direct.length > 1) {
        return (
          direct.find((row) => {
            const parsed = splitHeroName(row.name);
            return tag && normalizeName(parsed.tag) === normalizeName(tag);
          }) || direct[0]
        );
      }
      const byBase = liveByNormName.get(normalizeName(aliasedBase)) || [];
      if (byBase.length === 1) return byBase[0];
      if (byBase.length > 1) {
        const matched = byBase.find((row) => {
          const parsed = splitHeroName(row.name);
          if (parsed.tag) {
            return (localHero.traits || []).some(
              (trait) => normalizeName(trait) === normalizeName(parsed.tag)
            );
          }
          return false;
        });
        if (matched) return matched;
        const sameCost = byBase.filter((row) => finiteNumber(row.price, -1) === finiteNumber(localHero.cost, -2));
        if (sameCost.length) {
          sameCost.sort((a, b) => finiteNumber(b.sampleCount) - finiteNumber(a.sampleCount));
          return sameCost[0];
        }
        return byBase[0];
      }
      return null;
    }

    const heroes = {};
    localData.heroes.forEach((localHero) => {
      const row = findLiveHero(localHero);
      if (!row) return;
      heroes[localHero.key] = {
        datajHeroId: String(row.heroId),
        datajName: row.name,
        datajPicture: row.picture || "",
        count: finiteNumber(row.sampleCount),
        pick: finiteNumber(row.playRate),
        avg: finiteNumber(row.avgPlacement),
        top4: finiteNumber(row.top4Rate),
        win: finiteNumber(row.topRate),
        threeStarRate: finiteNumber(row.threeStarRate),
        threeStarPlacement: finiteNumber(row.threeStarPlacement),
        equips: (row.recommendedEquips || []).map((equip) => {
          const equipId = String(equip.equipId);
          const item = itemsById.get(equipId);
          return {
            equipId: equip.equipId,
            name: item?.name || equip.name,
            datajName: equip.name,
            localName: item?.localName || item?.name || equip.name,
            icon: item?.icon || equip.picture || "",
            count: finiteNumber(equip.sampleCount),
            playRate: finiteNumber(equip.playRate),
          };
        }),
      };
    });
    return heroes;
  }

  function buildHeroLookup(localData, oldDataJ, oldLineup, gameData, liveHeroes) {
    const localHeroByKey = new Map(localData.heroes.map((hero) => [hero.key, hero]));
    const localHeroById = new Map(localData.heroes.map((hero) => [String(hero.id), hero]));
    const localHeroesByName = new Map();
    localData.heroes.forEach((hero) => {
      const key = normalizeName(hero.name);
      if (!localHeroesByName.has(key)) localHeroesByName.set(key, []);
      localHeroesByName.get(key).push(hero);
    });

    const oldUnitByDatajHeroId = new Map();
    const oldUnitByName = new Map();
    const oldUnitByNameAmbiguous = new Set();
    (oldLineup.comps || []).forEach((comp) => {
      (comp.units || []).forEach((unit) => {
        const id = String(unit.datajHeroId || "");
        if (id && !oldUnitByDatajHeroId.has(id)) oldUnitByDatajHeroId.set(id, unit);
        const nameKey = normalizeName(unit.name);
        if (!nameKey) return;
        const existing = oldUnitByName.get(nameKey);
        if (!existing) oldUnitByName.set(nameKey, unit);
        else if (existing.key !== unit.key) oldUnitByNameAmbiguous.add(nameKey);
      });
    });
    oldUnitByNameAmbiguous.forEach((key) => oldUnitByName.delete(key));

    const localKeyByDatajHeroId = new Map();
    Object.entries(oldDataJ.heroes || {}).forEach(([localKey, hero]) => {
      if (hero?.datajHeroId) localKeyByDatajHeroId.set(String(hero.datajHeroId), localKey);
    });

    const liveHeroById = new Map(liveHeroes.map((hero) => [String(hero.heroId), hero]));
    const gdHeroByBaseId = new Map();
    (gameData?.hero || []).forEach((hero) => {
      const baseId = String(Number(hero.id) % 10000);
      if (baseId && !gdHeroByBaseId.has(baseId)) gdHeroByBaseId.set(baseId, hero);
    });

    function resolveLocalHeroByName(name, traits = []) {
      const { base, tag } = splitHeroName(name);
      const aliasedBase = HERO_NAME_ALIASES.get(normalizeName(base)) || base;
      const candidates = localHeroesByName.get(normalizeName(aliasedBase)) || [];
      if (!candidates.length) return null;
      if (candidates.length === 1) return candidates[0];
      if (tag) {
        const tagKey = normalizeName(tag);
        const matched = candidates.find((hero) =>
          (hero.traits || []).some((trait) => normalizeName(trait) === tagKey)
        );
        if (matched) return matched;
      }
      if (traits.length) {
        const traitSet = new Set(traits.map(normalizeName));
        const matched = candidates.find((hero) =>
          (hero.traits || []).some((trait) => traitSet.has(normalizeName(trait)))
        );
        if (matched) return matched;
      }
      return candidates[0];
    }

    function localHeroFromOldUnit(oldUnit) {
      if (!oldUnit) return null;
      return localHeroByKey.get(oldUnit.key) || localHeroById.get(String(oldUnit.id)) || null;
    }

    return {
      localHeroByKey,
      localHeroById,
      oldUnitByDatajHeroId,
      oldUnitByName,
      localKeyByDatajHeroId,
      liveHeroById,
      gdHeroByBaseId,
      resolveLocalHeroByName,
      localHeroFromOldUnit,
    };
  }

  function resolveCompUnit(unit, lookup) {
    const heroId = String(unit.heroId);
    const oldUnit = lookup.oldUnitByDatajHeroId.get(heroId);
    const oldLocalHero = lookup.localHeroFromOldUnit(oldUnit);
    const gdHero = lookup.gdHeroByBaseId.get(String(Number(heroId) % 10000));
    const liveHero = lookup.liveHeroById.get(heroId);
    const fallbackImg = gdHero?.picture || liveHero?.picture || "";
    if (oldUnit && oldLocalHero) {
      return {
        key: oldLocalHero.key,
        id: oldLocalHero.id,
        name: oldLocalHero.name,
        cost: finiteNumber(unit.price, finiteNumber(oldLocalHero.cost)),
        img: oldLocalHero.img || oldUnit.img || fallbackImg,
        local: true,
        datajHeroId: heroId,
        compHeroId: String(unit.id || oldUnit.compHeroId || ""),
        star: unit.heroStarNum == null ? null : finiteNumber(unit.heroStarNum, null),
        position: unit.position || oldUnit.position || "",
        isCarry: Boolean(unit.isCarry),
        isSubCarry: Boolean(unit.isSubCarry),
        isCore: Boolean(unit.isCore),
      };
    }
    if (oldUnit) {
      return {
        ...oldUnit,
        cost: finiteNumber(unit.price, finiteNumber(oldUnit.cost)),
        img: oldUnit.img || fallbackImg,
        datajHeroId: heroId,
        compHeroId: String(unit.id || oldUnit.compHeroId || ""),
        star: unit.heroStarNum == null ? null : finiteNumber(unit.heroStarNum, null),
        position: unit.position || oldUnit.position || "",
        isCarry: Boolean(unit.isCarry),
        isSubCarry: Boolean(unit.isSubCarry),
        isCore: Boolean(unit.isCore),
      };
    }

    const localKey = lookup.localKeyByDatajHeroId.get(heroId);
    let localHero = localKey ? lookup.localHeroByKey.get(localKey) : null;
    if (!localHero) localHero = lookup.resolveLocalHeroByName(unit.heroName);
    if (localHero) {
      return {
        key: localHero.key,
        id: localHero.id,
        name: localHero.name,
        cost: finiteNumber(unit.price, finiteNumber(localHero.cost)),
        img: localHero.img || "",
        local: true,
        datajHeroId: heroId,
        compHeroId: String(unit.id || ""),
        star: unit.heroStarNum == null ? null : finiteNumber(unit.heroStarNum, null),
        position: unit.position || "",
        isCarry: Boolean(unit.isCarry),
        isSubCarry: Boolean(unit.isSubCarry),
        isCore: Boolean(unit.isCore),
      };
    }

    const oldByName = lookup.oldUnitByName.get(normalizeName(unit.heroName));
    if (oldByName) {
      return {
        ...oldByName,
        cost: finiteNumber(unit.price, finiteNumber(oldByName.cost)),
        datajHeroId: heroId,
        compHeroId: String(unit.id || oldByName.compHeroId || ""),
        star: unit.heroStarNum == null ? null : finiteNumber(unit.heroStarNum, null),
        position: unit.position || oldByName.position || "",
        isCarry: Boolean(unit.isCarry),
        isSubCarry: Boolean(unit.isSubCarry),
        isCore: Boolean(unit.isCore),
      };
    }

    return {
      key: `dj-hero-${heroId}`,
      id: `dj-${heroId}`,
      name: unit.heroName || gdHero?.name || `单位 ${heroId}`,
      cost: finiteNumber(unit.price),
      img: fallbackImg,
      local: false,
      datajHeroId: heroId,
      compHeroId: String(unit.id || ""),
      star: unit.heroStarNum == null ? null : finiteNumber(unit.heroStarNum, null),
      position: unit.position || "",
      isCarry: Boolean(unit.isCarry),
      isSubCarry: Boolean(unit.isSubCarry),
      isCore: Boolean(unit.isCore),
    };
  }

  function resolveCarrierHero(carrier, lookup) {
    if (!carrier) return null;
    const heroId = String(carrier.heroId || "");
    const localKey = lookup.localKeyByDatajHeroId.get(heroId);
    const oldUnit = lookup.oldUnitByDatajHeroId.get(heroId);
    const localHero =
      (localKey && lookup.localHeroByKey.get(localKey)) ||
      lookup.localHeroFromOldUnit(oldUnit) ||
      lookup.resolveLocalHeroByName(carrier.heroName);
    if (localHero) {
      return {
        datajHeroId: heroId,
        heroName: carrier.heroName || localHero.name,
        localHeroKey: localHero.key,
        localHeroId: localHero.id,
        img: localHero.img || "",
        cost: finiteNumber(localHero.cost),
      };
    }
    if (oldUnit) {
      return {
        datajHeroId: heroId,
        heroName: carrier.heroName || oldUnit.name,
        localHeroKey: oldUnit.key,
        localHeroId: oldUnit.id,
        img: oldUnit.img || "",
        cost: finiteNumber(oldUnit.cost),
      };
    }
    return {
      datajHeroId: heroId,
      heroName: carrier.heroName || `单位 ${heroId}`,
      localHeroKey: "",
      localHeroId: "",
      img: "",
      cost: 0,
    };
  }

  function buildSpecialEquips(liveSpecialEquips, itemContext, itemsById, lookup) {
    const oldSpecialByNorm = new Map();
    (itemContext.oldSpecialById || new Map()).forEach((item) => {
      addNameToMap(oldSpecialByNorm, item.name, item);
      addNameToMap(oldSpecialByNorm, item.datajName, item);
    });

    return liveSpecialEquips.map((row) => {
      const equipId = String(row.equipId);
      const old = itemContext.oldSpecialById.get(equipId) || lookupByNames(oldSpecialByNorm, [row.name]);
      const item = itemsById.get(equipId);
      const { fit } = findItemMetadata(itemContext, equipId, row.name, old);
      const carrierItems = (comp) =>
        (comp?.carrier?.equipIds || []).map((rawId) => {
          const id = String(rawId);
          const equip = itemsById.get(id);
          const numericId = Number(rawId);
          return {
            equipId: Number.isFinite(numericId) ? numericId : id,
            name: equip?.name || `装备 ${id}`,
            localName: equip?.localName || equip?.name || `装备 ${id}`,
            icon: equip?.icon || "",
          };
        });

      return {
        equipId: row.equipId,
        name: old?.name || fit?.name || item?.name || row.name,
        datajName: row.name,
        localName: old?.localName || old?.name || fit?.name || item?.localName || row.name,
        type: row.type === "转职纹章" ? "emblem" : "artifact",
        typeLabel: row.type === "转职纹章" ? "纹章" : "神器",
        icon: old?.icon || fit?.icon || item?.icon || "",
        effect: old?.effect || fit?.effect || item?.effect || "",
        count: finiteNumber(row.sampleCount),
        pick: finiteNumber(row.playRate),
        avg: finiteNumber(row.avgPlacement),
        top4: finiteNumber(row.top4Rate),
        win: finiteNumber(row.topRate),
        datajComps: (row.comps || []).map((comp) => ({
          compId: String(comp.compId),
          name: comp.name,
          tier: comp.tier || "",
          count: finiteNumber(comp.sampleCount),
          pick: finiteNumber(comp.playRate),
          avg: finiteNumber(comp.avgPlacement),
          top4: finiteNumber(comp.top4Rate),
          win: finiteNumber(comp.topRate),
          delta: finiteNumber(comp.placementDelta),
          carrier: comp.carrier
            ? {
                ...resolveCarrierHero(comp.carrier, lookup),
                count: finiteNumber(comp.carrier.sampleCount),
                avg: finiteNumber(comp.carrier.avgPlacement),
                top4: finiteNumber(comp.carrier.top4Rate),
                win: finiteNumber(comp.carrier.topRate),
                items: carrierItems(comp),
              }
            : null,
        })),
      };
    });
  }

  function buildDataJHexes(liveHexes) {
    return liveHexes.map((row) => ({
      name: row.name,
      count: finiteNumber(row.sampleCount),
      pick: finiteNumber(row.playRate),
      avg: finiteNumber(row.avgPlacement),
      top4: finiteNumber(row.top4Rate),
      win: finiteNumber(row.topRate),
      rounds: Array.isArray(row.rounds) ? row.rounds.slice() : [],
      roundStats: (row.roundStats || []).map((round) => ({
        round: finiteNumber(round.round),
        roundLabel: round.roundLabel || "",
        count: finiteNumber(round.sampleCount),
        pick: finiteNumber(round.playRate),
        avg: finiteNumber(round.avgPlacement),
        top4: finiteNumber(round.top4Rate),
        win: finiteNumber(round.topRate),
      })),
    }));
  }

  function buildTraitLookup(gameData, oldLineup) {
    const byId = new Map();
    const byNormName = new Map();
    (gameData?.trait || []).forEach((trait) => {
      byId.set(String(trait.id), trait);
      addNameToMap(byNormName, trait.name, trait);
    });
    (oldLineup.comps || []).forEach((comp) => {
      (comp.traits || []).forEach((trait) => {
        if (trait.key && !byId.has(String(trait.key))) byId.set(String(trait.key), trait);
        addNameToMap(byNormName, trait.name, trait);
      });
    });
    return { byId, byNormName };
  }

  function enrichCompTraits(rawTraits, traitLookup) {
    return (rawTraits || []).map((trait) => {
      const key = String(trait.id || "");
      const gd = traitLookup.byId.get(key) || traitLookup.byNormName.get(normalizeName(trait.name));
      const numList = String(gd?.numList ?? gd?.valuesText ?? "").trim();
      const rawColor = finiteNumber(gd?.color ?? gd?.style, 1);
      const style = Math.max(1, Math.min(4, rawColor));
      const level = finiteNumber(gd?.level, 1);
      return {
        key: key || String(gd?.id || trait.name),
        name: gd?.name || trait.name,
        style,
        level,
        numList,
      };
    });
  }

  function buildConditionLookup(gameData, oldLineup) {
    const hexById = new Map();
    (gameData?.hex || []).forEach((hex) => hexById.set(String(hex.id), hex));
    const oldById = new Map();
    const oldByName = new Map();
    (oldLineup.comps || []).forEach((comp) => {
      (comp.conditions || []).forEach((condition) => {
        if (condition.id) oldById.set(String(condition.id), condition);
        if (condition.name) addNameToMap(oldByName, condition.name, condition);
      });
    });
    return { hexById, oldById, oldByName };
  }

  function enrichCompConditions(rawConditions, conditionLookup) {
    return (rawConditions || []).map((condition) => {
      const value = String(condition.value || condition.id || "");
      const old = conditionLookup.oldById.get(value) || conditionLookup.oldById.get(String(condition.id || ""));
      if (condition.type === "hex") {
        const hex = conditionLookup.hexById.get(value);
        return {
          id: value,
          type: "hex",
          name: hex?.name || old?.name || `海克斯 ${value}`,
          desc: String(hex?.descText || old?.desc || "").replace(/\s+/g, " ").trim(),
          level: finiteNumber(hex?.level, finiteNumber(old?.level, 1)),
        };
      }
      return {
        id: value,
        type: condition.type || "condition",
        name: old?.name || condition.name || condition.type || "条件",
        desc: old?.desc || "",
        level: finiteNumber(old?.level, 1),
      };
    });
  }

  function resolveBuildItem(equipId, itemContext, itemsById) {
    const id = String(equipId);
    const item = itemsById.get(id);
    const oldBuildItem = itemContext.oldBuildItemById.get(id);
    const oldHeroItem = itemContext.oldHeroEquipById.get(id);
    const { fit, local } = findItemMetadata(itemContext, id, item?.datajName || item?.name || "", oldBuildItem || oldHeroItem);
    return {
      key: oldBuildItem?.key || local?.key || `DJ_${id}`,
      name: oldBuildItem?.name || local?.name || fit?.name || item?.localName || item?.name || `装备 ${id}`,
      icon: oldBuildItem?.icon || local?.icon || fit?.icon || item?.icon || "",
      datajEquipId: id,
    };
  }

  function buildLineupBuilds(detail, units, itemContext, itemsById) {
    const groups = new Map();
    (detail.equips || []).forEach((equip) => {
      const compHeroId = String(equip.compHeroId || "");
      if (!compHeroId) return;
      if (!groups.has(compHeroId)) groups.set(compHeroId, []);
      groups.get(compHeroId).push(String(equip.equipId));
    });

    const builds = [];
    units.forEach((unit) => {
      const ids = (groups.get(String(unit.compHeroId || "")) || []).slice(0, 3);
      if (!ids.length) return;
      builds.push({
        unitKey: unit.key,
        items: ids.map((id) => resolveBuildItem(id, itemContext, itemsById)),
      });
    });
    return builds;
  }

  function buildPlacementDistribution(detail) {
    const rows = Array.isArray(detail?.placementDistribution) ? detail.placementDistribution.slice() : [];
    rows.sort((a, b) => finiteNumber(a.ranking) - finiteNumber(b.ranking));
    return rows.map((row) => finiteNumber(row.count));
  }

  function buildLineupComp(rawComp, detail, rank, itemContext, itemsById, lookup, traitLookup, conditionLookup, oldComp) {
    const units = (detail.heroes || rawComp.heroes || []).map((unit) => resolveCompUnit(unit, lookup));
    const carry = units.find((unit) => unit.isCarry) || units.find((unit) => unit.isCore) || units[0] || null;
    const traits = enrichCompTraits(detail.traits || rawComp.traits, traitLookup);
    const builds = buildLineupBuilds(detail, units, itemContext, itemsById);
    const tier = String(rawComp.tier || detail.tier || "").toUpperCase() || lineupTierFor(rawComp.avgPlacement ?? detail.avgPlacement);

    return {
      clusterId: String(rawComp.compId || detail.compId),
      rank,
      tier,
      title: detail.name || rawComp.name,
      mainTrait: traits[0]?.name || "混合阵容",
      carryKey: carry?.key || "",
      units,
      traits,
      builds,
      conditions: enrichCompConditions(detail.conditions || rawComp.conditions, conditionLookup),
      count: finiteNumber(detail.sampleCount, finiteNumber(rawComp.sampleCount)),
      avg: finiteNumber(detail.avgPlacement, finiteNumber(rawComp.avgPlacement)),
      pickRate: finiteNumber(detail.pickRate, finiteNumber(rawComp.pickRate)),
      win: finiteNumber(detail.topRate, finiteNumber(rawComp.topRate)),
      top4: finiteNumber(detail.top4Rate, finiteNumber(rawComp.top4Rate)),
      placementDistribution: buildPlacementDistribution(detail),
      gameCode: String(detail.gameCode || oldComp?.gameCode || "").trim(),
      datajUrl: `https://www.dataj.cc/comp/${String(rawComp.compId || detail.compId)}`,
    };
  }

  async function buildLineupData({
    oldLineup,
    rawComps,
    gameVersion,
    battleCount,
    updatedAt,
    itemContext,
    itemsById,
    lookup,
    traitLookup,
    conditionLookup,
    fetchOptions = {},
    detailConcurrency = DETAIL_CONCURRENCY,
    onProgress = () => {},
  }) {
    const tierOrder = { S: 0, A: 1, B: 2, C: 3, D: 4 };
    const candidates = rawComps
      .map((comp, index) => ({ comp, index }))
      .filter(({ comp }) => finiteNumber(comp.sampleCount) >= MIN_COMP_SAMPLE)
      .sort((a, b) => {
        const aTier = String(a.comp.tier || lineupTierFor(a.comp.avgPlacement)).toUpperCase();
        const bTier = String(b.comp.tier || lineupTierFor(b.comp.avgPlacement)).toUpperCase();
        const tierDiff = (tierOrder[aTier] ?? 9) - (tierOrder[bTier] ?? 9);
        if (tierDiff) return tierDiff;
        const top4Diff = finiteNumber(b.comp.top4Rate) - finiteNumber(a.comp.top4Rate);
        if (top4Diff) return top4Diff;
        const pickDiff = finiteNumber(b.comp.pickRate) - finiteNumber(a.comp.pickRate);
        if (pickDiff) return pickDiff;
        const countDiff = finiteNumber(b.comp.sampleCount) - finiteNumber(a.comp.sampleCount);
        if (countDiff) return countDiff;
        return a.index - b.index;
      });

    const total = candidates.length;
    let completed = 0;
    onProgress({
      phase: "lineups",
      message: `同步阵容详情 0/${total}`,
      current: 0,
      total,
    });
    const detailed = await mapLimit(candidates, detailConcurrency, async ({ comp }) => {
      const compId = String(comp.compId);
      const detail = await fetchJson(
        datajPath(`/comp/${encodeURIComponent(compId)}`, gameVersion),
        { ...fetchOptions, label: `comp/${compId}` }
      );
      completed += 1;
      onProgress({
        phase: "lineups",
        message: `同步阵容详情 ${completed}/${total}`,
        current: completed,
        total,
      });
      return { comp, detail };
    });

    const oldCompById = new Map((oldLineup.comps || []).map((comp) => [String(comp.clusterId), comp]));
    const comps = detailed.map(({ comp, detail }, index) => {
      const oldComp = oldCompById.get(String(comp.compId));
      return buildLineupComp(
        comp,
        detail || {},
        index + 1,
        itemContext,
        itemsById,
        lookup,
        traitLookup,
        conditionLookup,
        oldComp
      );
    });

    const rawCompCount = rawComps.length;
    return {
      source: "DataJ 金铲铲大数据",
      sourceUrl: "https://www.dataj.cc/comp",
      updatedAt,
      gameSet: oldLineup.gameSet || "S19 · 棱彩音乐盛典",
      gameVersion,
      battleCount,
      minSample: MIN_COMP_SAMPLE,
      rawCompCount,
      excludedLowSample: Math.max(0, rawCompCount - comps.length),
      compCount: comps.length,
      comps,
    };
  }

  async function syncSnapshots({
    localData,
    oldDataJ,
    oldLineup,
    fitData,
    loadGameData = true,
    onProgress = () => {},
    fetchImpl,
    timeoutMs = REQUEST_TIMEOUT_MS,
    gameDataTimeoutMs = 90000,
    retries = REQUEST_RETRIES,
    retryDelayMs = 1200,
    detailConcurrency = DETAIL_CONCURRENCY,
  }) {
    if (!localData || !oldDataJ || !oldLineup) {
      throw new Error("缺少本地快照，无法同步 DataJ 数据");
    }
    const notify = (progress) => {
      try {
        onProgress(progress);
      } catch (error) {
        // Progress callbacks must not interrupt synchronization.
      }
    };
    const warnings = [];
    const fetchOptions = { fetchImpl, timeoutMs, retries, retryDelayMs };
    const oldVersion = String(oldDataJ.gameVersion || "");

    notify({ phase: "version", message: "读取 DataJ 当前版本…" });
    let gameVersion = oldVersion || "19.2";
    let versionRows = [];
    try {
      versionRows = (await fetchJson(`/gamedata/gameVersion?setId=${SET_ID}`, {
        ...fetchOptions,
        label: "gameVersion",
      })) || [];
      if (Array.isArray(versionRows) && versionRows[0]?.gameVersion) {
        gameVersion = String(versionRows[0].gameVersion);
      }
    } catch (error) {
      warnings.push(`版本列表读取失败，沿用 ${gameVersion}：${error.message}`);
    }

    const shouldFetchGameData =
      loadGameData === "auto" ? gameVersion !== oldVersion : loadGameData !== false;
    let gameDataPromise = null;
    if (shouldFetchGameData) {
      notify({ phase: "gamedata", message: "读取羁绊与海克斯基础资料…" });
      gameDataPromise = fetchJson(`/gamedata?setId=${SET_ID}`, {
        ...fetchOptions,
        timeoutMs: gameDataTimeoutMs,
        retries: loadGameData === "auto" ? 1 : retries,
        label: "gamedata",
      }).catch((error) => {
        warnings.push(`gamedata 读取失败，将沿用本地羁绊/海克斯资料：${error.message}`);
        return null;
      });
    }

    notify({ phase: "stats", message: `拉取 ${gameVersion} 对局统计…` });
    const [summary, liveHeroes, liveItems, liveSpecialEquips, liveHexes, rawComps] = await Promise.all([
      fetchJson(datajPath("/stats/summary", gameVersion), { ...fetchOptions, label: "stats/summary" }),
      fetchJson(datajPath("/stats/hero", gameVersion), { ...fetchOptions, label: "stats/hero" }),
      fetchJson(datajPath("/stats/equip", gameVersion), { ...fetchOptions, label: "stats/equip" }),
      fetchJson(datajPath("/stats/special-equip", gameVersion), { ...fetchOptions, label: "stats/special-equip" }),
      fetchJson(datajPath("/stats/hex", gameVersion), { ...fetchOptions, label: "stats/hex" }),
      fetchJson(datajPath("/comp/rank", gameVersion), { ...fetchOptions, label: "comp/rank" }),
    ]);
    const gameData = gameDataPromise ? await gameDataPromise : null;
    notify({ phase: "equip-heroes", message: "读取装备适配弈子评级…" });
    const equipHeroRankings = await fetchEquipHeroRankings(liveItems || [], gameVersion, fetchOptions);

    notify({ phase: "build", message: "整理弈子与装备数据…" });
    const battleCount =
      finiteNumber(summary?.gamesAnalyzed) ||
      finiteNumber(versionRows?.[0]?.battleCount) ||
      finiteNumber(oldDataJ.battleCount);
    const updatedAt = shanghaiDate(summary?.dataUpdatedAt);
    const itemContext = buildOldItemContext(oldDataJ, oldLineup, localData, fitData || { items: [] });
    const { items, itemsById } = buildDataJItems(liveItems || [], itemContext, gameData);
    Object.entries(equipHeroRankings).forEach(([equipId, rows]) => {
      const item = itemsById.get(String(equipId));
      if (item && rows.length) item.equipHeroes = rows;
    });
    const heroes = buildDataJHeroes(localData, oldDataJ, liveHeroes || [], itemsById);
    const lookup = buildHeroLookup(localData, oldDataJ, oldLineup, gameData, liveHeroes || []);
    const specialEquips = buildSpecialEquips(liveSpecialEquips || [], itemContext, itemsById, lookup);
    const hexes = buildDataJHexes(liveHexes || []);
    const traitLookup = buildTraitLookup(gameData, oldLineup);
    const conditionLookup = buildConditionLookup(gameData, oldLineup);

    const datajData = {
      source: oldDataJ.source || "DataJ 金铲铲大数据",
      sourceUrl: oldDataJ.sourceUrl || "https://www.dataj.cc/",
      updatedAt,
      gameSet: oldDataJ.gameSet || "S19 · 棱彩音乐盛典",
      gameVersion,
      battleCount,
      urls: oldDataJ.urls || {
        comp: "https://www.dataj.cc/comp",
        hero: "https://www.dataj.cc/hero",
        equip: "https://www.dataj.cc/equip",
        specialEquip: "https://www.dataj.cc/special-equip",
        hex: "https://www.dataj.cc/hex",
      },
      meta: {
        heroRows: (liveHeroes || []).length,
        heroMatched: Object.keys(heroes).length,
        equipRows: (liveItems || []).length,
        specialRows: specialEquips.length,
        specialEmblems: specialEquips.filter((item) => item.type === "emblem").length,
        specialArtifacts: specialEquips.filter((item) => item.type === "artifact").length,
        hexRows: hexes.length,
      },
      items,
      heroes,
      specialEquips,
      hexes,
    };

    const lineupData = await buildLineupData({
      oldLineup,
      rawComps: rawComps || [],
      gameVersion,
      battleCount,
      updatedAt,
      itemContext,
      itemsById,
      lookup,
      traitLookup,
      conditionLookup,
      fetchOptions,
      detailConcurrency,
      onProgress: notify,
    });

    if (!lineupData.comps.length) throw new Error("DataJ 阵容数据为空，已中止同步");
    if (lineupData.comps.some((comp) => !comp.units.length || !comp.traits.length)) {
      throw new Error("DataJ 阵容数据结构不完整，已中止同步");
    }

    notify({
      phase: "done",
      message: `同步完成 · ${updatedAt} · ${lineupData.comps.length} 套阵容`,
      current: lineupData.comps.length,
      total: lineupData.comps.length,
    });

    return {
      datajData,
      lineupData,
      warnings,
      gameVersion,
      updatedAt,
    };
  }

  return {
    syncSnapshots,
    fetchJson,
    fetchEquipHeroRankings,
    shanghaiDate,
    normalizeName,
    SET_ID,
    MIN_COMP_SAMPLE,
  };
});
