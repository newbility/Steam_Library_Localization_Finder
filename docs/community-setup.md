# V1.0.9 社区基础部署

正式版已绑定专用 Supabase 项目的公开 URL 和 Publishable Key；仅在用户主动操作社区入口时联网。先由仓库所有者建立专用 Supabase 项目（Free；建议 Singapore，按实际网络测试选择），启用 Data API，禁止匿名注册与邮箱注册，仅启用 GitHub 登录。不要使用个人数据备份数据库。

1. Supabase Dashboard 新建项目，强随机数据库密码自行保管。
2. 将 Project URL（https://<project-ref>.supabase.co）和 sb_publishable_... 公钥提供给开发者。不得提供 Secret key、service_role、数据库密码、GitHub OAuth Client secret。正式构建只允许该项目的确切 @connect host。
3. GitHub Settings / Developer settings / OAuth Apps / New OAuth App：名称可使用 Steam Localization Hub（既有 Steam Library Localization Finder OAuth App 无须重建或改动）；Homepage URL https://newbility.github.io/Steam_Library_Localization_Finder/；Authorization callback URL 使用 Supabase GitHub provider 面板显示的 https://kiwzqsxlcfjucrygmooc.supabase.co/auth/v1/callback。Client ID 和 Client secret 直接填 Supabase Authentication / Sign In / Providers / GitHub，不进入仓库。
4. Supabase Authentication / URL Configuration：Site URL https://newbility.github.io/Steam_Library_Localization_Finder/；Redirect URLs 精确添加 https://newbility.github.io/Steam_Library_Localization_Finder/auth/callback.html ，不要用通配符。
5. 先运行 SQL 迁移及权限验证，确认没有 anon/authenticated 写入权限。回调页源码已提交至 GitHub Pages 的 main/docs；已由用户确认在线可访问。
6. 已构建绑定固定公开 URL、公钥与 @connect；用户已在真实浏览器验证 GitHub 登录、回调确认、返回 Steam 核对、刷新、注销、账号隔离、服务故障降级。
7. 本阶段仅身份与公共查询，不开放项目写入。公共索引限制每次最多 200 个 AppID；匿名 IP 级强制限流仍需网关/Edge 服务配置与真实测试，不能将分页上限视为限流。未来 V1.1.0 才新增授权和写入接口。

参考： https://supabase.com/docs/guides/auth/social-sign-in/auth-github 、 https://supabase.com/docs/guides/auth/sessions/pkce-flow 、 https://supabase.com/docs/guides/auth/redirect-urls 、 https://supabase.com/docs/guides/database/postgres/row-level-security 。

隐私：登录仅用于社区身份。服务管理员可见 Supabase Auth 账号资料；公开索引不返回账号 ID、邮箱、备注、SteamID 或私人链接。登录会话仅存 GM 本地，GitHub provider token 不持久化。不请求 repo scope。没有私人云备份表。

## Preview 3 增量迁移（已部署）

已有基础表的项目只运行 `supabase/migrations/20261213000200_community_rate_limit.sql`，不要重跑基础迁移。限制社区索引匿名共享120次/分钟、已登录每账号60次/分钟、总计600次/分钟；身份查询每账号30次/分钟、总计600次/分钟。计数表在不可公开的 schema 内，不记录 IP；每账号/接口仅一行，管理员后续应定期清理长期不用的配额行。匿名共享配额可能受其他用户影响，不能替代网关防滥用。实际认证仍由 Supabase Auth 自身限流。

## V1.1.0 自愿登记迁移（仅部署管理员）

已有 V1.0.9 数据库依序执行以下尚未应用的迁移；新部署按文件名顺序执行全部迁移。不要重复执行已应用的 SQL。普通用户无需执行 SQL。已测试 Preview 10 的部署无需新增迁移。

- `20261213000300_community_sharing.sql`
- `20261213000400_community_auto_revoke.sql`
- `20261213000500_community_link_preferences.sql`
- `20261213000600_community_registration_history.sql`

数据库 CI 84 项通过。生产环境由维护者操作，本记录不代替管理员数据库审计。自愿登记使用受控 RPC，直接表写入仍禁止。公开链接仅验证格式及授权，不保证内容安全。其他用户查询展示、恶意链接防护与治理待后续版本。


## V1.1.1 公共查询

仅管理员对已有 V1.1.0 数据库执行尚未应用的 `20261213000700_public_catalog.sql`。普通用户无需执行 SQL。新接口为受控匿名只读分页及详情接口，不返回其他用户的链接地址或私人标识。数据库 CI 99 项通过；独立查询网页随 main/docs 发布。

## V1.1.2 社区治理（正式发布准备）

已有 V1.1.1 数据库按文件名顺序执行尚未部署的第8至16份迁移；新项目按顺序执行全部迁移。维护者已确认本项目第1至16份均执行成功。第16份为最终审计新增的历史处罚权限保护，数据库450/450测试通过。无需重复执行。普通使用者不执行 SQL，不应从客户端取得私密服务密钥。

生产 GitHub Pages 来源为 main/docs。除原油猴认证回调地址外，Supabase Redirect URLs 精确加入 https://newbility.github.io/Steam_Library_Localization_Finder/admin/ ；本地维护者测试可加入 http://localhost:18765/admin/ 。仅授权管理角色能使用治理 RPC，不依靠隐藏网页限制权限。保留原 OAuth provider callback，不扩大通配范围。发布后分别核对公开页、管理页和油猴登录；禁止在生产真实用户上测试处罚。

相关文档：[使用说明](community-user-guide.md)、[管理手册](community-admin-guide.md)、[隐私与数据说明](privacy.md)、[最终审计](final-audit-v1.1.2.md)。数据库配额在事务内计数，失败事务会回滚计数；匿名共享配额不等于逐IP网关限流。实际云服务配置和日志、备份、恢复及容量应由维护者另行核对。
