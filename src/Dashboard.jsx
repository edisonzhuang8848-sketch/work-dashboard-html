import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Home, Layers, CalendarDays, Sun, Lightbulb, Inbox as InboxIcon, Search, Plus,
  Check, Play, Pause, MoreHorizontal, Trash2, Pencil, ChevronLeft, ChevronRight,
  ChevronUp, ChevronDown, X, Moon, SunMedium, GripVertical, ArrowRight,
  NotebookPen, Flag, LogOut, Upload,
} from "lucide-react";
import { storage } from "./storage.js";

/* ------------------------------------------------------------------ */
/* storage & helpers                                                    */
/* ------------------------------------------------------------------ */
const KEY = "workdash:v1";
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const pad = (n) => String(n).padStart(2, "0");
const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => fmtDate(new Date());
const nowStamp = () => new Date().toISOString();
const parseDate = (s) => { if (!s) return null; const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const mondayOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return x; };
const weekStartStr = (d = new Date()) => fmtDate(mondayOf(d));
const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
const WD = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const WD_FULL = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const cnDate = (d) => `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${WD_FULL[d.getDay()]}`;
const shortDate = (s) => { if (!s) return ""; const d = parseDate(s.slice(0, 10)); if (!d) return ""; return `${d.getMonth() + 1}/${d.getDate()}`; };
const dtLocal = (dateStr, timeStr) => `${dateStr}T${timeStr || "09:00"}`;
const dtDate = (iso) => (iso || "").slice(0, 10);
const dtTime = (iso) => (iso || "").slice(11, 16);
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
const relDays = (s) => {
  const n = daysBetween(todayStr(), s);
  if (n === 0) return "就是今天";
  if (n === 1) return "还有 1 天";
  if (n > 1) return `还有 ${n} 天`;
  if (n === -1) return "已过 1 天";
  return `已过 ${-n} 天`;
};
const PRIORITY = {
  urgent: { label: "紧急", color: "var(--red)" },
  high: { label: "高", color: "var(--amber)" },
  medium: { label: "中", color: "var(--blue)" },
  low: { label: "低", color: "var(--muted)" },
};
const PRIORITY_ORDER = { urgent: 0, high: 1, medium: 2, low: 3 };

/* 任务颜色标记：只做视觉分组，不承载任何字段含义 */
const TASK_COLORS = [
  { k: "blue", name: "蓝", solid: "#3b7ad9", rgb: "59,122,217" },
  { k: "green", name: "绿", solid: "#2f9e63", rgb: "47,158,99" },
  { k: "amber", name: "橙", solid: "#c98a17", rgb: "201,138,23" },
  { k: "red", name: "红", solid: "#dc4c4c", rgb: "220,76,76" },
  { k: "violet", name: "紫", solid: "#7c5cd6", rgb: "124,92,214" },
  { k: "teal", name: "青", solid: "#2f8f9e", rgb: "47,143,158" },
];
const colorOf = (k) => TASK_COLORS.find((c) => c.k === k);

/* 内部编码，界面只出现字母 */
const LEVELS = [
  { k: "N", rgb: "199,72,72" },
  { k: "P", rgb: "124,92,214" },
  { k: "C", rgb: "59,122,217" },
  { k: "D", rgb: "47,143,158" },
  { k: "I", rgb: "125,125,135" },
];
const levelOf = (k) => LEVELS.find((l) => l.k === k) || LEVELS[4];
const levelRank = (k) => {
  const i = LEVELS.findIndex((l) => l.k === (k || "I"));
  return i < 0 ? LEVELS.length : i;
};

/* 金额按数值存，显示时才格式化 */
/* 日历自己的一套颜色，与工作页面的工作线颜色完全无关 */
const CAL_KIND = {
  node:    { mark: "◆", color: "var(--amber)", bg: "rgba(201,138,23,.13)", label: "节点" },
  trip:    { mark: "↗", color: "var(--green)", bg: "rgba(47,158,99,.13)",  label: "外出" },
  meeting: { mark: "○", color: "var(--blue)",  bg: "rgba(59,122,217,.13)", label: "会议" },
  event:   { mark: "",  color: "var(--accent)", bg: "var(--accent-soft)",  label: "日程" },
  task:    { mark: "·", color: "var(--muted)", bg: "var(--surface2)",      label: "任务" },
};
const EVENT_TYPES = [["event", "日程"], ["meeting", "会议"], ["trip", "外出"]];

/* 节点默认进日历，普通任务默认不进 */
const nodeInCal = (p) => p.milestone_date && p.node_cal !== false;

const money = (n) => (n === null || n === undefined || n === "" || isNaN(Number(n))
  ? null
  : "¥" + Number(n).toLocaleString("en-US"));
const tint = (k, strength = "var(--tc-a)") => {
  const c = colorOf(k);
  if (!c) return null;
  return { background: `rgba(${c.rgb},${strength})`, boxShadow: `inset 3px 0 0 rgba(${c.rgb},.5)` };
};

const weekBounds = () => {
  const s0 = mondayOf(new Date());
  return [fmtDate(s0), fmtDate(addDays(s0, 6))];
};

const computeStats = (d) => {
  const t = todayStr();
  const [ws, we] = weekBounds();
  const inWeek = (c) => c && c >= ws && c <= we;
  const doneToday = d.tasks.filter((x) => (x.completed_at || "").slice(0, 10) === t).length;
  const weekDone = d.tasks.filter((x) => inWeek((x.completed_at || "").slice(0, 10)));
  const days = new Set(weekDone.map((x) => (x.completed_at || "").slice(0, 10))).size;
  const weekProjects = new Set(weekDone.map((x) => x.project_id).filter(Boolean)).size;
  const activeProjects = d.projects.filter((p) => p.status === "active").length;
  const nodes = d.projects.filter((p) => p.milestone_date && inWeek(p.milestone_date) && p.milestone_date <= t);

  /* 单日最高完成数、单项目集中度、最长连续有产出天数 */
  const perDay = {};
  const perProject = {};
  weekDone.forEach((x) => {
    const c = (x.completed_at || "").slice(0, 10);
    perDay[c] = (perDay[c] || 0) + 1;
    if (x.project_id) perProject[x.project_id] = (perProject[x.project_id] || 0) + 1;
  });
  const maxDay = Math.max(0, ...Object.values(perDay));
  const focus = Math.max(0, ...Object.values(perProject));
  let streak = 0, run = 0;
  for (let i = 0; i < 7; i++) {
    const ds = fmtDate(addDays(parseDate(ws), i));
    if (perDay[ds]) { run += 1; streak = Math.max(streak, run); } else { run = 0; }
  }
  const weekOpen = d.tasks.filter((x) => x.week_start === ws && x.status !== "done" && x.status !== "archived").length;
  return { doneToday, weekDone: weekDone.length, days, weekProjects, activeProjects, nodes, maxDay, focus, streak, weekOpen, ws, we };
};

/* ------------------------------------------------------------------ */
/* 本周职级：数据负责计算，职级负责表达。纯属自娱，不构成任何评价。        */
/* ------------------------------------------------------------------ */
const RANKS = [
  { name: "试用期干部", note: "尚未开张，先把第一件事挑出来" },
  { name: "科员", note: "开始干活" },
  { name: "主任科员", note: "已有稳定产出" },
  { name: "副处级", note: "开始多线作战" },
  { name: "正处级", note: "手头有活，心中有数" },
  { name: "副局级", note: "开始统筹全局" },
  { name: "正局级", note: "已经不知道谁给的活了" },
  { name: "省部级", note: "多项目并行推进" },
  { name: "国家级", note: "建议减少接活" },
];

const seedPick = (arr, seed) => {
  if (!arr.length) return null;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 13;
  return arr[(h >>> 0) % arr.length];
};

const CUTS = [0.5, 8, 16, 25, 34, 46, 60, 78];
const WEIGHTS = "任务 ×1 · 产出天数 ×2 · 涉及工作 ×1.5 · 关键节点 ×4";
const scoreOf = (st) => st.weekDone + st.days * 2 + st.weekProjects * 1.5 + st.nodes.length * 4;

/* 岗位参照池：处室绑定到具体机构，避免出现现实中不存在的组合。
   仅为机构名称与常见内设机构，不指向任何真实人员。 */
const ORG = {
  prov: [
    ["广东省发展和改革委员会", ["产业发展处", "发展规划处", "综合处", "固定资产投资处", "区域协调发展处", "社会发展处"]],
    ["广东省工业和信息化厅", ["产业政策处", "工业发展处", "数字经济处", "经济运行处", "中小企业处"]],
    ["广东省科学技术厅", ["高新技术处", "成果转化与区域创新处", "科技合作处", "基础研究处"]],
    ["广东省商务厅", ["对外贸易处", "服务贸易处", "外国投资管理处", "对外合作处"]],
    ["广东省财政厅", ["预算处", "经济建设处", "教科文处", "综合处"]],
    ["广东省住房和城乡建设厅", ["城市建设处", "建筑市场监管处", "房地产市场监管处", "村镇建设处"]],
    ["广东省教育厅", ["发展规划处", "高等教育处", "职业教育处", "基础教育处"]],
    ["广东省人力资源和社会保障厅", ["就业促进处", "职业能力建设处", "专业技术人员管理处"]],
    ["广东省自然资源厅", ["国土空间规划处", "自然资源开发利用处", "耕地保护监督处"]],
    ["广东省地方金融管理局", ["金融改革发展处", "地方金融监管处", "综合处"]],
    ["广东省人民政府发展研究中心", ["综合研究处", "产业经济研究处", "社会发展研究处"]],
  ],
  city: [
    ["深圳市发展和改革委员会", ["发展规划处", "产业发展处", "创新和高技术发展处", "区域协同发展处", "经济体制改革处"]],
    ["深圳市工业和信息化局", ["产业政策处", "产业空间保障处", "数字经济处", "经济运行处", "中小企业服务处"]],
    ["深圳市科技创新局", ["基础研究处", "成果转化处", "高新技术产业处", "科技合作处"]],
    ["深圳市商务局", ["对外贸易处", "服务贸易处", "外商投资处", "市场体系建设处"]],
    ["深圳市财政局", ["预算处", "经济建设处", "社会保障处", "综合处"]],
    ["深圳市住房和建设局", ["住房保障处", "建筑市场监管处", "房地产市场监管处"]],
    ["深圳市教育局", ["发展规划处", "基础教育处", "职业教育处"]],
    ["深圳市人力资源和社会保障局", ["就业促进处", "职业能力建设处", "人才引进处"]],
    ["深圳市规划和自然资源局", ["国土空间规划处", "用地和空间保障处", "测绘地理信息处"]],
    ["深圳市地方金融管理局", ["金融发展处", "金融稳定处", "综合处"]],
    ["广州市发展和改革委员会", ["产业发展处", "发展规划处", "固定资产投资处", "综合处"]],
  ],
  dist: [
    ["某区发展和改革局", ["产业发展科", "规划科", "综合科"]],
    ["某区工业和信息化局", ["产业发展科", "经济运行科", "综合科"]],
    ["某区科技创新局", ["科技创新科", "成果转化科", "综合科"]],
    ["某区商务局", ["对外贸易科", "综合科"]],
  ],
  nation: [
    ["国家发展和改革委员会", []], ["工业和信息化部", []], ["科学技术部", []], ["商务部", []],
  ],
};

/* 先抽机构，再从这家机构自己的处室里抽 */
const pickOrg = (tier, seed) => {
  const [name, units] = seedPick(ORG[tier], seed + "o");
  return { name, unit: units.length ? seedPick(units, seed + "u") : "" };
};

const postFor = (idx, seed) => {
  const tier = (t) => pickOrg(t, seed);
  const mixed = seedPick(["prov", "city"], seed + "t");
  switch (idx) {
    case 0: { const o = tier("dist"); return { org: o.name, line: `${o.unit} · 科员（试用期）` }; }
    case 1: { const o = tier("city"); return { org: o.name, line: `${o.unit} · 科员` }; }
    case 2: { const o = tier("prov"); return { org: o.name, line: `${o.unit} · 一级主任科员` }; }
    case 3: { const o = tier(mixed); return { org: o.name, line: `${o.unit} · 副处长` }; }
    case 4: { const o = tier(mixed); return { org: o.name, line: `${o.unit} · 处长` }; }
    case 5: { const o = tier("city"); return { org: o.name, line: "副局长" }; }
    case 6: { const o = tier("city"); return { org: o.name, line: "局长" }; }
    case 7: { const o = tier("prov"); return { org: o.name, line: "主要负责人" }; }
    default: { const o = tier("nation"); return { org: o.name, line: "主要负责人" }; }
  }
};

const POST_FLAVOUR = ["本周暂代此职。", "岗位已到位，活也到位。", "恭喜履新，暂无编制。",
  "职位是虚拟的，活是真的。", "挂职体验结束，继续干活。", "本岗位不占编制，只占时间。"];

/* 距离下一档：只报最关键的一两项差距 */
const gapTo = (st, idx) => {
  const score = scoreOf(st);
  if (idx >= RANKS.length - 1) return { top: true, line: "已经到顶，建议减少接活。" };
  const need = CUTS[idx];
  const gap = Math.max(0, need - score);
  const tasks = Math.ceil(gap);
  const nodes = Math.ceil(gap / 4);
  const days = Math.ceil(gap / 2);
  const next = RANKS[idx + 1].name;
  let line;
  if (gap <= 3) line = "晋级条件基本满足，继续营业。";
  else if (gap <= 12) line = `距离${next}，还差 ${tasks} 项活。`;
  else line = `距离${next}还有一段路，建议先把手上的活干完。`;
  return { top: false, next, need, score, gap, tasks, nodes, days, line };
};

const rankOf = (st) => {
  const score = scoreOf(st);
  const cuts = CUTS;
  let i = 0;
  while (i < cuts.length && score >= cuts[i]) i += 1;
  const rank = RANKS[i];

  /* 反差与特殊状态：条件命中才出现，最多两条 */
  const notes = [];
  if (st.weekDone >= 10 && st.nodes.length === 0) notes.push("工作量副局级，成果科员级");
  if (st.weekDone > 0 && st.weekDone <= 4 && st.nodes.length >= 1) notes.push("任务量不高，含金量较高");
  if (st.streak >= 4) notes.push("长期在岗，作风过硬");
  if (st.maxDay >= 6) notes.push("今日突击，明日再议");
  if (st.weekProjects >= 4) notes.push("身兼数职，仍在运转");
  if (st.focus >= 4) notes.push("专项攻坚：连续作战");
  if (st.weekDone === 0 && st.weekOpen > 0) notes.push("批示已阅：但是还没开始");
  if (st.weekDone === 0 && st.weekOpen === 0) notes.push("闭关修炼，尚未出山");
  if (st.weekDone >= 25) notes.push("中央巡视组已关注：本周任务数量异常");
  if (st.weekDone >= 18 && st.weekDone < 25) notes.push("建议召开专题会议研究是否继续加班");

  /* 偶尔来一条随机批注，每周固定，不会刷新一次换一次 */
  const flavour = ["主要领导批示：抓紧推进", "临时增加一项任务：考验干部担当", "重点项目：不得停摆", "已阅，拟同意"];
  const extra = st.weekDone >= 3 ? seedPick(flavour, st.ws + rank.name) : null;
  if (extra && notes.length < 2) notes.push(extra);

  return { rank, idx: i, notes: notes.slice(0, 2), score };
};


const STATUS = { inbox: "收件箱", todo: "待办", doing: "正在做", done: "已完成", archived: "已归档" };

/* 兼容旧数据：早先版本用 milestones[] 数组存节点 */
const migrate = (raw) => {
  const s = { v: 1, theme: "light", projects: [], tasks: [], insights: [], events: [], inbox: [], reviews: {}, ...raw };
  const t = todayStr();
  s.projects = (s.projects || []).map((p) => {
    if (!p.milestone_date && Array.isArray(p.milestones) && p.milestones.length) {
      const ms = p.milestones.filter((m) => m && !m.done && m.date).sort((a, b) => a.date.localeCompare(b.date));
      const pick = ms.find((m) => m.date < t) || ms.find((m) => m.date >= t);
      if (pick) return { level: "I", ...p, milestone_date: pick.date, milestone_label: pick.title || "" };
    }
    return { level: "I", ...p };
  });
  s.tasks = (s.tasks || []).map((x, i) => ({ sort: i, progress: 0, ...x }));
  s.insights = s.insights || [];
  s.events = s.events || [];
  s.inbox = s.inbox || [];
  s.reviews = s.reviews || {};
  return s;
};

const seed = () => {
  const t = nowStamp();
  const p = (name, priority, extra = {}) => ({
    id: uid(), name, description: "", status: "active", priority,
    start_date: null, due_date: null, progress: 0,
    milestone_date: null, milestone_label: "",
    created_at: t, updated_at: t, ...extra,
  });
  const k = (title, priority, project_id, extra = {}) => ({
    id: uid(), title, description: "", project_id, status: "todo", priority,
    due_date: null, start_time: "", end_time: "", progress: 0, next_action: "",
    today_date: null, week_start: null, doing_since: null, completed_at: null,
    sort: 0, created_at: t, updated_at: t, ...extra,
  });
  const projects = [
    p("AI泡沫风险研究", "high"),
    p("深港智算协同研究", "high", { milestone_date: fmtDate(addDays(new Date(), 3)), milestone_label: "初稿讨论", progress: 35 }),
    p("粤港澳教师跨地执教", "medium"),
    p("大湾区国际科技创新中心", "urgent", { milestone_date: fmtDate(addDays(new Date(), 16)), milestone_label: "送审稿交所里" }),
    p("其他临时工作", "low"),
  ];
  const tasks = [
    k("完善深港智算问题清单", "high", projects[1].id, {
      today_date: todayStr(), week_start: weekStartStr(),
      next_action: "补上跨境数据流动的三个追问", progress: 40, start_time: "09:30", end_time: "11:00", sort: 0,
    }),
    k("整理教师跨地执教访谈提纲", "medium", projects[2].id, {
      week_start: weekStartStr(), due_date: fmtDate(addDays(new Date(), 2)),
      next_action: "列出 8 个核心问题", sort: 1,
    }),
    k("查香港 AI 超算中心实际利用率", "high", projects[0].id, { sort: 2 }),
  ];
  return { v: 1, theme: "light", projects, tasks, insights: [], events: [], inbox: [], reviews: {} };
};

/* ------------------------------------------------------------------ */
/* styles                                                               */
/* ------------------------------------------------------------------ */
const CSS = `
.wd { --bg:#e9e8e5; --surface:#fbfaf9; --surface2:#dedcd8; --border:#d9d7d2; --text:#1b1b19; --ink:#383733; --ink2:#2b2a27; --onink:#fbfaf9; --muted:#6f6e69; --faint:#8d8c87; --accent:#b0574a; --accent-soft:rgba(176,87,74,.14); --red:#b0574a; --amber:#a97a2e; --blue:#5b7a99; --green:#5c7a56; --tc-a:.10; --lv-a:.13; background:var(--bg); color:var(--text); font-family:Archivo,"Noto Sans SC",-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",ui-sans-serif,system-ui,sans-serif; -webkit-font-smoothing:antialiased; font-size:14px; }
.wd[data-theme="dark"] { --bg:#1b1a17; --surface:#242320; --surface2:#302f2b; --border:#3a3934; --text:#f1f0ec; --ink:#f1f0ec; --ink2:#fbfaf9; --onink:#242320; --muted:#a7a59d; --faint:#7d7c74; --accent:#d3776a; --accent-soft:rgba(211,119,106,.18); --red:#d3776a; --amber:#c99a52; --blue:#7d9bb8; --green:#84a67c; --tc-a:.20; --lv-a:.22; }
.wd .serif { font-family:"Source Serif 4","Noto Serif SC",Georgia,serif; }
.wd *,.wd *::before,.wd *::after{box-sizing:border-box}
.wd h1,.wd h2,.wd h3,.wd p{margin:0}
.wd button{font:inherit;color:inherit;cursor:pointer;background:none;border:none;padding:0}
.wd input,.wd textarea,.wd select{font:inherit;color:inherit}
.mono{font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,monospace;font-variant-numeric:tabular-nums}
.card{background:var(--surface);border:1px solid var(--border);border-radius:14px}
.muted{color:var(--muted)} .faint{color:var(--faint)} .sep{border-top:1px solid var(--border)}
.btn{border:1px solid var(--border);background:var(--surface);border-radius:999px;padding:5px 13px;line-height:1.4;transition:background .12s}
.btn:hover{background:var(--surface2)}
.btn-primary{background:var(--ink2);color:var(--onink);border-color:transparent}
.btn-primary:hover{background:var(--ink2);opacity:.88}
.btn-ghost{border-color:transparent;background:none;padding:5px 8px}
.btn-ghost:hover{background:var(--surface2)}
.inp{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:7px 10px;width:100%;outline:none}
.inp:focus{border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
.inp::placeholder{color:var(--faint)}
.chip{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--border);border-radius:6px;padding:1px 6px;font-size:11px;color:var(--muted);white-space:nowrap}
.chip-accent{border-color:transparent;background:var(--accent-soft);color:var(--accent)}
.row{border-radius:8px;transition:background .1s}
.row:hover{background:var(--surface2)}
.nav{display:flex;align-items:center;gap:9px;padding:6px 9px;border-radius:8px;width:100%;text-align:left;color:var(--muted)}
.nav:hover{background:var(--surface2);color:var(--text)}
.nav-on{background:var(--surface2);color:var(--text);font-weight:500}
.wd :focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.pop{background:var(--surface);border:1px solid var(--border);border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.10)}
.sortmenu{position:absolute;right:0;top:100%;margin-top:4px;z-index:45;min-width:186px;padding:4px;animation:popIn .12s ease}
.wd[data-theme="dark"] .pop{box-shadow:0 6px 24px rgba(0,0,0,.5)}
.strike{text-decoration:line-through;color:var(--muted)}
.bar{height:3px;border-radius:2px;background:var(--surface2);overflow:hidden}
.bar>i{display:block;height:100%;background:var(--accent)}
.scroll::-webkit-scrollbar{width:8px;height:8px}
.scroll::-webkit-scrollbar-thumb{background:var(--border);border-radius:4px}
.scroll::-webkit-scrollbar-track{background:transparent}
.daycell{border-top:1px solid var(--border);border-left:1px solid var(--border);min-height:84px;padding:4px}
.daycell:hover{background:var(--surface2)}
.drop{box-shadow:inset 0 2px 0 var(--accent)}
.card-today{background:var(--ink);color:var(--onink);border:none;border-radius:14px}
.card-today .row:hover{background:rgba(251,250,249,.06)}
.card-today .t-title,.card-today button{color:inherit}
.card-today .faint{color:rgba(251,250,249,.5)}
.card-today .muted{color:rgba(251,250,249,.62)}
.card-today .chip{border-color:rgba(251,250,249,.22);color:rgba(251,250,249,.75)}
.card-today .chip-t{border-color:rgba(251,250,249,.28);color:rgba(251,250,249,.6)}
.card-today .quiet-add{color:rgba(251,250,249,.45)}
.card-today .quiet-add:hover{color:var(--onink);background:rgba(251,250,249,.1)}
.card-today .task-row,.card-today .expand{border-color:rgba(251,250,249,.12)!important}
.task-row{transition:opacity .24s ease,transform .24s ease}
.task-row.exiting{opacity:0;transform:translateX(18px);pointer-events:none}
.task-row.entering{animation:rowIn .22s ease}
@keyframes rowIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
.row-actions{display:flex;align-items:center;gap:3px;flex:none;position:relative}
.row-actions>*{opacity:0;pointer-events:none;transition:opacity .18s ease}
.task-row:hover .row-actions>*,.task-row.expanded .row-actions>*,.task-row:focus-within .row-actions>*,.task-row.menu-open .row-actions>*{opacity:1;pointer-events:auto}
.row-actions>.on{opacity:1;pointer-events:auto}
.chip-t{border:1px solid var(--border);border-radius:999px;padding:1px 9px;font-size:11px;line-height:1.6;color:var(--faint);background:transparent;white-space:nowrap;transition:background .15s,color .15s,border-color .15s,transform .1s}
.chip-t:hover{color:var(--muted);border-color:var(--muted)}
.chip-t:active{transform:scale(.93)}
.chip-t.today.on,.chip-t.today.on:hover{background:var(--accent);border-color:var(--accent);color:#fff}
.chip-t.week.on,.chip-t.week.on:hover{background:var(--accent-soft);border-color:transparent;color:var(--accent)}
.t-title{position:relative;transition:color .2s}
.t-title.is-done{color:var(--muted)}
.t-title.is-done::after{content:"";position:absolute;left:0;top:54%;height:1.5px;background:var(--muted);width:100%}
.t-title.is-done.struck::after{animation:strike .3s ease both}
@keyframes strike{from{width:0}to{width:100%}}
.expand{border-bottom:1px solid var(--border);padding:8px 12px 12px 37px;animation:expandIn .18s ease}
@keyframes expandIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.quiet-add{color:var(--faint);font-size:13px;padding:6px 12px;border-radius:8px;width:100%;text-align:left;transition:color .15s,background .15s}
.quiet-add:hover{color:var(--accent);background:var(--accent-soft)}
.mini-inp{background:transparent;border:none;outline:none;color:inherit;font:inherit;width:100%}
.mini-inp::placeholder{color:var(--faint)}
.ins-card.entering{animation:rowIn .22s ease}
.grip{cursor:grab;color:var(--faint);display:flex}
.tinted{border-radius:8px}
.calgrid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border-left:1px solid var(--border);grid-auto-rows:minmax(122px,auto)}
.calgrid.sm{grid-auto-rows:minmax(62px,auto)}
.calhead{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}
.daycell{border-top:1px solid var(--border);border-right:1px solid var(--border);padding:5px 5px 7px;cursor:pointer;overflow:hidden;transition:background .12s}
.daycell:hover{background:var(--surface2)}
.daycell.is-today{background:rgba(91,91,214,.05)}
.wd[data-theme="dark"] .daycell.is-today{background:rgba(123,123,240,.09)}
.daycell.sel{box-shadow:inset 0 0 0 1.5px var(--accent)}
.daycell.out .dnum{color:var(--faint)}
.dnum{font-size:11px;width:19px;height:19px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--muted);margin-bottom:3px}
.dnum.now{background:var(--accent);color:#fff;font-weight:600}
.cal-item{font-size:11px;line-height:1.34;border-radius:4px;padding:2px 5px;margin-bottom:3px;word-break:break-word;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;cursor:pointer;text-align:left;width:100%}
.calgrid.sm .cal-item{font-size:10px;padding:1px 3px;-webkit-line-clamp:1;margin-bottom:2px}
.cal-item.done{opacity:.5;text-decoration:line-through}
.cal-item .tm{font-variant-numeric:tabular-nums;opacity:.75}
.cal-more{font-size:10px;color:var(--faint);padding-left:5px;text-align:left;width:100%}
.calgrid{grid-auto-rows:minmax(134px,auto)}
.calgrid.sm{grid-auto-rows:minmax(78px,auto)}
.toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:80;background:var(--text);color:var(--bg);font-size:12.5px;padding:7px 14px;border-radius:999px;animation:toastIn .18s ease;box-shadow:0 4px 16px rgba(0,0,0,.18)}
@keyframes toastIn{from{opacity:0;transform:translate(-50%,8px)}to{opacity:1;transform:translate(-50%,0)}}
.sheetmask{position:fixed;inset:0;z-index:69;background:rgba(0,0,0,.28)}
.sheet{position:fixed;left:0;right:0;bottom:0;z-index:70;background:var(--surface);border-top:1px solid var(--border);border-radius:14px 14px 0 0;padding:6px 8px calc(10px + env(safe-area-inset-bottom));animation:sheetIn .16s ease}
@keyframes sheetIn{from{transform:translateY(14px);opacity:0}to{transform:none;opacity:1}}
.sheet-item{display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:9px;width:100%;text-align:left;font-size:14px}
.sheet-item:active{background:var(--surface2)}
.grouphead{display:flex;align-items:center;gap:7px;padding:2px 2px 6px}
.rankwrap{position:relative;display:inline-block}
.rankpop{position:absolute;left:0;top:100%;margin-top:8px;z-index:50;width:296px;max-width:88vw;animation:popIn .13s ease}
@keyframes popIn{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
.rankpop .sec{padding:11px 13px;border-bottom:1px solid var(--border)}
.rankpop .sec:last-child{border-bottom:none}
.ladder{display:flex;flex-direction:column;gap:1px}
.lrow{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--faint);padding:1px 0}
.lrow.past{color:var(--muted)}
.lrow.now{color:var(--accent);font-weight:600}
.statline{display:flex;gap:18px;flex-wrap:wrap;align-items:baseline}
.statnum{font-size:19px;line-height:1.1}
.lv{display:inline-flex;align-items:center;justify-content:center;min-width:19px;height:17px;padding:0 4px;border-radius:5px;font-size:10.5px;font-weight:600;line-height:1;flex:none;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.swatch{width:17px;height:17px;border-radius:9px;flex:none;transition:opacity .12s,box-shadow .12s}
@media (prefers-reduced-motion: reduce){.wd *{transition:none!important;animation:none!important}}
`;

/* ------------------------------------------------------------------ */
/* small pieces                                                         */
/* ------------------------------------------------------------------ */
function Lv({ v }) {
  if (!v) return null;
  const l = levelOf(v);
  return (
    <span className="lv" style={{ background: `rgba(${l.rgb},var(--lv-a))`, color: `rgb(${l.rgb})` }}>{l.k}</span>
  );
}

function Swatches({ value, onPick }) {
  return (
    <div className="flex items-center gap-2">
      {TASK_COLORS.map((c) => (
        <button key={c.k} className="swatch" title={c.name}
          onClick={() => onPick(value === c.k ? null : c.k)}
          style={{
            background: c.solid,
            opacity: value === c.k ? 1 : 0.38,
            boxShadow: value === c.k ? `0 0 0 2px var(--surface), 0 0 0 3.5px ${c.solid}` : "none",
          }} />
      ))}
      {value && <button className="faint" style={{ fontSize: 11 }} onClick={() => onPick(null)}>清除</button>}
    </div>
  );
}

function Dot({ p }) {
  const c = (PRIORITY[p] || PRIORITY.medium).color;
  return <span title={(PRIORITY[p] || PRIORITY.medium).label} style={{ width: 6, height: 6, borderRadius: 3, background: c, flex: "none" }} />;
}

function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const h = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div onMouseDown={(e) => e.target === e.currentTarget && onClose()} style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,.32)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "6vh 12px 12px" }}>
      <div className="pop scroll" style={{ width: "100%", maxWidth: wide ? 720 : 520, maxHeight: "84vh", overflowY: "auto" }}>
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid var(--border)", position: "sticky", top: 0, background: "var(--surface)" }}>
          <h3 className="font-medium">{title}</h3>
          <button className="btn-ghost" onClick={onClose} aria-label="关闭"><X size={16} /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block mb-3">
      <div className="muted mb-1" style={{ fontSize: 12 }}>{label}</div>
      {children}
    </label>
  );
}

function Section({ title, count, action, children, tight, today }) {
  return (
    <section className="mb-5">
      <div className="flex items-center justify-between mb-2 px-0.5">
        <div className="flex items-baseline gap-2">
          <h2 className="serif font-medium" style={{ fontSize: 14, letterSpacing: "0", color: today ? "var(--onink)" : undefined }}>{title}</h2>
          {count != null && <span className="mono faint" style={{ fontSize: 11 }}>{count}</span>}
        </div>
        {action}
      </div>
      <div className={(tight ? "" : "card") + (today ? " card-today" : "")}>{children}</div>
    </section>
  );
}

function QuietEmpty({ text, cta, onCta }) {
  return (
    <div style={{ padding: "30px 0 34px", textAlign: "center" }}>
      {text && <p className="faint" style={{ fontSize: 13, margin: cta ? "0 0 12px" : 0 }}>{text}</p>}
      {cta && (
        <button className="quiet-add" style={{ width: "auto", display: "inline-block", padding: "6px 16px", textAlign: "center" }} onClick={onCta}>
          + {cta}
        </button>
      )}
    </div>
  );
}

function Chip({ label, active, tone = "week", onClick, title }) {
  return (
    <button
      className={`chip-t ${tone} ${active ? "on" : ""}`}
      title={title}
      aria-pressed={active}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
    >
      {label}
    </button>
  );
}

function Menu({ items, onClose }) {
  useEffect(() => {
    const h = () => onClose();
    window.addEventListener("click", h);
    return () => window.removeEventListener("click", h);
  }, [onClose]);
  return (
    <div className="pop" style={{ position: "absolute", right: 0, top: "100%", marginTop: 4, zIndex: 40, minWidth: 148, padding: 4 }} onClick={(e) => e.stopPropagation()}>
      {items.map((it, i) => it === "-" ? (
        <div key={i} className="sep my-1" />
      ) : (
        <button key={i} className="nav" style={{ color: it.danger ? "var(--red)" : undefined, fontSize: 13 }} onClick={() => { it.onClick(); onClose(); }}>
          {it.icon}<span>{it.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* task row                                                             */
/* ------------------------------------------------------------------ */
function TaskRow({ task, project, projects = [], actions, showProject = true, showNext = true, draggable, onDragStart, onDragOver, onDrop, dropping, compact, removeOn, exitOnDone, entering }) {
  const [expanded, setExpanded] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [struck, setStruck] = useState(false);
  const [menu, setMenu] = useState(false);
  const done = task.status === "done";
  const overdue = task.due_date && task.due_date < todayStr() && !done;
  const isToday = task.today_date === todayStr();
  const isWeek = task.week_start === weekStartStr();

  const exitThen = (fn) => { setExiting(true); setTimeout(fn, 240); };
  const patch = (f) => actions.saveTask({ ...task, ...f });
  const chipExit = (chip, willBeOn) =>
    (removeOn === chip && !willBeOn) || (removeOn === "!" + chip && willBeOn);

  const onToday = () => {
    const next = !isToday;
    if (chipExit("today", next)) exitThen(() => actions.toggleToday(task));
    else actions.toggleToday(task);
  };
  const onWeek = () => {
    const next = !isWeek;
    if (chipExit("week", next)) exitThen(() => actions.toggleWeek(task));
    else actions.toggleWeek(task);
  };
  const onCheck = () => {
    if (exitOnDone && !done) exitThen(() => actions.toggleDone(task));
    else { if (!done) setStruck(true); actions.toggleDone(task); }
  };

  return (
    <div
      className={`task-row row ${dropping ? "drop" : ""} ${exiting ? "exiting" : ""} ${entering ? "entering" : ""} ${expanded ? "expanded" : ""} ${menu ? "menu-open" : ""}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      style={{ borderBottom: "1px solid var(--border)" }}
    >
      <div className="flex items-start gap-2.5 px-3 py-2">
        <button onClick={onCheck} aria-label={done ? "标为未完成" : "标为完成"} className="mt-0.5"
          style={{ flex: "none", width: 15, height: 15, borderRadius: 4, border: "1.5px solid " + (done ? "var(--green)" : "var(--border)"), background: done ? "var(--green)" : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {done && <Check size={10} color="#fff" strokeWidth={3} />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Dot p={task.priority} />
            {project && <Lv v={project.level} />}
            <button className={"text-left t-title " + (done ? "is-done " : "") + (done && struck ? "struck" : "")} onClick={() => setExpanded(!expanded)} style={{ lineHeight: 1.45 }}>
              {task.title}
            </button>
            {task.status === "doing" && <span className="chip chip-accent">正在做</span>}
            {task.start_time && (
              <span className="mono faint" style={{ fontSize: 11 }}>{task.start_time}{task.end_time ? `–${task.end_time}` : ""}</span>
            )}
          </div>
          {!compact && (
            <div className="flex items-center gap-2 flex-wrap mt-1">
              {showProject && project && <span className="chip">{project.name}</span>}
              {task.due_date && (
                <span className="mono" style={{ fontSize: 11, color: overdue ? "var(--red)" : "var(--muted)" }}>
                  {overdue ? "逾期 " : "截止 "}{shortDate(task.due_date)}
                </span>
              )}
            </div>
          )}
          {showNext && task.next_action && !done && !expanded && (
            <div className="muted mt-1 flex items-start gap-1" style={{ fontSize: 12 }}>
              <ArrowRight size={12} style={{ marginTop: 3, flex: "none" }} />
              <span>{task.next_action}</span>
            </div>
          )}
        </div>

        <div className="row-actions">
          {draggable && <span className="grip" title="拖动排序"><GripVertical size={13} /></span>}
          {!done && (
            <>
              <Chip label="今天" tone="today" active={isToday} onClick={onToday} title={isToday ? "移出今天" : "放入今天"} />
              <Chip label="本周" tone="week" active={isWeek} onClick={onWeek} title={isWeek ? "移出本周" : "放入本周"} />
              <button className="btn-ghost" title={task.status === "doing" ? "暂停" : "设为正在做"} onClick={() => actions.setDoing(task)}
                style={{ color: task.status === "doing" ? "var(--accent)" : "var(--faint)", padding: "3px 5px" }}>
                {task.status === "doing" ? <Pause size={13} /> : <Play size={13} />}
              </button>
            </>
          )}
          <button className="btn-ghost faint" style={{ padding: "3px 5px" }} onClick={(e) => { e.stopPropagation(); setMenu(!menu); }} aria-label="更多">
            <MoreHorizontal size={14} />
          </button>
          {menu && (
            <Menu onClose={() => setMenu(false)} items={[
              { label: "详细编辑", icon: <Pencil size={13} />, onClick: () => actions.edit(task) },
              ...(actions.move ? ["-",
                { label: "上移", icon: <ChevronUp size={13} />, onClick: () => actions.move(task, -1) },
                { label: "下移", icon: <ChevronDown size={13} />, onClick: () => actions.move(task, 1) }] : []),
              "-",
              { label: "删除", icon: <Trash2 size={13} />, danger: true, onClick: () => exitThen(() => actions.remove(task)) },
            ]} />
          )}
        </div>
      </div>

      {expanded && !exiting && (
        <div className="expand">
          <input key={task.id + "-na"} className="mini-inp" defaultValue={task.next_action || ""}
            placeholder="下一步动作——具体到能直接动手的一步" style={{ fontSize: 13 }}
            onBlur={(e) => { if (e.target.value !== (task.next_action || "")) patch({ next_action: e.target.value }); }}
            onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />
          <div className="flex items-center gap-2 flex-wrap mt-2.5" style={{ fontSize: 12 }}>
            <span className="faint">截止</span>
            <input type="date" className="inp mono" style={{ width: 122, padding: "3px 6px", fontSize: 12 }} value={task.due_date || ""} onChange={(e) => patch({ due_date: e.target.value || null })} />
            <span className="faint">开始</span>
            <input type="time" className="inp mono" style={{ width: 86, padding: "3px 6px", fontSize: 12 }} value={task.start_time || ""} onChange={(e) => patch({ start_time: e.target.value })} />
            <span className="faint">结束</span>
            <input type="time" className="inp mono" style={{ width: 86, padding: "3px 6px", fontSize: 12 }} value={task.end_time || ""} onChange={(e) => patch({ end_time: e.target.value })} />
          </div>
          <div className="flex items-center gap-2 flex-wrap mt-2.5">
            <select className="inp" style={{ width: "auto", padding: "3px 8px", fontSize: 12 }} value={task.project_id || ""} onChange={(e) => patch({ project_id: e.target.value })}>
              <option value="">未归类</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {Object.entries(PRIORITY).map(([k, v]) => (
              <button key={k} className="chip-t" title={v.label}
                style={task.priority === k ? { background: v.color, borderColor: "transparent", color: "#fff" } : undefined}
                onClick={() => patch({ priority: k })}>
                {v.label}
              </button>
            ))}
            <span className="flex-1" />
            <button className={"chip-t week " + (task.in_cal ? "on" : "")}
              title={task.in_cal ? "不在日历显示" : "显示在日历"}
              onClick={() => patch({ in_cal: !task.in_cal })}>显示在日历</button>
          </div>
          <textarea key={task.id + "-desc"} className="mini-inp" rows={2} placeholder="备注…" defaultValue={task.description || ""}
            style={{ fontSize: 12, marginTop: 8, resize: "vertical", lineHeight: 1.5 }}
            onBlur={(e) => { if (e.target.value !== (task.description || "")) patch({ description: e.target.value }); }} />
          <div className="faint mono mt-2" style={{ fontSize: 11 }}>创建于 {(task.created_at || "").slice(0, 16).replace("T", " ")}</div>
        </div>
      )}
    </div>
  );
}

function TaskList({ tasks, projects, actions, reorderable, removeOn, exitOnDone, ...rest }) {
  const dragId = useRef(null);
  const [over, setOver] = useState(null);
  const initIds = useRef(null);
  if (initIds.current === null) initIds.current = new Set(tasks.map((t) => t.id));
  const byId = (id) => projects.find((p) => p.id === id);
  return (
    <div>
      {tasks.map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          project={byId(t.project_id)}
          projects={projects}
          actions={actions}
          draggable={reorderable}
          dropping={over === t.id}
          removeOn={removeOn}
          exitOnDone={exitOnDone}
          entering={!initIds.current.has(t.id)}
          onDragStart={reorderable ? () => { dragId.current = t.id; } : undefined}
          onDragOver={reorderable ? (e) => { e.preventDefault(); setOver(t.id); } : undefined}
          onDrop={reorderable ? (e) => {
            e.preventDefault();
            if (dragId.current && dragId.current !== t.id) actions.reorder(tasks.map((x) => x.id), dragId.current, t.id);
            dragId.current = null;
            setOver(null);
          } : undefined}
          {...rest}
        />
      ))}
    </div>
  );
}

function QuickAddTask({ placeholder = "添加任务", onCreate }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const ref = useRef(null);
  useEffect(() => { if (open && ref.current) ref.current.focus(); }, [open]);
  const submit = () => {
    if (!text.trim()) { setOpen(false); return; }
    onCreate(text.trim());
    setText("");
  };
  if (!open) {
    return <button className="quiet-add" style={{ padding: "8px 12px", fontSize: 13 }} onClick={() => setOpen(true)}>+ {placeholder}</button>;
  }
  return (
    <div className="flex items-center gap-2.5 px-3 py-2">
      <span style={{ flex: "none", width: 15, height: 15, borderRadius: 4, border: "1.5px solid var(--border)" }} />
      <input ref={ref} className="mini-inp" value={text} placeholder={placeholder} style={{ fontSize: 13 }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
          if (e.key === "Escape") { setOpen(false); setText(""); }
        }}
        onBlur={() => { if (!text.trim()) setOpen(false); }} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* editors                                                              */
/* ------------------------------------------------------------------ */
function TaskEditor({ task, projects, onSave, onClose, onDelete }) {
  const [f, setF] = useState({ title: "", description: "", project_id: "", status: "todo", priority: "medium", due_date: "", start_time: "", end_time: "", next_action: "", today_date: null, week_start: null, ...task });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const ref = useRef(null);
  useEffect(() => { ref.current && ref.current.focus(); }, []);
  return (
    <Modal title={task && task.id ? "编辑任务" : "新建任务"} onClose={onClose}>
      <Field label="任务"><input ref={ref} className="inp" value={f.title} onChange={set("title")} placeholder="要做的事" /></Field>
      <Field label="下一步动作"><input className="inp" value={f.next_action || ""} onChange={set("next_action")} placeholder="具体到能直接动手的一步" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="所属工作">
          <select className="inp" value={f.project_id || ""} onChange={set("project_id")}>
            <option value="">未归类</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="优先级">
          <select className="inp" value={f.priority} onChange={set("priority")}>
            {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <Field label="状态">
          <select className="inp" value={f.status} onChange={set("status")}>
            {["todo", "doing", "done", "archived"].map((k) => <option key={k} value={k}>{STATUS[k]}</option>)}
          </select>
        </Field>
        <Field label="截止日期"><input type="date" className="inp" value={f.due_date || ""} onChange={set("due_date")} /></Field>
        <Field label="开始时间"><input type="time" className="inp" value={f.start_time || ""} onChange={set("start_time")} /></Field>
        <Field label="结束时间"><input type="time" className="inp" value={f.end_time || ""} onChange={set("end_time")} /></Field>
      </div>
      <Field label="备注"><textarea className="inp" rows={3} value={f.description || ""} onChange={set("description")} /></Field>
      <div className="flex gap-4 mb-4" style={{ fontSize: 13 }}>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={f.today_date === todayStr()} onChange={(e) => setF({ ...f, today_date: e.target.checked ? todayStr() : null })} /> 放入今天
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={f.week_start === weekStartStr()} onChange={(e) => setF({ ...f, week_start: e.target.checked ? weekStartStr() : null })} /> 放入本周
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!!f.in_cal} onChange={(e) => setF({ ...f, in_cal: e.target.checked })} /> 显示在日历
        </label>
      </div>
      <div className="flex justify-between items-center">
        <div>
          {task && task.id && <button className="btn" style={{ color: "var(--red)" }} onClick={() => { onDelete(task); onClose(); }}>删除</button>}
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={!f.title.trim()} onClick={() => { onSave(f); onClose(); }}>保存</button>
        </div>
      </div>
    </Modal>
  );
}

function ProjectEditor({ project, onSave, onClose, onDelete }) {
  const [f, setF] = useState({ name: "", description: "", status: "active", priority: "medium", start_date: "", due_date: "", milestone_date: "", milestone_label: "", level: "I", color: null, amount: null, ...project });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => { if (f.name.trim()) { onSave(f); onClose(); } };
  return (
    <Modal title={project && project.id ? "编辑工作" : "新建工作"} onClose={onClose}>
      <Field label="工作名称">
        <input className="inp" autoFocus value={f.name} onChange={set("name")} placeholder="例如：深港智算协同研究"
          onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
      </Field>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        {LEVELS.map((l) => (
          <button key={l.k} onClick={() => setF({ ...f, level: l.k })}
            className="lv" style={{
              minWidth: 28, height: 24, fontSize: 12,
              background: f.level === l.k ? `rgba(${l.rgb},.9)` : `rgba(${l.rgb},var(--lv-a))`,
              color: f.level === l.k ? "#fff" : `rgb(${l.rgb})`,
            }}>{l.k}</button>
        ))}
        <span className="flex-1" />
        <Swatches value={f.color} onPick={(c) => setF({ ...f, color: c })} />
      </div>

      <Field label="金额（可留空）">
        <div className="flex items-center gap-2">
          <span className="muted" style={{ fontSize: 14 }}>¥</span>
          <input type="number" className="inp mono" min="0" step="1000" placeholder="220000"
            value={f.amount ?? ""} 
            onChange={(e) => setF({ ...f, amount: e.target.value === "" ? null : Number(e.target.value) })} />
          <span className="mono faint" style={{ fontSize: 12, width: 96, textAlign: "right" }}>
            {money(f.amount) || "未设置"}
          </span>
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="下一个节点 · 日期"><input type="date" className="inp" value={f.milestone_date || ""} onChange={set("milestone_date")} /></Field>
        <Field label="下一个节点 · 内容"><input className="inp" value={f.milestone_label || ""} onChange={set("milestone_label")} placeholder="例如：送审稿交所里" /></Field>
      </div>
      <label className="flex items-center gap-2 mb-3" style={{ fontSize: 13 }}>
        <input type="checkbox" checked={f.node_cal !== false} onChange={(e) => setF({ ...f, node_cal: e.target.checked })} />
        节点显示在日历
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Field label="状态">
          <select className="inp" value={f.status} onChange={set("status")}>
            <option value="active">进行中</option>
            <option value="done">已完成</option>
            <option value="archived">已归档</option>
          </select>
        </Field>
        <Field label="优先级">
          <select className="inp" value={f.priority} onChange={set("priority")}>
            {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="说明"><textarea className="inp" rows={2} value={f.description || ""} onChange={set("description")} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="开始日期"><input type="date" className="inp" value={f.start_date || ""} onChange={set("start_date")} /></Field>
        <Field label="合同结束日"><input type="date" className="inp" value={f.due_date || ""} onChange={set("due_date")} /></Field>
      </div>
      <div className="flex justify-between">
        <div>
          {project && project.id && <button className="btn" style={{ color: "var(--red)" }} onClick={() => { onDelete(project); onClose(); }}>删除</button>}
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={!f.name.trim()} onClick={save}>保存</button>
        </div>
      </div>
    </Modal>
  );
}

function InsightEditor({ insight, projects, onSave, onClose, onDelete }) {
  const [f, setF] = useState({ content: "", source: "", project_id: "", tags: [], ...insight });
  const [tagText, setTagText] = useState((insight && insight.tags ? insight.tags : []).join(" "));
  const [more, setMore] = useState(!!(insight && (insight.source || insight.project_id || (insight.tags || []).length)));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={insight && insight.id ? "编辑洞察" : "新建洞察"} onClose={onClose}>
      <Field label="洞察"><textarea className="inp" rows={5} autoFocus value={f.content} onChange={set("content")} placeholder="今天想到的判断、发现、数据或依据" /></Field>
      <button className="btn-ghost muted mb-3" style={{ fontSize: 12 }} onClick={() => setMore(!more)}>
        {more ? "▴" : "▾"} 来源、标签、关联工作（都可留空）
      </button>
      {more && (
        <div>
          <Field label="来源"><input className="inp" value={f.source || ""} onChange={set("source")} placeholder="会议、访谈、文献、数据库……" /></Field>
          <Field label="标签（空格分隔）"><input className="inp" value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="算力 深港 数据跨境" /></Field>
          <Field label="关联工作">
            <select className="inp" value={f.project_id || ""} onChange={set("project_id")}>
              <option value="">不关联</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </div>
      )}
      <div className="flex justify-between">
        <div>
          {insight && insight.id && <button className="btn" style={{ color: "var(--red)" }} onClick={() => { onDelete(insight); onClose(); }}>删除</button>}
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={!f.content.trim()} onClick={() => { onSave({ ...f, tags: tagText.split(/[\s,，]+/).filter(Boolean) }); onClose(); }}>保存</button>
        </div>
      </div>
    </Modal>
  );
}

function EventEditor({ event, projects, tasks, onSave, onClose, onDelete }) {
  const base = todayStr();
  const [f, setF] = useState({ title: "", description: "", start_at: dtLocal(base, "09:00"), end_at: dtLocal(base, "10:00"), all_day: false, type: "event", project_id: "", task_id: "", location: "", reminder_minutes: 0, ...event });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title={event && event.id ? "编辑日程" : "新建日程"} onClose={onClose}>
      <Field label="日程"><input className="inp" autoFocus value={f.title} onChange={set("title")} placeholder="例如：课题讨论" /></Field>
      <div className="flex items-center gap-2 flex-wrap mb-3">
        {EVENT_TYPES.map(([k, v]) => (
          <button key={k} className={"chip-t " + ((f.type || "event") === k ? "week on" : "")}
            style={{ padding: "3px 11px", fontSize: 12 }} onClick={() => setF({ ...f, type: k })}>
            {CAL_KIND[k].mark ? CAL_KIND[k].mark + " " : ""}{v}
          </button>
        ))}
        <span className="flex-1" />
        <label className="flex items-center gap-2" style={{ fontSize: 13 }}>
          <input type="checkbox" checked={!!f.all_day} onChange={(e) => setF({ ...f, all_day: e.target.checked })} /> 全天
        </label>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="开始">
          <input type={f.all_day ? "date" : "datetime-local"} className="inp" value={f.all_day ? dtDate(f.start_at) : f.start_at}
            onChange={(e) => setF({ ...f, start_at: f.all_day ? dtLocal(e.target.value, "00:00") : e.target.value })} />
        </Field>
        <Field label="结束">
          <input type={f.all_day ? "date" : "datetime-local"} className="inp" value={f.all_day ? dtDate(f.end_at) : f.end_at}
            onChange={(e) => setF({ ...f, end_at: f.all_day ? dtLocal(e.target.value, "23:59") : e.target.value })} />
        </Field>
      </div>
      <Field label="地点"><input className="inp" value={f.location || ""} onChange={set("location")} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="关联工作">
          <select className="inp" value={f.project_id || ""} onChange={set("project_id")}>
            <option value="">无</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="关联任务">
          <select className="inp" value={f.task_id || ""} onChange={set("task_id")}>
            <option value="">无</option>
            {tasks.filter((t) => t.status !== "archived").map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </Field>
      </div>
      <Field label="提醒">
        <select className="inp" value={f.reminder_minutes || 0} onChange={(e) => setF({ ...f, reminder_minutes: Number(e.target.value) })}>
          {[0, 5, 15, 30, 60, 1440].map((m) => <option key={m} value={m}>{m === 0 ? "不提醒" : m === 1440 ? "提前一天" : `提前 ${m} 分钟`}</option>)}
        </select>
      </Field>
      <Field label="备注"><textarea className="inp" rows={2} value={f.description || ""} onChange={set("description")} /></Field>
      <div className="flex justify-between">
        <div>
          {event && event.id && <button className="btn" style={{ color: "var(--red)" }} onClick={() => { onDelete(event); onClose(); }}>删除</button>}
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn btn-primary" disabled={!f.title.trim()} onClick={() => { onSave(f); onClose(); }}>保存</button>
        </div>
      </div>
    </Modal>
  );
}

function QuickTaskModal({ onSave, onClose }) {
  const [text, setText] = useState("");
  const ref = useRef(null);
  useEffect(() => { ref.current && ref.current.focus(); }, []);
  const save = () => {
    if (!text.trim()) return;
    onSave(text.trim());
    onClose();
  };
  return (
    <Modal title="新任务" onClose={onClose}>
      <input ref={ref} className="inp" value={text} placeholder="要做的事" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
      <p className="faint mt-3" style={{ fontSize: 12 }}>回车保存，默认放入今天。细节点击任务卡片随时补充。</p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* now bar                                                              */
/* ------------------------------------------------------------------ */
function NowBar({ task, project, onStop, onEdit, onDone }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!task) return;
    const i = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(i);
  }, [task]);
  if (!task) return null;
  const started = task.doing_since ? new Date(task.doing_since) : null;
  let elapsed = "";
  if (started) {
    const s = Math.max(0, Math.floor((Date.now() - started.getTime()) / 1000));
    elapsed = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  }
  return (
    <div className="flex items-center gap-3 px-3 py-2 mb-5" style={{ border: "1px solid var(--accent)", background: "var(--accent-soft)", borderRadius: 10 }} data-tick={tick}>
      <span className="chip chip-accent" style={{ borderColor: "var(--accent)" }}>正在做</span>
      <button className="min-w-0 flex-1 text-left truncate font-medium" onClick={() => onEdit(task)}>{task.title}</button>
      {project && <span className="chip hidden md:inline-flex">{project.name}</span>}
      <span className="mono" style={{ fontSize: 12, color: "var(--accent)" }}>{elapsed}</span>
      <button className="btn" onClick={() => onDone(task)}>完成</button>
      <button className="btn-ghost muted" onClick={() => onStop(task)} title="暂停"><Pause size={14} /></button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* insights                                                             */
/* ------------------------------------------------------------------ */
function InsightCard({ ins, project, onEdit, entering }) {
  return (
    <div className={"ins-card px-3 py-2.5" + (entering ? " entering" : "")} style={{ borderBottom: "1px solid var(--border)" }}>
      <button className="text-left w-full" onClick={() => onEdit(ins)} style={{ lineHeight: 1.6 }}>{ins.content}</button>
      <div className="flex items-center gap-2 flex-wrap mt-1.5">
        <span className="mono faint" style={{ fontSize: 11 }}>{ins.created_at.slice(5, 10).replace("-", "/")} {ins.created_at.slice(11, 16)}</span>
        {project && <span className="chip">{project.name}</span>}
        {ins.source && <span className="faint" style={{ fontSize: 11 }}>来源：{ins.source}</span>}
        {(ins.tags || []).map((t) => <span key={t} className="chip">#{t}</span>)}
      </div>
    </div>
  );
}

function QuickInsight({ onAdd, collapsed = false }) {
  const [open, setOpen] = useState(!collapsed);
  const [text, setText] = useState("");
  const ref = useRef(null);
  useEffect(() => { if (open && ref.current) ref.current.focus(); }, [open]);
  const submit = () => {
    if (!text.trim()) return;
    onAdd({ content: text.trim(), source: "", tags: [] });
    setText("");
  };
  if (!open) {
    return (
      <div style={{ borderBottom: "1px solid var(--border)" }}>
        <button className="quiet-add" style={{ padding: "10px 12px" }} onClick={() => setOpen(true)}>+ 写下今天的新洞察</button>
      </div>
    );
  }
  return (
    <div className="px-3 py-2.5" style={{ borderBottom: "1px solid var(--border)" }}>
      <textarea ref={ref} className="mini-inp" rows={2} value={text} placeholder="今天有什么新的判断？" onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
          if (e.key === "Escape") { setOpen(false); setText(""); }
        }} />
      <div className="flex items-center gap-2 mt-2">
        <span className="faint hidden md:inline" style={{ fontSize: 11 }}>回车保存 · Shift+回车换行 · Esc 收起</span>
        <span className="flex-1" />
        <button className="btn btn-primary" disabled={!text.trim()} onClick={submit}>记下</button>
      </div>
    </div>
  );
}

function NextNode({ project }) {
  if (!project.milestone_date) return null;
  const days = daysBetween(todayStr(), project.milestone_date);
  return (
    <div className="flex items-center gap-2 mt-1.5 flex-wrap" style={{ fontSize: 12 }}>
      <Flag size={12} className="faint" />
      <span className="muted">下一个节点</span>
      <span className="mono" style={{ color: days != null && days <= 3 ? "var(--red)" : "var(--text)" }}>
        {shortDate(project.milestone_date)}{project.milestone_label ? ` · ${project.milestone_label}` : ""}
      </span>
      <span className="muted">{relDays(project.milestone_date)}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* month calendar — 全局时间地图                                         */
/* ------------------------------------------------------------------ */
function MonthCalendar({ d, actions, isMobile, showHeader = true }) {
  const [cursor, setCursor] = useState(new Date());
  const [sel, setSel] = useState(todayStr());
  const [dragId, setDragId] = useState(null);
  const [overDay, setOverDay] = useState(null);

  /* 进日历的东西：节点 + 日程 + 用户主动开启的任务。普通任务不进。 */
  const calItemsOn = (ds) => [
    ...d.projects.filter((p) => p.milestone_date === ds && nodeInCal(p)).map((p) => ({
      kind: "node", id: "n" + p.id, text: p.milestone_label || "未命名节点", sub: p.name, obj: p,
    })),
    ...d.events.filter((e) => dtDate(e.start_at) === ds)
      .sort((a, b) => a.start_at.localeCompare(b.start_at))
      .map((e) => ({
        kind: e.type === "trip" ? "trip" : e.type === "meeting" ? "meeting" : "event",
        id: e.id, time: e.all_day ? "" : dtTime(e.start_at), text: e.title, obj: e,
      })),
    ...d.tasks.filter((x) => x.today_date === ds && x.in_cal && x.status !== "archived").map((x) => ({
      kind: "task", id: x.id, time: x.start_time || "", text: x.title, obj: x, done: x.status === "done",
    })),
  ];

  /* 点开某一天看到的是全部，包括没进日历的普通任务 */
  const allItemsOn = (ds) => [
    ...calItemsOn(ds).filter((it) => it.kind !== "task"),
    ...d.tasks.filter((x) => x.today_date === ds && x.status !== "archived").map((x) => ({
      kind: "task", id: x.id, time: x.start_time || "", text: x.title, obj: x,
      done: x.status === "done", inCal: !!x.in_cal,
    })),
  ];

  const moveEvent = (ev, ds) => {
    const dur = new Date(ev.end_at).getTime() - new Date(ev.start_at).getTime();
    const start = dtLocal(ds, dtTime(ev.start_at) || "09:00");
    const end = new Date(new Date(start).getTime() + (isNaN(dur) ? 3600000 : dur));
    actions.saveEvent({ ...ev, start_at: start, end_at: `${fmtDate(end)}T${pad(end.getHours())}:${pad(end.getMinutes())}` });
  };

  const openItem = (it) => {
    if (it.kind === "node") actions.editProject(it.obj);
    else if (it.kind === "task") actions.edit(it.obj);
    else actions.editEvent(it.obj);
  };

  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const gridStart = mondayOf(first);
  const lastDay = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const weeks = Math.ceil((daysBetween(fmtDate(gridStart), fmtDate(lastDay)) + 1) / 7);
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i));
  const maxItems = isMobile ? 2 : 4;

  const selItems = allItemsOn(sel);
  const selDate = parseDate(sel);

  return (
    <div>
      {showHeader && (
        <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
          <div className="flex items-center gap-1">
            <button className="btn-ghost" aria-label="上个月"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}><ChevronLeft size={16} /></button>
            <span className="font-medium" style={{ minWidth: 108, textAlign: "center" }}>
              {cursor.getFullYear()}年{cursor.getMonth() + 1}月
            </span>
            <button className="btn-ghost" aria-label="下个月"
              onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}><ChevronRight size={16} /></button>
            <button className="btn ml-1" style={{ fontSize: 12 }}
              onClick={() => { setCursor(new Date()); setSel(todayStr()); }}>今天</button>
          </div>
          <div className="flex items-center gap-3 faint" style={{ fontSize: 11 }}>
            {["node", "trip", "meeting", "event"].map((k) => (
              <span key={k} className="flex items-center gap-1">
                <span style={{ color: CAL_KIND[k].color }}>{CAL_KIND[k].mark || "—"}</span>{CAL_KIND[k].label}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="calhead">
          {WD.map((w) => <div key={w} className="muted text-center py-2" style={{ fontSize: 12 }}>{w}</div>)}
        </div>
        <div className={"calgrid " + (isMobile ? "sm" : "")}>
          {cells.map((c) => {
            const ds = fmtDate(c);
            const items = calItemsOn(ds);
            const isToday = ds === todayStr();
            const outside = c.getMonth() !== cursor.getMonth();
            const shown = items.slice(0, maxItems);
            const rest = items.length - shown.length;
            return (
              <div key={ds}
                className={`daycell ${isToday ? "is-today" : ""} ${sel === ds ? "sel" : ""} ${outside ? "out" : ""} ${overDay === ds ? "drop" : ""}`}
                onClick={() => setSel(ds)}
                onDoubleClick={() => actions.newEvent({ start_at: dtLocal(ds, "09:00"), end_at: dtLocal(ds, "10:00") })}
                onDragOver={(e) => { e.preventDefault(); setOverDay(ds); }}
                onDrop={() => {
                  const ev = d.events.find((x) => x.id === dragId);
                  if (ev) moveEvent(ev, ds);
                  setDragId(null); setOverDay(null);
                }}>
                <div className="flex justify-center">
                  <span className={"dnum mono " + (isToday ? "now" : "")}>{c.getDate()}</span>
                </div>
                {shown.map((it) => {
                  const kd = CAL_KIND[it.kind];
                  return (
                    <button key={it.id}
                      className={`cal-item ${it.done ? "done" : ""}`}
                      style={{ background: kd.bg, color: kd.color, fontWeight: it.kind === "node" ? 500 : 400 }}
                      draggable={it.kind !== "node" && it.kind !== "task"}
                      onDragStart={it.kind !== "node" && it.kind !== "task" ? () => setDragId(it.id) : undefined}
                      onClick={(e) => { e.stopPropagation(); openItem(it); }}>
                      {kd.mark ? kd.mark + " " : ""}
                      {it.time ? <span className="tm">{it.time} </span> : ""}
                      {it.text}
                    </button>
                  );
                })}
                {rest > 0 && (
                  <button className="cal-more" onClick={(e) => { e.stopPropagation(); setSel(ds); }}>+{rest} 项</button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 点开某一天：完整清单，含未进日历的普通任务 */}
      <div className="card mt-3">
        <div className="flex items-center justify-between px-3 py-2.5" style={{ borderBottom: "1px solid var(--border)" }}>
          <div className="font-medium" style={{ fontSize: 13 }}>
            {selDate ? `${selDate.getMonth() + 1}月${selDate.getDate()}日 ${WD_FULL[selDate.getDay()]}` : ""}
            {sel === todayStr() && <span className="chip chip-accent ml-2">今天</span>}
          </div>
          <button className="btn" style={{ fontSize: 12 }}
            onClick={() => actions.newEvent({ start_at: dtLocal(sel, "09:00"), end_at: dtLocal(sel, "10:00") })}>+ 日程</button>
        </div>
        {selItems.length === 0 ? (
          <QuietEmpty text="这一天还没有安排" />
        ) : (
          <div>
            {selItems.map((it) => {
              const kd = CAL_KIND[it.kind];
              return (
                <div key={it.id} className="row flex items-start gap-3 px-3 py-2" style={{ borderBottom: "1px solid var(--border)" }}>
                  <span className="mono flex items-center gap-1" style={{ fontSize: 12, width: 74, flex: "none", color: kd.color }}>
                    <span>{kd.mark || "—"}</span>{it.time || kd.label}
                  </span>
                  <button className={"flex-1 text-left " + (it.done ? "strike" : "")} onClick={() => openItem(it)}>
                    {it.text}
                    {it.kind === "node" && <span className="chip ml-2">{it.sub}</span>}
                  </button>
                  {it.kind === "task" && (
                    <button className={"chip-t week " + (it.inCal ? "on" : "")} style={{ flex: "none" }}
                      title={it.inCal ? "从日历移除" : "显示在日历"}
                      onClick={() => actions.saveTask({ ...it.obj, in_cal: !it.inCal })}>日历</button>
                  )}
                  {it.kind === "node" && (
                    <button className="chip-t week on" style={{ flex: "none" }} title="从日历移除"
                      onClick={() => actions.saveProject({ ...it.obj, node_cal: false })}>日历</button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <QuickAddTask placeholder={sel === todayStr() ? "添加今天的任务" : "添加任务到这一天"}
          onCreate={(title) => actions.saveTask({ title, today_date: sel })} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* pages                                                                */
/* ------------------------------------------------------------------ */
function HomePage({ d, actions, go, isMobile }) {
  const t = todayStr();
  const ws = weekStartStr();
  const proj = (id) => d.projects.find((p) => p.id === id);
  const alive = (x) => x.status !== "done" && x.status !== "archived";
  const today = d.tasks.filter((x) => x.today_date === t && x.status !== "archived")
    .sort((a, b) => (a.status === "done") - (b.status === "done") || (a.start_time || "zz").localeCompare(b.start_time || "zz") || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.sort - b.sort);
  const week = d.tasks.filter((x) => x.week_start === ws && alive(x)).sort((a, b) => a.sort - b.sort);
  const activeProjects = d.projects.filter((p) => p.status === "active").sort((a, b) => {
    if (a.milestone_date && b.milestone_date) return a.milestone_date.localeCompare(b.milestone_date);
    if (a.milestone_date) return -1;
    if (b.milestone_date) return 1;
    return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
  });
  const todayIns = d.insights.filter((i) => i.created_at.slice(0, 10) === t);
  const upcoming = [
    ...d.events.filter((e) => dtDate(e.start_at) >= t).map((e) => ({
      key: e.id, date: dtDate(e.start_at), time: e.all_day ? "全天" : dtTime(e.start_at),
      title: e.title, tag: e.project_id && proj(e.project_id) ? proj(e.project_id).name : "", ev: e,
    })),
    ...d.projects.filter((p) => p.milestone_date && p.milestone_date >= t).map((p) => ({
      key: p.id + "-m", date: p.milestone_date, time: "节点",
      title: p.milestone_label || "未命名节点", tag: p.name, node: p,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)).slice(0, 7);
  const insInit = useRef(null);
  if (insInit.current === null) insInit.current = new Set(todayIns.map((i) => i.id));
  const st = computeStats(d);

  return (
    <div>
      <Section title={`${new Date().getMonth() + 1}月`} tight
        action={<button className="btn-ghost muted" style={{ fontSize: 12 }} onClick={() => go("calendar")}>周 / 日视图 ›</button>}>
        <MonthCalendar d={d} actions={actions} isMobile={isMobile} />
      </Section>

      <div className="card px-4 py-3 mb-5">
        <div className="statline">
          {[["今日完成", st.doneToday], ["本周完成", st.weekDone], ["推进中工作", st.activeProjects],
            ["本周涉及工作", st.weekProjects], ["本周已过节点", st.nodes.length]].map(([label, v]) => (
            <div key={label}>
              <div className="mono statnum" style={{ color: v > 0 ? "var(--text)" : "var(--faint)" }}>{v}</div>
              <div className="faint" style={{ fontSize: 11 }}>{label}</div>
            </div>
          ))}
        </div>
      </div>

      <Section title="今天" today count={`${today.filter((x) => x.status === "done").length}/${today.length}`}>
        {today.length === 0 && <div style={{ padding: "30px 0 8px" }} />}
        <TaskList tasks={today} projects={d.projects} actions={actions} reorderable={!isMobile} removeOn="today" />
        <QuickAddTask placeholder="添加今天的任务" onCreate={(title) => actions.saveTask({ title, today_date: t })} />
      </Section>

      <Section title="本周推进" count={week.length} action={<button className="btn-ghost muted" style={{ fontSize: 12 }} onClick={() => go("week")}>全部 ›</button>}>
        {week.length === 0 && <div style={{ padding: "30px 0 8px" }} />}
        <TaskList tasks={week.slice(0, 8)} projects={d.projects} actions={actions} reorderable={!isMobile} removeOn="week" />
        <QuickAddTask placeholder="添加本周任务" onCreate={(title) => actions.saveTask({ title, week_start: ws })} />
      </Section>

      <Section title="正在进行的工作" count={activeProjects.length} action={<button className="btn-ghost muted" style={{ fontSize: 12 }} onClick={() => go("work")}>全部 ›</button>}>
        {activeProjects.length === 0 ? <QuietEmpty cta="添加工作" onCta={() => actions.newProject()} /> : activeProjects.map((p) => {
          const ts = d.tasks.filter((x) => x.project_id === p.id && alive(x));
          const next = ts.find((x) => x.next_action);
          return (
            <div key={p.id} className="px-3 py-2.5 flex items-start gap-3" style={{ borderBottom: "1px solid var(--border)", ...(tint(p.color) || {}) }}>
              <Dot p={p.priority} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Lv v={p.level} />
                  <button className="text-left font-medium" onClick={() => actions.editProject(p)}>{p.name}</button>
                </div>
                <div className="flex items-center gap-2 flex-wrap mt-1">
                  <span className="chip">{ts.length} 项未完成</span>
                </div>
                <NextNode project={p} />
                {next && (
                  <div className="muted mt-1 flex items-start gap-1" style={{ fontSize: 12 }}>
                    <ArrowRight size={12} style={{ marginTop: 3, flex: "none" }} />
                    <span>{next.next_action}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </Section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-5">
        <Section title="近期节点与日程" count={upcoming.length} action={<button className="btn-ghost muted" style={{ fontSize: 12 }} onClick={() => go("calendar")}>日历 ›</button>}>
          {upcoming.length === 0 ? <QuietEmpty cta="添加日程" onCta={() => actions.newEvent()} /> : upcoming.map((u) => (
            <button key={u.key} className="row w-full text-left px-3 py-2 flex items-center gap-3" style={{ borderBottom: "1px solid var(--border)" }}
              onClick={() => (u.node ? actions.editProject(u.node) : actions.editEvent(u.ev))}>
              <span className="mono" style={{ fontSize: 12, width: 74, flex: "none", color: u.node ? "var(--amber)" : "var(--muted)" }}>
                {shortDate(u.date)} {u.time}
              </span>
              {u.node && <Flag size={12} style={{ color: "var(--amber)", flex: "none" }} />}
              <span className="truncate flex-1">{u.title}</span>
              {u.tag && <span className="chip hidden md:inline-flex">{u.tag}</span>}
            </button>
          ))}
        </Section>
        <Section title="今日研判洞察" count={todayIns.length} action={<button className="btn-ghost muted" style={{ fontSize: 12 }} onClick={() => go("insights")}>全部 ›</button>}>
          <QuickInsight onAdd={actions.addInsight} collapsed />
          {todayIns.slice(0, 4).map((i) => (
            <InsightCard key={i.id} ins={i} project={proj(i.project_id)} onEdit={actions.editInsight} entering={!insInit.current.has(i.id)} />
          ))}
        </Section>
      </div>
    </div>
  );
}

const SORTS = [
  ["default", "默认"],
  ["amount_desc", "金额：高 → 低"],
  ["amount_asc", "金额：低 → 高"],
  ["color", "颜色"],
  ["level", "NPCDI：N → I"],
  ["level_rev", "NPCDI：I → N"],
];
const SORT_SHORT = {
  default: "默认", amount_desc: "金额 ↓", amount_asc: "金额 ↑",
  color: "颜色", level: "NPCDI ↓", level_rev: "NPCDI ↑",
};

function SortControl({ value, onChange, isMobile }) {
  const [open, setOpen] = useState(false);
  const label = <span style={{ fontSize: 13 }} className="muted">排序：<span style={{ color: "var(--text)" }}>{SORT_SHORT[value]}</span> ▾</span>;

  if (isMobile) {
    return (
      <>
        <button className="btn" onClick={() => setOpen(true)}>{label}</button>
        {open && (
          <>
            <div className="sheetmask" onClick={() => setOpen(false)} />
            <div className="sheet">
              <div className="faint px-3 py-2" style={{ fontSize: 12 }}>排序方式</div>
              {SORTS.map(([k, v]) => (
                <button key={k} className="sheet-item" onClick={() => { onChange(k); setOpen(false); }}>
                  <span style={{ width: 16, color: value === k ? "var(--accent)" : "transparent" }}>✓</span>
                  <span>{v}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <button className="btn" onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>{label}</button>
      {open && (
        <>
          <div style={{ position: "fixed", inset: 0, zIndex: 44 }} onClick={() => setOpen(false)} />
          <div className="pop sortmenu" onClick={(e) => e.stopPropagation()}>
            {SORTS.map(([k, v]) => (
              <button key={k} className="nav" style={{ fontSize: 13 }}
                onClick={() => { onChange(k); setOpen(false); }}>
                <span style={{ width: 13, flex: "none", color: value === k ? "var(--accent)" : "transparent" }}>✓</span>
                <span style={{ color: value === k ? "var(--text)" : undefined }}>{v}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function RankBlock({ st, rk, isMobile }) {
  const [open, setOpen] = useState(false);
  const g = gapTo(st, rk.idx);
  const post = postFor(rk.idx, st.ws + rk.rank.name);
  const flavour = seedPick(POST_FLAVOUR, st.ws + rk.rank.name + "f");
  const from = Math.max(0, rk.idx - 2);
  const rows = RANKS.slice(from, Math.min(RANKS.length, rk.idx + 3));

  const hover = isMobile ? {} : { onMouseEnter: () => setOpen(true), onMouseLeave: () => setOpen(false) };

  return (
    <div className="rankwrap" {...hover}>
      <div style={{ cursor: "pointer" }} onClick={() => isMobile && setOpen(!open)}>
        <div className="flex items-baseline gap-2.5">
          <span className="faint" style={{ fontSize: 12 }}>本周职级</span>
          <span className="font-medium" style={{ fontSize: 17 }}>【{rk.rank.name}】</span>
        </div>
        <div className="muted mt-1" style={{ fontSize: 13 }}>{rk.rank.note}</div>
      </div>

      {open && (
        <div className="pop rankpop" onClick={(e) => e.stopPropagation()}>
          <div className="sec">
            <div className="faint" style={{ fontSize: 11, marginBottom: 5 }}>岗位参照</div>
            <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>{post.org}</div>
            <div className="muted" style={{ fontSize: 12.5 }}>{post.line}</div>
          </div>

          <div className="sec">
            <div className="faint" style={{ fontSize: 11, marginBottom: 5 }}>本周表现</div>
            <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.7 }}>
              {st.weekDone} 项任务 · {st.days} 天有产出<br />
              {st.weekProjects} 项工作 · {st.nodes.length} 个关键节点
            </div>
          </div>

          <div className="sec">
            <div className="faint" style={{ fontSize: 11, marginBottom: 5 }}>晋级路径</div>
            <div className="ladder">
              {rows.map((r, i) => {
                const idx = from + i;
                const cls = idx === rk.idx ? "now" : idx < rk.idx ? "past" : "";
                return (
                  <div key={r.name} className={"lrow " + cls}>
                    <span style={{ width: 9, textAlign: "center" }}>{idx === rk.idx ? "●" : idx < rk.idx ? "·" : "○"}</span>
                    <span>{r.name}</span>
                    {idx === rk.idx && <span className="faint" style={{ fontWeight: 400 }}>当前</span>}
                  </div>
                );
              })}
            </div>
          </div>

          {!g.top && (
            <div className="sec">
              <div className="faint" style={{ fontSize: 11, marginBottom: 5 }}>距离 {g.next}</div>
              <div style={{ fontSize: 12.5, lineHeight: 1.7 }}>
                还差 {g.tasks} 项任务，或推进 {g.nodes} 个关键节点
              </div>
              <div className="faint mono" style={{ fontSize: 11, marginTop: 5 }}>
                综合值 {Math.round(g.score * 10) / 10} / {g.need}
              </div>
              <div className="faint" style={{ fontSize: 11, marginTop: 2 }}>{WEIGHTS}</div>
            </div>
          )}

          <div className="sec">
            <div className="muted" style={{ fontSize: 12 }}>{g.line}</div>
            <div className="faint" style={{ fontSize: 11, marginTop: 3 }}>{flavour}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function WorkPage({ d, actions, isMobile }) {
  const [tab, setTab] = useState("active");
  const [lv, setLv] = useState("");
  const [sort, setSort] = useState("default");
  const tabs = { active: "进行中", done: "已完成", archived: "已归档", all: "全部" };
  const filtered = d.projects
    .filter((p) => tab === "all" || p.status === tab)
    .filter((p) => !lv || (p.level || "I") === lv);

  const hasAmount = (p) => p.amount !== null && p.amount !== undefined && p.amount !== "";
  const byAmount = (dir) => (a, b) => {
    if (!hasAmount(a) && !hasAmount(b)) return 0;
    if (!hasAmount(a)) return 1;   /* 未设置金额一律排最后 */
    if (!hasAmount(b)) return -1;
    return dir * (Number(b.amount) - Number(a.amount));
  };
  const list = useMemo(() => {
    const arr = [...filtered];
    if (sort === "amount_desc") return arr.sort(byAmount(1));
    if (sort === "amount_asc") return arr.sort(byAmount(-1));
    if (sort === "level") return arr.sort((a, b) => levelRank(a.level) - levelRank(b.level));
    if (sort === "level_rev") return arr.sort((a, b) => levelRank(b.level) - levelRank(a.level));
    return arr;
  }, [filtered.map((p) => p.id).join(","), sort, d.projects]);

  /* 颜色分组：按调色板顺序聚集，未标记的放最后，不显示颜色名 */
  const groups = useMemo(() => {
    if (sort !== "color") return null;
    const order = [...TASK_COLORS.map((c) => c.k), null];
    return order
      .map((k) => ({ k, items: filtered.filter((p) => (p.color || null) === k) }))
      .filter((g) => g.items.length > 0);
  }, [filtered.map((p) => p.id + (p.color || "")).join(","), sort]);
  const [openId, setOpenId] = useState(null);
  const renderCard = (p) => {
        const ts = d.tasks.filter((x) => x.project_id === p.id && x.status !== "archived")
          .sort((a, b) => (a.status === "done") - (b.status === "done") || a.sort - b.sort);
        const open = openId === p.id;
        return (
          <div key={p.id} className="card mb-3" style={tint(p.color) || undefined}>
            <div className="flex items-start gap-3 px-3 py-3">
              <Dot p={p.priority} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Lv v={p.level} />
                  <button className="font-medium" onClick={() => actions.editProject(p)}>{p.name}</button>
                  <span className="chip">{STATUS[p.status] || (p.status === "active" ? "进行中" : p.status)}</span>
                </div>
                {p.description && <p className="muted mt-1" style={{ fontSize: 12 }}>{p.description}</p>}
                <NextNode project={p} />
              </div>
              <div className="flex flex-col items-end gap-1" style={{ flex: "none" }}>
                <span className="mono" style={{ fontSize: 13, color: money(p.amount) ? "var(--text)" : "var(--faint)" }}>
                  {money(p.amount) || "未设置"}
                </span>
                <button className="btn-ghost muted" style={{ fontSize: 12 }} onClick={() => setOpenId(open ? null : p.id)}>
                  {ts.length} 项任务 {open ? "▴" : "▾"}
                </button>
              </div>
            </div>
            {open && (
              <div className="sep">
                {ts.length > 0 && <TaskList tasks={ts} projects={d.projects} actions={actions} showProject={false} reorderable />}
                <QuickAddTask placeholder="添加任务" onCreate={(title) => actions.saveTask({ title, project_id: p.id })} />
              </div>
            )}
          </div>
        );
  };

  const sum = (arr) => arr.reduce((n, p) => n + (hasAmount(p) ? Number(p.amount) : 0), 0);
  const totalAll = sum(d.projects);
  const totalShown = sum(filtered);
  const weekTasks = d.tasks.filter((x) => x.week_start === weekStartStr() && x.status !== "archived").length;
  const narrowed = lv !== "" || tab !== "all";

  return (
    <div>
      <div className="card px-4 py-3 mb-4">
        <div className="statline">
          <div>
            <div className="mono statnum">{money(totalAll) || "¥0"}</div>
            <div className="faint" style={{ fontSize: 11 }}>全部项目总额</div>
          </div>
          {narrowed && (
            <div>
              <div className="mono statnum" style={{ color: "var(--accent)" }}>{money(totalShown) || "¥0"}</div>
              <div className="faint" style={{ fontSize: 11 }}>
                当前{lv ? ` ${lv} ` : ""}{tabs[tab]}合计
              </div>
            </div>
          )}
          <div>
            <div className="mono statnum">{filtered.length}</div>
            <div className="faint" style={{ fontSize: 11 }}>项目数</div>
          </div>
          <div>
            <div className="mono statnum">{weekTasks}</div>
            <div className="faint" style={{ fontSize: 11 }}>本周任务</div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 mb-4">
        {Object.entries(tabs).map(([k, v]) => (
          <button key={k} className={"btn " + (tab === k ? "btn-primary" : "")} style={{ fontSize: 13 }} onClick={() => setTab(k)}>{v}</button>
        ))}
        <span className="flex-1" />
        <SortControl value={sort} onChange={setSort} isMobile={isMobile} />
        <button className="btn" onClick={() => actions.newProject()}><Plus size={14} className="inline" /> 新建工作</button>
      </div>
      <div className="flex items-center gap-1.5 mb-4">
        <button className={"chip-t week " + (lv === "" ? "on" : "")} style={{ padding: "3px 11px", fontSize: 12 }} onClick={() => setLv("")}>全部</button>
        {LEVELS.map((l) => (
          <button key={l.k} onClick={() => setLv(lv === l.k ? "" : l.k)}
            className="lv" style={{
              minWidth: 26, height: 22, fontSize: 11.5, cursor: "pointer",
              background: lv === l.k ? `rgba(${l.rgb},.9)` : `rgba(${l.rgb},var(--lv-a))`,
              color: lv === l.k ? "#fff" : `rgb(${l.rgb})`,
            }}>{l.k}</button>
        ))}
      </div>
      {list.length === 0 ? (
        <div className="card"><QuietEmpty cta="添加工作" onCta={() => actions.newProject()} /></div>
      ) : groups ? (
        groups.map((g) => (
          <div key={g.k || "none"} className="mb-4">
            <div className="grouphead">
              <span style={{
                width: 9, height: 9, borderRadius: 5, flex: "none",
                background: colorOf(g.k) ? colorOf(g.k).solid : "var(--border)",
              }} />
              <span className="mono faint" style={{ fontSize: 11 }}>{g.items.length}</span>
            </div>
            {g.items.map((p) => renderCard(p))}
          </div>
        ))
      ) : list.map((p) => renderCard(p))}
    </div>
  );
}

function WeekPage({ d, actions, isMobile }) {
  const ws = weekStartStr();
  const mon = parseDate(ws);
  const tasks = d.tasks.filter((x) => x.week_start === ws && x.status !== "archived").sort((a, b) => a.sort - b.sort);
  const open = tasks.filter((x) => x.status !== "done");
  const done = tasks.filter((x) => x.status === "done");
  const pool = d.tasks.filter((x) => x.week_start !== ws && x.status !== "done" && x.status !== "archived");
  const st = computeStats(d);
  const rk = rankOf(st);
  const landed = d.projects.map((p) => ({
    ...p,
    n: d.tasks.filter((x) => x.project_id === p.id && (x.completed_at || "").slice(0, 10) >= st.ws && (x.completed_at || "").slice(0, 10) <= st.we).length,
  })).filter((p) => p.n >= 2).sort((a, b) => b.n - a.n).slice(0, 3);
  return (
    <div>
      <div className="card px-4 py-4 mb-5">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <RankBlock st={st} rk={rk} isMobile={isMobile} />
          <span className="mono faint" style={{ fontSize: 12 }}>{shortDate(ws)} – {shortDate(fmtDate(addDays(mon, 6)))}</span>
        </div>
        {rk.notes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {rk.notes.map((n) => <span key={n} className="chip">{n}</span>)}
          </div>
        )}
        <div className="statline mt-3">
          {[["本周完成任务", st.weekDone], ["有产出的天数", st.days], ["涉及工作", st.weekProjects], ["已过节点", st.nodes.length]].map(([label, v]) => (
            <div key={label}>
              <div className="mono statnum" style={{ color: v > 0 ? "var(--text)" : "var(--faint)" }}>{v}</div>
              <div className="faint" style={{ fontSize: 11 }}>{label}</div>
            </div>
          ))}
        </div>
        {(st.nodes.length > 0 || landed.length > 0) && (
          <div className="mt-3 pt-3" style={{ borderTop: "1px solid var(--border)" }}>
            {st.nodes.map((p) => (
              <div key={p.id} className="flex items-center gap-2 mb-1" style={{ fontSize: 12.5 }}>
                <Flag size={12} style={{ color: "var(--amber)", flex: "none" }} />
                <Lv v={p.level} />
                <span className="truncate">{p.name} · {p.milestone_label || "节点"}</span>
                <span className="mono faint" style={{ fontSize: 11 }}>{shortDate(p.milestone_date)}</span>
              </div>
            ))}
            {landed.map((p) => (
              <div key={p.id} className="flex items-center gap-2 mb-1 muted" style={{ fontSize: 12.5 }}>
                <Check size={12} style={{ color: "var(--green)", flex: "none" }} />
                <Lv v={p.level} />
                <span className="truncate">{p.name} 本周有 {p.n} 项任务完成</span>
              </div>
            ))}
          </div>
        )}
        <div className="faint mt-2.5" style={{ fontSize: 11 }}>任务池还有 {pool.length} 项未排期</div>
      </div>
      <Section title="待推进" count={open.length}>
        {open.length === 0 && <div style={{ padding: "30px 0 8px" }} />}
        <TaskList tasks={open} projects={d.projects} actions={actions} reorderable removeOn="week" exitOnDone />
        <QuickAddTask placeholder="添加本周任务" onCreate={(title) => actions.saveTask({ title, week_start: ws })} />
      </Section>
      {done.length > 0 && (
        <Section title="已完成" count={done.length}>
          <TaskList tasks={done} projects={d.projects} actions={actions} compact />
        </Section>
      )}
      {pool.length > 0 && (
        <Section title="任务池" count={pool.length}>
          <div className="faint px-3 pt-3 pb-1" style={{ fontSize: 12 }}>悬停或点开卡片，点亮「今天」或「本周」。</div>
          <TaskList tasks={pool.slice(0, 12)} projects={d.projects} actions={actions} removeOn="!week" />
        </Section>
      )}
    </div>
  );
}

function TodayPage({ d, actions, go }) {
  const t = todayStr();
  const tasks = d.tasks.filter((x) => x.today_date === t && x.status !== "archived")
    .sort((a, b) => (a.start_time || "zz").localeCompare(b.start_time || "zz") || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.sort - b.sort);
  const open = tasks.filter((x) => x.status !== "done");
  const done = tasks.filter((x) => x.status === "done");
  const carry = d.tasks.filter((x) => x.today_date && x.today_date < t && x.status !== "done" && x.status !== "archived");
  const events = d.events.filter((e) => dtDate(e.start_at) === t).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const ins = d.insights.filter((i) => i.created_at.slice(0, 10) === t);
  const insInit = useRef(null);
  if (insInit.current === null) insInit.current = new Set(ins.map((i) => i.id));

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="font-medium">{cnDate(new Date())}</div>
          <div className="muted" style={{ fontSize: 12 }}>完成 {done.length} / {tasks.length} · 日程 {events.length} · 洞察 {ins.length}</div>
        </div>
        <button className="btn" onClick={() => go("review")}><NotebookPen size={14} className="inline" /> 复盘</button>
      </div>

      {carry.length > 0 && (
        <Section title="昨日未完成" count={carry.length}>
          <TaskList tasks={carry} projects={d.projects} actions={actions} removeOn="!today" />
        </Section>
      )}

      <Section title="时间安排" count={events.length} action={<button className="btn-ghost muted" style={{ fontSize: 12 }} onClick={() => actions.newEvent({ start_at: dtLocal(t, "09:00"), end_at: dtLocal(t, "10:00") })}>+ 日程</button>}>
        {events.length === 0 && open.filter((x) => x.start_time).length === 0 ? (
          <QuietEmpty cta="添加日程" onCta={() => actions.newEvent({ start_at: dtLocal(t, "09:00"), end_at: dtLocal(t, "10:00") })} />
        ) : (
          <div>
            {events.map((e) => (
              <button key={e.id} className="row w-full text-left flex items-center gap-3 px-3 py-2" style={{ borderBottom: "1px solid var(--border)" }} onClick={() => actions.editEvent(e)}>
                <span className="mono" style={{ fontSize: 12, width: 46, flex: "none", color: "var(--accent)" }}>{e.all_day ? "全天" : dtTime(e.start_at)}</span>
                <span className="truncate flex-1">{e.title}</span>
                {e.location && <span className="chip hidden md:inline-flex">{e.location}</span>}
              </button>
            ))}
            {open.filter((x) => x.start_time).map((x) => (
              <div key={x.id} className="flex items-center gap-3 px-3" style={{ borderBottom: "1px solid var(--border)" }}>
                <span className="mono" style={{ fontSize: 12, width: 46, flex: "none", color: "var(--muted)" }}>{x.start_time}</span>
                <span className="flex-1 py-2 truncate">{x.title}</span>
                <span className="chip">任务</span>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="今日任务" today count={open.length}>
        {open.length === 0 && <div style={{ padding: "30px 0 8px" }} />}
        <TaskList tasks={open} projects={d.projects} actions={actions} reorderable removeOn="today" exitOnDone />
        <QuickAddTask placeholder="添加今天的任务" onCreate={(title) => actions.saveTask({ title, today_date: t })} />
      </Section>

      {done.length > 0 && (
        <Section title="已完成" count={done.length}>
          <TaskList tasks={done} projects={d.projects} actions={actions} compact />
        </Section>
      )}

      <Section title="今日研判洞察" count={ins.length}>
        <QuickInsight onAdd={actions.addInsight} collapsed />
        {ins.map((i) => (
          <InsightCard key={i.id} ins={i} project={d.projects.find((p) => p.id === i.project_id)} onEdit={actions.editInsight} entering={!insInit.current.has(i.id)} />
        ))}
      </Section>
    </div>
  );
}

function CalendarPage({ d, actions, isMobile }) {
  const [view, setView] = useState(isMobile ? "week" : "month");
  const [cursor, setCursor] = useState(new Date());
  const [dragId, setDragId] = useState(null);
  const [overDay, setOverDay] = useState(null);
  const eventsOn = (ds) => d.events.filter((e) => dtDate(e.start_at) === ds).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const tasksOn = (ds) => d.tasks.filter((x) => x.today_date === ds && x.status !== "archived");
  const nodesOn = (ds) => d.projects.filter((p) => p.milestone_date === ds && nodeInCal(p));
  const move = (ev, ds) => {
    const dur = new Date(ev.end_at).getTime() - new Date(ev.start_at).getTime();
    const start = dtLocal(ds, dtTime(ev.start_at) || "09:00");
    const end = new Date(new Date(start).getTime() + (isNaN(dur) ? 3600000 : dur));
    actions.saveEvent({ ...ev, start_at: start, end_at: `${fmtDate(end)}T${pad(end.getHours())}:${pad(end.getMinutes())}` });
  };
  const header = (
    <div className="flex items-center justify-between mb-4 gap-2">
      <div className="flex items-center gap-1">
        {view !== "month" && (
          <>
            <button className="btn-ghost" onClick={() => setCursor(addDays(cursor, view === "week" ? -7 : -1))}><ChevronLeft size={16} /></button>
            <button className="btn" style={{ fontSize: 12 }} onClick={() => setCursor(new Date())}>今天</button>
            <button className="btn-ghost" onClick={() => setCursor(addDays(cursor, view === "week" ? 7 : 1))}><ChevronRight size={16} /></button>
            <span className="font-medium ml-2">{view === "day" ? cnDate(cursor) : `${cursor.getFullYear()}年${cursor.getMonth() + 1}月`}</span>
          </>
        )}
      </div>
      <div className="flex items-center gap-1">
        {[["month", "月"], ["week", "周"], ["day", "日"]].map(([k, v]) => (
          <button key={k} className={"btn " + (view === k ? "btn-primary" : "")} style={{ fontSize: 12 }} onClick={() => setView(k)}>{v}</button>
        ))}
        <button className="btn ml-1" onClick={() => actions.newEvent({ start_at: dtLocal(fmtDate(cursor), "09:00"), end_at: dtLocal(fmtDate(cursor), "10:00") })}>
          <Plus size={14} className="inline" /> 日程
        </button>
      </div>
    </div>
  );
  if (view === "month") {
    return (
      <div>
        {header}
        <MonthCalendar d={d} actions={actions} isMobile={isMobile} />
      </div>
    );
  }
  const days = view === "week" ? Array.from({ length: 7 }, (_, i) => addDays(mondayOf(cursor), i)) : [cursor];
  return (
    <div>
      {header}
      {days.map((c) => {
        const ds = fmtDate(c);
        const evs = eventsOn(ds);
        const tks = tasksOn(ds);
        const nds = nodesOn(ds);
        return (
          <Section key={ds} title={`${c.getMonth() + 1}月${c.getDate()}日 ${WD_FULL[c.getDay()]}`} count={evs.length + tks.length + nds.length}
            action={<button className="btn-ghost muted" style={{ fontSize: 12 }} onClick={() => actions.newEvent({ start_at: dtLocal(ds, "09:00"), end_at: dtLocal(ds, "10:00") })}>+ 日程</button>}>
            {evs.length === 0 && tks.length === 0 && nds.length === 0 ? (
              <QuietEmpty cta="添加日程" onCta={() => actions.newEvent({ start_at: dtLocal(ds, "09:00"), end_at: dtLocal(ds, "10:00") })} />
            ) : (
              <div>
                {nds.map((p) => (
                  <button key={p.id} className="row w-full text-left flex items-center gap-3 px-3 py-2" style={{ borderBottom: "1px solid var(--border)" }} onClick={() => actions.editProject(p)}>
                    <span className="mono flex items-center gap-1" style={{ fontSize: 12, width: 84, flex: "none", color: "var(--amber)" }}><Flag size={11} /> 节点</span>
                    <span className="truncate flex-1">{p.milestone_label || "未命名节点"}</span>
                    <span className="chip">{p.name}</span>
                  </button>
                ))}
                {evs.map((e) => (
                  <button key={e.id} className="row w-full text-left flex items-center gap-3 px-3 py-2" style={{ borderBottom: "1px solid var(--border)" }} onClick={() => actions.editEvent(e)}>
                    <span className="mono" style={{ fontSize: 12, width: 84, flex: "none", color: "var(--accent)" }}>{e.all_day ? "全天" : `${dtTime(e.start_at)}–${dtTime(e.end_at)}`}</span>
                    <span className="truncate flex-1">{e.title}</span>
                    {e.location && <span className="chip">{e.location}</span>}
                  </button>
                ))}
                {tks.length > 0 && <TaskList tasks={tks} projects={d.projects} actions={actions} compact />}
              </div>
            )}
          </Section>
        );
      })}
    </div>
  );
}

function InsightsPage({ d, actions }) {
  const [q, setQ] = useState("");
  const [range, setRange] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pid, setPid] = useState("");

  const bounds = useMemo(() => {
    const t = todayStr();
    if (range === "today") return [t, t];
    if (range === "7") return [fmtDate(addDays(new Date(), -6)), t];
    if (range === "30") return [fmtDate(addDays(new Date(), -29)), t];
    if (range === "custom") return [from || "0000-00-00", to || "9999-99-99"];
    return ["0000-00-00", "9999-99-99"];
  }, [range, from, to]);

  const list = d.insights.filter((i) => {
    const day = i.created_at.slice(0, 10);
    if (day < bounds[0] || day > bounds[1]) return false;
    if (pid && i.project_id !== pid) return false;
    if (q && !`${i.content} ${i.source || ""} ${(i.tags || []).join(" ")}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const groups = useMemo(() => {
    const g = {};
    list.forEach((i) => { const k = i.created_at.slice(0, 10); (g[k] = g[k] || []).push(i); });
    return Object.entries(g).sort((a, b) => b[0].localeCompare(a[0]));
  }, [list]);

  return (
    <div>
      <div className="card mb-4">
        <QuickInsight onAdd={actions.addInsight} />
      </div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input className="inp" style={{ flex: 1, minWidth: 200 }} placeholder="搜索内容、来源、标签" value={q} onChange={(e) => setQ(e.target.value)} />
        {[["all", "全部"], ["today", "今天"], ["7", "近7天"], ["30", "近30天"], ["custom", "指定区间"]].map(([k, v]) => (
          <button key={k} className={"chip-t week " + (range === k ? "on" : "")} style={{ padding: "4px 11px", fontSize: 12 }} onClick={() => setRange(k)}>{v}</button>
        ))}
        {range === "custom" && (
          <>
            <input type="date" className="inp" style={{ width: "auto", padding: "3px 8px", fontSize: 12 }} value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="faint">→</span>
            <input type="date" className="inp" style={{ width: "auto", padding: "3px 8px", fontSize: 12 }} value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
        <select className="inp" style={{ width: "auto", padding: "3px 8px", fontSize: 12 }} value={pid} onChange={(e) => setPid(e.target.value)}>
          <option value="">不限工作</option>
          {d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="mono faint" style={{ fontSize: 11 }}>{list.length} 条</span>
      </div>
      {groups.length === 0 ? (
        <div className="card"><QuietEmpty text="这个范围里没有记录" /></div>
      ) : groups.map(([date, items]) => (
        <Section key={date} title={date === todayStr() ? `今天 ${date}` : date} count={items.length}>
          {items.map((i) => (
            <InsightCard key={i.id} ins={i} project={d.projects.find((p) => p.id === i.project_id)} onEdit={actions.editInsight} />
          ))}
        </Section>
      ))}
    </div>
  );
}

function InboxPage({ d, actions }) {
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    actions.addInbox(text.trim());
    setText("");
  };
  return (
    <div>
      <div className="card p-3 mb-5">
        <textarea className="mini-inp" rows={2} value={text} placeholder="想到什么先扔进来，不用现在分类。例如：查一下香港 AI 超算中心实际利用率。"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) add(); }} />
        <div className="flex justify-end mt-2">
          <button className="btn btn-primary" disabled={!text.trim()} onClick={add}>保存到收件箱</button>
        </div>
      </div>
      <Section title="待处理" count={d.inbox.length}>
        {d.inbox.length === 0 ? <QuietEmpty text="收件箱是空的" /> : d.inbox.map((it) => (
          <div key={it.id} className="px-3 py-2.5" style={{ borderBottom: "1px solid var(--border)" }}>
            <p style={{ lineHeight: 1.6 }}>{it.content}</p>
            <div className="flex items-center gap-2 flex-wrap mt-2">
              <span className="mono faint" style={{ fontSize: 11 }}>{it.created_at.slice(5, 16).replace("T", " ")}</span>
              <span className="flex-1" />
              <button className="btn" style={{ fontSize: 12 }} onClick={() => actions.convert(it, "task")}>转任务</button>
              <button className="btn" style={{ fontSize: 12 }} onClick={() => actions.convert(it, "insight")}>转洞察</button>
              <button className="btn" style={{ fontSize: 12 }} onClick={() => actions.convert(it, "event")}>转日程</button>
              <button className="btn-ghost" style={{ color: "var(--red)" }} onClick={() => actions.removeInbox(it)}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </Section>
    </div>
  );
}

function ReviewPage({ d, actions }) {
  const [date, setDate] = useState(todayStr());
  const r = d.reviews[date] || { done: "", undone: "", progress: "", insight: "", tomorrow: "" };
  const doneTasks = d.tasks.filter((t) => (t.completed_at || "").slice(0, 10) === date);
  const ins = d.insights.filter((i) => i.created_at.slice(0, 10) === date);
  const fields = [
    ["done", "今天完成了什么？"],
    ["undone", "今天没有完成什么？"],
    ["progress", "今天最大的进展是什么？"],
    ["insight", "今天形成了什么新判断？"],
    ["tomorrow", "明天最重要的事情是什么？"],
  ];
  return (
    <div style={{ maxWidth: 760 }}>
      <div className="flex items-center justify-between mb-4">
        <div className="font-medium">每日复盘</div>
        <input type="date" className="inp" style={{ width: "auto" }} value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      {(doneTasks.length > 0 || ins.length > 0) && (
        <div className="card p-3 mb-4">
          <div className="muted mb-2" style={{ fontSize: 12 }}>当天记录（供参考）</div>
          {doneTasks.map((t) => (
            <div key={t.id} className="flex items-center gap-2" style={{ fontSize: 13, lineHeight: 1.9 }}>
              <Check size={12} color="var(--green)" /><span className="truncate">{t.title}</span>
            </div>
          ))}
          {ins.map((i) => <div key={i.id} className="muted truncate" style={{ fontSize: 13, lineHeight: 1.9 }}>· {i.content}</div>)}
        </div>
      )}
      {fields.map(([k, label]) => (
        <Field key={k} label={label}>
          <textarea className="inp" rows={3} value={r[k] || ""} onChange={(e) => actions.saveReview(date, { ...r, [k]: e.target.value })} />
        </Field>
      ))}
      <p className="faint" style={{ fontSize: 12 }}>输入即保存。</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* search                                                               */
/* ------------------------------------------------------------------ */
function SearchOverlay({ d, onClose, onPick }) {
  const [q, setQ] = useState("");
  const ref = useRef(null);
  useEffect(() => { ref.current && ref.current.focus(); }, []);
  useEffect(() => {
    const h = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const k = q.trim().toLowerCase();
  const hit = (s) => s && s.toLowerCase().includes(k);
  const res = k ? [
    ["工作", d.projects.filter((p) => hit(p.name) || hit(p.description) || hit(p.milestone_label)).map((p) => ({ id: p.id, text: p.name, sub: p.milestone_label, go: "work" }))],
    ["任务", d.tasks.filter((t) => hit(t.title) || hit(t.description) || hit(t.next_action)).map((t) => ({ id: t.id, text: t.title, sub: t.next_action, go: "week", obj: t, kind: "task" }))],
    ["洞察", d.insights.filter((i) => hit(i.content) || hit(i.source) || (i.tags || []).some(hit)).map((i) => ({ id: i.id, text: i.content, sub: i.source, go: "insights", obj: i, kind: "insight" }))],
    ["日程", d.events.filter((e) => hit(e.title) || hit(e.location)).map((e) => ({ id: e.id, text: e.title, sub: `${dtDate(e.start_at)} ${dtTime(e.start_at)}`, go: "calendar", obj: e, kind: "event" }))],
    ["收件箱", d.inbox.filter((i) => hit(i.content)).map((i) => ({ id: i.id, text: i.content, go: "inbox" }))],
  ] : [];
  const total = res.reduce((n, [, l]) => n + l.length, 0);
  return (
    <div onMouseDown={(e) => e.target === e.currentTarget && onClose()} style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,.32)", display: "flex", justifyContent: "center", padding: "10vh 12px 12px" }}>
      <div className="pop scroll" style={{ width: "100%", maxWidth: 620, maxHeight: "70vh", overflowY: "auto" }}>
        <div className="flex items-center gap-2 px-3 py-2.5" style={{ borderBottom: "1px solid var(--border)", position: "sticky", top: 0, background: "var(--surface)" }}>
          <Search size={16} className="muted" />
          <input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索工作、任务、洞察、日程、收件箱" style={{ flex: 1, border: "none", outline: "none", background: "transparent" }} />
          {k && <span className="mono faint" style={{ fontSize: 11 }}>{total} 条</span>}
        </div>
        {!k && <div className="px-3 py-6 muted" style={{ fontSize: 13 }}>输入关键词，例如「算力」，查过去所有相关记录。</div>}
        {k && total === 0 && <div className="px-3 py-6 muted" style={{ fontSize: 13 }}>没有匹配「{q}」的记录。</div>}
        {res.map(([label, items]) => items.length === 0 ? null : (
          <div key={label}>
            <div className="px-3 pt-3 pb-1 flex items-center gap-2">
              <span className="muted" style={{ fontSize: 12 }}>{label}</span>
              <span className="mono faint" style={{ fontSize: 11 }}>{items.length}</span>
            </div>
            {items.slice(0, 8).map((it) => (
              <button key={it.id} className="row w-full text-left px-3 py-2" onClick={() => { onPick(it); onClose(); }}>
                <div className="truncate">{it.text}</div>
                {it.sub && <div className="muted truncate" style={{ fontSize: 12 }}>{it.sub}</div>}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* app                                                                  */
/* ------------------------------------------------------------------ */
const NAVS = [
  { k: "dashboard", label: "首页", icon: Home },
  { k: "work", label: "工作", icon: Layers },
  { k: "week", label: "本周", icon: Layers },
  { k: "today", label: "今天", icon: Sun },
  { k: "calendar", label: "日历", icon: CalendarDays },
  { k: "insights", label: "研判洞察", short: "洞察", icon: Lightbulb },
  { k: "inbox", label: "收件箱", icon: InboxIcon },
  { k: "review", label: "复盘", icon: NotebookPen },
];
const MOBILE_NAV = ["work", "week", "today", "calendar", "insights"];

/* 从旧的画布版本导出的 JSON 粘进来，合并进当前账号的数据里，不会重复也不会覆盖已有内容 */
function unionMerge(existing, incoming, key = "updated_at") {
  const map = new Map((existing || []).map((x) => [x.id, x]));
  for (const item of incoming || []) {
    const cur = map.get(item.id);
    const iv = item[key] || item.created_at || "";
    const cv = cur ? (cur[key] || cur.created_at || "") : "";
    if (!cur || iv > cv) map.set(item.id, item);
  }
  return Array.from(map.values());
}
function unionReviews(existing, incoming) {
  const out = { ...(existing || {}) };
  for (const [date, r] of Object.entries(incoming || {})) {
    const cur = out[date];
    if (!cur || (r.updated_at || "") > (cur.updated_at || "")) out[date] = r;
  }
  return out;
}
function mergeImport(current, incoming) {
  const inc = migrate(incoming);
  return {
    ...current,
    projects: unionMerge(current.projects, inc.projects),
    tasks: unionMerge(current.tasks, inc.tasks),
    insights: unionMerge(current.insights, inc.insights),
    events: unionMerge(current.events, inc.events),
    inbox: unionMerge(current.inbox, inc.inbox, "created_at"),
    reviews: unionReviews(current.reviews, inc.reviews),
  };
}

function ImportModal({ current, onImport, onClose }) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState("merge");
  const [err, setErr] = useState(null);
  const fileRef = useRef(null);

  const onFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result || ""));
    reader.readAsText(f);
  };

  const run = () => {
    setErr(null);
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      setErr("这段内容不是有效的 JSON，检查一下是不是完整复制了。");
      return;
    }
    if (mode === "replace") {
      const ok = window.confirm("覆盖导入会清空当前账号里已有的全部数据，用导入的内容完全替换。确定要这样做吗？");
      if (!ok) return;
      onImport(migrate(parsed));
    } else {
      onImport(mergeImport(current, parsed));
    }
    onClose();
  };

  return (
    <Modal title="导入数据" onClose={onClose} wide>
      <p className="muted mb-3" style={{ fontSize: 13 }}>
        把旧版本"导出数据"里复制的那段内容粘贴到下面，或者直接选择下载好的那个文件。
      </p>
      <div className="flex items-center gap-2 mb-3">
        <button className="btn" onClick={() => fileRef.current && fileRef.current.click()}>选择文件</button>
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={onFile} />
        <span className="faint" style={{ fontSize: 12 }}>或者直接粘贴到下面的框里</span>
      </div>
      <textarea className="inp mono" rows={10} value={text} onChange={(e) => setText(e.target.value)}
        placeholder="在这里粘贴导出的 JSON 内容……" style={{ fontSize: 11.5, lineHeight: 1.5 }} />
      {err && <p className="mt-2" style={{ color: "var(--red)", fontSize: 12.5 }}>{err}</p>}
      <div className="flex items-center gap-4 mt-3 mb-1" style={{ fontSize: 13 }}>
        <label className="flex items-center gap-2">
          <input type="radio" checked={mode === "merge"} onChange={() => setMode("merge")} /> 合并到现有数据（推荐）
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} /> 覆盖当前全部数据
        </label>
      </div>
      <div className="flex justify-end gap-2 mt-3">
        <button className="btn" onClick={onClose}>取消</button>
        <button className="btn btn-primary" disabled={!text.trim()} onClick={run}>开始导入</button>
      </div>
    </Modal>
  );
}

export default function Dashboard({ onSignOut }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState("dashboard");
  const [isMobile, setIsMobile] = useState(false);
  const [search, setSearch] = useState(false);
  const [quick, setQuick] = useState(false);
  const [quickTask, setQuickTask] = useState(false);
  const [modal, setModal] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const dRef = useRef(null);
  dRef.current = d;
  const toastTimer = useRef(null);
  const loaded = useRef(false);
  const timer = useRef(null);

  useEffect(() => {
    const f = () => setIsMobile(window.innerWidth < 768);
    f();
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const r = await storage.get(KEY);
        setD(r && r.value ? migrate(JSON.parse(r.value)) : seed());
      } catch (e) {
        setD(seed());
      } finally {
        loaded.current = true;
      }
    })();
  }, []);

  useEffect(() => {
    if (!loaded.current || !d) return;
    setSaving(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        await storage.set(KEY, JSON.stringify(d));
        setErr(null);
      } catch (e) {
        setErr("保存失败，改动只在本次会话中。请稍后再试。");
      } finally {
        setSaving(false);
      }
    }, 500);
  }, [d]);

  useEffect(() => {
    const h = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  /* 从别的设备切回来 / 窗口重新聚焦时，把本机状态和服务端最新状态合并一次，
     这样不用等到下一次编辑触发保存才能看到另一台设备写入的东西。 */
  useEffect(() => {
    const onVisible = async () => {
      if (document.visibilityState !== "visible" || !loaded.current) return;
      try {
        const mergedJson = await storage.sync(JSON.stringify(d));
        const merged = JSON.parse(mergedJson);
        setD(merged);
      } catch (e) {
        // 静默失败：等下一次本地编辑触发保存，或下一次切回再试一次
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [d]);

  const up = useCallback((fn) => setD((prev) => fn({ ...prev })), []);

  const flash = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  const actions = useMemo(() => {
    const stamp = () => nowStamp();
    const saveTask = (f) => up((s) => {
      const now = stamp();
      if (f.id) {
        s.tasks = s.tasks.map((t) => t.id === f.id ? { ...t, ...f, updated_at: now, completed_at: f.status === "done" ? (t.completed_at || now) : null } : t);
      } else {
        s.tasks = [...s.tasks, {
          id: uid(), description: "", project_id: "", status: "todo", priority: "medium",
          due_date: null, start_time: "", end_time: "", next_action: "",
          today_date: null, week_start: null, doing_since: null, completed_at: null,
          sort: s.tasks.length, created_at: now, updated_at: now, ...f,
        }];
      }
      return s;
    });
    const setDoing = (task) => up((s) => {
      const now = stamp();
      const turnOn = task.status !== "doing";
      s.tasks = s.tasks.map((t) => {
        if (t.status === "doing") return { ...t, status: "todo", doing_since: null, updated_at: now };
        return t;
      }).map((t) => t.id === task.id && turnOn ? { ...t, status: "doing", doing_since: now, today_date: t.today_date || todayStr(), updated_at: now } : t);
      return s;
    });
    const toggleDone = (task) => {
      const willDone = task.status !== "done";
      up((s) => {
        const now = stamp();
        s.tasks = s.tasks.map((t) => t.id === task.id
          ? (t.status === "done"
            ? { ...t, status: "todo", completed_at: null, updated_at: now }
            : { ...t, status: "done", doing_since: null, completed_at: now, updated_at: now })
          : t);
        return s;
      });
      if (willDone && dRef.current) {
        const st = computeStats(dRef.current);
        flash(`完成 · 今天第 ${st.doneToday + 1} 项 · 本周 ${st.weekDone + 1} 项`);
      }
    };
    const reorder = (ids, fromId, toId) => up((s) => {
      const order = [...ids];
      order.splice(order.indexOf(fromId), 1);
      order.splice(order.indexOf(toId), 0, fromId);
      const base = Math.min(...s.tasks.filter((t) => ids.includes(t.id)).map((t) => t.sort ?? 0));
      s.tasks = s.tasks.map((t) => order.includes(t.id) ? { ...t, sort: base + order.indexOf(t.id) } : t);
      return s;
    });
    return {
      saveTask, setDoing, toggleDone, reorder,
      move: (task, dir) => up((s) => {
        const sorted = [...s.tasks].sort((a, b) => a.sort - b.sort);
        const i = sorted.findIndex((t) => t.id === task.id);
        const j = i + dir;
        if (j < 0 || j >= sorted.length) return s;
        const a = sorted[i].sort, b = sorted[j].sort;
        s.tasks = s.tasks.map((t) => t.id === sorted[i].id ? { ...t, sort: b } : t.id === sorted[j].id ? { ...t, sort: a } : t);
        return s;
      }),
      toggleToday: (task) => saveTask({ ...task, today_date: task.today_date === todayStr() ? null : todayStr() }),
      toggleWeek: (task) => saveTask({ ...task, week_start: task.week_start === weekStartStr() ? null : weekStartStr() }),
      remove: (task) => up((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== task.id) })),
      edit: (task) => setModal({ type: "task", data: task }),
      newTask: (init = {}) => setModal({ type: "task", data: init }),
      newProject: () => setModal({ type: "project", data: {} }),
      editProject: (p) => setModal({ type: "project", data: p }),
      saveProject: (f) => up((s) => {
        const now = stamp();
        s.projects = f.id
          ? s.projects.map((p) => p.id === f.id ? { ...p, ...f, updated_at: now } : p)
          : [...s.projects, { id: uid(), created_at: now, updated_at: now, ...f }];
        return s;
      }),
      removeProject: (p) => up((s) => ({
        ...s,
        projects: s.projects.filter((x) => x.id !== p.id),
        tasks: s.tasks.map((t) => t.project_id === p.id ? { ...t, project_id: "" } : t),
      })),
      addInsight: (f) => up((s) => {
        const now = stamp();
        return { ...s, insights: [{ id: uid(), source: "", tags: [], project_id: "", created_at: now, updated_at: now, ...f }, ...s.insights] };
      }),
      saveInsight: (f) => up((s) => {
        const now = stamp();
        s.insights = f.id
          ? s.insights.map((i) => i.id === f.id ? { ...i, ...f, updated_at: now } : i)
          : [{ id: uid(), created_at: now, updated_at: now, ...f }, ...s.insights];
        return s;
      }),
      removeInsight: (i) => up((s) => ({ ...s, insights: s.insights.filter((x) => x.id !== i.id) })),
      editInsight: (i) => setModal({ type: "insight", data: i }),
      newInsight: (init = {}) => setModal({ type: "insight", data: init }),
      newEvent: (init = {}) => setModal({ type: "event", data: init }),
      editEvent: (e) => setModal({ type: "event", data: e }),
      saveEvent: (f) => up((s) => {
        const now = stamp();
        s.events = f.id
          ? s.events.map((e) => e.id === f.id ? { ...e, ...f, updated_at: now } : e)
          : [...s.events, { id: uid(), created_at: now, updated_at: now, ...f }];
        return s;
      }),
      removeEvent: (e) => up((s) => ({ ...s, events: s.events.filter((x) => x.id !== e.id) })),
      addInbox: (content) => up((s) => ({ ...s, inbox: [{ id: uid(), content, created_at: nowStamp() }, ...s.inbox] })),
      removeInbox: (it) => up((s) => ({ ...s, inbox: s.inbox.filter((x) => x.id !== it.id) })),
      convert: (it, kind) => {
        if (kind === "task") setModal({ type: "task", data: { title: it.content }, fromInbox: it.id });
        if (kind === "insight") setModal({ type: "insight", data: { content: it.content }, fromInbox: it.id });
        if (kind === "event") setModal({ type: "event", data: { title: it.content }, fromInbox: it.id });
      },
      saveReview: (date, r) => up((s) => ({ ...s, reviews: { ...s.reviews, [date]: { ...r, updated_at: nowStamp() } } })),
    };
  }, [up, flash]);

  if (!d) {
    return (
      <div className="wd" style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <style>{CSS}</style>
        <span className="muted">正在载入…</span>
      </div>
    );
  }

  const doing = d.tasks.find((t) => t.status === "doing");
  const closeModal = (converted) => {
    if (converted && modal && modal.fromInbox) {
      up((s) => ({ ...s, inbox: s.inbox.filter((x) => x.id !== modal.fromInbox) }));
    }
    setModal(null);
  };

  const pages = {
    dashboard: <HomePage d={d} actions={actions} go={setView} isMobile={isMobile} />,
    work: <WorkPage d={d} actions={actions} isMobile={isMobile} />,
    week: <WeekPage d={d} actions={actions} isMobile={isMobile} />,
    today: <TodayPage d={d} actions={actions} go={setView} />,
    calendar: <CalendarPage d={d} actions={actions} isMobile={isMobile} />,
    insights: <InsightsPage d={d} actions={actions} />,
    inbox: <InboxPage d={d} actions={actions} />,
    review: <ReviewPage d={d} actions={actions} />,
  };

  return (
    <div className="wd" data-theme={d.theme} style={{ minHeight: "100vh" }}>
      <style>{CSS}</style>
      <div className="flex" style={{ minHeight: "100vh" }}>
        {!isMobile && (
          <aside style={{ width: 190, flex: "none", borderRight: "1px solid var(--border)", padding: 12, position: "sticky", top: 0, height: "100vh" }}>
            <div className="px-2 pb-3">
              <div className="serif font-medium" style={{ fontSize: 16 }}>Work Dashboard</div>
              <div className="mono faint" style={{ fontSize: 11 }}>{cnDate(new Date())}</div>
            </div>
            {NAVS.map((n) => (
              <button key={n.k} className={"nav " + (view === n.k ? "nav-on" : "")} onClick={() => setView(n.k)}>
                <n.icon size={15} />
                <span style={{ fontSize: 13 }}>{n.label}</span>
                {n.k === "inbox" && d.inbox.length > 0 && <span className="mono faint ml-auto" style={{ fontSize: 11 }}>{d.inbox.length}</span>}
              </button>
            ))}
            <div className="mt-4 px-2">
              <button className="nav" onClick={() => up((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }))}>
                {d.theme === "dark" ? <SunMedium size={15} /> : <Moon size={15} />}
                <span style={{ fontSize: 13 }}>{d.theme === "dark" ? "浅色" : "深色"}</span>
              </button>
              <button className="nav" onClick={() => setImportOpen(true)}>
                <Upload size={15} />
                <span style={{ fontSize: 13 }}>导入数据</span>
              </button>
              {onSignOut && (
                <button className="nav" onClick={onSignOut}>
                  <LogOut size={15} />
                  <span style={{ fontSize: 13 }}>退出登录</span>
                </button>
              )}
            </div>
            <div className="faint px-2 mt-3" style={{ fontSize: 11 }}>{saving ? "保存中…" : "已保存"}</div>
          </aside>
        )}

        <main className="flex-1 min-w-0" style={{ paddingBottom: isMobile ? 76 : 0 }}>
          <header className="flex items-center gap-2 px-4 py-3" style={{ borderBottom: "1px solid var(--border)", position: "sticky", top: 0, background: "var(--bg)", zIndex: 30 }}>
            {isMobile && <button className="btn-ghost" onClick={() => setView("dashboard")} aria-label="首页"><Home size={17} /></button>}
            <div className="min-w-0 flex-1">
              <div className="serif font-medium truncate" style={{ fontSize: 17 }}>{(NAVS.find((n) => n.k === view) || {}).label}</div>
              {isMobile && <div className="mono faint" style={{ fontSize: 11 }}>{cnDate(new Date())}</div>}
            </div>
            <button className="btn-ghost muted" onClick={() => setSearch(true)} aria-label="搜索"><Search size={17} /></button>
            {!isMobile && (
              <>
                <button className="btn-ghost muted" onClick={() => setView("inbox")} aria-label="收件箱"><InboxIcon size={17} /></button>
                <button className="btn btn-primary" onClick={() => setQuick(true)}><Plus size={14} className="inline" /> 新增</button>
              </>
            )}
            {isMobile && (
              <button className="btn-ghost muted" onClick={() => up((s) => ({ ...s, theme: s.theme === "dark" ? "light" : "dark" }))}>
                {d.theme === "dark" ? <SunMedium size={17} /> : <Moon size={17} />}
              </button>
            )}
          </header>
          <div className="px-4 py-4" style={{ maxWidth: 1080 }}>
            {err && (
              <div className="card px-3 py-2 mb-4" style={{ borderColor: "var(--red)", color: "var(--red)", fontSize: 13 }}>{err}</div>
            )}
            <NowBar task={doing} project={doing && d.projects.find((p) => p.id === doing.project_id)}
              onStop={actions.setDoing} onEdit={actions.edit} onDone={actions.toggleDone} />
            {pages[view]}
          </div>
        </main>
      </div>

      {isMobile && (
        <nav className="flex items-center" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 40, background: "var(--surface)", borderTop: "1px solid var(--border)", paddingBottom: "env(safe-area-inset-bottom)" }}>
          {MOBILE_NAV.slice(0, 2).map((k) => {
            const n = NAVS.find((x) => x.k === k);
            return (
              <button key={k} onClick={() => setView(k)} className="flex-1 flex flex-col items-center gap-0.5 py-2" style={{ color: view === k ? "var(--accent)" : "var(--muted)", fontSize: 11 }}>
                <n.icon size={18} />{n.short || n.label}
              </button>
            );
          })}
          <button onClick={() => setQuick(true)} className="flex-none mx-1" style={{ width: 44, height: 44, borderRadius: 22, background: "var(--accent)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }} aria-label="快速新增">
            <Plus size={20} />
          </button>
          {MOBILE_NAV.slice(2).map((k) => {
            const n = NAVS.find((x) => x.k === k);
            return (
              <button key={k} onClick={() => setView(k)} className="flex-1 flex flex-col items-center gap-0.5 py-2" style={{ color: view === k ? "var(--accent)" : "var(--muted)", fontSize: 11 }}>
                <n.icon size={18} />{n.short || n.label}
              </button>
            );
          })}
        </nav>
      )}

      {quick && (
        <Modal title="新增" onClose={() => setQuick(false)}>
          <div className="grid grid-cols-2 gap-2">
            {[
              ["新任务", () => setQuickTask(true)],
              ["新日程", () => actions.newEvent()],
              ["新洞察", () => actions.newInsight()],
              ["快速记录", () => setView("inbox")],
            ].map(([label, fn]) => (
              <button key={label} className="btn py-3" onClick={() => { setQuick(false); fn(); }}>{label}</button>
            ))}
          </div>
          <p className="faint mt-3" style={{ fontSize: 12 }}>拿不准归到哪儿，就先「快速记录」。</p>
        </Modal>
      )}

      {toast && <div className="toast">{toast}</div>}

      {importOpen && (
        <ImportModal
          current={d}
          onClose={() => setImportOpen(false)}
          onImport={(merged) => {
            setD(merged);
            flash(`导入完成 · ${merged.projects.length} 个工作 · ${merged.tasks.length} 项任务 · ${merged.insights.length} 条洞察`);
          }}
        />
      )}

      {quickTask && (
        <QuickTaskModal onClose={() => setQuickTask(false)} onSave={(title) => actions.saveTask({ title, today_date: todayStr() })} />
      )}

      {search && (
        <SearchOverlay d={d} onClose={() => setSearch(false)} onPick={(it) => {
          setView(it.go);
          if (it.kind === "task") actions.edit(it.obj);
          if (it.kind === "insight") actions.editInsight(it.obj);
          if (it.kind === "event") actions.editEvent(it.obj);
        }} />
      )}

      {modal && modal.type === "task" && (
        <TaskEditor task={modal.data} projects={d.projects}
          onSave={(f) => { actions.saveTask(f); closeModal(true); }}
          onDelete={actions.remove}
          onClose={() => closeModal(false)} />
      )}
      {modal && modal.type === "project" && (
        <ProjectEditor project={modal.data}
          onSave={(f) => { actions.saveProject(f); closeModal(true); }}
          onDelete={actions.removeProject}
          onClose={() => closeModal(false)} />
      )}
      {modal && modal.type === "insight" && (
        <InsightEditor insight={modal.data} projects={d.projects}
          onSave={(f) => { actions.saveInsight(f); closeModal(true); }}
          onDelete={actions.removeInsight}
          onClose={() => closeModal(false)} />
      )}
      {modal && modal.type === "event" && (
        <EventEditor event={modal.data} projects={d.projects} tasks={d.tasks}
          onSave={(f) => { actions.saveEvent(f); closeModal(true); }}
          onDelete={actions.removeEvent}
          onClose={() => closeModal(false)} />
      )}
    </div>
  );
}
