import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !key) {
  // 部署后如果看到这行日志，说明 Vercel 项目里没有配置这两个环境变量
  console.warn("缺少 VITE_SUPABASE_URL 或 VITE_SUPABASE_ANON_KEY，请检查环境变量配置。");
}

export const supabase = createClient(url, key);
