(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.JCC_SYNC_CORE = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SITE_BASE = "https://maomitft.com";
  const LIVE_BASE = "https://api.maomitft.com/live/jcc";
  const TEAM_CODES_BASE = "https://api.maomitft.com/api/jcc/team-codes";
  const DEFAULT_HEADERS = {
    accept: "application/json, text/plain, */*",
    referer: "https://maomitft.com/jcc/comp/index.html",
    "user-agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  };
  const REQUEST_TIMEOUT_MS = 45000;
  const REQUEST_RETRIES = 3;

  const HERO_NAME_ALIASES = new Map([
    [normalizeName("塔莉娅"), "塔莉垭"],
    [normalizeName("塔莉垭"), "塔莉娅"],
  ]);

  const ITEM_NAME_ALIASES = new Map([
    [normalizeName("巨人捕手"), "巨人杀手"],
    [normalizeName("巨人杀手"), "巨人捕手"],
    [normalizeName("制作人纹章"), "音乐制作人纹章"],
    [normalizeName("音乐制作人纹章"), "制作人纹章"],
  ]);

  const TIER_MAP = {
    T0: "S",
    T1: "A",
    T2: "B",
    T3: "C",
    Trap: "D",
  };

  function normalizeName(value) {
    return String(value == null ? "" : value)
      .normalize("NFKC")
      .replace(/（/g, "(")
      .replace(/）/g, ")")
      .replace(/[\s·・_/|'"`，,。.\-]+/g, "")
      .toLowerCase();
  }

  function finiteNumber(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function roundNumber(value, digits = 4) {
    const number = finiteNumber(value);
    const factor = 10 ** digits;
    return Math.round(number * factor) / factor;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function shanghaiDate(input) {
    const raw = typeof input === "number" && input < 1e12 ? input * 1000 : input;
    const date = raw ? new Date(raw) : new Date();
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

  function absoluteAsset(value) {
    const raw = String(value || "").trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    return `${SITE_BASE}${raw.startsWith("/") ? "" : "/"}${raw}`;
  }

  function hashString(input) {
    let hash = 2166136261;
    const text = String(input || "");
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function itemAliasName(name) {
    return ITEM_NAME_ALIASES.get(normalizeName(name)) || name;
  }

  function heroAliasName(name) {
    return HERO_NAME_ALIASES.get(normalizeName(name)) || name;
  }

  async function fetchJson(url, options = {}) {
    const {
      timeoutMs = REQUEST_TIMEOUT_MS,
      retries = REQUEST_RETRIES,
      retryDelayMs = 1200,
      fetchImpl = globalThis.fetch,
      label = url,
    } = options;
    if (typeof fetchImpl !== "function") throw new Error("当前环境不支持网络请求");
    let lastError = null;
    for (let attempt = 1; attempt <= retries; attempt += 1) {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
      try {
        const response = await fetchImpl(url, {
          headers: DEFAULT_HEADERS,
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
      } catch (error) {
        lastError = error && error.name === "AbortError" ? new Error("请求超时") : error;
        if (attempt < retries) await sleep(retryDelayMs * attempt);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    throw new Error(`请求 MaomiTFT 失败（${label}）：${lastError ? lastError.message : "unknown error"}`);
  }

  function catalogEntries(catalog, key) {
    const value = catalog?.[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === "object") return Object.values(value);
    return [];
  }

  function normalizeCatalog(raw) {
    const units = catalogEntries(raw, "units").map((unit) => ({
      ...unit,
      id: String(unit.id || ""),
      name: String(unit.name || ""),
      cost: finiteNumber(unit.cost),
      icon: absoluteAsset(unit.icon),
      traits: Array.isArray(unit.traits) ? unit.traits.slice() : [],
      skillName: String(unit.skillName || ""),
      skillDesc: String(unit.skillDesc || ""),
      skillIcon: absoluteAsset(unit.skillIcon),
    }));
    const items = catalogEntries(raw, "items").map((item) => ({
      ...item,
      id: String(item.id || ""),
      name: String(item.name || ""),
      icon: absoluteAsset(item.icon),
      type: String(item.type || ""),
      category: String(item.category || "combined"),
      role: String(item.role || ""),
      desc: String(item.desc || ""),
      synthesis: Array.isArray(item.synthesis) ? item.synthesis.map(String) : [],
    }));
    const traits = catalogEntries(raw, "traits").map((trait) => ({
      ...trait,
      id: String(trait.id || ""),
      name: String(trait.name || ""),
      kind: String(trait.kind || ""),
      breakpoints: Array.isArray(trait.breakpoints) ? trait.breakpoints.map(Number).filter(Number.isFinite) : [],
      colors: Array.isArray(trait.colors) ? trait.colors.map(Number).filter(Number.isFinite) : [],
      icon: absoluteAsset(trait.icon),
      prefix: String(trait.prefix || ""),
      desc: String(trait.desc || ""),
    }));
    const augments = catalogEntries(raw, "augments").map((augment) => ({
      ...augment,
      id: String(augment.id || ""),
      name: String(augment.name || ""),
      level: finiteNumber(augment.level),
      rarity: String(augment.rarity || "gold"),
      desc: String(augment.desc || ""),
      icon: absoluteAsset(augment.icon),
    }));
    return {
      raw,
      units,
      items,
      traits,
      augments,
      unitById: new Map(units.map((unit) => [unit.id, unit])),
      unitByName: new Map(units.map((unit) => [normalizeName(unit.name), unit])),
      itemById: new Map(items.map((item) => [item.id, item])),
      itemByName: new Map(items.map((item) => [normalizeName(item.name), item])),
      traitByName: new Map(traits.map((trait) => [normalizeName(trait.name), trait])),
      augmentByName: new Map(augments.map((augment) => [normalizeName(augment.name), augment])),
    };
  }

  function normalizeStats(raw, catalog) {
    const entities = raw?.entities || {};
    const units = (Array.isArray(entities.units) ? entities.units : []).map((entry) => {
      const { by_rank: byRank, ...rest } = entry;
      return rest;
    });
    const items = (Array.isArray(entities.items) ? entities.items : []).map((entry) => {
      const { by_rank: byRank, ...rest } = entry;
      return rest;
    });
    const traits = (Array.isArray(entities.traits) ? entities.traits : []).map((entry) => {
      const { by_rank: byRank, ...rest } = entry;
      return rest;
    });
    const augments = (Array.isArray(raw?.augments) ? raw.augments : []).map((entry) => ({
      name: String(entry.name || ""),
      round: String(entry.round || "all"),
      level: finiteNumber(entry.level),
      rarity: String(entry.rarity || catalog.augmentByName.get(normalizeName(entry.name))?.rarity || "gold"),
      samples: finiteNumber(entry.samples),
      avg_placement: finiteNumber(entry.avg_placement),
      top4_rate: finiteNumber(entry.top4_rate),
      win_rate: finiteNumber(entry.win_rate),
      play_rate: finiteNumber(entry.play_rate),
      strength: finiteNumber(entry.strength),
      rated: Boolean(entry.rated),
      tier: String(entry.tier || ""),
    }));
    return {
      units,
      items,
      traits,
      augments,
    };
  }

  function resolveLocalHero(localData, name, traits = []) {
    const requested = heroAliasName(name);
    const normalized = normalizeName(requested);
    const matches = (localData?.heroes || []).filter(
      (hero) => normalizeName(hero.name) === normalized || normalizeName(heroAliasName(hero.name)) === normalized
    );
    if (!matches.length) return null;
    if (matches.length === 1) return matches[0];
    const traitSet = new Set((traits || []).map(normalizeName).filter(Boolean));
    return (
      matches
        .slice()
        .sort((a, b) => {
          const aOverlap = (a.traits || []).filter((trait) => traitSet.has(normalizeName(trait))).length;
          const bOverlap = (b.traits || []).filter((trait) => traitSet.has(normalizeName(trait))).length;
          return bOverlap - aOverlap;
        })[0] || matches[0]
    );
  }

  function localItemResolver(localData) {
    const byName = new Map();
    (localData?.items || []).forEach((item) => {
      [item.name, item.baseName, item.localName].filter(Boolean).forEach((name) => {
        const key = normalizeName(name);
        if (key && !byName.has(key)) byName.set(key, item);
      });
    });
    return (name) => {
      const alias = itemAliasName(name);
      return byName.get(normalizeName(name)) || byName.get(normalizeName(alias)) || null;
    };
  }

  function resolveItem(catalog, localItem, id, name) {
    const catalogItem =
      catalog.itemById.get(String(id || "")) ||
      catalog.itemByName.get(normalizeName(name || "")) ||
      null;
    const local = localItem ? localItem(name || catalogItem?.name || "") : null;
    const finalName = catalogItem?.name || name || local?.name || "装备";
    const category = catalogItem?.category || "combined";
    const type =
      category === "combined"
        ? "standard"
        : category === "radiant"
          ? "radiant"
          : category === "artifact"
            ? "artifact"
            : category === "emblem"
              ? "emblem"
              : "special";
    return {
      id: String(id || catalogItem?.id || local?.id || ""),
      key: local?.key || (catalogItem ? `MAOMI_${catalogItem.id}` : `MAOMI_${hashString(finalName)}`),
      name: finalName,
      icon: local?.icon || catalogItem?.icon || "",
      effect: catalogItem?.desc || local?.effect || "装备效果以游戏内说明为准。",
      category,
      type,
      typeLabel: catalogItem?.type || "",
    };
  }

  function transformInsight(rawComp, catalog) {
    if (!rawComp || typeof rawComp !== "object") return null;
    const board = (Array.isArray(rawComp.board) ? rawComp.board : []).map((entry) => ({
      ...entry,
      icon: absoluteAsset(entry.icon),
      heat: entry.heat && typeof entry.heat === "object" ? { ...entry.heat } : {},
    }));
    const transitions = {};
    Object.entries(rawComp.transitions || {}).forEach(([round, transition]) => {
      transitions[round] = {
        ...transition,
        units: (Array.isArray(transition?.units) ? transition.units : []).map((unit) => ({
          ...unit,
          icon: absoluteAsset(unit.icon),
        })),
        holders: (Array.isArray(transition?.holders) ? transition.holders : []).map((holder) => ({
          ...holder,
          icon: absoluteAsset(holder.icon),
          items: (Array.isArray(holder.items) ? holder.items : []).map((item) => ({
            ...item,
            icon: absoluteAsset(item.icon),
          })),
        })),
      };
    });
    const augments = {};
    Object.entries(rawComp.augments || {}).forEach(([round, entries]) => {
      augments[round] = (Array.isArray(entries) ? entries : []).map((augment) => {
        const meta = catalog.augmentByName.get(normalizeName(augment.name));
        return {
          ...augment,
          icon: absoluteAsset(augment.icon || meta?.icon || ""),
          rarity: String(augment.tier || meta?.rarity || "gold"),
          desc: String(augment.desc || meta?.desc || ""),
        };
      });
    });
    const equip = {};
    Object.entries(rawComp.equip || {}).forEach(([unitName, entries]) => {
      equip[unitName] = (Array.isArray(entries) ? entries : []).map((item) => ({
        id: String(item.id || ""),
        name: String(item.name || ""),
        play: finiteNumber(item.play),
        avg: finiteNumber(item.avg),
        delta: item.delta === null || item.delta === undefined ? null : finiteNumber(item.delta),
      }));
    });
    return {
      ...rawComp,
      board,
      transitions,
      augments,
      equip,
    };
  }

  function matchInsight(row, insightsRoot) {
    const namespace = insightsRoot?.jcc?.comps ? insightsRoot.jcc : insightsRoot?.comps ? insightsRoot : null;
    if (!namespace?.comps) return null;
    const aliases = namespace.aliases || {};
    const names = [row?.name, row?.display_name, row?.display_trait_name]
      .map((value) => String(value || "").trim())
      .filter(Boolean);
    for (const rawName of names) {
      const stripped = rawName.replace(/样本少$/, "").trim();
      const candidates = Array.from(new Set([rawName, stripped].filter(Boolean)));
      for (const name of candidates) {
        const key = aliases[name] || name;
        if (namespace.comps[key]) return { key, comp: namespace.comps[key] };
      }
    }
    const unitNames = new Set(
      (Array.isArray(row?.units) ? row.units : [])
        .map((unit) => String(unit?.name || unit?.api_name || "").replace(/\s*[（(][^)）]+[)）]\s*$/, "").trim())
        .filter(Boolean)
    );
    if (!unitNames.size) return null;
    let bestKey = "";
    let bestComp = null;
    let bestOverlap = 0;
    Object.entries(namespace.comps).forEach(([key, entry]) => {
      const core = (Array.isArray(entry?.core) ? entry.core : []).map(String).filter(Boolean);
      if (core.length && !core.every((unit) => unitNames.has(unit))) return;
      const set = new Set((Array.isArray(entry?.units) ? entry.units : []).map(String).filter(Boolean));
      let overlap = 0;
      unitNames.forEach((unit) => {
        if (set.has(unit)) overlap += 1;
      });
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestKey = key;
        bestComp = entry;
      }
    });
    return bestOverlap >= 5 && bestComp ? { key: bestKey, comp: bestComp } : null;
  }

  function lineupNameVariants(value) {
    const raw = String(value || "").trim();
    if (!raw) return [];
    return Array.from(
      new Set([normalizeName(raw), normalizeName(raw.replace(/^\d+/, ""))].filter(Boolean))
    );
  }

  function isValidJccLineupCode(value) {
    return /^【阵容码】#[^#]+#[A-Za-z0-9+/=_-]{16,}$/.test(String(value || "").trim());
  }

  function normalizeTeamCodeEntries(raw) {
    const entries = Array.isArray(raw?.entries) ? raw.entries : [];
    return entries
      .map((entry) => ({
        name: String(entry?.name || "").trim(),
        compKey: String(entry?.comp_key || "").trim(),
        aliases: Array.isArray(entry?.aliases) ? entry.aliases.map(String).filter(Boolean) : [],
        carries: Array.isArray(entry?.carries) ? entry.carries.map(String).filter(Boolean) : [],
        units: Array.isArray(entry?.units) ? entry.units.map(String).filter(Boolean) : [],
        code: String(entry?.code || "").trim(),
      }))
      .filter((entry) => entry.code && isValidJccLineupCode(entry.code));
  }

  function lineupCarryNames(comp) {
    const fromUnits = (Array.isArray(comp?.units) ? comp.units : [])
      .filter((unit) => unit?.isCarry || unit?.isSubCarry)
      .map((unit) => unit.name)
      .filter(Boolean);
    if (fromUnits.length) return fromUnits;
    const title = String(comp?.title || "");
    const suffix = title.includes("·") ? title.split("·").slice(1).join("·") : "";
    return suffix.split("&").map((part) => part.trim()).filter(Boolean);
  }

  function matchTeamCodeForComp(comp, entries) {
    const titleKeys = new Set([
      ...lineupNameVariants(comp?.title),
      ...lineupNameVariants(comp?.name),
    ]);
    for (const entry of entries) {
      const entryKeys = new Set([
        ...lineupNameVariants(entry.name),
        ...lineupNameVariants(entry.compKey),
        ...entry.aliases.flatMap(lineupNameVariants),
      ]);
      if (Array.from(entryKeys).some((key) => titleKeys.has(key))) return entry;
    }

    const compCarries = new Set(lineupCarryNames(comp).map(normalizeName).filter(Boolean));
    const roster = new Set(
      (Array.isArray(comp?.units) ? comp.units : [])
        .map((unit) => normalizeName(unit?.name))
        .filter(Boolean)
    );
    if (!compCarries.size || !roster.size) return null;

    let best = null;
    for (const entry of entries) {
      const entryCarries = new Set(entry.carries.map(normalizeName).filter(Boolean));
      if (
        !entryCarries.size ||
        entryCarries.size !== compCarries.size ||
        !Array.from(entryCarries).every((name) => compCarries.has(name))
      ) {
        continue;
      }
      const entryUnits = new Set(entry.units.map(normalizeName).filter(Boolean));
      const overlap = Array.from(entryUnits).filter((name) => roster.has(name)).length;
      const similarity = overlap / roster.size;
      if (similarity < 0.8) continue;
      if (!best || similarity > best.similarity) best = { entry, similarity };
    }
    return best?.entry || null;
  }

  function tierForMaomi(rawTier) {
    return TIER_MAP[String(rawTier || "").trim()] || "D";
  }

  function bestBoardPosition(insight, unitName) {
    const boardEntry = (insight?.board || []).find((entry) => normalizeName(entry.unit) === normalizeName(unitName));
    if (!boardEntry) return null;
    const heatEntries = Object.entries(boardEntry.heat || {}).map(([key, value]) => {
      const match = key.match(/^(\d+),(\d+)$/);
      if (!match) return null;
      const x = Number(match[1]);
      const y = Number(match[2]);
      if (x < 0 || x > 6 || y < 0 || y > 3) return null;
      return { key: `${y + 1},${x + 1}`, rate: finiteNumber(value) };
    }).filter(Boolean);
    if (heatEntries.length) {
      heatEntries.sort((a, b) => b.rate - a.rate);
      return { key: heatEntries[0].key, rate: heatEntries[0].rate };
    }
    const x = finiteNumber(boardEntry.x, -1);
    const y = finiteNumber(boardEntry.y, -1);
    if (x >= 0 && x <= 6 && y >= 0 && y <= 3) return { key: `${y + 1},${x + 1}`, rate: finiteNumber(boardEntry.conf) };
    return null;
  }

  function fallbackPosition(index, unit, usedPositions) {
    const carry = Boolean(unit.isCarry);
    const tank = Boolean(unit.isTank);
    const rowOrder = carry ? [4, 3] : tank ? [1, 2] : [2, 1, 3, 4];
    for (const row of rowOrder) {
      for (let col = 1; col <= 7; col += 1) {
        const key = `${row},${col}`;
        if (!usedPositions.has(key)) {
          usedPositions.add(key);
          return key;
        }
      }
    }
    const row = (Math.floor(index / 7) % 4) + 1;
    const col = (index % 7) + 1;
    usedPositions.add(`${row},${col}`);
    return `${row},${col}`;
  }

  function buildTraitEntries(effectiveTraits, catalog) {
    return Object.entries(effectiveTraits || {})
      .map(([name, count]) => {
        const meta = catalog.traitByName.get(normalizeName(name)) || null;
        const breakpoints = Array.isArray(meta?.breakpoints) ? meta.breakpoints : [];
        const numericCount = finiteNumber(count);
        let activeIndex = -1;
        breakpoints.forEach((breakpoint, index) => {
          if (numericCount >= breakpoint) activeIndex = index;
        });
        const nextIndex = activeIndex >= 0 ? activeIndex : 0;
        const breakpoint = breakpoints[nextIndex] || numericCount || 0;
        const style = meta?.colors?.[nextIndex] || 1;
        return {
          key: String(meta?.id || meta?.name || name),
          name,
          count: numericCount,
          breakpoint,
          level: nextIndex + 1,
          numList: breakpoints.join("|"),
          style,
          icon: meta?.icon || "",
          desc: meta?.desc || "",
        };
      })
      .filter((trait) => trait.name && trait.count > 0)
      .sort((a, b) => (b.style || 0) - (a.style || 0) || b.count - a.count || a.name.localeCompare(b.name, "zh-CN"));
  }

  function buildBuilds(row, insight, catalog, localItem) {
    return (Array.isArray(row?.units) ? row.units : [])
      .map((unit) => {
        const localHero = resolveLocalHero({ heroes: [] }, unit.name || unit.api_name, unit.traits || []);
        const unitKey = localHero?.key || `MAOMI_${unit.id || hashString(unit.name)}`;
        const items = Object.entries(unit.items || {})
          .map(([id, item]) => {
            const resolved = resolveItem(catalog, localItem, item.id || id, item.name);
            const detail = Object.values(insight?.equip || {}).length
              ? (insight.equip?.[unit.name] || []).find((entry) => String(entry.id) === String(resolved.id))
              : null;
            return {
              ...resolved,
              playRate: finiteNumber(detail?.play ?? item.play_rate) * 100,
              avgPlacement: finiteNumber(detail?.avg ?? item.avg_rank),
              placementDelta: finiteNumber(detail?.delta ?? item.delta),
              rawPlayRate: finiteNumber(item.play_rate),
              rawAvgRank: finiteNumber(item.avg_rank),
              rawDelta: finiteNumber(item.delta),
            };
          })
          .sort((a, b) => (b.playRate || 0) - (a.playRate || 0))
          .slice(0, 8);
        return {
          unitKey,
          unitName: unit.name || unit.api_name || "",
          items,
          freq: finiteNumber(unit.freq),
          avgTier: finiteNumber(unit.avg_tier),
          isCarry: Boolean(unit.is_mc),
          isTank: Boolean(unit.is_tank),
        };
      })
      .filter((build) => build.items.length);
  }

  function buildLineupData({ preview, insightsRoot, teamCodes, catalog, localData, meta, patchDisplay }) {
    const rows = Array.isArray(preview?.rows) ? preview.rows : [];
    const ratedRows = rows.filter((row) => row.sample_rated !== false);
    const selectedRows = ratedRows.length ? ratedRows : rows;
    const localItem = localItemResolver(localData);
    const teamCodeEntries = normalizeTeamCodeEntries(teamCodes);
    const insights = {};
    const comps = selectedRows.map((row, index) => {
      const clusterId = `maomi_${hashString(row.name || row.display_name || index)}`;
      const matched = matchInsight(row, insightsRoot);
      const insight = matched ? transformInsight(matched.comp, catalog) : null;
      if (insight) insights[clusterId] = insight;
      const units = Array.isArray(row.units) ? row.units : [];
      const primaryName = String(row.carry_signature?.[0] || units.find((unit) => unit.is_mc)?.name || units[0]?.name || "");
      const secondaryName = String(row.carry_signature?.[1] || units.filter((unit) => unit.is_mc)[1]?.name || "");
      const carryLocal = resolveLocalHero(localData, primaryName, units.find((unit) => unit.name === primaryName)?.traits || []);
      const carryKey = carryLocal?.key || `MAOMI_${units.find((unit) => unit.name === primaryName)?.id || hashString(primaryName)}`;
      const usedPositions = new Set();
      units.forEach((unit) => {
        const boardPosition = bestBoardPosition(insight, unit.name || unit.api_name)?.key;
        if (boardPosition) usedPositions.add(boardPosition);
      });
      const roster = units.map((unit, unitIndex) => {
        const localHero = resolveLocalHero(localData, unit.name || unit.api_name, unit.traits || []);
        const key = localHero?.key || `MAOMI_${unit.id || hashString(unit.name)}`;
        const position = bestBoardPosition(insight, unit.name || unit.api_name)?.key || fallbackPosition(unitIndex, {
          isCarry: unit.is_mc,
          isTank: unit.is_tank,
        }, usedPositions);
        const name = localHero?.name || unit.name || unit.api_name || "棋子";
        return {
          key,
          id: String(localHero?.id || unit.id || key),
          name,
          cost: finiteNumber(unit.cost, localHero?.cost),
          img: localHero?.img || absoluteAsset(unit.avatar),
          traits: Array.isArray(unit.traits) ? unit.traits.slice() : Array.isArray(localHero?.traits) ? localHero.traits.slice() : [],
          star: unit.needs_3star ? 3 : null,
          position,
          isCarry: normalizeName(name) === normalizeName(primaryName) || Boolean(unit.is_mc && !secondaryName),
          isSubCarry: normalizeName(name) === normalizeName(secondaryName),
          isCore: Boolean(unit.is_mc) || (insight?.core || []).some((coreName) => normalizeName(coreName) === normalizeName(unit.name)),
          isTank: Boolean(unit.is_tank),
          freq: finiteNumber(unit.freq),
          avgTier: finiteNumber(unit.avg_tier),
          avgItems: finiteNumber(unit.avg_items),
        };
      });
      const builds = buildBuilds(row, insight, catalog, localItem).map((build) => ({
        ...build,
        unitKey: roster.find((unit) => normalizeName(unit.name) === normalizeName(build.unitName))?.key || build.unitKey,
      }));
      const traits = buildTraitEntries(row.effective_traits || {}, catalog);
      const topAugments = (Array.isArray(row.top_augments) ? row.top_augments : []).map((name) => {
        const metaAug = catalog.augmentByName.get(normalizeName(name)) || null;
        return {
          name,
          rarity: metaAug?.rarity || "gold",
          icon: metaAug?.icon || "",
          desc: metaAug?.desc || "",
        };
      });
      const comp = {
        clusterId,
        rank: index + 1,
        tier: tierForMaomi(row.tier),
        rawTier: row.tier || "",
        title: row.display_name || row.name || `阵容 ${index + 1}`,
        mainTrait: row.main_trait_name || row.display_trait_name || traits[0]?.name || "混合阵容",
        carryKey,
        units: roster,
        builds,
        traits,
        topAugments,
        conditions: [],
        placementDistribution: [],
        count: finiteNumber(row.count),
        avg: roundNumber(row.avgRank, 3),
        pickRate: roundNumber(row.play ?? finiteNumber(row.playRate) * 100, 2),
        win: roundNumber(finiteNumber(row.top1Rate) * 100, 2),
        top4: roundNumber(finiteNumber(row.top4Rate) * 100, 2),
        playRate: roundNumber(row.playRate, 6),
        score: finiteNumber(row.score),
        sampleRated: row.sample_rated !== false,
        insightKey: insight ? clusterId : "",
        latestPatchStats: row.latest_patch_stats || null,
        detailEarlyBoards: Array.isArray(row.detail_early_boards) ? row.detail_early_boards : [],
        gameVersion: patchDisplay,
      };
      const matchedCode = matchTeamCodeForComp(comp, teamCodeEntries);
      if (matchedCode) comp.gameCode = matchedCode.code;
      return comp;
    });
    const lineupCodeCount = comps.filter((comp) => Boolean(comp.gameCode)).length;
    const season = meta.setNumber ? `s${meta.setNumber}` : "s19";
    return {
      source: "MaomiTFT 金铲铲大数据",
      sourceUrl: "https://maomitft.com/index.html",
      updatedAt: meta.updatedAt,
      gameSet: meta.setNumber ? `S${meta.setNumber} · ${meta.setName || ""}` : "S19",
      gameVersion: patchDisplay,
      battleCount: meta.recordCount,
      matchCount: meta.matchCount,
      recordCount: meta.recordCount,
      minSample: finiteNumber(preview?.source_meta?.rating_min_samples, 300),
      rawCompCount: rows.length,
      excludedLowSample: Math.max(0, rows.length - comps.length),
      compCount: comps.length,
      lineupCodeSource: "MaomiTFT 金铲铲游戏内阵容码",
      lineupCodeSourceUrl: `${TEAM_CODES_BASE}?season=${season}`,
      lineupCodeUpdatedAt: teamCodes?.updated_at ? shanghaiDate(teamCodes.updated_at) : meta.updatedAt,
      lineupCodeCount,
      comps,
      insights,
    };
  }

  async function syncSnapshots(options = {}) {
    const {
      localData = { heroes: [], items: [] },
      fetchImpl = globalThis.fetch,
      onProgress = () => {},
      minRatedOnly = true,
    } = options;
    onProgress({ phase: "start", message: "读取 MaomiTFT 当前数据世代…" });
    const current = await fetchJson(`${LIVE_BASE}/current.json`, { fetchImpl, label: "current" });
    const generation = String(current?.generation || "").trim();
    if (!generation) throw new Error("MaomiTFT current.json 缺少 generation");
    const generationBase = `${LIVE_BASE}/generations/${encodeURIComponent(generation)}`;
    onProgress({ phase: "fetch", message: `抓取 ${generation} 静态目录与统计快照…` });
    const [rawCatalog, preview, rawStats, rawUnitEquip] = await Promise.all([
      fetchJson(`${generationBase}/jcc_static_catalog.json`, { fetchImpl, label: "static catalog" }),
      fetchJson(`${generationBase}/jcc_preview_generation.json`, { fetchImpl, label: "preview" }),
      fetchJson(`${generationBase}/jcc_stats_snapshot.json`, { fetchImpl, label: "stats snapshot" }),
      fetchJson(`${generationBase}/unit_equip.json`, { fetchImpl, label: "unit equip" }),
    ]);
    const catalog = normalizeCatalog(rawCatalog);
    const stats = normalizeStats(rawStats, catalog);
    const setNumber = finiteNumber(preview?.source_meta?.set_number, 19);
    const patchDisplay = String(
      preview?.source_meta?.patch_display || rawStats?.patch_display || String(rawStats?.patch || "").split(".").slice(-1)[0] || "19.2"
    );
    const generatedAt = finiteNumber(preview?.source_meta?.generated_at, finiteNumber(rawStats?.generated_at, finiteNumber(current?.updated_at)));
    const updatedAt = shanghaiDate(generatedAt);
    const meta = {
      source: "MaomiTFT 金铲铲大数据",
      sourceUrl: "https://maomitft.com/index.html",
      updatedAt,
      gameVersion: patchDisplay,
      patch: String(preview?.source_meta?.patch || rawStats?.patch || ""),
      generation,
      recordCount: finiteNumber(rawStats?.record_count, finiteNumber(preview?.source_meta?.total_samples, finiteNumber(current?.record_count))),
      matchCount: finiteNumber(rawStats?.match_count, finiteNumber(preview?.source_meta?.total_matches)),
      sampleCount: finiteNumber(rawStats?.record_count, finiteNumber(preview?.source_meta?.total_samples, finiteNumber(current?.record_count))),
      rank: String(rawStats?.rank || preview?.source_meta?.rank || "高分玩家社群"),
      windowDays: finiteNumber(rawStats?.window_days, finiteNumber(preview?.source_meta?.window_days, 7)),
      setNumber,
      setName: String(preview?.source_meta?.set_name || rawCatalog?.set_name || ""),
      ratingMinSamples: finiteNumber(preview?.source_meta?.rating_min_samples, 300),
      minCompSamples: finiteNumber(preview?.source_meta?.min_comp_samples, finiteNumber(rawStats?.rating_min_samples, 150)),
    };
    onProgress({ phase: "fetch", message: `抓取 S${setNumber} 阵容洞察与阵容码数据…` });
    let insightsRoot = null;
    let teamCodesRoot = null;
    const warnings = [];
    const [insightsResult, teamCodesResult] = await Promise.allSettled([
      fetchJson(`${SITE_BASE}/data/s${setNumber}/comp_insights_v4.json`, {
        fetchImpl,
        label: "comp insights",
      }),
      fetchJson(`${TEAM_CODES_BASE}?season=s${setNumber}`, {
        fetchImpl,
        label: "team codes",
      }),
    ]);
    if (insightsResult.status === "fulfilled") insightsRoot = insightsResult.value;
    else warnings.push(`阵容洞察抓取失败：${insightsResult.reason?.message || String(insightsResult.reason || "")}`);
    if (teamCodesResult.status === "fulfilled") teamCodesRoot = teamCodesResult.value;
    else warnings.push(`阵容码抓取失败：${teamCodesResult.reason?.message || String(teamCodesResult.reason || "")}`);
    if (minRatedOnly === false) {
      preview.rows = Array.isArray(preview.rows) ? preview.rows : [];
    }
    const builtLineup = buildLineupData({
      preview,
      insightsRoot,
      teamCodes: teamCodesRoot,
      catalog,
      localData,
      meta,
      patchDisplay,
    });
    const { insights, ...lineupData } = builtLineup;
    const unitEquip = {
      items: Array.isArray(rawUnitEquip?.items) ? rawUnitEquip.items.map(String) : [],
      units: rawUnitEquip?.units && typeof rawUnitEquip.units === "object" ? rawUnitEquip.units : {},
      patch: String(rawUnitEquip?.patch || ""),
      generatedAt: rawUnitEquip?.generated_at || "",
    };
    const maomiData = {
      meta,
      catalog: {
        units: catalog.units,
        items: catalog.items,
        traits: catalog.traits,
        augments: catalog.augments,
      },
      stats,
      unitEquip,
      insights,
    };
    const insightMatched = lineupData.comps.filter((comp) => Boolean(comp.insightKey)).length;
    const codeMatched = lineupData.comps.filter((comp) => Boolean(comp.gameCode)).length;
    onProgress({
      phase: "done",
      message: `同步完成 · ${updatedAt} · ${lineupData.comps.length} 套阵容 · ${insightMatched} 套含洞察 · ${codeMatched} 套含阵容码`,
    });
    return {
      maomiData,
      lineupData,
      warnings,
      meta,
      updatedAt,
    };
  }

  return {
    syncSnapshots,
    fetchJson,
    normalizeName,
    shanghaiDate,
    SITE_BASE,
    LIVE_BASE,
  };
});
