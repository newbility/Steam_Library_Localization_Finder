# V1.1.2 Greasy Fork 渠道验收

Steam 游戏汉化综合助手 / Steam Localization Hub

验收日期：2026-12-15。脚本 ID：611026。

- GitHub 正式发布：[v1.1.2](https://github.com/newbility/Steam_Library_Localization_Finder/releases/tag/v1.1.2)
- Greasy Fork 正式发布：[脚本页面](https://greasyfork.org/zh-CN/scripts/611026)
- 分发源码：[greasy-fork 分支](https://github.com/newbility/Steam_Library_Localization_Finder/tree/greasy-fork)

## 维护者实机验收（7/7）

| 项目 | 结果 |
|---|---|
| Greasy Fork 安装及脚本启动正常 | 通过 |
| 个人及家庭游戏库正常读取 | 通过 |
| 原有汉化项目记录正常读取或恢复 | 通过 |
| 组合筛选及汉化补丁查询正常 | 通过 |
| 社区账号登录及公开查询正常 | 通过 |
| 私人云端备份重新配置后正常 | 通过 |
| 版本 / 更新页面正确显示 Greasy Fork 版 | 通过 |

以上为维护者实际提交的验收结果；不扩展为未测试的其他场景。

## 自动化与线上核验

- GitHub Actions 49585931806：test、release、greasyfork 三个任务均成功。
- 线上 Greasy Fork 版本与 GitHub 分发版均为 1.1.2；程序正文核对一致。元数据差异为 Greasy Fork 添加的 @downloadURL、@updateURL。
- 首次提交缺少英文描述的问题已修正，构建过程检查本地化名称对应的描述。
- GitHub main 为唯一源码来源；正式 Release 通过测试后自动生成 greasy-fork 分发分支。该渠道采用平台更新机制，原 GitHub 安装标识不变。
- Greasy Fork 自动同步已配置，维护者确认 Webhook 已添加。实际 Webhook push 投递及下一版本自动同步尚未独立验证；不为验收额外发布无意义版本。
- 双渠道切换前先导出 JSON，禁用旧脚本，必要时重新配置社区登录及私人备份凭据；避免同时运行两份脚本。

## 结论

当前 V1.1.2 双渠道已发布，Greasy Fork 实机验收通过。无需新增数据库迁移或修改版本号。后续正式版本发布时核对 Webhook 投递、分发文件与 Greasy Fork 同步结果。宣传可使用当前正式版及既有图文教程，不将未验证的跨账号治理、生产配置或未来同步场景宣称为已验收。
