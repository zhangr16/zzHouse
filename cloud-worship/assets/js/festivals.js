import { seasonContent, solarTermContent } from "./content.js?v=20261201profile";

const SHANGHAI_TIME_ZONE = "Asia/Shanghai";
const DAY_MS = 24 * 60 * 60 * 1000;

const SOLAR_TERMS = [
  { name: "小寒", month: 1, day: 5, season: "winter" },
  { name: "大寒", month: 1, day: 20, season: "winter" },
  { name: "立春", month: 2, day: 4, season: "spring" },
  { name: "雨水", month: 2, day: 19, season: "spring" },
  { name: "惊蛰", month: 3, day: 5, season: "spring" },
  { name: "春分", month: 3, day: 20, season: "spring" },
  { name: "清明", month: 4, day: 5, season: "spring" },
  { name: "谷雨", month: 4, day: 20, season: "spring" },
  { name: "立夏", month: 5, day: 5, season: "summer" },
  { name: "小满", month: 5, day: 21, season: "summer" },
  { name: "芒种", month: 6, day: 5, season: "summer" },
  { name: "夏至", month: 6, day: 21, season: "summer" },
  { name: "小暑", month: 7, day: 7, season: "summer" },
  { name: "大暑", month: 7, day: 23, season: "summer" },
  { name: "立秋", month: 8, day: 7, season: "autumn" },
  { name: "处暑", month: 8, day: 23, season: "autumn" },
  { name: "白露", month: 9, day: 7, season: "autumn" },
  { name: "秋分", month: 9, day: 23, season: "autumn" },
  { name: "寒露", month: 10, day: 8, season: "autumn" },
  { name: "霜降", month: 10, day: 23, season: "autumn" },
  { name: "立冬", month: 11, day: 7, season: "winter" },
  { name: "小雪", month: 11, day: 22, season: "winter" },
  { name: "大雪", month: 12, day: 7, season: "winter" },
  { name: "冬至", month: 12, day: 22, season: "winter" }
];

const FESTIVALS = [
  {
    key: "new-year",
    name: "元旦",
    solar: [1, 1],
    icon: "🎊",
    theme: "新岁启愿",
    description: "新年的第一缕日光落进山门。写下一年里最想守住的一件事，不必宏大，只要真心。",
    ritual: "在新年第一盏灯前静立片刻，让愿望有一个安静的开始。",
    blessing: "愿新岁清朗，所行有光，所愿有回响。",
    tea: "红枣桂圆茶",
    accent: "#f1b36d"
  },
  {
    key: "spring-festival",
    name: "春节",
    lunar: [1, 1],
    icon: "🧧",
    theme: "新春纳福",
    description: "山门换上新桃符，檐下红灯连成一片。旧岁已过，今日只谈团圆与新生。",
    ritual: "向灯火合十，把旧年的遗憾留在门外，把新年的勇气带进殿中。",
    blessing: "愿岁岁常欢愉，年年皆胜意。",
    tea: "陈皮普洱",
    accent: "#ef6b54"
  },
  {
    key: "lantern-festival",
    name: "元宵",
    lunar: [1, 15],
    icon: "🏮",
    theme: "上元灯会",
    description: "上元夜，灯影摇红。猜一枚灯谜，吃一颗汤圆，愿人间团圆不分远近。",
    ritual: "为牵挂的人点一盏心灯，灯不必高，亮着就好。",
    blessing: "愿灯火可亲，归途有伴，人间团圆。",
    tea: "桂花元宵茶",
    accent: "#ffcf76"
  },
  {
    key: "guanyin-birthday",
    name: "观音诞",
    lunar: [2, 19],
    icon: "🪷",
    theme: "慈悲观自在",
    description: "今日宜多听、少争，多一分体谅，便多一分自在。慈悲不是软弱，是看见之后的温柔。",
    ritual: "在心里默念一个需要被理解的人，愿彼此都能少一点委屈。",
    blessing: "愿你所求皆善，所行皆慈，所遇皆安。",
    tea: "白莲花茶",
    accent: "#e7b8d2"
  },
  {
    key: "qingming",
    name: "清明",
    solarTerm: "清明",
    icon: "🌿",
    theme: "追思与新生",
    description: "清明风至，草木新绿。记得来处，也照顾眼前。思念不必喧哗，安静就好。",
    ritual: "为一位想念的人留一分钟，告诉他你最近过得还好。",
    blessing: "愿所念皆安，所爱皆在，来路有根，去路有光。",
    tea: "明前绿茶",
    accent: "#a8c99b"
  },
  {
    key: "buddha-birthday",
    name: "佛诞",
    lunar: [4, 8],
    icon: "🪔",
    theme: "浴佛净心",
    description: "佛诞之日，香汤浴佛，也借一瓢清水洗去心上的尘。今日宜温和、宜感恩、宜少语。",
    ritual: "为一件平常的小事道谢，让善意在今天流动起来。",
    blessing: "愿心灯长明，烦恼渐轻，步步安稳。",
    tea: "菩提花茶",
    accent: "#f2d39a"
  },
  {
    key: "dragon-boat",
    name: "端午",
    lunar: [5, 5],
    icon: "🌾",
    theme: "安康纳吉",
    description: "艾草悬门，粽香入殿。端午不只驱邪，也提醒我们照顾好身体与所爱之人。",
    ritual: "系一缕五色绳，愿自己和家人一夏安康。",
    blessing: "愿百病不侵，万事顺遂，岁岁安康。",
    tea: "艾草清茶",
    accent: "#9ec48f"
  },
  {
    key: "ghost-festival",
    name: "中元",
    lunar: [7, 15],
    icon: "🕯️",
    theme: "慎终追远",
    description: "中元夜，灯火低垂。对逝去的人留一分敬意，对身边的人多一分珍惜。",
    ritual: "为故人点一盏灯，也为自己的当下道一声珍重。",
    blessing: "愿故人安宁，生者珍重，灯火照见归途。",
    tea: "陈年黑茶",
    accent: "#c6b3dd"
  },
  {
    key: "mid-autumn",
    name: "中秋",
    lunar: [8, 15],
    icon: "🌕",
    theme: "月满人圆",
    description: "月色落在殿前石阶上，桂花香气很轻。今晚不必赶路，抬头看看月亮。",
    ritual: "对着月亮说一句想念，愿远方的人也能听见。",
    blessing: "愿人长久，月常圆，心有归处。",
    tea: "桂花乌龙",
    accent: "#ffe0a0"
  },
  {
    key: "double-ninth",
    name: "重阳",
    lunar: [9, 9],
    icon: "🍂",
    theme: "登高敬老",
    description: "重阳宜登高，也宜回头看看一路托住你的人。今天给长辈打个电话，比任何祝福都实在。",
    ritual: "向家中长辈问候一声，愿他们慢慢变老，也不被时代落下。",
    blessing: "愿长辈安康，家人和顺，登高有景，归家有灯。",
    tea: "菊花普洱",
    accent: "#e6b46e"
  },
  {
    key: "laba",
    name: "腊八",
    lunar: [12, 8],
    icon: "🥣",
    theme: "粥暖岁寒",
    description: "腊八粥在灶上慢慢煨着，年味从这一碗热气里开始。今日宜温暖，宜分享。",
    ritual: "为自己或身边的人盛一碗热粥，暖胃也暖心。",
    blessing: "愿粥暖岁寒，人圆心安，来年顺遂。",
    tea: "红枣熟普",
    accent: "#d99a68"
  }
];

const dateFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: SHANGHAI_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

const weekdayFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: SHANGHAI_TIME_ZONE,
  weekday: "long"
});

const lunarFormatter = new Intl.DateTimeFormat("en-u-ca-chinese", {
  timeZone: SHANGHAI_TIME_ZONE,
  month: "numeric",
  day: "numeric"
});

function dateKey(date) {
  return dateFormatter.format(date);
}

function dateFromKey(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function daysBetween(startKey, endKey) {
  return Math.max(0, Math.round((dateFromKey(endKey) - dateFromKey(startKey)) / DAY_MS));
}

function dateKeyFor(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function getLunarDate(date) {
  try {
    const parts = lunarFormatter.formatToParts(date);
    const month = Number(parts.find(part => part.type === "month")?.value);
    const day = Number(parts.find(part => part.type === "day")?.value);
    if (Number.isFinite(month) && Number.isFinite(day)) return { month, day };
  } catch {}
  return null;
}

function getSeasonKey(date) {
  const month = Number(dateKey(date).slice(5, 7));
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

function getSolarTermsForYear(year) {
  return SOLAR_TERMS.map(term => ({
    ...term,
    dateKey: dateKeyFor(year, term.month, term.day)
  }));
}

function getSolarTermInfo(date) {
  const todayKey = dateKey(date);
  const year = Number(todayKey.slice(0, 4));
  const terms = [
    ...getSolarTermsForYear(year - 1),
    ...getSolarTermsForYear(year),
    ...getSolarTermsForYear(year + 1)
  ];
  let current = terms[0];
  let next = terms[terms.length - 1];
  for (const term of terms) {
    if (term.dateKey <= todayKey) current = term;
    if (term.dateKey > todayKey) {
      next = term;
      break;
    }
  }
  return {
    current,
    next,
    daysUntilNext: daysBetween(todayKey, next.dateKey)
  };
}

function festivalMatches(festival, { todayKey, solarTerm, lunar }) {
  if (festival.solar) {
    const [month, day] = festival.solar;
    return todayKey.slice(5) === `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  if (festival.solarTerm) {
    return solarTerm.current.name === festival.solarTerm && solarTerm.current.dateKey === todayKey;
  }
  if (festival.lunar && lunar) {
    const [month, day] = festival.lunar;
    return lunar.month === month && lunar.day === day;
  }
  return false;
}

function getFestivalForDate(date, solarTerm) {
  const todayKey = dateKey(date);
  const lunar = getLunarDate(date);
  return FESTIVALS.find(festival => festivalMatches(festival, { todayKey, solarTerm, lunar })) || null;
}

function getNextFestival(date, solarTerm) {
  const todayKey = dateKey(date);
  for (let offset = 1; offset <= 370; offset++) {
    const candidate = new Date(date.getTime() + offset * DAY_MS);
    const candidateSolarTerm = getSolarTermInfo(candidate);
    const festival = getFestivalForDate(candidate, candidateSolarTerm);
    if (festival) return { ...festival, daysUntil: offset, dateKey: dateKey(candidate) };
  }
  return null;
}

export function getTempleCalendar(date = new Date()) {
  const todayKey = dateKey(date);
  const { current: solarTerm, next: nextSolarTerm, daysUntilNext } = getSolarTermInfo(date);
  const seasonKey = getSeasonKey(date);
  const season = seasonContent[solarTerm.season || seasonKey];
  const solarTermData = solarTermContent[solarTerm.name] || {
    activity: `${season.label}日静心`,
    note: "顺应时节，照顾好眼前的生活。",
    blessing: season.blessing
  };
  const festival = getFestivalForDate(date, { current: solarTerm });
  const nextFestival = festival ? null : getNextFestival(date, { current: solarTerm });
  const active = festival || {
    key: `term-${solarTerm.name}`,
    name: `${solarTerm.name} · ${solarTermData.activity}`,
    icon: season.icon,
    theme: solarTermData.activity,
    description: solarTermData.note,
    ritual: "把今天的一件小事做得专注，便是应时的修行。",
    blessing: solarTermData.blessing,
    tea: season.tea,
    accent: season.accent
  };
  return {
    dateKey: todayKey,
    weekday: weekdayFormatter.format(date),
    seasonKey,
    season,
    solarTerm,
    solarTermData,
    nextSolarTerm,
    daysUntilNext,
    festival,
    nextFestival,
    active,
    icon: active.icon || season.icon,
    accent: active.accent || season.accent,
    petalColor: season.petalColor
  };
}
