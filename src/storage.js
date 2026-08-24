import { supabase } from "./supabaseClient.js";

/*
 * 这个模块把原来 Claude 画布里的 window.storage.get/set 接口，
 * 换成了一套读写 Supabase 的实现，外加一个三方合并（three-way merge），
 * 目的是解决"两台设备同时开着，后保存的把先保存的覆盖掉"这个问题。
 *
 * 思路：
 * - base   = 上一次已知的、服务端真正的状态（这台设备上次同步完之后的样子）
 * - local  = 这台设备当前手上的状态（可能已经改动过）
 * - remote = 现在去服务端拉到的最新状态（可能是另一台设备写的）
 *
 * 每条记录（任务、项目、洞察、日程）都有 id 和 updated_at。
 * 合并规则：
 *   - 如果一条记录在 base 里有、但本机或远端缺了 —— 说明被删除了，
 *     除非缺的那一边其实是在 base 之后又被编辑过（这种情况保留编辑，不认为是删除）。
 *   - 如果两边都有、都比 base 新 —— 谁的 updated_at 更晚，就用谁的（单人用，冲突概率很低）。
 *   - 新增的记录（base 里没有）双方各自保留。
 *
 * 这不是完整的 CRDT，是够用的折中方案：一个人在两三台设备间用，足够了。
 * 真正高并发多人协作场景需要更严谨的方案，这里不做。
 */

const TABLE = "dashboard_state";
let base = null;

const emptyState = () => ({
  v: 1,
  theme: "light",
  projects: [],
  tasks: [],
  insights: [],
  events: [],
  inbox: [],
  reviews: {},
});

const COLLECTIONS = ["projects", "tasks", "insights", "events"];

const versionOf = (rec, key) => (rec && (rec[key] || rec.updated_at || rec.created_at)) || "";

function mergeCollection(baseArr, localArr, remoteArr, key = "updated_at") {
  const b = new Map((baseArr || []).map((x) => [x.id, x]));
  const l = new Map((localArr || []).map((x) => [x.id, x]));
  const r = new Map((remoteArr || []).map((x) => [x.id, x]));
  const ids = new Set([...l.keys(), ...r.keys()]);
  const out = [];

  for (const id of ids) {
    const inB = b.has(id), inL = l.has(id), inR = r.has(id);

    if (inL && inR) {
      const lv = versionOf(l.get(id), key), rv = versionOf(r.get(id), key);
      out.push(rv > lv ? r.get(id) : l.get(id));
      continue;
    }
    if (!inB) {
      // 全新记录，只在一边出现，直接保留
      out.push(inL ? l.get(id) : r.get(id));
      continue;
    }
    // 曾经在 base 里存在，现在只剩一边 —— 大概率是被删除了
    if (inL) {
      const lv = versionOf(l.get(id), key), bv = versionOf(b.get(id), key);
      if (lv > bv) out.push(l.get(id)); // 本机在删除之外又编辑过，保留编辑
      // 否则视为已删除，不放进结果
    } else if (inR) {
      const rv = versionOf(r.get(id), key), bv = versionOf(b.get(id), key);
      if (rv > bv) out.push(r.get(id)); // 远端又编辑过，保留编辑
    }
  }
  return out;
}

function mergeReviews(baseObj, localObj, remoteObj) {
  const dates = new Set([...Object.keys(localObj || {}), ...Object.keys(remoteObj || {})]);
  const out = {};
  for (const d of dates) {
    const l = (localObj || {})[d], r = (remoteObj || {})[d];
    if (l && r) out[d] = (r.updated_at || "") > (l.updated_at || "") ? r : l;
    else out[d] = l || r;
  }
  return out;
}

function mergeState(baseState, localState, remoteState) {
  if (!remoteState) return localState;
  const b = baseState || remoteState;
  const merged = { ...remoteState, ...localState };
  for (const key of COLLECTIONS) {
    merged[key] = mergeCollection(b[key], localState[key], remoteState[key]);
  }
  merged.inbox = mergeCollection(b.inbox, localState.inbox, remoteState.inbox, "created_at");
  merged.reviews = mergeReviews(b.reviews, localState.reviews, remoteState.reviews);
  merged.theme = localState.theme !== b.theme ? localState.theme : (remoteState.theme || localState.theme);
  return merged;
}

async function fetchRemote() {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return null;
  const { data, error } = await supabase
    .from(TABLE)
    .select("data")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (error) throw error;
  return data ? data.data : null;
}

async function pushRemote(state) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) throw new Error("未登录");
  const { error } = await supabase
    .from(TABLE)
    .upsert({ user_id: auth.user.id, data: state, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/* 与原来 window.storage 接口保持同样的调用方式：get(key) / set(key, jsonString) */
export const storage = {
  async get(key) {
    const remote = await fetchRemote();
    const state = remote || emptyState();
    base = state;
    return { key, value: JSON.stringify(state) };
  },

  async set(key, value) {
    const local = JSON.parse(value);
    const remote = await fetchRemote();
    const merged = mergeState(base, local, remote);
    await pushRemote(merged);
    base = merged;
    return { key, value: JSON.stringify(merged) };
  },

  /* 切回标签页 / 窗口重新获得焦点时调用：
     把本机当前状态和服务端最新状态做一次合并，返回合并后的 JSON 字符串。 */
  async sync(currentValueJson) {
    const local = JSON.parse(currentValueJson);
    const remote = await fetchRemote();
    const merged = mergeState(base, local, remote);
    base = merged;
    return JSON.stringify(merged);
  },
};
