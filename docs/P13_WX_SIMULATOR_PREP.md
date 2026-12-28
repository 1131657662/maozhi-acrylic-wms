# P13-WX 微信模拟器补验准备清单（2026-12-20）

> 当前状态：**模拟器验证仍阻塞，未执行、0 截图、不写通过**。2026-12-20 R4 复核仍不依赖微信登录；条件具备后另补 **320×568、390×844** 模拟器逐页走查、异常态截图及独立设计审查。模拟器、真实微信登录、iOS/Android 真机验收**分别记录**，不互相替代。本清单只列模拟器（开发者工具）补验所需最少条件，D6 正式发布 AppID/平台材料另见第 4 节。

## 1. 需要用户完成的最少操作（模拟器）

1. **在本机登录微信开发者工具**
   - 打开 `F:\Install\微信web开发者工具\微信开发者工具.exe`，用有该小程序开发权限的微信账号扫码登录；登录成功后保持 IDE 打开。
   - 若用 CLI 自动登录，可在 IDE 运行 `F:\Install\微信web开发者工具\cli.bat login --port 9222` 显示二维码，用户本人用微信扫码（代理/工具不能代扫）；扫码后 `cli.bat islogin --port 9222` 应返回 `{"login":true}`。
   - 进入 IDE「设置 → 安全设置」启用**服务端口**（CLI/HTTP 调用），否则 `cli open/auto` 无法连接；如设置了 CLI token，仅写入本机环境变量，不进仓库/聊天。
2. **提供一个可用于开发版的小程序 AppID（非 `touristappid`/空）**
   - 自己的小程序测试号/开发小程序 AppID，或正式开发 AppID 均可；登录微信账号需为该项目开发者/体验成员（或能打开该 AppID 的开发版）。
   - **只需 AppID**（可公开的标识）；不要发 AppSecret、密码或 token 给代理/聊天。AppID 用于 IDE 打开项目和后续真实登录配置；AppSecret 只由用户在受控服务端环境配置（D6 真实登录时才需要）。
   - 当前 `touristappid`/空 AppID 在 `cli open/auto` 被自动化校验拒绝（`不存在此 AppID` / `formatProject reject tourist/empty appid`），因此需要一个真实可用 AppID 才能用 CLI 自动化；正式 AppID 缺失只阻塞真实登录/真机，不阻塞不依赖微信平台的代码整改/测试。
3. **授权本会话的 CUA 访问微信开发者工具窗口**
   - 在本会话的权限/审批卡片出现「微信开发者工具」时，选择允许（约在需要截图/操作窗口时弹出；此前 `cua.getApp` 因审批超时返回 `APP_ACCESS_TIMED_OUT`，未获授权、不得重试）。
   - 若不便授权 CUA，至少允许我们在 CLI 自动化下通过 DevTools 截屏/导出证据；若 CLI 自动化无法截图，则仍需要窗口访问授权。
   - 保持桌面会话解锁，且验证期间不要手动操作该 DevTools 窗口（预计 30–60 分钟）。
4. **开发环境要求（由我方准备，不需用户改业务库）**
   - 我方启动**隔离合成 API**（仅临时/合成账号与数据，独立端口/临时库，不连 `maozhi_dev*`、`maozhi_preview*`、业务库或常驻预览 4311/5174）。
   - 使用一个仅用于证据的 DevTools 项目副本指向该隔离 API；`worktree` 产品代码不因截图改 `apiBase`/`appid`。副本的 `envVersion` 为 `develop`，仅在本地证据工程中显式开启开发验证能力（`maozhi_dev_verification_enabled=true`）以使用受控兼容登录；这是本地开发验证路径，不代表正式微信登录。
   - 需要 DevTools 可用基础库（默认最新稳定版即可，记录版本）；本地 HTTP 回落只在 develop 且 `urlCheck=false` 的开发工程；模拟器网络可用、桌面可截图。无需用户提供业务账号密码/正式业务数据。
   - 测试账号由隔离合成数据提供（不计入真实账号/登录验收）；不向用户索取真实密码。
5. **完成后用户只需确认**：DevTools 已登录并保持打开、AppID 可用、CUA 授权已允许（或同意用 CLI 自动化）、桌面解锁；我方随后执行两视口逐页/异常态截图并另报独立设计审查。若仍缺 AppID/登录/授权，将按外部工具阻塞记录并继续不依赖微信平台的验证。

## 2. 我方将准备的证据与范围

- 视口：**320×568、390×844** 逻辑视口；记录 DevTools 版本（日志 2.02.2609240 曾记录）、基础库、AppID、隔离 API 端口/库名、提交 SHA、账号来源（仅合成/受控开发验证，不写密码/Token）。
- 页面/状态至少：登录/本地受控开发验证、发货列表/详情四类数量（`confirmed` 匹配/待确认）、扫码/手输/选件重/复核的收货方/车号/货主/仓库/趟号/原行、原趟 guard 409 及统一解除二次确认、旧输入隔离、双层库存（包吨/件重/空/错）、查码页已发布目录货主候选、待确认隐藏→重启/切号→恢复、加载/空/错/断网/刷新/分页/会话过期/相机取消或键盘等可执行状态。
- 保存：`.local/evidence/p13-wx/simulator-r4/` 截图与记录；写独立设计审查报告。**模拟器 ≠ 真机，不等于真实 wx.login 或最终 L3/验收。**

## 3. 当前已记录的阻塞证据（2026-12-19）

- DevTools CLI `islogin --port 9222` → `{"login":false}`；IDE 日志 `main-ticket getNewTicket empty userInfo` / `already-logged-out`。
- `cli open --project apps/miniapp`（`touristappid`）→ code 10「不存在此 AppID」；日志 `[automation_game] formatProject reject tourist/empty appid`。
- 证据副本 appid `wx539425b4fa0aacac`（旧本地合成工程 appid，仅证据副本）→ `open` code 10「需要重新登录」；`auto` → `APPID_ERROR 需要重新登录`。
- CUA `getApp('F:\\Install\\微信web开发者工具\\微信开发者工具.exe')` → `APP_ACCESS_TIMED_OUT`（用户未响应审批；按 CUA 规则不重试）。
- 原始日志/摘录在 `.local/evidence/p13-wx/simulator-r3/blocker-evidence/`、`blocked-state.json`。本次 R4 仍未重新尝试登录/不重试 CUA；待用户完成上述准备后另开验证轮。

## 4. 与 D6 真实登录/真机、B9 的分界

- 上述模拟器开发验证**不证明**正式 `wx.login`/`code2Session`、相机真实扫码、安全区/软键盘、iOS/Android 真机或生产验收；这些仍需 D6：正式/体验 AppID、开发/体验环境、HTTPS 合法域名、隐私/相机/类目平台材料、对应账号与设备；AppSecret 只在受控服务端配置（不进小程序包/仓库/日志/聊天）。
- B9 正式 PDF/Excel 接口：仍单列阻塞，正式接口稳定后另立对接合同；不模拟正式文件、不借用四组工作区。

## 5. 最小一句话待办

**登录微信开发者工具（扫码）→ 提供非 tourist 的可用 AppID（勿发 AppSecret）→ 在审批卡片允许微信开发者工具访问 / 解锁桌面保持窗口可用；其余隔离合成 API、临时工程、截图和设计审查由我方准备。**
