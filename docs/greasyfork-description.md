# Steam 游戏汉化综合助手（Steam Localization Hub）

**游戏库汉化筛选 · 汉化项目管理 · 汉化社区**

发现值得汉化的游戏，管理自己的汉化计划，共享社区汉化成果。免费开源，MIT 许可证。

## 主要功能

- 合并 Steam 个人及家庭共享游戏库，按 AppID 去重，筛选官方中文、汉化索引、来源、评价、标签及发行时间等。
- 查看游戏封面、简介、悬停预览与第三方汉化补丁索引；未收录不代表不存在补丁。
- 管理个人汉化项目、状态、备注及发布链接，支持本地 JSON/CSV 导出、备份和恢复。
- 可选 GitHub OAuth 社区账号，自愿登记与共享、公开汉化查询、进度确认、通知和举报；已完成（含旧已发布）的明确确认登记长期有效。V1.1.3 社区按钮默认显示最高进度，按状态筛选时显示命中进度及数量，悬停查看完整统计。
- 可选 GitHub 私人云端备份，支持手动/自动同步及历史恢复，独立于社区服务。

![主界面](https://raw.githubusercontent.com/newbility/Steam_Library_Localization_Finder/main/docs/screenshots/v1.1.2/03-overview.webp)

## 安装与使用

1. 安装 Tampermonkey 浏览器扩展。
2. 在本 Greasy Fork 页面点击「安装此脚本」。
3. 登录 Steam 网页，打开 [Steam 家庭管理](https://store.steampowered.com/account/familymanagement)，点击右下角「游戏汉化筛选」。
4. 更新由脚本管理器通过 Greasy Fork 处理，无需另外下载或执行代码。

![组合筛选](https://raw.githubusercontent.com/newbility/Steam_Library_Localization_Finder/main/docs/screenshots/v1.1.2/04-filters.webp)

从原 GitHub 版切换到本渠道时，先导出完整 JSON，禁用原脚本后再安装本版，不要同时启用两份脚本。因安装名称变化，油猴独立存储中的凭据及设置未必迁移；需要时导入本地备份、重新登录社区并配置私人备份令牌。请保留原备份，先核对项目数据，再决定是否卸载旧版。

## 社区功能

共享默认关闭，主动选择登记语言、进度、公开身份与链接。公开查询无需登录：[社区汉化查询](https://newbility.github.io/Steam_Library_Localization_Finder/community/)。普通使用者无需配置 Supabase 或执行 SQL。链接分级与风险提醒不代表文件安全认证。

![社区公开查询](https://raw.githubusercontent.com/newbility/Steam_Library_Localization_Finder/main/docs/screenshots/v1.1.2/13-public-catalog.webp)

## 权限与隐私

脚本在 Steam 家庭管理页和本项目精确的 OAuth 回调页运行；不要求 Steam 密码。

| 网络服务 | 用途 |
|---|---|
| Steam API、商店及媒体 CDN | 游戏库、公开商店信息与预览 |
| steam-patch-badge 的 GitHub Pages、GitHub Raw、jsDelivr | 读取非可执行的 JSON 汉化索引 |
| 项目专用 Supabase | 社区公开查询、可选 GitHub 登录、用户授权的登记与治理功能 |
| GitHub API | 用户主动配置的私人备份，直接向本人独立私有仓库同步 |
| GitHub OAuth / 项目回调页 | 可选社区账号认证 |

游戏库及私人项目默认存于本机；公开查询获取公共目录并本地匹配，不上传完整游戏库。社区共享只传送用户授权的登记字段；私人备份 Token 保存在脚本管理器本机存储，不进入社区服务或导出文件。私人备份为普通 JSON，请保持仓库私有。公开信息可能被第三方复制，撤销无法删除外部历史副本。

## 文档与反馈

[完整图文教程](https://github.com/newbility/Steam_Library_Localization_Finder/blob/main/docs/tutorial.md) · [私人云端备份教程](https://github.com/newbility/Steam_Library_Localization_Finder/blob/main/docs/private-cloud-backup-guide.md) · [隐私说明](https://github.com/newbility/Steam_Library_Localization_Finder/blob/main/docs/privacy.md) · [源码与反馈](https://github.com/newbility/Steam_Library_Localization_Finder/issues)

## QQ 群交流与反馈

欢迎 Steam 玩家、游戏汉化爱好者及汉化制作者加入 **其乐AI汉化游戏交流群**（QQ群号：`1104982409`），交流助手使用、问题反馈、新功能建议、预览测试及 AI 游戏汉化经验和成果。程序 Bug 和功能需求也可通过 [GitHub Issues](https://github.com/newbility/Steam_Library_Localization_Finder/issues) 提交。

## 鸣谢

感谢 [steam-patch-badge](https://github.com/lanlanLZ/steam-patch-badge) 提供在线汉化索引，以及上游 [SteamPatchLibrary](https://gitlab.com/wknet1988/steampatchlibrary) 的资料支持。

本项目并非 Valve 官方产品，不提供补丁文件安全认证，也不自动安装汉化补丁。
