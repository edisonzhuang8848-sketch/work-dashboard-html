import React, { useState } from "react";
import { supabase } from "./supabaseClient.js";

export default function Auth() {
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMsg("注册成功。如果 Supabase 项目开启了邮箱确认，去邮箱点一下确认链接再回来登录；如果关闭了确认，现在就可以直接登录。");
      }
    } catch (err) {
      setMsg(err.message || "出错了，请重试");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
        background: "#f6f6f7",
        padding: 16,
      }}
    >
      <form
        onSubmit={submit}
        style={{ width: 320, maxWidth: "100%", background: "#fff", border: "1px solid #e5e5e9", borderRadius: 12, padding: 24 }}
      >
        <div style={{ fontWeight: 500, marginBottom: 4, fontSize: 15 }}>Work Dashboard</div>
        <div style={{ fontSize: 12.5, color: "#71717a", marginBottom: 18 }}>
          {mode === "signin" ? "登录你的工作台" : "创建账号"}
        </div>
        <input
          type="email"
          required
          placeholder="邮箱"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={{ width: "100%", padding: "9px 11px", border: "1px solid #e5e5e9", borderRadius: 8, marginBottom: 10, fontSize: 14, boxSizing: "border-box" }}
        />
        <input
          type="password"
          required
          minLength={6}
          placeholder="密码（至少 6 位）"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={{ width: "100%", padding: "9px 11px", border: "1px solid #e5e5e9", borderRadius: 8, marginBottom: 16, fontSize: 14, boxSizing: "border-box" }}
        />
        <button
          type="submit"
          disabled={busy}
          style={{ width: "100%", padding: "9px 0", background: "#5b5bd6", color: "#fff", border: "none", borderRadius: 8, fontSize: 14, marginBottom: 10, cursor: "pointer" }}
        >
          {busy ? "处理中…" : mode === "signin" ? "登录" : "注册"}
        </button>
        <button
          type="button"
          onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMsg(null); }}
          style={{ width: "100%", background: "none", border: "none", color: "#71717a", fontSize: 12.5, cursor: "pointer" }}
        >
          {mode === "signin" ? "第一次用？注册一个账号" : "已经有账号？登录"}
        </button>
        {msg && <div style={{ marginTop: 12, fontSize: 12.5, color: "#c98a17", lineHeight: 1.6 }}>{msg}</div>}
      </form>
    </div>
  );
}
