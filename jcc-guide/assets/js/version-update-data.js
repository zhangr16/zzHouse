window.JCC_VERSION_UPDATE = {
  season: "S19",
  currentVersion: "19.1a",
  nextVersion: "19.2",
  statusLabel: "19.2 真实改动 · 社区图整理",
  sampleLabel: "95,071 局样本",
  nextLabel: "以正式服更新为准",
  headline: "防御装与音乐盛典体系集体增强，高费三星上限继续拉高",
  summary:
    "19.2 改动共涉及 29 名弈子、8 项羁绊、10 件装备和 35 项强化符文。整体方向是补强低费功能位与坦克装，抬高高费三星上限，并集中强化纹章类符文；棱彩音乐盛典体系预计更容易成型。",
  focusTags: ["29 名弈子调整", "8 项羁绊增强", "防御装集体加强", "音乐盛典符文补强"],
  changes: [
    {
      category: "弈子",
      impact: "增强为主",
      tone: "up",
      title: "20 名弈子增强，削弱集中在高费三星",
      detail:
        "妮蔻、莉莉娅、卡蜜尔、金克丝、烈娜塔等 20 名弈子获得增强；8 名弈子被小幅削弱，其中希瓦娜、扎克、盖伦、约里克、蕾欧娜主要下调三星数值，古拉加斯、阿卡丽、萨勒芬妮则影响常规星级。派克、蔚、厄斐琉斯、奈德丽等五费卡的三星伤害上限被大幅拉高。",
      evidence: ["增强 20 · 削弱 8 · 调整 1", "五费三星伤害上限抬升"],
      heroKeys: ["DA_Pyke19", "DA_Vi19", "DA_RenataGlasc19", "DA_SeraphineIndie19"],
    },
    {
      category: "羁绊",
      impact: "全面增强",
      tone: "up",
      title: "8 项羁绊加强，古典乐 / 法师 / 心之钢收益上调",
      detail:
        "古典乐 6 人口增伤 35%→38%，法师 6 人口法术加成上调，7 心之钢 120%→140%，音乐制作人 4 人口 40%→45%；爵士乐 4 人口让爵士乐弈子额外获得 50% 该加成，迪斯科进入狂热由 6 次降至 5 次，真实伤害失败补偿提高。",
      evidence: ["心之钢 7：120% → 140%", "法师 6：75% → 80%", "迪斯科狂热：6 次 → 5 次"],
      heroKeys: ["DA_Aphelios19", "DA_RenataGlasc19", "DA_Ekko19"],
    },
    {
      category: "装备",
      impact: "坦克装加强",
      tone: "up",
      title: "防御装集体补强，纳什之牙 / 火炮 / 禁忌雕像同步增强",
      detail:
        "巨龙之爪最大生命值 6%→9%，适应性头盔和光明适应性头盔双抗上调，探索者护臂双抗与吸血提升，兰顿之兆 33→40；纳什之牙、疾射火炮、禁忌雕像增强。枯萎珠宝和顽强不屈小幅削弱。",
      evidence: ["巨龙之爪 6% → 9%", "探索者护臂 10 → 15 双抗", "兰顿之兆 33 → 40 双抗"],
      heroKeys: [],
    },
    {
      category: "符文",
      impact: "纹章补强",
      tone: "up",
      title: "35 项符文调整，纹章与棱彩音乐盛典体系最受益",
      detail:
        "心之钢、法师、爵士乐、真实伤害、离子火花与 K/DA 对应纹章符文普遍追加体系弈子；棱彩巡演 K/DA+ 免费刷新 6→8 次。新增「100%风头归我」，巨星能量禁用，棱彩巡演五杀乐队+、生涯规划+与金字塔骗局等经济收益下调。",
      evidence: ["棱彩巡演 K/DA+：刷新 6 → 8 次", "心之钢 / 法师 / 爵士乐纹章补强"],
      heroKeys: ["DA_AkaliKDA19", "DA_Jinx19", "DA_Kayle19"],
    },
  ],
  heroChanges: [
    {
      heroKey: "DA_Neeko19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "技能伤害", from: "70/105/155", to: "74/110/165", delta: "+4 / +5 / +10" },
      ],
    },
    {
      heroKey: "DA_Lillia19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "治疗量", from: "305/375/575", to: "330/400/600", delta: "+25 / +25 / +25" },
      ],
    },
    {
      heroKey: "DA_Varus19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "法力值", from: "30/70", to: "30/65", delta: "最大法力 -5" },
      ],
    },
    {
      heroKey: "DA_Camille19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "主动伤害", from: "240/360/585", to: "255/380/610", delta: "+15 / +20 / +25" },
      ],
    },
    {
      heroKey: "DA_Gragas19",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "治疗量", from: "79/100/136", to: "74/94/127", delta: "-5 / -6 / -9" },
      ],
    },
    {
      heroKey: "DA_Tristana19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "最终伤害", from: "300/450/680", to: "310/460/690", delta: "+10 / +10 / +10" },
      ],
    },
    {
      heroKey: "DA_RenataGlasc19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "技能伤害", from: "160/240/580", to: "175/260/600", delta: "+15 / +20 / +20" },
      ],
    },
    {
      heroKey: "DA_SeraphineIndie19",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "技能伤害", from: "550/825/1160", to: "520/780/1150", delta: "-30 / -45 / -10" },
      ],
    },
    {
      heroKey: "DA_KSante19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "护盾值", from: "550/650/800", to: "600/700/850", delta: "+50 / +50 / +50" },
      ],
    },
    {
      heroKey: "DA_Braum19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "眩晕时间", from: "1秒", to: "1.5秒", delta: "+0.5秒" },
      ],
    },
    {
      heroKey: "DA_Ekko19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "回溯 4 秒内所受伤害", from: "30%", to: "35%", delta: "+5%" },
      ],
    },
    {
      heroKey: "DA_Jinx19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "技能伤害", from: "49/74/380", to: "51/77/380", delta: "+2 / +3" },
      ],
    },
    {
      heroKey: "DA_Thresh19",
      direction: "adjust",
      directionLabel: "调整",
      changes: [
        { label: "治疗量", from: "320/440/2000", to: "340/475/1500", delta: "1/2星 ↑ · 3星 ↓" },
      ],
    },
    {
      heroKey: "DA_Alistar19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "护甲", from: "60", to: "65", delta: "+5" },
        { label: "魔抗", from: "60", to: "65", delta: "+5" },
      ],
    },
    {
      heroKey: "DA_Aurora19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "两名敌人伤害", from: "320/480/2000", to: "340/510/2000", delta: "+20 / +30" },
      ],
    },
    {
      heroKey: "DA_Kayle19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "圣剑伤害", from: "45/68/480", to: "48/73/480", delta: "+3 / +5" },
      ],
    },
    {
      heroKey: "DA_Shyvana19",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "生命值", from: "250/450/3000", to: "250/450/2000", delta: "3星 -1000" },
      ],
    },
    {
      heroKey: "DA_Zac19",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "治疗量", from: "475/525/2500", to: "475/525/1500", delta: "3星 -1000" },
      ],
    },
    {
      heroKey: "DA_Garen19",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "治疗量", from: "375/435/2400", to: "375/435/1500", delta: "3星 -900" },
        { label: "伤害", from: "70/105/2800", to: "70/105/1500", delta: "3星 -1300" },
      ],
    },
    {
      heroKey: "DA_Yorick19",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "治疗量", from: "475/565/2000", to: "475/565/1500", delta: "3星 -500" },
      ],
    },
    {
      heroKey: "DA_Leona19",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "护盾值", from: "625/775/2000", to: "625/775/1500", delta: "3星 -500" },
      ],
    },
    {
      heroKey: "DA_TwistedFate19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "目标伤害", from: "110/165/2000", to: "125/190/2000", delta: "+15 / +25" },
      ],
    },
    {
      heroKey: "DA_Vladimir19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "最近 3 名敌人伤害", from: "110/165/999", to: "110/165/1500", delta: "3星 +501" },
      ],
    },
    {
      heroKey: "DA_Pyke19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "主要伤害", from: "300/470/4000", to: "300/470/8000", delta: "3星 +4000" },
        { label: "次要伤害", from: "90/135/800", to: "90/135/1000", delta: "3星 +200" },
      ],
    },
    {
      heroKey: "DA_DrMundo19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "治疗量", from: "555/709/7212", to: "606/831/7212", delta: "+51 / +122" },
      ],
    },
    {
      heroKey: "DA_Vi19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "目标伤害", from: "130/200/1500", to: "130/200/8000", delta: "3星 +6500" },
      ],
    },
    {
      heroKey: "DA_AkaliKDA19",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "施加易损效果", from: "10%", to: "8%", delta: "-2%" },
      ],
    },
    {
      heroKey: "DA_Aphelios19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "最近敌人伤害", from: "375/565/3300", to: "375/565/8300", delta: "3星 +5000" },
        { label: "途经敌人伤害", from: "56/85/3300", to: "56/85/8300", delta: "3星 +5000" },
      ],
    },
    {
      heroKey: "DA_Nidalee19",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "长矛伤害", from: "360/540/3000", to: "360/540/8000", delta: "3星 +5000" },
        { label: "猛扑伤害", from: "150/225/2000", to: "150/225/4000", delta: "3星 +2000" },
      ],
    },
  ],
  traitChanges: [
    {
      name: "真实伤害",
      subtitle: "羁绊 · B 面",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "失败后获得珠光贵气", from: "20 + 4x", to: "22 + 4x", delta: "+2 基础" },
        { label: "失去珠光贵气", from: "20%", to: "10%", delta: "-10%" },
      ],
    },
    {
      name: "古典乐",
      subtitle: "羁绊",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "6 人口增伤", from: "35%", to: "38%", delta: "+3%" },
      ],
    },
    {
      name: "法师",
      subtitle: "羁绊",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "6 法师队伍法术加成", from: "30%", to: "35%", delta: "+5%" },
        { label: "6 法师自身法术加成", from: "75%", to: "80%", delta: "+5%" },
      ],
    },
    {
      name: "合奏",
      subtitle: "羁绊",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "5 人口物理与法术加成", from: "22%", to: "25%", delta: "+3%" },
      ],
    },
    {
      name: "心之钢",
      subtitle: "羁绊",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "7 人口心之钢加成", from: "120%", to: "140%", delta: "+20%" },
      ],
    },
    {
      name: "音乐制作人",
      subtitle: "羁绊",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "4 人口物理加成", from: "40%", to: "45%", delta: "+5%" },
      ],
    },
    {
      name: "爵士乐",
      subtitle: "羁绊",
      direction: "buff",
      directionLabel: "机制增强",
      changes: [
        {
          label: "4 人口效果",
          text: "原为 2% 生命值 + 1.75% 伤害增幅；现在【爵士乐】弈子额外获得 50% 该加成。",
        },
      ],
    },
    {
      name: "迪斯科",
      subtitle: "羁绊",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "进入迪斯科狂热所需施放次数", from: "6次", to: "5次", delta: "-1次" },
      ],
    },
  ],
  equipChanges: [
    {
      name: "巨龙之爪",
      subtitle: "成装",
      icon: "assets/equips/609.png",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "获得最大生命值", from: "6%", to: "9%", delta: "+3%" },
      ],
    },
    {
      name: "纳什之牙",
      subtitle: "成装",
      icon: "assets/equips/619.png",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "攻速", from: "10%", to: "15%", delta: "+5%" },
      ],
    },
    {
      name: "适应性头盔",
      subtitle: "成装",
      icon: "assets/equips/621.png",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "坦克和战士双抗", from: "30", to: "35", delta: "+5" },
      ],
    },
    {
      name: "探索者护臂",
      subtitle: "神器",
      icon: "assets/equips/eq-da-artifact-seekersarmguard.png",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "双抗", from: "10", to: "15", delta: "+5" },
        { label: "全能吸血", from: "20%", to: "25%", delta: "+5%" },
      ],
    },
    {
      name: "枯萎珠宝",
      subtitle: "神器",
      icon: "assets/equips/eq-da-artifact-blightingjewel.png",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "魔抗削减", from: "3", to: "2", delta: "-1" },
      ],
    },
    {
      name: "疾射火炮",
      subtitle: "神器",
      icon: "assets/equips/eq-da-artifact-rapidfirecannon.png",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "增伤", from: "5%", to: "8%", delta: "+3%" },
      ],
    },
    {
      name: "禁忌雕像",
      subtitle: "神器",
      icon: "assets/equips/eq-da-artifact-forbiddenidol.png",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "护盾值", from: "40%", to: "50%", delta: "+10%" },
      ],
    },
    {
      name: "顽强不屈",
      subtitle: "神器",
      icon: "assets/equips/eq-da-artifact-theindomitable.png",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "装备限制", from: "无限制", to: "每个弈子仅可装备 1 件", delta: "限制" },
      ],
    },
    {
      name: "光明适应性头盔",
      subtitle: "光明装备",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "坦克和战士双抗", from: "80", to: "85", delta: "+5" },
      ],
    },
    {
      name: "兰顿之兆",
      subtitle: "辅助装备",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "提供双抗", from: "33", to: "40", delta: "+7" },
      ],
    },
  ],
  augmentChanges: [
    {
      name: "100%风头归我",
      subtitle: "新增 · 3-2 出现",
      direction: "buff",
      directionLabel: "新增",
      summary:
        "获得 1 个卡莎和 1 个伊芙琳。最强卡莎每次攻击，卡莎与最强伊芙琳获得 3% 暴击几率；达到 100% 时，伊芙琳处决生命值低于 12% 的敌人。",
      changes: [
        { label: "出现回合", from: "—", to: "3-2", delta: "新增" },
      ],
    },
    {
      hexId: "DA_PandorasBox",
      name: "潘朵拉的盒子",
      subtitle: "棱彩 · 重做",
      direction: "adjust",
      directionLabel: "重做",
      changes: [
        { label: "符文更名", from: "潘朵拉的盒子", to: "超级变形重组器", delta: "重做" },
      ],
    },
    {
      hexId: "DA_KDA19_StarPower",
      name: "巨星能量",
      subtitle: "黄金 · 禁用",
      direction: "adjust",
      directionLabel: "禁用",
      changes: [
        { label: "状态", from: "可用", to: "已禁用", delta: "移除" },
      ],
    },
    {
      hexId: "DA_19_JazzCirclet",
      name: "爵士乐之环",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外奖励", from: "无", to: "2星卢锡安", delta: "+1" },
      ],
    },
    {
      hexId: "DA_19_PentakillCirclet",
      name: "五杀乐队之环",
      subtitle: "棱彩 · 纹章符文",
      direction: "adjust",
      directionLabel: "调整",
      changes: [
        { label: "额外弈子", from: "佛耶戈", to: "卡尔萨斯", delta: "替换" },
      ],
    },
    {
      hexId: "DA_19_HeartsteelCrown",
      name: "心之钢之冕",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外弈子", from: "无", to: "凯隐", delta: "+1" },
      ],
    },
    {
      hexId: "DA_19_HeartsteelCirclet",
      name: "心之钢之环",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外弈子", from: "无", to: "伊泽瑞尔", delta: "+1" },
      ],
    },
    {
      hexId: "DA_19_ArcanistCrown",
      name: "法师之冕",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外弈子", from: "无", to: "吉格斯", delta: "+1" },
      ],
    },
    {
      hexId: "DA_19_ArcanistCirclet",
      name: "法师之环",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外弈子", from: "无", to: "卡尔萨斯", delta: "+1" },
      ],
    },
    {
      hexId: "DA_19_JazzCrown",
      name: "爵士乐之冕",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外弈子", from: "无", to: "卢锡安", delta: "+1" },
      ],
    },
    {
      hexId: "DA_19_TrueDamageCirclet",
      name: "真实伤害之环",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外弈子", from: "无", to: "奇亚娜", delta: "+1" },
      ],
    },
    {
      hexId: "DA_19_IonicSparkCrown",
      name: "离子火花之冕",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外弈子", from: "无", to: "安妮", delta: "+1" },
      ],
    },
    {
      hexId: "DA_19_KDACrown",
      name: "K/DA之冕",
      subtitle: "棱彩 · 纹章符文",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "额外弈子", from: "无", to: "古拉加斯", delta: "+1" },
      ],
    },
    {
      hexId: "DA_Dummify",
      name: "假人化",
      subtitle: "白银",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "总生命值", from: "60%", to: "75%", delta: "+15%" },
      ],
    },
    {
      hexId: "DA_18_FOURcing",
      name: "四之力",
      subtitle: "黄金",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "获得生命值", from: "100", to: "120", delta: "+20" },
      ],
    },
    {
      hexId: "DA_RanduinsOmenAugment",
      name: "兰顿之兆",
      subtitle: "黄金",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "提供双抗", from: "33", to: "40", delta: "+7" },
      ],
    },
    {
      hexId: "DA_MakeshiftArmorII",
      name: "应急护甲 II",
      subtitle: "黄金",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "获得双抗", from: "50", to: "55", delta: "+5" },
      ],
    },
    {
      hexId: "DA_Augment19_Heartsteel_SmallSquad",
      name: "小分队",
      subtitle: "黄金 · 心之钢",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "加成提升", from: "125%", to: "140%", delta: "+15%" },
      ],
    },
    {
      hexId: "DA_Epoch",
      name: "新纪元 / 新纪元+",
      subtitle: "黄金",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "免费刷新", from: "2次", to: "3次", delta: "+1次" },
      ],
    },
    {
      hexId: "DA_19_AimHigh",
      name: "志存高远",
      subtitle: "黄金",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "奖励", from: "1件推荐装备", to: "1件推荐装备 + 7金币", delta: "+7金币" },
      ],
    },
    {
      hexId: "DA_Jazz19_DigOnThis",
      name: "洗耳恭听",
      subtitle: "黄金 · 爵士乐",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "伤害增幅提升", from: "150%", to: "220%", delta: "+70%" },
      ],
    },
    {
      hexId: "DA_CognitiveOverload",
      name: "认知过载",
      subtitle: "黄金",
      direction: "buff",
      directionLabel: "增强",
      changes: [
        { label: "获得金币", from: "7", to: "11", delta: "+4" },
      ],
    },
    {
      hexId: "DA_19_KDAPrismaticTourPlus",
      name: "棱彩巡演：K/DA+",
      subtitle: "棱彩 · 任务",
      direction: "adjust",
      directionLabel: "调整",
      changes: [
        { label: "免费刷新", from: "6次", to: "8次", delta: "+2次" },
        { label: "微型英雄复制器", from: "1个", to: "移除", delta: "调整" },
      ],
    },
    {
      hexId: "DA_19_PentakillPrismaticTourPlus",
      name: "棱彩巡演：五杀乐队+",
      subtitle: "棱彩 · 任务",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "金币", from: "10", to: "6", delta: "-4" },
      ],
    },
    {
      hexId: "DA_Augment19_Manager_ManagementTrackPlus",
      name: "生涯规划+",
      subtitle: "棱彩",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "收集金币", from: "25", to: "20", delta: "-5" },
      ],
    },
    {
      hexId: "DA_19_PyramidScheme",
      name: "金字塔骗局",
      subtitle: "棱彩",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "偷取金币", from: "3", to: "1", delta: "-2" },
      ],
    },
    {
      hexId: "DA_19_PyramidScheme",
      name: "金字塔骗局 等级 2",
      subtitle: "棱彩 · 弱化版本",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "偷取金币", from: "2", to: "1", delta: "-1" },
      ],
    },
    {
      hexId: "DA_SubmitToThePit",
      name: "冲进舞池",
      subtitle: "黄金",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "物理与法术加成 / 秒", from: "3%", to: "2.5%", delta: "-0.5%" },
      ],
    },
    {
      hexId: "DA_PromisedProtection",
      name: "承诺之护",
      subtitle: "黄金",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "额外法力值", from: "20%", to: "15%", delta: "-5%" },
      ],
    },
    {
      hexId: "DA_Pentakill19_GatheringStorm",
      name: "风暴聚集",
      subtitle: "黄金 · 五杀乐队",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "获得生命值", from: "8", to: "6", delta: "-2" },
      ],
    },
    {
      hexId: "DA_LevelUp",
      name: "升级咯！",
      subtitle: "棱彩",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "立刻获得经验", from: "10", to: "8", delta: "-2" },
      ],
    },
    {
      name: "金铲铲狂热",
      subtitle: "棱彩",
      direction: "nerf",
      directionLabel: "削弱",
      changes: [
        { label: "物理/法术加成和攻速", from: "20%", to: "16%", delta: "-4%" },
      ],
    },
    {
      hexId: "DA_19_IllBeatsCrown",
      name: "大触打击乐之冕",
      subtitle: "棱彩 · 纹章符文",
      direction: "adjust",
      directionLabel: "调整",
      changes: [
        { label: "装备替换", from: "朔极之矛", to: "暴风大剑", delta: "替换" },
      ],
    },
    {
      hexId: "DA_19_OceanSongCrown",
      name: "海之歌之冕",
      subtitle: "棱彩 · 纹章符文",
      direction: "adjust",
      directionLabel: "调整",
      changes: [
        { label: "装备替换", from: "蓝霸符", to: "女神之泪", delta: "替换" },
      ],
    },
    {
      hexId: "DA_19_OceanSongCirclet",
      name: "海之歌之环",
      subtitle: "棱彩 · 纹章符文",
      direction: "adjust",
      directionLabel: "调整",
      changes: [
        { label: "额外弈子", from: "辛德拉", to: "雷克顿", delta: "替换" },
      ],
    },
  ],
};
