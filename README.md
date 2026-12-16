<div align="center">

# Steam 游戏汉化综合助手

Steam Localization Hub

**游戏库汉化筛选 · 汉化项目管理 · 汉化社区**

发现值得汉化的游戏，管理自己的汉化计划，共享社区汉化成果。

[![构建测试](https://github.com/newbility/Steam_Library_Localization_Finder/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/newbility/Steam_Library_Localization_Finder/actions/workflows/release.yml)
[![最新版本](https://img.shields.io/github/v/release/newbility/Steam_Library_Localization_Finder?label=%E7%89%88%E6%9C%AC)](https://github.com/newbility/Steam_Library_Localization_Finder/releases/latest)
[![许可证](https://img.shields.io/badge/%E8%AE%B8%E5%8F%AF%E8%AF%81-MIT-blue)](LICENSE)
[![Greasy Fork 版本](https://img.shields.io/greasyfork/v/611026?label=Greasy%20Fork)](https://greasyfork.org/zh-CN/scripts/611026)
[![Greasy Fork 累计安装量](https://img.shields.io/greasyfork/dt/611026?label=%E7%B4%AF%E8%AE%A1%E5%AE%89%E8%A3%85)](https://greasyfork.org/zh-CN/scripts/611026)

[![安装](https://img.shields.io/badge/%E5%AE%89%E8%A3%85-%E5%9C%A8%E7%BA%BF%E9%A1%B5-2677aa?logo=steam&logoColor=white)](https://newbility.github.io/Steam_Library_Localization_Finder/)
[![Greasy Fork 安装](https://img.shields.io/badge/Greasy%20Fork-%E5%AE%89%E8%A3%85-670000)](https://greasyfork.org/zh-CN/scripts/611026)
[![社区](https://img.shields.io/badge/%E7%A4%BE%E5%8C%BA-%E6%B1%89%E5%8C%96%E6%9F%A5%E8%AF%A2-208b7b)](https://newbility.github.io/Steam_Library_Localization_Finder/community/)
[![教程](https://img.shields.io/badge/%E6%95%99%E7%A8%8B-%E4%BD%BF%E7%94%A8%E8%AF%B4%E6%98%8E-406b9b)](docs/tutorial.md)
[![更新](https://img.shields.io/badge/%E6%9B%B4%E6%96%B0-%E6%97%A5%E5%BF%97-64748b?logo=git&logoColor=white)](CHANGELOG.md)
[![问题](https://img.shields.io/badge/%E9%97%AE%E9%A2%98-%E5%8F%8D%E9%A6%88-8250df?logo=github&logoColor=white)](https://github.com/newbility/Steam_Library_Localization_Finder/issues)
[![QQ 群](https://img.shields.io/badge/QQ%20%E7%BE%A4-1104982409-12B7F5)](#交流与反馈)

[安装与更新](#安装与自动更新) · [功能](#功能) · [图文教程](docs/tutorial.md) · [界面截图](#实际界面截图v112) · [私人云端备份](docs/private-cloud-backup-guide.md) · [社区使用说明](docs/community-user-guide.md) · [隐私与数据](docs/privacy.md) · [交流与反馈](#交流与反馈)

</div>

---

> 原名「Steam 游戏库汉化筛选助手」（Steam Library Localization Finder）。V1.1.2 起更新对外名称；保留原脚本安装标识、仓库路径和数据存储标识，已有用户可原位更新。

## 安装与自动更新

### 最新正式版 V1.1.3（推荐）

1. 安装 [Tampermonkey](https://www.tampermonkey.net/) 浏览器扩展。
2. 二选一：[GitHub 安装 / 更新正式版](https://raw.githubusercontent.com/newbility/Steam_Library_Localization_Finder/main/steam-library-localization-finder.user.js) 或 [Greasy Fork 安装](https://greasyfork.org/zh-CN/scripts/611026)。
3. 登录 Steam 网页，打开 [Steam 家庭管理](https://store.steampowered.com/account/familymanagement)，点击右下角「游戏汉化筛选」。
4. 在 Tampermonkey 设置中启用脚本更新检查；也可在助手内点击「版本 / 更新」检查版本。已有用户可原位更新，无需删除旧脚本；建议先导出 JSON 备份。

最新版支持游戏库汉化筛选、汉化项目管理、社区汉化查询与共享，以及可选的 GitHub 私人云端备份。社区登记共享与私人云端备份均默认关闭，不启用这些功能也可使用本地核心功能。

> 两个正式渠道核心功能相同，更新分别由各自渠道提供。Greasy Fork 使用新脚本安装名称；从 GitHub 切换前请导出 JSON、禁用原脚本，避免两份同时运行。必要时重新登录社区、配置私人备份凭据，并核对数据后再卸载旧脚本。

### 纯本地独立版 V1.0.7（可选）

仅需旧版纯本地功能的用户可选择 [纯本地独立版 V1.0.7](https://github.com/newbility/Steam_Library_Localization_Finder/tree/local-only)（[安装纯本地版](https://raw.githubusercontent.com/newbility/Steam_Library_Localization_Finder/local-only/steam-library-localization-finder.user.js)）。该版本不包含后续社区与私人云端备份功能，使用独立更新地址，不跟随正式版更新。两版共用脚本安装标识，覆盖安装即切换版本；切换前请导出备份。

## 功能

- 合并个人与家庭游戏库，按 AppID 去重；保留正式游戏及 Mod，排除 DLC、试玩版、软件和工具等。
- 官方语言、汉化补丁、来源、评价、发行日期、标签等组合筛选（标签空格分隔、支持引号短语；支持语言弹窗多选，筛选区可折叠）；默认无简中、无繁中、汉化索引未收录、未处理，不限其他语言。
- 名称及封面悬停预览、静音视频和截图；紧凑双栏，媒体缓存 7 天，批量同步期间使用已有缓存。
- 未处理、待汉化、汉化中、待测试、已完成、已忽略六种状态，备注及项目链接，CSV 导出、JSON 备份。
- 本地 IndexedDB 缓存。游戏库打开时同步，正常商店信息缓存 7 天，失败按分类退避；汉化索引打开时及面板开启期间每 30 分钟检查。
- 汉化索引使用 [steam-patch-badge](https://github.com/lanlanLZ/steam-patch-badge) 的在线数据，源自 [SteamPatchLibrary](https://gitlab.com/wknet1988/steampatchlibrary)，支持多源切换。索引未收录不等于不存在补丁，语言未知不等于无中文。

## V1.1.3 状态合并

原「已发布」统一显示为「已完成」，链接仍独立保留。社区按钮默认显示最高进度，筛选特定状态时显示该状态及数量；悬停查看全部统计，点击查看逐条登记。既有共享授权不自动扩大，无需执行 SQL。详见 [验收记录](docs/acceptance-v1.1.3-preview1.md)。

## 实际界面截图（V1.1.2，部分状态文字已调整）

完整操作步骤见 **[图文使用教程](docs/tutorial.md)**，私人备份配置见 **[GitHub 私人云端备份图文教程](docs/private-cloud-backup-guide.md)**。

### 游戏汉化筛选入口

打开 Steam 家庭管理页面后，点击右下角的「游戏汉化筛选」。

![游戏汉化筛选入口](docs/screenshots/v1.1.2/02-launch.webp)

### 游戏库与组合筛选

合并个人库与家庭共享库，按官方语言、汉化索引等条件筛选。

![游戏库与组合筛选](docs/screenshots/v1.1.2/03-overview.webp)

### 汉化补丁详情

查看已收录的汉化补丁及来源。

![汉化补丁详情](docs/screenshots/v1.1.2/06-patch-details.webp)

### 汉化项目管理

设置项目状态、备注和发布链接。

![汉化项目管理](docs/screenshots/v1.1.2/07-project-edit.webp)

## 本地数据保护（V1.0.7）

- IndexedDB 与 Tampermonkey 独立存储双重保存项目及设置，支持自动恢复、独立项目 JSON、冲突历史与仅清理游戏缓存。
- 两份本地存储均丢失时需外部备份；保留旧版完整备份兼容性。

## Steam 请求保护

- 个人/家庭库、商店批量数据、单游戏备用查询及悬停媒体共用请求调度；同一页面请求串行，至少间隔 5 秒。
- 支持 Web Locks 的浏览器可跨同源标签页协调请求，并通过本地存储共享冷却时间。
- HTTP 429/503、EResult 84 或明确的请求过多页面会触发至少 1 小时冷却，并遵守更长的 Retry-After。关闭筛选面板停止后续扫描；已发送的请求可能完成。
- 5 秒是本项目的保守策略，不是 Steam 官方保证的安全额度。首次全量查询会比旧版慢；其他扩展或共享网络流量不受本脚本控制。

## 隐私与限制

游戏库、汉化计划及缓存默认存于浏览器本地；用户主动启用 GitHub 私人备份后，项目记录及悬停预览偏好直接同步至用户自己的私有仓库，不经过本项目服务器；脚本读取 Steam 网页登录会话所能访问的数据，不要求输入账号密码，不上传个人游戏库到本项目。Steam 内部接口可能调整，下架、锁区或缺少元数据的游戏可能无法核实。脚本不下载或安装汉化补丁。上游索引的发布及 CDN 缓存可能影响同步时效。

## 交流与反馈

欢迎 Steam 玩家、游戏汉化爱好者及汉化制作者加入 QQ 群交流。

- **QQ群名称：** 其乐AI汉化游戏交流群
- **QQ群号：** `1104982409`

交流内容包括助手使用及问题反馈、新功能建议和预览版本测试、AI 游戏汉化经验与技术交流、汉化项目进度及成果分享、游戏推荐与汉化需求讨论。

程序 Bug 和功能需求也欢迎通过 [GitHub Issues](https://github.com/newbility/Steam_Library_Localization_Finder/issues) 提交，便于统一跟踪和处理。

## 开发与反馈

运行 `node --check steam-library-localization-finder.user.js` 与 `node tests/test.js` 进行静态及逻辑测试。模拟测试不等于真实 Steam 登录环境验收。

[更新日志](CHANGELOG.md) · [问题反馈](https://github.com/newbility/Steam_Library_Localization_Finder/issues) · [历史版本](https://github.com/newbility/Steam_Library_Localization_Finder/releases)

## 鸣谢

感谢以下项目及其维护者为 Steam 游戏汉化补丁索引提供的数据与支持：

- [steam-patch-badge](https://github.com/lanlanLZ/steam-patch-badge) — 本助手使用的在线汉化补丁索引及详情数据来源。
- [SteamPatchLibrary](https://gitlab.com/wknet1988/steampatchlibrary) — 上游汉化补丁资料库。

感谢两位项目维护者以及参与汉化补丁资料收集、整理和维护的社区贡献者。

## 许可与免责

- 代码采用 MIT 许可。
- 补丁索引的数据来自 SteamPatchLibrary，版权归原作者
- 第三方补丁索引、补丁文件、Steam 媒体资源归各自权利人所有。本项目并非 Valve 官方产品。

## GitHub 私人云端备份（V1.0.8）

[查看完整私人云端备份图文教程](docs/private-cloud-backup-guide.md)：从创建私有仓库、配置最小权限令牌，到首次同步、自动同步及历史恢复。

默认关闭，仅主线版提供；local-only 不包含此功能。先导出 JSON，再覆盖安装更新。进入设置或导出/备份，创建本人独立私有仓库（初始化 README），使用仅该仓库 Contents 读写、Metadata 只读的 Fine-grained token。不要分享 Token；输入使用浏览器原生提示框，避免凭据进入 Steam DOM，但不遮蔽输入。首次手动合并，之后可开启自动同步。备份文件使用仓库 ID 和 Steam 账号的哈希作为分区标识（并非匿名化），不包含完整游戏库或真实 SteamID 字段。不再提供客户端加密选项；备份正文为普通 JSON，务必保持仓库私有。切换公开与正在写入的竞态无法完全防止；勿在备注内记录密码等敏感信息。旧预览加密备份不会被自动读取或覆盖，请使用旧预览版导出 JSON 后另建私有仓库。历史提交可能保留旧数据。Preview 4 已通过用户提交的 25 项真实环境验收，见 [验收记录](docs/acceptance-v1.0.8.md)。

### Token 失效与提醒

HTTP 401 会持久暂停该令牌的同步请求；重新配置有效令牌后，同仓库保留原同步基线和自动同步偏好。状态栏持续显示最近成功同步时间、待同步状态与错误；设置窗口区分用户自动同步偏好和实际运行状态，认证失效时禁用手动同步与历史查询；到期提醒优先使用手工日期，否则尝试读取 GitHub 响应头，未知日期不猜测为永久有效。日期仅供提醒，认证是否有效以 API 为准。403/429 与 401 分开处理。

操作时间（项目冲突历史、GitHub 提交/同步、Token 到期、索引检查与限流）统一显示北京时间；新保存的时间戳继续使用 UTC ISO 格式。旧版未记录时区的本地时间显示原值及未知时区标记，不猜测或修改历史记录。发行日期等日期字段保持原口径。

### 首次配置步骤

1. [新建 GitHub 私有仓库](https://github.com/new)，例如 `SLF_Data`，勾选初始化 README。
2. [创建细粒度令牌](https://github.com/settings/personal-access-tokens/new)，仅指定该仓库，Contents 读写、Metadata 只读；其他权限不授予。令牌勿发送给他人。
3. 打开助手 → 设置或导出/备份 → GitHub 私人云端备份，填写 `用户名/SLF_Data`，配置令牌并测试连接。
4. 首次手动合并并确认范围，之后可开启自动同步。新设备重复仓库及令牌配置并首次合并。GitHub 401 认证失效后保留原自动同步偏好，重新配置有效令牌后恢复。

## V1.0.9 社区身份基础

已绑定专用 Supabase 项目的客户端公开配置；社区服务仅用于公开查询及用户授权的社区功能，数据库与 OAuth 已完成真实环境部署和用户验收。登录仅使用 GitHub OAuth PKCE，不申请仓库 scope，不使用个人备份 Token；私有项目数据、SteamID 和游戏库不会上传。V1.1.0 已支持自愿社区登记。部署说明见 [社区服务配置](docs/community-setup.md)。

V1.0.9 Preview 2 用户实机 18/18 通过，见 [验收记录](docs/acceptance-v1.0.9.md)。Preview 3 已通过新增的6项实机回归验收，补充社区 RPC 固定分钟配额（匿名共享120、登录账号60、索引全局600、身份查询账号30/全局600）；429 查询冷却60秒。新增迁移已由管理员执行成功。不是按 IP 限流或抗 DDoS，匿名共享额度可能被耗尽。

## V1.1.0 社区自愿登记（可选）

点击主界面「社区账号」进入社区账号与服务，登录 GitHub 后可选择逐个授权或按状态自动共享。默认关闭、匿名身份及不公开链接；首次批量登记须预览确认。可自愿公开 AppID、目标语言、项目进度、昵称或 GitHub 用户名及发布链接。若选择自动引用自己的发布链接，符合授权范围的后续链接修改也可能公开；不填写链接仍可登记。第三方链接和私人备注不会自动公开。

「我的社区登记」按游戏分组，支持逐语言编辑和撤销；服务器确认前离线撤销仍可能公开。撤销保护标记继续保留。公开信息可能被第三方复制，撤销不能删除他人的历史副本。社区管理员可访问服务所需身份资料；公开匿名不等于对管理员匿名。不要公开私人仓库、内部测试地址或含凭据的链接。HTTPS 不代表链接或补丁安全，当前 V1.1.2 提供域名与路径规则、风险提醒及举报，不验证文件内容安全。

维护者实机确认 Preview 10 无其他问题，详见 [验收记录](docs/acceptance-v1.1.0.md) 和 [共享设计](docs/sharing-design.md)。普通使用者无需创建 Supabase 项目或执行 SQL。自行部署者按 [社区服务配置](docs/community-setup.md) 应用迁移。

### 冲突历史清理（V1.1.0 Preview 5）

可在冲突及历史恢复中清除单条或当前显示的全部历史。只移除历史版本，不修改当前项目记录或社区登记。已清除版本的摘要标记随双重存储和 GitHub 私人备份同步，也包含于 JSON；旧备份合并不会重新添加同一历史。旧版客户端不识别清除标记，建议所有使用云备份的设备升级至支持版本。GitHub 历史提交及旧导出文件不会被改写。

Preview 6：私人备份诊断、编辑草稿、我的社区登记及默认公开链接策略。第五份增量迁移提供默认链接策略；有害链接检测按维护者要求暂缓，链接仍仅作文本展示于本人的登记列表。

Preview 8：筛选条件（含搜索词、排序、每页数量）只在本机按 Steam 账号保存，不触发私人云端备份；悬停预览偏好仍同步。旧云备份中已有的筛选数据不再应用，格式兼容占位保持默认值；旧提交不会被重写。建议各设备均升级。完整 JSON 的显式筛选恢复仍可用。

Preview 9：按 AppID 分组社区登记，按游戏统计；内部保护标记不计入普通数量。新增第六份数据库迁移以区分曾公开、从未公开和历史未知；现有隐藏记录不能可靠回溯，保留在历史待核实分类。撤销仅对明确选择的语言生效。

Preview 10：登记列表导航及间距优化，公开游戏的其他未公开语言统一折叠；引用链接明确标识只读，空或无效时提供快捷填写、仅共享状态或返回个人编辑，保留同版本登记草稿。无需新增 SQL。

## V1.1.1 社区公开查询

新增社区状态列、语言/进度筛选、公开登记详情与独立查询页（AppID 或 Steam 商店网址）。公开目录本地匹配，不上传完整游戏库；未知与过期不当作无登记。仅展示是否有发布链接，不展示链接地址。详见 [设计](docs/community-query-design.md)。Preview 1 维护者反馈实机测试无问题；普通用户无需执行迁移。独立查询页：[社区汉化查询](https://newbility.github.io/Steam_Library_Localization_Finder/community/)。详见 [验收记录](docs/acceptance-v1.1.1.md)。

## V1.1.2 社区治理

本版已完成阶段实机验收，主界面直接提供「社区账号」和「社区通知」。已完成、已发布长期有效；待汉化30天、汉化中与待测试90天，7天宽限；未完成公开游戏50款上限。公开查询页新增 Steam 封面、名称、AppID、名称搜索及登记详情弹窗，按实时规则处理外链及风险提醒。普通用户不需要执行 SQL。最终审计新增第十六份迁移（仅维护者部署），维护者已确认执行成功。

- [社区使用说明](docs/community-user-guide.md)
- [隐私与数据说明](docs/privacy.md)
- [管理员操作手册](docs/community-admin-guide.md)
- [最终综合审计](docs/final-audit-v1.1.2.md)
