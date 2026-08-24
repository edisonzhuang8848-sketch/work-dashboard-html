# Work Dashboard 部署说明

这是把 Claude 画布里的工作台改造成的独立网站：前端是 Vite + React，数据和登录用 Supabase，托管用 Vercel。手机和电脑打开同一个网址、登录同一个账号，就是同一份数据。

代码已经全部写好，下面这几步是**必须由你自己操作**的账号相关步骤（注册账号、拿密钥、连仓库），我没办法替你做，也不该替你做。跟着做一遍大概 15–20 分钟。

---

## 关于国内访问，先说清楚

Vercel 的默认域名（`xxx.vercel.app`）和 Supabase 的官方地址在国内有时候不稳定，不是必现问题，但你天天要用，值得先说明白：

- 部署完先直接测一下能不能稳定打开。
- 如果不稳，最常见的缓解办法是给 Vercel 项目**绑一个自己的域名**（几十块钱一年，Vercel 后台直接绑，几分钟搞定），比默认域名稳定不少。
- 如果绑了域名还是不稳，可以把托管从 Vercel 换成 **Cloudflare Pages**——项目本身是标准 Vite 项目，换平台只是重新连一次仓库，代码不用改。
- Supabase 官方地址如果访问吃力，等你实际用起来发现是瓶颈，再考虑换成自建 Postgres 或国内可达的替代方案，现在不用先纠结。

---

## 第一步：创建 Supabase 项目

1. 打开 https://supabase.com ，注册/登录，新建一个项目（Free 套餐够用）。
2. 项目建好后，左侧菜单进 **SQL Editor**，新建一个查询，把仓库里 `supabase/schema.sql` 的内容整段粘进去，点 Run。这一步建好了存数据的表，并且设置好了"每个人只能看自己的数据"这条规则。
3. 左侧菜单进 **Authentication → Providers**，确认 Email 是开着的（默认就是开的）。
4. 同一页往下找 **Email → Confirm email**，个人自用建议关掉，这样注册完不用等邮件确认就能直接登录。团队用或者不介意收确认邮件的话可以不关。
5. 左侧菜单进 **Project Settings → API**，把这两个值记下来，下一步要用：
   - **Project URL**
   - **anon public** key（不是 service_role，那个不能用在前端）

---

## 第二步：本地配置环境变量

在这个项目文件夹里，把 `.env.example` 复制一份改名成 `.env`，填入上一步拿到的两个值：

```
VITE_SUPABASE_URL=你的 Project URL
VITE_SUPABASE_ANON_KEY=你的 anon public key
```

`.env` 已经在 `.gitignore` 里，不会被传到 GitHub 上，密钥不会泄露。

---

## 第三步（可选）：本地跑起来看看

如果电脑上装了 Node.js（18 以上），可以先在本地看一眼效果：

```bash
npm install
npm run dev
```

浏览器打开命令行提示的地址（一般是 `http://localhost:5173`），应该能看到登录界面。注册一个账号试试，能不能正常进入工作台。

这一步不是必须的，跳过直接部署也可以，Vercel 会在云端帮你跑 `npm install` 和构建，不需要你本地有 Node。但本地跑一遍能提前发现配置问题。

---

## 第四步：推送到 GitHub

1. 打开 https://github.com ，注册/登录，右上角 **New repository** 新建一个仓库（比如叫 `work-dashboard`），不用勾选任何初始化选项（不要加 README/.gitignore/license，本地已经有了）。
2. 在这个项目文件夹里，打开终端，依次执行（把下面的仓库地址换成你自己刚建的那个）：

```bash
git init
git add .
git commit -m "init"
git branch -M main
git remote add origin https://github.com/你的用户名/work-dashboard.git
git push -u origin main
```

如果这是你第一次用 git 推送到 GitHub，它会让你登录一次（弹出浏览器授权，或者要求你输入 Personal Access Token 代替密码），跟着提示走就行，这个授权只在你自己的电脑和自己的 GitHub 账号之间发生，不涉及我。

---

## 第五步：Vercel 部署

1. 打开 https://vercel.com ，用 GitHub 账号直接登录（最简单）。
2. **Add New → Project**，选中刚才推送的 `work-dashboard` 仓库，点 Import。
3. Vercel 会自动识别出这是个 Vite 项目，构建命令、输出目录都不用改。
4. 部署前展开 **Environment Variables**，把 `.env` 里那两个值原样填进去：
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. 点 Deploy，等一两分钟。完成后 Vercel 会给你一个 `xxx.vercel.app` 的网址，手机电脑都可以打开。

以后每次你（或者我）改了代码，`git push` 一下，Vercel 会自动重新部署，不用手动点。

---

## 第六步（可选）：绑自定义域名

Vercel 项目页面 → **Settings → Domains**，加一个你自己的域名，按提示在你买域名的地方加几条 DNS 记录，几分钟到几小时生效（取决于 DNS 传播速度）。这一步能顺带缓解前面说的国内访问不稳的问题。

---

## 日常使用怎么工作

- 手机和电脑打开同一个网址，用同一个邮箱密码登录，看到的是同一份数据。
- 每次改动大约 0.5 秒后自动保存到 Supabase。
- 切换设备、或者从后台切回浏览器标签页时，会自动和服务端做一次合并同步，不用手动刷新。
- 两台设备"几乎同时"改同一条记录的情况，谁的时间戳晚就保留谁的——这是为一个人用两三台设备设计的，不是给多人同时协作用的严格并发控制，正常个人使用完全够用。

---

## 遇到问题

- **登录后白屏 / 控制台报错缺环境变量**：Vercel 项目设置里没填对 `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`，填完要重新部署一次（Settings → 改完变量后回到 Deployments 点 Redeploy）。
- **注册完提示要确认邮箱，但迟迟收不到**：去 Supabase 后台把 Confirm email 关掉（见第一步第 4 条），或者去邮箱垃圾箱翻一下。
- **数据没同步过去**：先确认两台设备登录的是同一个邮箱账号；再检查网络能不能访问 Supabase（国内网络问题，见开头那段）。
