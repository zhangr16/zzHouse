const crypto = require("node:crypto");

const BULLISH_WORDS = [
  "看多", "涨停", "满仓", "抄底", "牛市", "起飞", "反包", "主升", "加仓", "突破",
  "强势", "利好", "翻倍", "目标价", "买入", "上车", "梭哈", "大阳线", "龙头", "牛回",
  "放量", "新高", "反转", "低吸", "布局", "机会", "进攻", "红盘", "封板"
];

const BEARISH_WORDS = [
  "看空", "跌停", "割肉", "跑路", "熊市", "崩盘", "出货", "套牢", "减仓", "清仓",
  "砸盘", "利空", "退市", "跳水", "阴跌", "高开低走", "风险", "诱多", "下跌", "亏损",
  "破位", "踩雷", "爆仓", "被套", "绿盘", "杀跌", "恐慌", "离场", "见顶"
];

const SPAM_PATTERNS = [
  /加.{0,3}(微信|群|qq|扣扣)/i,
  /(荐股|带单|代客理财|配资|开户|返佣|分成)/i,
  /(老师|专家).{0,6}(免费|带你|指导|诊股)/i,
  /(扫码|二维码|私信|加我|联系我)/i,
  /(稳赚|必涨|保本|内幕)/i
];

const THEME_RULES = [
  { name: "AI 应用", words: ["ai", "人工智能", "大模型", "应用端", "智能体", "chatgpt"] },
  { name: "算力", words: ["算力", "服务器", "数据中心", "液冷", "光模块", "cpo"] },
  { name: "半导体", words: ["半导体", "芯片", "光刻", "晶圆", "存储", "封测", "国产替代"] },
  { name: "机器人", words: ["机器人", "人形机器人", "减速器", "丝杠", "灵巧手"] },
  { name: "低空经济", words: ["低空", "无人机", "飞行汽车", "eVTOL"] },
  { name: "券商", words: ["券商", "证券", "牛市旗手", "合并"] },
  { name: "新能源", words: ["新能源", "锂电", "电池", "储能", "充电桩"] },
  { name: "光伏", words: ["光伏", "硅料", "组件", "逆变器"] },
  { name: "汽车", words: ["汽车", "整车", "智驾", "自动驾驶", "问界", "赛力斯"] },
  { name: "消费", words: ["消费", "白酒", "食品", "饮料", "零售"] },
  { name: "医药", words: ["医药", "创新药", "医疗", "cro", "减肥药"] },
  { name: "银行", words: ["银行", "息差", "分红", "高股息"] },
  { name: "地产", words: ["地产", "房地产", "楼市", "保交楼"] },
  { name: "有色", words: ["有色", "黄金", "铜", "锂矿", "稀土"] },
  { name: "军工", words: ["军工", "国防", "航天", "导弹"] }
];

function countWords(text, words) {
  const normalized = String(text || "").toLowerCase();
  return words.reduce((total, word) => {
    const target = word.toLowerCase();
    let count = 0;
    let index = normalized.indexOf(target);
    while (index >= 0) {
      count += 1;
      index = normalized.indexOf(target, index + target.length);
    }
    return total + count;
  }, 0);
}

function normalizeText(text) {
  return String(text || "")
    .replace(/\s+/g, "")
    .replace(/[，。！？!?、,.;；:："'“”‘’()[\]（）【】]/g, "")
    .toLowerCase()
    .slice(0, 180);
}

function hashText(text) {
  return crypto.createHash("sha256").update(String(text || "")).digest("hex").slice(0, 16);
}

function isSpam(post) {
  const text = `${post.title || ""} ${post.content || ""}`;
  return SPAM_PATTERNS.some(pattern => pattern.test(text));
}

function extractThemes(text) {
  const normalized = String(text || "").toLowerCase();
  return THEME_RULES
    .map(rule => ({
      name: rule.name,
      score: rule.words.reduce((total, word) => total + (normalized.includes(word.toLowerCase()) ? 1 : 0), 0)
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(item => item.name);
}

function analyzePost(post) {
  if (isSpam(post)) {
    return { stance: "neutral", confidence: 0, themes: [], spam: true, sentiment: 0 };
  }
  const title = post.title || "";
  const content = post.content || "";
  const bullish = countWords(title, BULLISH_WORDS) * 2 + countWords(content, BULLISH_WORDS);
  const bearish = countWords(title, BEARISH_WORDS) * 2 + countWords(content, BEARISH_WORDS);
  const total = bullish + bearish;
  let stance = "neutral";
  if (total > 0 && bullish >= bearish * 1.25) stance = "bullish";
  else if (total > 0 && bearish >= bullish * 1.25) stance = "bearish";
  const confidence = total === 0 ? 0.35 : Math.min(0.94, 0.5 + (Math.abs(bullish - bearish) / total) * 0.44);
  const sentiment = total === 0 ? 0 : (bullish - bearish) / total;
  return {
    stance,
    confidence,
    themes: extractThemes(`${title} ${content}`),
    spam: false,
    sentiment
  };
}

module.exports = {
  analyzePost,
  hashText,
  isSpam,
  normalizeText
};
