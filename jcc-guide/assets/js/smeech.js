(function () {
  "use strict";

  const SMEECH_DATA = window.JCC_SMEECH_DATA;
  const MAOMI = window.JCC_MAOMI_DATA;
  const HERO_DATA = window.JCC_DATA;
  if (!SMEECH_DATA || !MAOMI || !HERO_DATA) return;

  const SELF = SMEECH_DATA.self || "史密奇";
  const TARGET_TRAITS = Number(SMEECH_DATA.targetTraits) || 9;
  const EXTRA_SLOTS = { 纳什男爵: 2 };
  const STAR_TRAITS = { "K/DA": true };
  const EFFORT = { 1: 3, 2: 2, 3: 1, 4: 1, 5: 1.5, 7: 2 };
  const COSTS = [1, 2, 3, 4, 5, 7];
  const CRAFTABLE_EMBLEMS = [
    "摇滚恶魔",
    "心之钢",
    "大触打击乐",
    "离子火花",
    "K/DA",
    "海之歌",
    "五杀乐队",
    "古典乐",
    "法师",
    "护卫",
    "主唱",
    "音乐制作人",
    "舞者",
    "天才",
    "非主流",
    "迅击鼓手",
  ];
  const UNCRAFTABLE_EMBLEMS = ["编舞师", "高能流行", "爵士乐", "主宰", "经纪人", "真实伤害"];
  const EMBLEM_TRAITS = CRAFTABLE_EMBLEMS.concat(UNCRAFTABLE_EMBLEMS);

  function normalize(value) {
    return String(value == null ? "" : value)
      .toLocaleLowerCase("zh-CN")
      .replace(/[\s·_/|'"`，,。.\-]+/g, "");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function firstBreakpoint(breakpoints) {
    if (Array.isArray(breakpoints)) {
      for (const item of breakpoints) {
        const number = Number(item);
        if (Number.isFinite(number) && number > 0) return number;
      }
      return 0;
    }
    const match = /\d+/.exec(String(breakpoints || ""));
    return match ? Number(match[0]) : 0;
  }

  function truncate(value, limit) {
    const text = String(value || "").trim();
    if (text.length <= limit) return text;
    return `${text.slice(0, limit)}…`;
  }

  const heroByName = new Map(
    (Array.isArray(HERO_DATA.heroes) ? HERO_DATA.heroes : []).map((hero) => [hero.name, hero])
  );
  const maomiUnits = Array.isArray(MAOMI.catalog?.units) ? MAOMI.catalog.units : [];
  const maomiTraits = Array.isArray(MAOMI.catalog?.traits) ? MAOMI.catalog.traits : [];

  const traitUnitCounts = new Map();
  for (const unit of maomiUnits) {
    const seen = new Set();
    for (const trait of unit.traits || []) {
      if (!trait || seen.has(trait)) continue;
      seen.add(trait);
      traitUnitCounts.set(trait, (traitUnitCounts.get(trait) || 0) + 1);
    }
  }

  const traits = {};
  const traitNames = [];
  for (const trait of maomiTraits) {
    if (!trait || !trait.name) continue;
    if (trait.name === "合奏" || trait.name === "神秘乐器") continue;
    if (traits[trait.name]) continue;
    const breakpoints = Array.isArray(trait.breakpoints) ? trait.breakpoints : [];
    const unitCount = traitUnitCounts.get(trait.name) || 0;
    const singleUnitExclusive = unitCount <= 1 && breakpoints.length <= 1;
    const min = firstBreakpoint(breakpoints);
    if (singleUnitExclusive || !min) continue;
    traits[trait.name] = {
      name: trait.name,
      min,
      icon: trait.icon || "",
      kind: trait.kind || "",
      desc: trait.desc || trait.prefix || "",
    };
    traitNames.push(trait.name);
  }

  const traitIndex = {};
  traitNames.forEach((name, index) => {
    traitIndex[name] = index;
  });

  const units = [];
  const byName = Object.create(null);
  let selfUnit = null;
  for (const raw of maomiUnits) {
    if (!raw || !raw.name) continue;
    const hero = heroByName.get(raw.name);
    const rawTraits = Array.isArray(raw.traits) ? raw.traits.slice() : [];
    const eligibleTraits = rawTraits.filter((name) => traits[name]);
    const cost = Number(SMEECH_DATA.costOverrides?.[raw.name]) || Number(raw.cost) || 0;
    const gated = Boolean(SMEECH_DATA.gatedUnits?.[raw.name]);
    const unit = {
      name: raw.name,
      cost,
      icon: hero?.img || raw.icon || "",
      fallbackIcon: raw.icon || "",
      rawTraits,
      traits: eligibleTraits,
      tidx: eligibleTraits.map((name) => traitIndex[name]),
      gated,
      unlock: SMEECH_DATA.gatedUnits?.[raw.name] || "",
      slots: EXTRA_SLOTS[raw.name] || 1,
      code: Number(SMEECH_DATA.plannerCodes?.[raw.name]) || 0,
      nickname: hero?.nickname || "",
      title: hero?.title || "",
      role: hero?.role || "",
    };
    unit.searchText = normalize(
      [unit.name, unit.nickname, unit.title, unit.role].concat(rawTraits).join(" ")
    );
    if (raw.name === SELF) {
      selfUnit = unit;
      continue;
    }
    byName[unit.name] = unit;
    units.push(unit);
  }

  const ensembleTrait = maomiTraits.find((trait) => trait && trait.name === "合奏");
  const ensembleMin = firstBreakpoint(ensembleTrait?.breakpoints) || 3;
  const ensembleLineups = (Array.isArray(SMEECH_DATA.ensembleLineups) ? SMEECH_DATA.ensembleLineups : [])
    .map((lineup) => ({
      n: String(lineup?.n || ""),
      units: (Array.isArray(lineup?.units) ? lineup.units : []).filter((name) => byName[name]),
    }))
    .filter((lineup) => lineup.units.length);
  const ensemblePoolSet = new Set(["娑娜"]);
  ensembleLineups.forEach((lineup) => lineup.units.forEach((name) => ensemblePoolSet.add(name)));
  const ensemble = ensembleLineups.length
    ? {
        name: "合奏",
        min: ensembleMin,
        icon: ensembleTrait?.icon || "",
        lineups: ensembleLineups,
        pool: Array.from(ensemblePoolSet).filter((name) => byName[name]),
      }
    : null;

  const allUnits = units.slice().sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name, "zh"));

  const model = {
    traits,
    traitNames,
    traitIndex,
    units,
    byName,
    allUnits,
    self: selfUnit
      ? {
          name: SELF,
          cost: selfUnit.cost,
          icon: selfUnit.icon,
          code: selfUnit.code,
        }
      : null,
    targetTraits: TARGET_TRAITS,
    ensemble,
  };

  function deriveEnsemble(baseModel, names) {
    if (!baseModel || !baseModel.ensemble || !Array.isArray(names) || !names.length) return baseModel;
    if (baseModel.ensembleDerived) return baseModel;
    const validNames = names.filter((name) => baseModel.byName[name]);
    if (!validNames.length) return baseModel;
    const key = validNames.slice().sort().join("|");
    baseModel._ensCache = baseModel._ensCache || Object.create(null);
    if (baseModel._ensCache[key]) return baseModel._ensCache[key];

    const inSet = new Set(validNames);
    inSet.add("娑娜");
    const ensembleTraitIndex = baseModel.traitNames.length;
    const nextTraitNames = baseModel.traitNames.concat(["合奏"]);
    const nextTraitIndex = Object.assign({}, baseModel.traitIndex, { 合奏: ensembleTraitIndex });
    const nextTraits = Object.assign({}, baseModel.traits, {
      合奏: {
        name: "合奏",
        min: baseModel.ensemble.min,
        icon: baseModel.ensemble.icon || "",
        kind: "class",
        desc: "选定本局合奏组合后，组合成员与娑娜获得合奏；3 人激活。",
      },
    });
    const nextUnits = baseModel.units.map((unit) => {
      if (!inSet.has(unit.name) || unit.traits.includes("合奏")) return unit;
      return Object.assign({}, unit, {
        traits: unit.traits.concat(["合奏"]),
        tidx: unit.tidx.concat([ensembleTraitIndex]),
      });
    });
    const nextByName = Object.create(null);
    nextUnits.forEach((unit) => {
      nextByName[unit.name] = unit;
    });
    const derived = Object.assign({}, baseModel, {
      traits: nextTraits,
      traitNames: nextTraitNames,
      traitIndex: nextTraitIndex,
      units: nextUnits,
      byName: nextByName,
      ensembleDerived: true,
      ensembleUnits: Array.from(inSet).filter((name) => nextByName[name]),
    });
    baseModel._ensCache[key] = derived;
    return derived;
  }

  function countTraits(currentModel, board, emblems) {
    const counts = new Int16Array(currentModel.traitNames.length);
    for (const entry of board) {
      const star = Number(entry.star) || 1;
      for (const index of entry.unit.tidx) {
        counts[index] += STAR_TRAITS[currentModel.traitNames[index]] ? star : 1;
      }
    }
    for (const name of emblems || []) {
      const index = currentModel.traitIndex[name];
      if (index != null) counts[index] += 1;
    }
    return counts;
  }

  function assignEmblems(board, emblems) {
    if (!emblems || !emblems.length) return [];
    const load = board.map(() => 0);
    const held = board.map(() => Object.create(null));
    const assignments = [];
    for (const emblem of emblems) {
      let best = -1;
      for (let i = 0; i < board.length; i++) {
        if (load[i] >= 3 || held[i][emblem] || board[i].unit.traits.includes(emblem)) continue;
        if (
          best < 0 ||
          load[i] < load[best] ||
          (load[i] === load[best] && board[i].unit.cost < board[best].unit.cost)
        ) {
          best = i;
        }
      }
      if (best < 0) return null;
      load[best] += 1;
      held[best][emblem] = true;
      assignments.push({ emblem, holder: board[best].unit.name });
    }
    return assignments;
  }

  function activeList(currentModel, counts) {
    const active = [];
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] >= currentModel.traits[currentModel.traitNames[i]].min) active.push(i);
    }
    return active;
  }

  function solve(baseModel, query) {
    const options = query || {};
    const currentModel = deriveEnsemble(baseModel, options.ensemble);
    const owned = (options.owned || [])
      .map((entry) => ({
        unit: currentModel.byName[entry.name],
        star: Number(entry.star) || 1,
        core: Boolean(entry.core),
      }))
      .filter((entry) => entry.unit);
    const ownedNames = Object.create(null);
    owned.forEach((entry) => {
      ownedNames[entry.unit.name] = entry;
    });
    const keepOwned = options.keepOwned !== false;
    const emblems = (options.emblems || []).filter((name) => currentModel.traits[name]);
    const maxSlots = Number(options.maxSlots) || 9;
    const boardCap = Math.min(maxSlots, Number(options.maxBoardSlots) || maxSlots);
    const unlocked = Object.create(null);
    (options.unlocked || []).forEach((name) => {
      unlocked[name] = true;
    });
    const exclude = Object.create(null);
    (options.exclude || []).forEach((name) => {
      exclude[name] = true;
    });
    const maxCost = Number(options.maxCost) || 5;
    const limit = Number(options.limit) || 400;
    const deadline = Date.now() + (Number(options.timeBudgetMs) || 4000);
    const targetTraits = Number(options.targetTraits) || currentModel.targetTraits || TARGET_TRAITS;

    const fixed = owned.filter((entry) => keepOwned || entry.core);
    const fixedSlots = fixed.reduce((sum, entry) => sum + entry.unit.slots, 0);
    const pool = [];
    for (const unit of currentModel.units) {
      if (!unit.tidx.length || exclude[unit.name]) continue;
      const mine = ownedNames[unit.name];
      if (mine) {
        if (!keepOwned && !mine.core) pool.push({ unit, star: mine.star, buy: 0 });
        continue;
      }
      if (unit.gated && !unlocked[unit.name]) continue;
      if (unit.cost > maxCost && !(unit.gated && unlocked[unit.name])) continue;
      pool.push({ unit, star: 1, buy: unit.cost });
    }
    pool.forEach((entry) => {
      entry.effort = entry.buy ? EFFORT[entry.unit.cost] || 2 : 0;
    });
    pool.sort(
      (a, b) =>
        b.unit.tidx.length - a.unit.tidx.length ||
        a.effort - b.effort ||
        b.unit.cost - a.unit.cost
    );

    const mins = currentModel.traitNames.map((name) => currentModel.traits[name].min);
    const results = [];
    let timedOut = false;
    let steps = 0;

    function evaluate(chosen) {
      const board = fixed.concat(chosen);
      const counts = countTraits(currentModel, board, emblems);
      const active = activeList(currentModel, counts);
      if (active.length < targetTraits) return null;
      const holders = assignEmblems(board, emblems);
      if (!holders) return null;
      const slots = board.reduce((sum, entry) => sum + entry.unit.slots, 0);
      return {
        board: board.map((entry) => ({
          name: entry.unit.name,
          cost: entry.unit.cost,
          star: entry.star,
          owned: Boolean(ownedNames[entry.unit.name]),
          icon: entry.unit.icon,
          code: entry.unit.code,
          traits: entry.unit.traits.slice(),
        })),
        buy: chosen.filter((entry) => entry.buy > 0).map((entry) => entry.unit.name),
        sell: owned
          .filter((entry) => board.every((item) => item.unit.name !== entry.unit.name))
          .map((entry) => entry.unit.name),
        buyCost: chosen.reduce((sum, entry) => sum + entry.buy, 0),
        effort: chosen.reduce((sum, entry) => sum + entry.effort, 0),
        cheapBuys: chosen.filter((entry) => entry.buy > 0 && entry.unit.cost <= 2).length,
        slots,
        freeSlots: maxSlots - slots,
        active: active.map((index) => ({
          name: currentModel.traitNames[index],
          count: counts[index],
          min: mins[index],
        })),
        activeCount: active.length,
        emblems: holders,
        near: currentModel.traitNames
          .map((name, index) => ({ name, count: counts[index], min: mins[index] }))
          .filter((trait) => trait.count > 0 && trait.count < trait.min),
      };
    }

    pool.forEach((entry) => {
      entry.inc = entry.unit.tidx.map((index) =>
        STAR_TRAITS[currentModel.traitNames[index]] ? entry.star : 1
      );
      entry.incSum = entry.inc.reduce((sum, value) => sum + value, 0);
    });

    const maxR = maxSlots;
    const traitCount = mins.length;
    const suffixInc = new Array(pool.length + 1);
    const suffixEffort = new Array(pool.length + 1);
    const suffixMaxEffort = new Array(pool.length + 1);
    const suffixTrait = new Array(pool.length + 1);

    suffixInc[pool.length] = new Array(maxR + 1).fill(0);
    suffixEffort[pool.length] = new Array(maxR + 1).fill(Infinity);
    suffixMaxEffort[pool.length] = new Array(maxR + 1).fill(-Infinity);
    suffixEffort[pool.length][0] = 0;
    suffixMaxEffort[pool.length][0] = 0;
    suffixTrait[pool.length] = new Int16Array(traitCount);

    for (let start = pool.length - 1; start >= 0; start--) {
      const values = pool
        .slice(start)
        .map((entry) => entry.incSum)
        .sort((a, b) => b - a);
      const incRow = new Array(maxR + 1).fill(0);
      for (let r = 1; r <= maxR; r++) {
        incRow[r] = incRow[r - 1] + (values[r - 1] || 0);
      }
      suffixInc[start] = incRow;

      const entry = pool[start];
      const effortRow = suffixEffort[start + 1].slice();
      const maxEffortRow = suffixMaxEffort[start + 1].slice();
      for (let r = entry.unit.slots; r <= maxR; r++) {
        const previousEffort = suffixEffort[start + 1][r - entry.unit.slots];
        if (previousEffort !== Infinity) {
          effortRow[r] = Math.min(effortRow[r], previousEffort + entry.effort);
        }
        const previousMax = suffixMaxEffort[start + 1][r - entry.unit.slots];
        if (previousMax !== -Infinity) {
          maxEffortRow[r] = Math.max(maxEffortRow[r], previousMax + entry.effort);
        }
      }
      suffixEffort[start] = effortRow;
      suffixMaxEffort[start] = maxEffortRow;

      const traitRow = Int16Array.from(suffixTrait[start + 1]);
      for (let i = 0; i < entry.unit.tidx.length; i++) {
        traitRow[entry.unit.tidx[i]] += entry.inc[i];
      }
      suffixTrait[start] = traitRow;
    }

    const buckets = new Int16Array(32);
    const topBuf = new Array(maxR + 1);

    function greedyFill(active, budget) {
      for (let deficit = 1; deficit < 32 && active < targetTraits; deficit++) {
        let count = buckets[deficit];
        while (count > 0 && budget >= deficit) {
          budget -= deficit;
          count--;
          active++;
        }
        if (count > 0) break;
      }
      return active;
    }

    function bound(counts, remSlots, start) {
      buckets.fill(0);
      let active = 0;
      for (let i = 0; i < traitCount; i++) {
        const deficit = mins[i] - counts[i];
        if (deficit <= 0) {
          active++;
          continue;
        }
        if (counts[i] + suffixTrait[start][i] >= mins[i]) {
          buckets[Math.min(deficit, 31)]++;
        }
      }
      if (active >= targetTraits) return active;
      const slots = Math.min(remSlots, maxR);
      if (slots <= 0) return active;
      if (greedyFill(active, suffixInc[start][slots]) < targetTraits) return 0;
      let filled = 0;
      for (let i = start; i < pool.length; i++) {
        const entry = pool[i];
        let useful = 0;
        for (let j = 0; j < entry.inc.length; j++) {
          const index = entry.unit.tidx[j];
          const deficit = mins[index] - counts[index];
          if (deficit > 0) useful += Math.min(deficit, entry.inc[j]);
        }
        if (!useful) continue;
        if (filled < slots) {
          topBuf[filled++] = useful;
        } else {
          let smallest = 0;
          for (let q = 1; q < slots; q++) {
            if (topBuf[q] < topBuf[smallest]) smallest = q;
          }
          if (useful > topBuf[smallest]) topBuf[smallest] = useful;
        }
      }
      let budget = 0;
      for (let i = 0; i < filled; i++) budget += topBuf[i];
      return greedyFill(active, budget);
    }

    function search(k, minEffort, maxEffort) {
      const chosen = [];
      let chosenEffort = 0;
      const counts = Int16Array.from(countTraits(currentModel, fixed, emblems));

      function dfs(start, slotsLeft) {
        if (results.length >= limit) return;
        steps++;
        if ((steps & 1023) === 0 && Date.now() > deadline) timedOut = true;
        if (timedOut) return;
        if (slotsLeft === 0) {
          if (chosenEffort > minEffort && chosenEffort <= maxEffort) {
            const result = evaluate(chosen);
            if (result) results.push(result);
          }
          return;
        }
        const minRemaining = suffixEffort[start][Math.min(slotsLeft, maxR)];
        if (chosenEffort + minRemaining > maxEffort) return;
        if (start >= pool.length || bound(counts, slotsLeft, start) < targetTraits) return;
        for (let i = start; i < pool.length; i++) {
          const entry = pool[i];
          if (entry.unit.slots > slotsLeft || chosenEffort + entry.effort > maxEffort) continue;
          let useful = false;
          for (let j = 0; j < entry.unit.tidx.length; j++) {
            if (counts[entry.unit.tidx[j]] < mins[entry.unit.tidx[j]]) {
              useful = true;
              break;
            }
          }
          if (!useful) continue;
          for (let j = 0; j < entry.inc.length; j++) {
            counts[entry.unit.tidx[j]] += entry.inc[j];
          }
          chosen.push(entry);
          chosenEffort += entry.effort;
          dfs(i + 1, slotsLeft - entry.unit.slots);
          chosenEffort -= entry.effort;
          chosen.pop();
          for (let j = 0; j < entry.inc.length; j++) {
            counts[entry.unit.tidx[j]] -= entry.inc[j];
          }
          if (timedOut || results.length >= limit) return;
        }
      }

      dfs(0, k);
    }

    function searchByEffort(k) {
      const minPossible = suffixEffort[0][k];
      const maxPossible = suffixMaxEffort[0][k];
      if (!Number.isFinite(minPossible) || !Number.isFinite(maxPossible)) return;
      let windowSize = Number(options.effortWindow);
      if (!(windowSize > 0)) windowSize = 5;
      let low = -0.5;
      let high = Math.min(maxPossible, minPossible + windowSize);
      while (true) {
        search(k, low, high);
        if (results.length >= limit || timedOut || high >= maxPossible) break;
        low = high;
        high = Math.min(maxPossible, high + windowSize);
      }
    }

    let minAdd = -1;
    const extraDepth = Number(options.extraDepth) || 0;
    for (let k = 0; k + fixedSlots <= boardCap; k++) {
      const before = results.length;
      searchByEffort(k);
      if (results.length > before && minAdd < 0) minAdd = k;
      if (minAdd >= 0 && k >= minAdd + extraDepth) break;
      if (timedOut) break;
    }
    results.sort(
      (a, b) => a.effort - b.effort || a.slots - b.slots || a.buyCost - b.buyCost
    );
    return { results, minAdd, fixedSlots, maxSlots, timedOut };
  }

  function boardKey(result) {
    return result.board
      .map((unit) => unit.name)
      .sort()
      .join(",");
  }

  function traitSet(result) {
    const set = Object.create(null);
    (result.active || []).forEach((trait) => {
      set[trait.name] = true;
    });
    return set;
  }

  function hasEnsembleTrait(result) {
    return Boolean(result?.active?.some((trait) => trait.name === "合奏"));
  }

  function recommend(baseModel, query) {
    const options = query || {};
    const resultSet = solve(
      baseModel,
      Object.assign({ extraDepth: 1 }, options, {
        keepOwned: true,
        owned: (options.owned || []).map((entry) => Object.assign({}, entry, { core: true })),
      })
    );
    const list = resultSet.results;
    const picks = [];
    const used = Object.create(null);

    function add(result, label, why) {
      if (!result || used[boardKey(result)]) return null;
      used[boardKey(result)] = true;
      const card = Object.assign({ label, why }, result);
      picks.push(card);
      return card;
    }

    const useEnsemble = Boolean(options.ensemble && options.ensemble.length);
    const first = add(list[0], "推荐", "最好凑：尽量用 3~5 费牌，少回头找 1、2 费");
    if (!first) return { picks, morePicks: [], result: resultSet };
    if (useEnsemble && hasEnsembleTrait(first)) {
      first.why = "最好凑，且已用上本局合奏——合奏算解锁羁绊之一";
    }

    const tight = list
      .filter((item) => !used[boardKey(item)] && item.slots < first.slots)
      .sort((a, b) => a.slots - b.slots || a.effort - b.effort)[0];
    if (tight) add(tight, "最省人口", `少占 ${first.slots - tight.slots} 格`);

    const cheap = list
      .filter(
        (item) =>
          !used[boardKey(item)] &&
          item.buyCost < first.buyCost &&
          item.cheapBuys <= first.cheapBuys + 1 &&
          item.slots <= first.slots + 1
      )
      .sort((a, b) => a.buyCost - b.buyCost || a.effort - b.effort)[0];
    if (cheap) add(cheap, "最省经济", `少花 ${first.buyCost - cheap.buyCost} 金币`);

    const firstTraits = traitSet(first);
    const alternative = list
      .filter((item) => !used[boardKey(item)] && item.slots <= first.slots)
      .map((item) => {
        const newTraits = (item.active || []).filter((trait) => !firstTraits[trait.name]).length;
        const shared = item.board.filter(
          (unit) => !unit.owned && first.board.some((firstUnit) => firstUnit.name === unit.name)
        ).length;
        return { item, score: newTraits * 3 + (item.buy.length - shared) - item.effort };
      })
      .sort((a, b) => b.score - a.score)[0];
    if (alternative) add(alternative.item, "换条路线", "换一组牌，推荐里的牌刷不到时用");

    if (useEnsemble && !hasEnsembleTrait(first)) {
      const ensemblePick = list.find((item) => !used[boardKey(item)] && hasEnsembleTrait(item));
      if (ensemblePick) add(ensemblePick, "合奏路线", "激活合奏凑 3 人，合奏算解锁羁绊之一");
    }

    const morePicks = [];
    const buyFreq = Object.create(null);
    picks.forEach((pick) => {
      (pick.buy || []).forEach((name) => {
        buyFreq[name] = (buyFreq[name] || 0) + 1;
      });
    });
    const firstBuy = (first.buy || []).slice();
    const remaining = list.filter((item) => !used[boardKey(item)]);
    const maxMore = 9;
    while (morePicks.length < maxMore && remaining.length) {
      let bestIndex = 0;
      let bestScore = -Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const candidate = remaining[i];
        let overlap = 0;
        (candidate.buy || []).forEach((name) => {
          overlap += buyFreq[name] || 0;
        });
        const score =
          -candidate.effort * 1.4 -
          overlap * 1.8 -
          (candidate.slots > first.slots ? 2 : 0) -
          candidate.buyCost * 0.05;
        if (score > bestScore) {
          bestScore = score;
          bestIndex = i;
        }
      }
      const chosen = remaining.splice(bestIndex, 1)[0];
      if (!chosen || used[boardKey(chosen)]) continue;
      used[boardKey(chosen)] = true;
      (chosen.buy || []).forEach((name) => {
        buyFreq[name] = (buyFreq[name] || 0) + 1;
      });
      const avoided = firstBuy.filter((name) => !(chosen.buy || []).includes(name));
      const why = avoided.length
        ? `不依赖 ${avoided.slice(0, 2).join(" / ")}，补 ${chosen.buy.length} 张`
        : `另一种补牌组合，共 ${chosen.buyCost} 金币`;
      morePicks.push(Object.assign({ label: `备选 ${morePicks.length + 1}`, why }, chosen));
    }
    return { picks, morePicks, result: resultSet };
  }

  function forEachCombo(items, size, callback) {
    const total = items.length;
    if (size === 0) {
      callback([]);
      return;
    }
    if (size > total) return;
    const indices = [];
    for (let i = 0; i < size; i++) indices.push(i);
    while (true) {
      callback(indices.map((index) => items[index]));
      let position = size - 1;
      while (position >= 0 && indices[position] === total - size + position) position--;
      if (position < 0) break;
      indices[position]++;
      for (let i = position + 1; i < size; i++) indices[i] = indices[i - 1] + 1;
    }
  }

  function solvePivot(baseModel, query) {
    const options = query || {};
    const currentModel = deriveEnsemble(baseModel, options.ensemble);
    const compMap = Object.create(null);
    (options.comp || []).forEach((entry) => {
      const unit = currentModel.byName[entry && entry.name];
      if (unit && !compMap[unit.name]) {
        compMap[unit.name] = { unit, star: Number(entry.star) || 1 };
      }
    });
    const compNames = Object.keys(compMap);
    const target = Number(options.targetTraits) || currentModel.targetTraits || TARGET_TRAITS;
    const emblems = (options.emblems || []).filter((name) => currentModel.traits[name]);
    const maxSlots = Number(options.maxSlots) || 9;
    const locked = Object.create(null);
    (options.locked || []).forEach((name) => {
      if (compMap[name]) locked[name] = true;
    });
    const deadline = Date.now() + (Number(options.timeBudgetMs) || 4000);
    const maxDepth = options.maxDepth == null ? 3 : Number(options.maxDepth);
    const mins = currentModel.traitNames.map((name) => currentModel.traits[name].min);

    function evaluateEntries(entries) {
      const counts = countTraits(currentModel, entries, emblems);
      const activeIndices = activeList(currentModel, counts);
      const holders = entries.length ? assignEmblems(entries, emblems) : [];
      return {
        activeIndices,
        active: activeIndices.map((index) => ({
          name: currentModel.traitNames[index],
          count: counts[index],
          min: mins[index],
        })),
        holders,
        slots: entries.reduce((sum, entry) => sum + entry.unit.slots, 0),
      };
    }

    const compEntries = compNames.map((name) => compMap[name]);
    const current = evaluateEntries(compEntries);
    const output = {
      targetTraits: target,
      current: {
        active: current.active,
        activeCount: current.activeIndices.length,
        slots: current.slots,
        emblems: current.holders || [],
      },
      alreadyOk: false,
      picks: [],
      morePicks: [],
      minDrops: -1,
      maxDepth,
      timedOut: false,
    };
    if (!compNames.length) return output;

    if (current.activeIndices.length >= target && current.slots <= maxSlots && current.holders) {
      output.alreadyOk = true;
      return output;
    }

    const movable = compNames.filter((name) => !locked[name]);
    const perDropLimit = 24;
    const depthCap = Math.min(maxDepth, movable.length);
    let bestDepth = -1;
    let solutions = [];
    let timedOut = false;

    for (let depth = 0; depth <= depthCap && bestDepth < 0; depth++) {
      const depthSolutions = [];
      forEachCombo(movable, depth, (dropped) => {
        if (timedOut || depthSolutions.length >= 600) return;
        if (Date.now() > deadline) {
          timedOut = true;
          return;
        }
        const droppedSet = new Set(dropped);
        const keptNames = compNames.filter((name) => !droppedSet.has(name));
        const solved = solve(currentModel, {
          owned: keptNames.map((name) => ({
            name,
            star: compMap[name].star,
            core: true,
          })),
          keepOwned: true,
          exclude: dropped.concat(options.exclude || []),
          emblems,
          maxSlots,
          unlocked: options.unlocked,
          maxCost: options.maxCost,
          targetTraits: target,
          extraDepth: 0,
          limit: perDropLimit,
          timeBudgetMs: Math.max(150, deadline - Date.now()),
        });
        if (solved.timedOut) timedOut = true;
        solved.results.forEach((result) => {
          depthSolutions.push({
            drop: dropped.slice(),
            add: result.buy.slice(),
            droppedUnits: dropped.map((name) => {
              const unit = compMap[name].unit;
              return {
                name: unit.name,
                cost: unit.cost,
                icon: unit.icon,
                code: unit.code,
                traits: unit.traits.slice(),
                star: compMap[name].star,
              };
            }),
            board: result.board,
            active: result.active,
            emblems: result.emblems,
            slots: result.slots,
            freeSlots: result.freeSlots,
            effort: result.effort,
            buyCost: result.buyCost,
            cheapBuys: result.cheapBuys,
          });
        });
      });
      if (depthSolutions.length) {
        bestDepth = depth;
        solutions = depthSolutions;
      }
    }

    output.minDrops = bestDepth;
    output.timedOut = timedOut;
    if (!solutions.length) return output;

    solutions.sort(
      (a, b) => a.add.length - b.add.length || a.effort - b.effort || a.buyCost - b.buyCost
    );
    const seen = Object.create(null);
    const unique = [];
    solutions.forEach((solution) => {
      const key = solution.board
        .map((unit) => unit.name)
        .sort()
        .join(",");
      if (!seen[key]) {
        seen[key] = true;
        unique.push(solution);
      }
    });

    function dropKey(solution) {
      return solution.drop.slice().sort().join(",");
    }

    function withMeta(solution, label, why) {
      return Object.assign({ label, why }, solution);
    }

    const picks = [];
    const usedDrops = Object.create(null);
    const first = unique[0];
    const firstWhy =
      first.drop.length === 0
        ? first.add.length === 0
          ? "当前阵容已经满足条件"
          : "一张都不用下，补上就能开"
        : first.add.length === 0
          ? "只要下掉多余棋子就能开，不用补牌"
          : "改动最小，优先换好找的牌";
    picks.push(withMeta(first, "推荐", firstWhy));
    usedDrops[dropKey(first)] = true;

    const alternatives = unique.slice(1);
    const diverse = alternatives.filter((solution) => !usedDrops[dropKey(solution)]);
    const rest = alternatives.filter((solution) => usedDrops[dropKey(solution)]);
    const ordered = diverse.concat(rest);

    ordered.slice(0, 2).forEach((solution, index) => {
      const sameDrops = Boolean(usedDrops[dropKey(solution)]);
      usedDrops[dropKey(solution)] = true;
      const why =
        solution.drop.length === 0
          ? "不用下人，换一组补牌"
          : sameDrops
            ? "下的牌相同，换的人不同"
            : `同样下 ${solution.drop.length} 张，下的牌不同`;
      picks.push(withMeta(solution, index === 0 ? "换个下法" : "再换一法", why));
    });

    const morePicks = [];
    ordered.slice(2, 11).forEach((solution, index) => {
      const sameDrops = Boolean(usedDrops[dropKey(solution)]);
      usedDrops[dropKey(solution)] = true;
      const why =
        solution.drop.length === 0
          ? `另一种补牌组合，共 ${solution.buyCost} 金币`
          : sameDrops
            ? "下的牌相同，换的人不同"
            : `下 ${solution.drop.length} 张，换另一组牌`;
      morePicks.push(withMeta(solution, `备选 ${index + 1}`, why));
    });

    output.picks = picks;
    output.morePicks = morePicks;
    return output;
  }

  function teamCode(board) {
    const seen = new Set();
    const parts = [];
    for (const unit of board || []) {
      const code = Number(unit && unit.code);
      if (parts.length >= 10 || !Number.isInteger(code) || code <= 0 || code > 0xfff || seen.has(code)) {
        continue;
      }
      seen.add(code);
      parts.push(code.toString(16).padStart(3, "0"));
    }
    if (!parts.length) return "";
    return `02${parts.join("").padEnd(30, "0")}TFTSet19`;
  }

  window.JCC_SMEECH_ENGINE = {
    model,
    solve,
    recommend,
    solvePivot,
    teamCode,
    deriveEnsemble,
    countTraits,
    assignEmblems,
    activeList,
    TARGET_TRAITS,
  };

  if (typeof document === "undefined") return;
  const root = document.getElementById("smeechRoot");
  if (!root) return;

  const $ = (selector) => document.querySelector(selector);
  const els = {
    selfAvatar: $("#smeechSelfAvatar"),
    modeDesc: $("#suModeDesc"),
    inputTitle: $("#suInputTitle"),
    slotInfo: $("#suSlotInfo"),
    owned: $("#suOwned"),
    ownedTraits: $("#suOwnedTraits"),
    excludedBar: $("#suExcludedBar"),
    lockHint: $("#suLockHint"),
    search: $("#suSearch"),
    costTabs: $("#suCostTabs"),
    picker: $("#suPicker"),
    crown: $("#suCrown"),
    ensemble: $("#suEnsemble"),
    reset: $("#suReset"),
    excludedCount: $("#suExcludedCount"),
    exSearch: $("#suExSearch"),
    excludedGrid: $("#suExcludedGrid"),
    emblemCount: $("#suEmblemCount"),
    emblems: $("#suEmblems"),
    unlockedCount: $("#suUnlockedCount"),
    gated: $("#suGated"),
    status: $("#suStatus"),
    results: $("#suResults"),
    toast: $("#suToast"),
    ensModal: $("#suEnsModal"),
    ensSearch: $("#suEnsSearch"),
    ensUnitList: $("#suEnsUnitList"),
    ensOff: $("#suEnsOff"),
    ensStatus: $("#suEnsStatus"),
    ensList: $("#suEnsList"),
  };

  const state = {
    mode: "add",
    owned: [],
    locked: [],
    excluded: [],
    emblems: {},
    unlocked: [],
    stars: {},
    crown: false,
    ensemble: null,
    ensembleOn: true,
    costTab: "4",
    search: "",
    exSearch: "",
    ensSearch: "",
  };

  let solveTimer = 0;
  let requestId = 0;
  let toastTimer = 0;
  let lastPicks = [];

  const emblemItemIcons = new Map();
  for (const item of MAOMI.catalog?.items || []) {
    if (!item || !/纹章$/.test(item.name)) continue;
    const traitName = item.name.replace(/纹章$/, "");
    if (!emblemItemIcons.has(traitName) && item.icon) emblemItemIcons.set(traitName, item.icon);
  }

  function emblemIcon(name) {
    return emblemItemIcons.get(name) || traits[name]?.icon || "";
  }

  function maxSlots() {
    return 9 + (state.crown ? 1 : 0);
  }

  function ownedSlots() {
    return state.owned.reduce((sum, name) => {
      const unit = byName[name];
      return sum + (unit ? unit.slots : 0);
    }, 0);
  }

  function lineupOf(names) {
    if (!ensemble || !Array.isArray(names) || !names.length) return null;
    const key = names.slice().sort().join("|");
    for (const lineup of ensemble.lineups) {
      if (lineup.units.slice().sort().join("|") === key) return lineup;
    }
    return null;
  }

  function activeEnsemble() {
    const lineup = lineupOf(state.ensemble);
    if (!lineup || state.ensembleOn === false) return null;
    return state.ensemble.slice();
  }

  function removeFrom(list, name) {
    const index = list.indexOf(name);
    if (index >= 0) list.splice(index, 1);
  }

  function toggleIn(list, name) {
    const index = list.indexOf(name);
    if (index >= 0) list.splice(index, 1);
    else list.push(name);
  }

  function showToast(message, isError) {
    if (!els.toast) return;
    if (toastTimer) window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.className = `smeech-toast${isError ? " is-error" : ""}`;
    els.toast.hidden = false;
    void els.toast.offsetWidth;
    els.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove("is-visible");
      els.toast.hidden = true;
      toastTimer = 0;
    }, 2600);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
      }
    } catch (error) {}
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("copy failed");
  }

  function matchesUnit(unit, query) {
    return !query || unit.searchText.includes(query);
  }

  function pickHtml(unit, selected, banned, context) {
    const kind = context || "picker";
    let hint;
    if (kind === "excluded") hint = banned ? "点击恢复此弈子" : "点击排除此弈子";
    else if (kind === "gated") hint = selected ? "已标记解锁，点击取消" : "点击标记为已解锁";
    else hint = banned ? "已排除；左键加入已有棋子，右键恢复" : "左键加入已有棋子，右键排除";
    const title = [
      `${unit.name}${unit.nickname ? `（${unit.nickname}）` : ""}`,
      `${unit.cost}费`,
      unit.rawTraits.length ? unit.rawTraits.join(" / ") : "无常规羁绊",
      unit.gated ? `需解锁：${unit.unlock}` : "",
      hint,
    ]
      .filter(Boolean)
      .join(" · ");
    const pressed = kind === "excluded" ? banned : selected;
    return `<button type="button" class="smeech-pick c${unit.cost}${selected ? " sel" : ""}${banned ? " ban" : ""}" data-n="${escapeHtml(unit.name)}" title="${escapeHtml(title)}" aria-pressed="${pressed ? "true" : "false"}">
      <span class="smeech-imgw"><img src="${escapeHtml(unit.icon)}" alt="" loading="lazy"></span>
      ${unit.gated ? '<i class="smeech-lock" aria-hidden="true"></i>' : ""}
      ${banned ? '<i class="smeech-ban-dot" aria-hidden="true">✕</i>' : ""}
      <span>${escapeHtml(unit.name)}</span>
    </button>`;
  }

  function renderMode() {
    const pivot = state.mode === "pivot";
    root.querySelectorAll(".smeech-modetab").forEach((button) => {
      const on = button.dataset.mode === state.mode;
      button.classList.toggle("on", on);
      button.setAttribute("aria-selected", String(on));
    });
    if (els.inputTitle) els.inputTitle.textContent = pivot ? "最终阵容" : "已有棋子";
    if (els.modeDesc) {
      els.modeDesc.textContent = pivot
        ? "输入你的最终阵容，直接给出下谁换谁。"
        : "选好你确定留在场上的棋子，直接给出还要补哪几张。";
    }
    if (els.lockHint) els.lockHint.hidden = !pivot;
    const inputSection = root.querySelector(".smeech-input");
    if (inputSection) inputSection.setAttribute("aria-label", pivot ? "最终阵容" : "已有棋子");
  }

  function renderOwnedTraits() {
    if (!els.ownedTraits) return;
    if (!state.owned.length) {
      els.ownedTraits.hidden = true;
      els.ownedTraits.innerHTML = "";
      return;
    }
    const ensemble = activeEnsemble();
    const currentModel = ensemble ? deriveEnsemble(model, ensemble) : model;
    const entries = state.owned
      .map((name) => ({
        unit: currentModel.byName[name],
        star: state.stars[name] || 1,
      }))
      .filter((entry) => entry.unit);
    if (!entries.length) {
      els.ownedTraits.hidden = true;
      els.ownedTraits.innerHTML = "";
      return;
    }
    const counts = countTraits(currentModel, entries, []);
    const list = currentModel.traitNames
      .map((name, index) => {
        const info = currentModel.traits[name] || {};
        const count = counts[index] || 0;
        const min = Number(info.min) || 1;
        return {
          name,
          count,
          min,
          active: count >= min,
          icon: info.icon || "",
          desc: info.desc || "",
          index,
        };
      })
      .filter((item) => item.count > 0)
      .sort(
        (a, b) =>
          Number(b.active) - Number(a.active) ||
          b.count - a.count ||
          a.index - b.index
      );
    const activeCount = list.filter((item) => item.active).length;
    els.ownedTraits.hidden = false;
    els.ownedTraits.innerHTML = `<div class="smeech-owned-traits-head">
      <b>已选羁绊</b><span>已激活 ${activeCount} / ${list.length}</span>
    </div>
    <div class="smeech-traits">${list
      .map((item) => {
        const tip = [
          `${item.name} · ${item.count}/${item.min}`,
          item.desc ? truncate(item.desc, 160) : "",
        ]
          .filter(Boolean)
          .join(" · ");
        return `<span class="smeech-trait${item.active ? "" : " is-off"}" title="${escapeHtml(tip)}">
          ${item.icon ? `<img src="${escapeHtml(item.icon)}" alt="" loading="lazy">` : ""}
          ${escapeHtml(item.name)} <b>${item.count}</b>${item.active ? "" : `<em>/${item.min}</em>`}
        </span>`;
      })
      .join("")}</div>`;
  }

  function renderOwned() {
    if (!els.owned) return;
    const pivot = state.mode === "pivot";
    const slots = ownedSlots();
    const cap = maxSlots();
    renderOwnedTraits();
    if (els.slotInfo) {
      els.slotInfo.textContent = `占 ${slots} / ${cap} 格`;
      els.slotInfo.classList.toggle("is-over", slots > cap);
    }
    if (!state.owned.length) {
      els.owned.innerHTML = `<p class="smeech-hint">${
        pivot
          ? "点选你的最终阵容（9 级那波要上的人）。"
          : "从下面点选你确定留在场上的棋子。"
      }</p>`;
      return;
    }
    els.owned.innerHTML = state.owned
      .map((name, index) => {
        const unit = byName[name];
        if (!unit) return "";
        const locked = pivot && state.locked.includes(name);
        const isKda = unit.traits.includes("K/DA");
        const star = state.stars[name] || 1;
        const title = `${unit.name}${pivot ? " · 点击锁定/解锁" : ""} · ${unit.cost}费`;
        return `<span class="smeech-chip c${unit.cost}${pivot ? " lockable" : ""}${locked ? " locked" : ""}" data-n="${escapeHtml(name)}" role="${pivot ? "button" : "listitem"}" tabindex="${pivot ? "0" : "-1"}" aria-pressed="${pivot ? String(locked) : "false"}" title="${escapeHtml(title)}">
          <img src="${escapeHtml(unit.icon)}" alt="" loading="lazy">
          <span>${escapeHtml(name)}</span>
          ${locked ? '<em class="smeech-chip-lock" aria-hidden="true">🔒</em>' : ""}
          ${
            isKda
              ? `<button type="button" class="smeech-star" data-star="${escapeHtml(name)}" title="K/DA 按总星级计，点击切换星级">★${star}</button>`
              : ""
          }
          <button type="button" class="x" data-remove="${index}" title="移除 ${escapeHtml(name)}" aria-label="移除 ${escapeHtml(name)}">✕</button>
        </span>`;
      })
      .join("");
  }

  function renderExcluded() {
    const list = state.excluded;
    if (els.excludedBar) {
      if (!list.length) {
        els.excludedBar.hidden = true;
        els.excludedBar.innerHTML = "";
      } else {
        els.excludedBar.hidden = false;
        els.excludedBar.innerHTML =
          '<span class="smeech-exbar-lbl">不上</span>' +
          list
            .map((name) => {
              const unit = byName[name];
              if (!unit) return "";
              return `<span class="smeech-chip smeech-exchip c${unit.cost}" title="${escapeHtml(`${name} · 已排除`)}">
                <img src="${escapeHtml(unit.icon)}" alt="" loading="lazy">
                <span>${escapeHtml(name)}</span>
                <button type="button" class="x" data-unexclude="${escapeHtml(name)}" title="恢复 ${escapeHtml(name)}" aria-label="恢复 ${escapeHtml(name)}">✕</button>
              </span>`;
            })
            .join("") +
          '<button type="button" class="smeech-exbar-clear" data-clear-exclude="1">恢复全部</button>';
      }
    }
    if (els.excludedCount) els.excludedCount.textContent = list.length ? `${list.length} 个` : "";
    if (els.excludedGrid) {
      const query = normalize(state.exSearch);
      const matched = allUnits.filter((unit) => matchesUnit(unit, query));
      const excludedSet = new Set(list);
      els.excludedGrid.innerHTML = matched.length
        ? matched
            .map((unit) => pickHtml(unit, false, excludedSet.has(unit.name), "excluded"))
            .join("")
        : '<p class="smeech-hint">没有匹配的弈子。</p>';
    }
  }

  function renderPicker() {
    if (!els.costTabs || !els.picker) return;
    const query = normalize(state.search);
    const ownedSet = new Set(state.owned);
    const excludedSet = new Set(state.excluded);
    const counts = {};
    COSTS.forEach((cost) => {
      counts[cost] = allUnits.filter((unit) => unit.cost === cost && matchesUnit(unit, query)).length;
    });
    els.costTabs.innerHTML = COSTS.map((cost) => {
      const on = String(state.costTab) === String(cost);
      const off = query && !counts[cost] ? " off" : "";
      const title = on ? "再点一次恢复全部" : `只看 ${cost}费（${counts[cost]} 名）`;
      return `<button type="button" role="tab" class="smeech-costtab c${cost}${on ? " on" : ""}${off}" data-c="${cost}" aria-selected="${on}" title="${escapeHtml(title)}">${cost}费</button>`;
    }).join("");

    const activeTab = String(state.costTab);
    const showCosts = query || activeTab === "all" ? COSTS : [Number(activeTab)];
    const rows = showCosts
      .map((cost) => {
        const list = allUnits.filter((unit) => unit.cost === cost && matchesUnit(unit, query));
        if (!list.length) return "";
        return `<section class="smeech-lane c${cost}">
          <div class="smeech-lane-head"><b>${cost} 费</b><span>${list.length}</span></div>
          <div class="smeech-grid">${list
            .map((unit) => pickHtml(unit, ownedSet.has(unit.name), excludedSet.has(unit.name), "picker"))
            .join("")}</div>
        </section>`;
      })
      .filter(Boolean)
      .join("");
    els.picker.innerHTML = rows || '<p class="smeech-hint">没有匹配的弈子。</p>';
  }

  function renderEmblems() {
    if (!els.emblems) return;
    let total = 0;
    function buttonHtml(name) {
      const count = state.emblems[name] || 0;
      total += count;
      const tooltip = `${name}纹章 · 点击 +1，右键 -1（最多 3 个）${
        count ? ` · 已有 ${count} 个` : ""
      }`;
      return `<button type="button" class="smeech-emb${count ? " on" : ""}" data-t="${escapeHtml(name)}" title="${escapeHtml(tooltip)}" aria-pressed="${count > 0}">
        <img src="${escapeHtml(emblemIcon(name))}" alt="" loading="lazy">
        <span>${escapeHtml(name)}</span>
        ${count ? `<i>${count}</i>` : ""}
      </button>`;
    }
    const craft = CRAFTABLE_EMBLEMS.filter((name) => traits[name]);
    const uncraftable = UNCRAFTABLE_EMBLEMS.filter((name) => traits[name]);
    els.emblems.innerHTML =
      `<div class="smeech-emrow"><b>可合成</b><div class="smeech-grid">${craft
        .map(buttonHtml)
        .join("")}</div></div>` +
      `<div class="smeech-emrow"><b>不可合成</b><div class="smeech-grid">${uncraftable
        .map(buttonHtml)
        .join("")}</div></div>`;
    if (els.emblemCount) els.emblemCount.textContent = total ? `${total} 个` : "";
  }

  function renderGated() {
    if (!els.gated) return;
    const gated = allUnits.filter((unit) => unit.gated);
    const unlockedSet = new Set(state.unlocked);
    els.gated.innerHTML = gated
      .map((unit) => pickHtml(unit, unlockedSet.has(unit.name), false, "gated"))
      .join("");
    if (els.unlockedCount) {
      els.unlockedCount.textContent = state.unlocked.length ? `${state.unlocked.length} 个` : "";
    }
  }

  function renderCrown() {
    if (els.crown) els.crown.setAttribute("aria-pressed", String(state.crown));
  }

  function renderEnsemble() {
    if (!els.ensemble) return;
    const lineup = lineupOf(state.ensemble);
    if (!lineup) state.ensemble = null;
    const paused = Boolean(lineup && state.ensembleOn === false);
    els.ensemble.setAttribute("aria-pressed", String(Boolean(lineup && !paused)));
    const label = els.ensemble.querySelector("[data-ens-label]");
    if (label) label.textContent = lineup ? `${lineup.n}${paused ? " · 已暂停" : ""}` : "选组合";
    if (lineup) {
      els.ensemble.title = paused
        ? `本局：${lineup.n}（已暂停）；点击圆点恢复，点击其他区域更换组合`
        : `本局：${lineup.n}；点击圆点暂停/恢复，点击其他区域更换组合`;
    } else {
      els.ensemble.title = "点击选择本局合奏组合";
    }
  }

  function ensembleChipHtml(name) {
    const unit = byName[name];
    if (!unit) return "";
    return `<span class="smeech-ens-chip c${unit.cost}" data-ens-unit="${escapeHtml(name)}" title="${escapeHtml(
      `点击筛选含 ${name} 的组合`
    )}">
      <img src="${escapeHtml(unit.icon)}" alt="" loading="lazy">
      <span>${escapeHtml(name)}</span>
    </span>`;
  }

  function renderEnsModal() {
    if (!ensemble || !els.ensList) return;
    const query = normalize(state.ensSearch);
    const sona = byName["娑娜"];
    const matchSona = Boolean(query && sona && sona.searchText.includes(query));
    const selectedKey = state.ensemble ? state.ensemble.slice().sort().join("|") : "";
    let shown = 0;
    const html = ensemble.lineups
      .map((lineup, index) => {
        const hit =
          !query ||
          matchSona ||
          lineup.units.some((name) => {
            const unit = byName[name];
            return unit && unit.searchText.includes(query);
          });
        if (hit) shown++;
        const key = lineup.units.slice().sort().join("|");
        const on = Boolean(selectedKey && key === selectedKey);
        return `<div class="smeech-ens-lu${on ? " on" : ""}" data-ens-idx="${index}"${hit ? "" : " hidden"}>
          <div class="smeech-ens-lu-h">
            <b>${escapeHtml(lineup.n)}</b>
            <span>${lineup.units.length} 人</span>
            ${on ? '<i class="smeech-ens-cur">当前</i>' : ""}
          </div>
          <div class="smeech-ens-lu-units">${lineup.units.map(ensembleChipHtml).join("")}</div>
        </div>`;
      })
      .join("");
    els.ensList.innerHTML = html || '<p class="smeech-hint">没有匹配的组合。</p>';
    if (els.ensStatus) {
      if (matchSona) {
        els.ensStatus.textContent = `娑娜本身拥有「合奏」，计入全部 ${ensemble.lineups.length} 组`;
      } else if (query) {
        els.ensStatus.textContent = `检索命中 ${shown} / ${ensemble.lineups.length} 组`;
      } else if (selectedKey) {
        els.ensStatus.textContent = `已选 ${lineupOf(state.ensemble)?.n || ""}，点其他组合可更换`;
      } else {
        els.ensStatus.textContent = "点击一组即选定；当前未开启合奏判定";
      }
    }
  }

  function openEnsModal() {
    if (!els.ensModal) return;
    els.ensModal.hidden = false;
    state.ensSearch = "";
    if (els.ensSearch) els.ensSearch.value = "";
    renderEnsModal();
    window.setTimeout(() => {
      try {
        els.ensSearch?.focus({ preventScroll: true });
      } catch (error) {}
    }, 30);
  }

  function closeEnsModal() {
    if (els.ensModal) els.ensModal.hidden = true;
  }

  function pickEnsemble(index) {
    if (!ensemble) return;
    const lineup = ensemble.lineups[index];
    if (!lineup) return;
    state.ensemble = lineup.units.slice();
    state.ensembleOn = true;
    closeEnsModal();
    renderEnsemble();
    renderOwned();
    renderPicker();
    scheduleSolve();
    showToast(`已选定${lineup.n}，合奏计入解锁判定`);
  }

  function clearEnsemble() {
    if (!state.ensemble) {
      closeEnsModal();
      return;
    }
    state.ensemble = null;
    state.ensembleOn = true;
    closeEnsModal();
    renderEnsemble();
    renderOwned();
    renderPicker();
    scheduleSolve();
    showToast("已关闭合奏判定");
  }

  function renderAll() {
    renderMode();
    renderOwned();
    renderExcluded();
    renderPicker();
    renderEmblems();
    renderGated();
    renderCrown();
    renderEnsemble();
    scheduleSolve();
  }

  function buildQuery() {
    const emblems = [];
    Object.keys(state.emblems).forEach((name) => {
      for (let i = 0; i < state.emblems[name]; i++) emblems.push(name);
    });
    const ownedSet = new Set(state.owned);
    return {
      owned: state.owned.map((name) => ({ name, star: state.stars[name] || 1 })),
      exclude: state.excluded.filter((name) => !ownedSet.has(name)),
      emblems,
      maxSlots: maxSlots(),
      unlocked: state.unlocked.slice(),
      ensemble: activeEnsemble(),
      limit: 200,
      timeBudgetMs: state.mode === "pivot" ? 4000 : 3000,
    };
  }

  function scheduleSolve() {
    if (solveTimer) window.clearTimeout(solveTimer);
    solveTimer = window.setTimeout(runSolve, 120);
  }

  function emptyMarkup(pivot) {
    return `<div class="smeech-empty">
      <div class="smeech-empty-board" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
      <b>${pivot ? "先把最终阵容填进来" : "先选你已有的棋子"}</b>
      <p>左边点头像选择棋子</p>
      <p class="dim">${pivot ? "选好后这里直接告诉你下谁换谁" : "选好后这里直接给出补牌建议"}</p>
    </div>`;
  }

  function suggestionText(extra) {
    const tips = [];
    if (!activeEnsemble()) tips.push("选定本局合奏组合");
    if (!state.crown) tips.push("开启冠冕（多 1 格）");
    tips.push("填上已有纹章");
    if (state.excluded.length) tips.push("恢复已排除的弈子");
    tips.push("点亮已解锁的弈子");
    if (extra) tips.push(extra);
    return tips.join("、");
  }

  function runSolve() {
    if (!els.results || !els.status) return;
    const currentId = ++requestId;
    if (!state.owned.length) {
      els.status.textContent = "";
      els.results.innerHTML = emptyMarkup(state.mode === "pivot");
      lastPicks = [];
      return;
    }
    els.status.textContent = "计算中…";
    const query = buildQuery();
    window.setTimeout(() => {
      if (currentId !== requestId) return;
      try {
        if (state.mode === "pivot") {
          const pivot = window.JCC_SMEECH_ENGINE.solvePivot(model, {
            comp: query.owned,
            locked: state.locked.filter((name) => state.owned.includes(name)),
            exclude: query.exclude,
            emblems: query.emblems,
            maxSlots: query.maxSlots,
            unlocked: query.unlocked,
            ensemble: query.ensemble,
            maxDepth: 3,
            timeBudgetMs: query.timeBudgetMs,
          });
          if (currentId !== requestId) return;
          els.status.textContent = pivot.timedOut ? "搜索超时，结果可能不是最优。" : "";
          renderPivotResult(pivot);
          return;
        }
        const output = window.JCC_SMEECH_ENGINE.recommend(model, query);
        if (currentId !== requestId) return;
        els.status.textContent = output.result?.timedOut ? "搜索超时，结果可能不是最优。" : "";
        renderAddResult(output);
      } catch (error) {
        console.error("[jcc-smeech] 求解失败", error);
        els.status.textContent = "计算失败，请刷新页面重试。";
        els.results.innerHTML =
          '<div class="smeech-empty"><b>求解出现异常</b><p class="dim">请刷新页面后重试。</p></div>';
      }
    }, 30);
  }

  function traitChips(active) {
    return (active || [])
      .map((trait) => {
        const info = traits[trait.name] || (trait.name === "合奏" ? ensemble : null) || {};
        const tip = info.desc ? truncate(info.desc, 220) : trait.name;
        return `<span class="smeech-trait" title="${escapeHtml(tip)}">
          ${info.icon ? `<img src="${escapeHtml(info.icon)}" alt="" loading="lazy">` : ""}
          ${escapeHtml(trait.name)} <b>${trait.count}</b>
        </span>`;
      })
      .join("");
  }

  function emblemNote(pick) {
    const activeSet = new Set((pick.active || []).map((trait) => trait.name));
    const useful = (pick.emblems || []).filter((item) => activeSet.has(item.emblem));
    if (!useful.length) return "";
    return `<p class="smeech-note">纹章：${useful
      .map((item) => `${escapeHtml(item.emblem)}纹章给${escapeHtml(item.holder)}`)
      .join("；")}</p>`;
  }

  function actionButtons(index) {
    return `<div class="smeech-actions">
      <button type="button" class="smeech-btn pri" data-copy="${index}" title="复制 S19 阵容码，可粘贴到游戏内直接使用">复制阵容码</button>
    </div>`;
  }

  function unitCell(entry, className, badge, canExclude) {
    const isKda = Array.isArray(entry.traits) && entry.traits.includes("K/DA");
    const star = Number(entry.star) || 1;
    const title = [
      entry.name,
      `${entry.cost}费`,
      isKda && star > 1 ? `★${star}` : "",
      Array.isArray(entry.traits) && entry.traits.length ? entry.traits.join(" / ") : "",
    ]
      .filter(Boolean)
      .join(" · ");
    const banButton = canExclude
      ? `<button type="button" class="smeech-u-ban" data-exclude-unit="${escapeHtml(entry.name)}" title="D不到 / 不上 ${escapeHtml(entry.name)}" aria-label="排除 ${escapeHtml(entry.name)}">✕</button>`
      : "";
    return `<div class="smeech-u c${entry.cost}${className ? ` ${className}` : ""}" title="${escapeHtml(title)}">
      <img src="${escapeHtml(entry.icon)}" alt="" loading="lazy">
      ${badge ? `<i>${escapeHtml(badge)}</i>` : ""}
      ${isKda && star > 1 ? `<em class="smeech-u-star">★${star}</em>` : ""}
      ${banButton}
      <span>${escapeHtml(entry.name)}</span>
    </div>`;
  }

  function moreToggleMarkup(moreCardsHtml, moreCount) {
    if (!moreCount) return "";
    return `<div class="smeech-more-bar">
      <button type="button" class="smeech-more-btn" data-toggle-more="1" data-more-count="${moreCount}" aria-expanded="false">
        <span>展开更多推荐（还有 ${moreCount} 套备选）</span><i aria-hidden="true">▾</i>
      </button>
    </div>
    <div id="suMoreList" class="smeech-more-list" hidden>${moreCardsHtml}</div>`;
  }

  function renderAddCard(pick, index) {
    const units = pick.board
      .slice()
      .sort(
        (a, b) =>
          (a.owned === b.owned ? 0 : a.owned ? -1 : 1) ||
          a.cost - b.cost ||
          a.name.localeCompare(b.name, "zh")
      );
    const board = units
      .map((entry) => {
        const hard = !entry.owned && entry.cost <= 2;
        const badge = entry.owned ? "已有" : hard ? "难找" : "补";
        const className = entry.owned ? "own" : hard ? "hard" : "buy";
        return unitCell(entry, className, badge, !entry.owned);
      })
      .join("");
    const sum = `<div class="smeech-sum">
      <span>${pick.buy.length ? `补 <em>${pick.buy.length}</em> 张` : "不用补牌"}</span>
      <span>共 <em>${pick.buyCost}</em> 金币</span>
      <span>占 <em>${pick.slots}</em> / ${maxSlots()} 格</span>
    </div>`;
    return `<article class="smeech-res">
      <div class="smeech-res-head"><b>${escapeHtml(pick.label)}</b><span>${escapeHtml(pick.why || "")}</span></div>
      ${sum}
      <div class="smeech-board">${board}</div>
      <div class="smeech-traits">${traitChips(pick.active)}</div>
      ${emblemNote(pick)}
      ${actionButtons(index)}
    </article>`;
  }

  function renderAddResult(output) {
    const picks = Array.isArray(output.picks) ? output.picks : [];
    const more = Array.isArray(output.morePicks) ? output.morePicks : [];
    lastPicks = picks.concat(more);
    if (!picks.length) {
      const over = ownedSlots() - maxSlots();
      const left = Math.max(0, maxSlots() - ownedSlots());
      const headline =
        over > 0
          ? `当前占 ${ownedSlots()} 格，超过 ${maxSlots()} 格上限，请先移除棋子或开启冠冕`
          : `剩下 ${left} 格凑不出 ${TARGET_TRAITS} 个羁绊`;
      els.results.innerHTML = `<div class="smeech-empty">
        <b>${escapeHtml(headline)}</b>
        <p class="dim">可以试试：${escapeHtml(suggestionText())}</p>
      </div>`;
      return;
    }
    const useEnsemble = Boolean(activeEnsemble());
    const ensembleTip =
      useEnsemble && !picks.some((pick) => hasEnsembleTrait(pick))
        ? '<p class="smeech-hint smeech-ens-warn">当前牌面凑不出合奏（需 3 名组合成员同场），以上按普通判定给出。</p>'
        : "";
    const primaryHtml = picks.map((pick, index) => renderAddCard(pick, index)).join("");
    const moreHtml = more.map((pick, index) => renderAddCard(pick, picks.length + index)).join("");
    els.results.innerHTML = ensembleTip + primaryHtml + moreToggleMarkup(moreHtml, more.length);
  }

  function renderPivotCard(pick, index) {
    const droppedSet = new Set(pick.drop || []);
    const droppedByName = new Map((pick.droppedUnits || []).map((unit) => [unit.name, unit]));
    const cells = [];
    state.owned.forEach((name) => {
      const unit = byName[name];
      if (!unit) return;
      if (droppedSet.has(name)) {
        const dropped = droppedByName.get(name) || unit;
        cells.push(unitCell(dropped, "drop", "下", false));
      } else {
        cells.push(unitCell(unit, "", "", false));
      }
    });
    pick.board.forEach((entry) => {
      if (state.owned.includes(entry.name)) return;
      const hard = entry.cost <= 2;
      cells.push(unitCell(entry, hard ? "swapin hard" : "swapin", "换", true));
    });
    let sum;
    if (!pick.drop.length) {
      sum = `<span>不用下人，补 <em>${pick.add.length}</em> 张</span>`;
    } else if (!pick.add.length) {
      sum = `<span>只要下 <em>${pick.drop.length}</em> 张，不用补牌</span>`;
    } else {
      sum = `<span>下 <em>${pick.drop.length}</em> 张</span><span>换 <em>${pick.add.length}</em> 张</span>`;
    }
    const extra = `<span>共 <em>${pick.buyCost}</em> 金币</span><span>占 <em>${pick.slots}</em> / ${maxSlots()} 格</span>`;
    return `<article class="smeech-res">
      <div class="smeech-res-head"><b>${escapeHtml(pick.label)}</b><span>${escapeHtml(pick.why || "")}</span></div>
      <div class="smeech-sum">${sum}${extra}</div>
      <div class="smeech-board">${cells.join("")}</div>
      <div class="smeech-traits">${traitChips(pick.active)}</div>
      ${emblemNote(pick)}
      ${actionButtons(index)}
    </article>`;
  }

  function renderPivotResult(pivot) {
    if (!pivot) return;
    const target = pivot.targetTraits || TARGET_TRAITS;
    const currentCount = pivot.current?.activeCount || 0;
    const parts = [
      `<div class="smeech-pstatus${pivot.alreadyOk ? " ok" : ""}">当前这套激活 <b>${currentCount} / ${target}</b> 个羁绊</div>`,
    ];
    if (pivot.alreadyOk) {
      const board = state.owned
        .map((name) => {
          const unit = byName[name];
          if (!unit) return null;
          return {
            name: unit.name,
            cost: unit.cost,
            icon: unit.icon,
            code: unit.code,
            traits: unit.traits.slice(),
            star: state.stars[name] || 1,
            owned: true,
          };
        })
        .filter(Boolean);
      const pick = {
        board,
        active: pivot.current?.active || [],
        emblems: pivot.current?.emblems || [],
        slots: pivot.current?.slots || ownedSlots(),
        buy: [],
        drop: [],
        add: [],
      };
      lastPicks = [pick];
      parts.push(`<article class="smeech-res smeech-res-ok">
        <div class="smeech-res-head"><b>不用改</b><span>这套已经够 ${target} 个羁绊，9 级摆上去就开</span></div>
        <div class="smeech-board">${board.map((entry) => unitCell(entry, "own", "", false)).join("")}</div>
        <div class="smeech-traits">${traitChips(pick.active)}</div>
        ${emblemNote(pick)}
        ${actionButtons(0)}
      </article>`);
      els.results.innerHTML = parts.join("");
      return;
    }
    if (!pivot.picks || !pivot.picks.length) {
      lastPicks = [];
      const extra = state.locked.length ? "少锁几张核心" : "";
      parts.push(`<div class="smeech-empty">
        <b>这套阵容小改开不了</b>
        <p class="dim">下 ${pivot.maxDepth || 3} 张以内都凑不出 ${target} 个羁绊。可以试试：${escapeHtml(
          suggestionText(extra)
        )}；还差得远就切回补牌模式重新凑。</p>
      </div>`);
      els.results.innerHTML = parts.join("");
      return;
    }
    const primary = pivot.picks;
    const more = Array.isArray(pivot.morePicks) ? pivot.morePicks : [];
    lastPicks = primary.concat(more);
    parts.push(primary.map((pick, index) => renderPivotCard(pick, index)).join(""));
    parts.push(
      moreToggleMarkup(
        more.map((pick, index) => renderPivotCard(pick, primary.length + index)).join(""),
        more.length
      )
    );
    els.results.innerHTML = parts.join("");
  }

  function toggleExclude(name, silent) {
    const unit = byName[name];
    if (!unit) return;
    const index = state.excluded.indexOf(name);
    if (index >= 0) {
      state.excluded.splice(index, 1);
      state.excluded = state.excluded.filter((item) => byName[item]);
      if (!silent) showToast(`已恢复 ${name}`);
    } else {
      removeFrom(state.owned, name);
      removeFrom(state.locked, name);
      state.excluded.push(name);
      if (!silent) showToast(`已排除 ${name}，可在排除弈子中恢复`);
    }
    renderOwned();
    renderExcluded();
    renderPicker();
    scheduleSolve();
  }

  function bindShell() {
    const railToggle = $("#railToggle");
    const mobileMenu = $(".mobile-menu");
    const mobileBackdrop = $("#mobileNavBackdrop");
    const mobileClose = $("#mobileNavClose");
    const sponsorTrigger = $("#sponsorTrigger");
    const sponsorModal = $("#sponsorModal");
    const sponsorBackdrop = $("#sponsorBackdrop");
    const sponsorClose = $("#sponsorClose");
    const isMiniApp = document.documentElement.classList.contains("is-miniapp");

    function setRailExpanded(expanded) {
      document.body.classList.toggle("rail-expanded", expanded);
      if (!railToggle) return;
      const label = expanded ? "收起侧栏" : "展开侧栏";
      railToggle.setAttribute("aria-expanded", String(expanded));
      railToggle.setAttribute("aria-label", label);
      railToggle.title = label;
    }

    function setMobileNavOpen(open, restoreFocus) {
      if (!mobileMenu) return;
      document.body.classList.toggle("mobile-nav-open", open);
      mobileMenu.setAttribute("aria-expanded", String(open));
      mobileMenu.setAttribute("aria-label", open ? "关闭导航" : "展开导航");
      if (mobileBackdrop) mobileBackdrop.hidden = !open;
      if (open && mobileClose) {
        window.setTimeout(() => mobileClose.focus({ preventScroll: true }), 30);
      } else if (!open && restoreFocus) {
        mobileMenu.focus({ preventScroll: true });
      }
    }

    function openSponsor() {
      if (isMiniApp || !sponsorModal || !sponsorBackdrop) return;
      sponsorModal.hidden = false;
      sponsorBackdrop.hidden = false;
      sponsorModal.setAttribute("aria-hidden", "false");
      window.requestAnimationFrame(() => sponsorClose?.focus());
    }

    function closeSponsor(restoreFocus) {
      if (!sponsorModal || !sponsorBackdrop) return;
      sponsorModal.hidden = true;
      sponsorBackdrop.hidden = true;
      sponsorModal.setAttribute("aria-hidden", "true");
      if (restoreFocus) sponsorTrigger?.focus({ preventScroll: true });
    }

    railToggle?.addEventListener("click", () => {
      setRailExpanded(!document.body.classList.contains("rail-expanded"));
    });
    mobileMenu?.addEventListener("click", () => {
      setMobileNavOpen(!document.body.classList.contains("mobile-nav-open"), true);
    });
    mobileBackdrop?.addEventListener("click", () => setMobileNavOpen(false, true));
    mobileClose?.addEventListener("click", () => setMobileNavOpen(false, true));
    sponsorTrigger?.addEventListener("click", openSponsor);
    sponsorClose?.addEventListener("click", () => closeSponsor(true));
    sponsorBackdrop?.addEventListener("click", () => closeSponsor(true));
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1100 && document.body.classList.contains("mobile-nav-open")) {
        setMobileNavOpen(false);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (els.ensModal && !els.ensModal.hidden) {
        closeEnsModal();
        return;
      }
      if (sponsorModal && !sponsorModal.hidden) {
        closeSponsor(true);
        return;
      }
      if (document.body.classList.contains("mobile-nav-open")) {
        setMobileNavOpen(false, true);
      }
    });
  }

  function bindEvents() {
    root.querySelector(".smeech-modetabs")?.addEventListener("click", (event) => {
      const button = event.target.closest(".smeech-modetab");
      if (!button) return;
      const mode = button.dataset.mode;
      if (!mode || mode === state.mode) return;
      state.mode = mode;
      renderMode();
      renderOwned();
      scheduleSolve();
    });

    els.costTabs?.addEventListener("click", (event) => {
      const button = event.target.closest(".smeech-costtab");
      if (!button) return;
      const cost = button.dataset.c;
      state.costTab = String(state.costTab) === cost ? "all" : cost;
      renderPicker();
    });

    els.picker?.addEventListener("click", (event) => {
      const button = event.target.closest(".smeech-pick");
      if (!button) return;
      const name = button.dataset.n;
      if (!name || !byName[name]) return;
      removeFrom(state.excluded, name);
      if (state.owned.includes(name)) {
        removeFrom(state.owned, name);
        removeFrom(state.locked, name);
      } else {
        state.owned.push(name);
      }
      renderOwned();
      renderExcluded();
      renderPicker();
      scheduleSolve();
    });

    els.picker?.addEventListener("contextmenu", (event) => {
      const button = event.target.closest(".smeech-pick");
      if (!button) return;
      event.preventDefault();
      toggleExclude(button.dataset.n);
    });

    els.excludedBar?.addEventListener("click", (event) => {
      if (event.target.closest("[data-clear-exclude]")) {
        state.excluded = [];
        renderExcluded();
        renderPicker();
        scheduleSolve();
        showToast("已恢复全部排除弈子");
        return;
      }
      const restore = event.target.closest("[data-unexclude]");
      if (restore) toggleExclude(restore.dataset.unexclude, true);
    });

    els.exSearch?.addEventListener("input", (event) => {
      state.exSearch = event.target.value || "";
      renderExcluded();
    });

    els.excludedGrid?.addEventListener("click", (event) => {
      const button = event.target.closest(".smeech-pick");
      if (!button) return;
      toggleExclude(button.dataset.n, true);
    });

    els.owned?.addEventListener("click", (event) => {
      const starButton = event.target.closest(".smeech-star");
      if (starButton) {
        event.stopPropagation();
        const name = starButton.dataset.star;
        const next = (state.stars[name] || 1) >= 3 ? 1 : (state.stars[name] || 1) + 1;
        if (next === 1) delete state.stars[name];
        else state.stars[name] = next;
        renderOwned();
        scheduleSolve();
        return;
      }
      const removeButton = event.target.closest("[data-remove]");
      if (removeButton) {
        const index = Number(removeButton.dataset.remove);
        const [removed] = state.owned.splice(index, 1);
        removeFrom(state.locked, removed);
        renderOwned();
        renderPicker();
        scheduleSolve();
        return;
      }
      if (state.mode !== "pivot") return;
      const chip = event.target.closest(".smeech-chip[data-n]");
      if (!chip) return;
      toggleIn(state.locked, chip.dataset.n);
      renderOwned();
      scheduleSolve();
    });

    els.owned?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const chip = event.target.closest(".smeech-chip.lockable");
      if (!chip || event.target.closest("button")) return;
      event.preventDefault();
      toggleIn(state.locked, chip.dataset.n);
      renderOwned();
      scheduleSolve();
    });

    els.search?.addEventListener("input", (event) => {
      state.search = event.target.value || "";
      renderPicker();
    });

    els.emblems?.addEventListener("click", (event) => {
      const button = event.target.closest(".smeech-emb");
      if (!button) return;
      const name = button.dataset.t;
      state.emblems[name] = Math.min(3, (state.emblems[name] || 0) + 1);
      renderEmblems();
      scheduleSolve();
    });

    els.emblems?.addEventListener("contextmenu", (event) => {
      const button = event.target.closest(".smeech-emb");
      if (!button) return;
      event.preventDefault();
      const name = button.dataset.t;
      state.emblems[name] = Math.max(0, (state.emblems[name] || 0) - 1);
      if (!state.emblems[name]) delete state.emblems[name];
      renderEmblems();
      scheduleSolve();
    });

    els.crown?.addEventListener("click", () => {
      state.crown = !state.crown;
      renderCrown();
      renderOwned();
      scheduleSolve();
    });

    els.ensemble?.addEventListener("click", (event) => {
      if (event.target.closest(".dot") && state.ensemble) {
        state.ensembleOn = state.ensembleOn === false;
        renderEnsemble();
        renderOwned();
        renderPicker();
        scheduleSolve();
        showToast(state.ensembleOn === false ? "已暂停合奏判定，组合记忆保留" : "已恢复合奏判定");
        return;
      }
      openEnsModal();
    });

    els.ensModal?.addEventListener("click", (event) => {
      if (event.target.closest("[data-ens-close]")) {
        event.preventDefault();
        closeEnsModal();
        return;
      }
      const chip = event.target.closest("[data-ens-unit]");
      if (chip) {
        event.stopPropagation();
        const name = chip.dataset.ensUnit;
        state.ensSearch = name;
        if (els.ensSearch) {
          els.ensSearch.value = name;
          els.ensSearch.focus();
        }
        renderEnsModal();
        return;
      }
      const card = event.target.closest("[data-ens-idx]");
      if (card) pickEnsemble(Number(card.dataset.ensIdx));
    });

    els.ensSearch?.addEventListener("input", (event) => {
      state.ensSearch = event.target.value || "";
      renderEnsModal();
    });

    els.ensOff?.addEventListener("click", clearEnsemble);

    els.gated?.addEventListener("click", (event) => {
      const button = event.target.closest(".smeech-pick");
      if (!button) return;
      const name = button.dataset.n;
      if (!byName[name]?.gated) return;
      toggleIn(state.unlocked, name);
      renderGated();
      scheduleSolve();
    });

    els.reset?.addEventListener("click", () => {
      state.owned = [];
      state.locked = [];
      state.excluded = [];
      state.emblems = {};
      state.unlocked = [];
      state.stars = {};
      state.crown = false;
      state.ensemble = null;
      state.ensembleOn = true;
      state.search = "";
      state.exSearch = "";
      state.ensSearch = "";
      if (els.search) els.search.value = "";
      if (els.exSearch) els.exSearch.value = "";
      renderAll();
      showToast("已清空当前配置");
    });

    els.results?.addEventListener("click", (event) => {
      const moreButton = event.target.closest("[data-toggle-more]");
      if (moreButton) {
        const list = $("#suMoreList");
        if (!list) return;
        const expanding = list.hidden;
        list.hidden = !expanding;
        moreButton.setAttribute("aria-expanded", String(expanding));
        moreButton.classList.toggle("open", expanding);
        const label = moreButton.querySelector("span");
        if (label) {
          label.textContent = expanding
            ? "收起更多推荐"
            : `展开更多推荐（还有 ${moreButton.dataset.moreCount || ""} 套备选）`;
        }
        return;
      }
      const excludeButton = event.target.closest("[data-exclude-unit]");
      if (excludeButton) {
        event.preventDefault();
        event.stopPropagation();
        toggleExclude(excludeButton.dataset.excludeUnit);
        return;
      }
      const copyButton = event.target.closest("[data-copy]");
      if (!copyButton) return;
      const pick = lastPicks[Number(copyButton.dataset.copy)];
      if (!pick) return;
      const code = window.JCC_SMEECH_ENGINE.teamCode(pick.board);
      if (!code) {
        showToast("当前推荐缺少可用阵容码", true);
        return;
      }
      copyText(code)
        .then(() => showToast("已复制阵容码，可粘贴到游戏内直接使用"))
        .catch(() => showToast("复制失败，请检查浏览器剪贴板权限", true));
    });
  }

  function init() {
    const validNames = new Set(Object.keys(byName));
    state.owned = state.owned.filter((name) => validNames.has(name));
    state.locked = state.locked.filter((name) => state.owned.includes(name));
    state.excluded = state.excluded.filter((name) => validNames.has(name) && !state.owned.includes(name));
    state.unlocked = state.unlocked.filter((name) => byName[name]?.gated);
    if (state.ensemble) {
      state.ensemble = state.ensemble.filter((name) => validNames.has(name));
      if (!lineupOf(state.ensemble)) state.ensemble = null;
    }
    if (els.selfAvatar && model.self?.icon) els.selfAvatar.src = model.self.icon;
    root.querySelectorAll("[data-target-traits]").forEach((element) => {
      element.textContent = String(TARGET_TRAITS);
    });
    if (els.ensUnitList && ensemble) {
      els.ensUnitList.innerHTML = ensemble.pool
        .concat(ensemble.pool.includes("娑娜") ? [] : ["娑娜"])
        .map((name) => `<option value="${escapeHtml(name)}"></option>`)
        .join("");
    }
    bindShell();
    bindEvents();
    renderAll();
  }

  init();
})();
