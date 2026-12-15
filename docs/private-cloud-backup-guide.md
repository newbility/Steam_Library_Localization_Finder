# GitHub 私人云端备份使用教程

Steam 游戏汉化综合助手（Steam Localization Hub）· V1.1.2

私人云端备份是可选功能，默认关闭，与社区账号、社区公开登记和 Supabase 服务完全独立。无需开启社区共享即可使用私人备份。本功能同步个人项目记录、冲突历史及悬停预览偏好等，不自动上传完整游戏库；筛选条件留在本机。

## 1. 创建本人专用的私有仓库

1. 登录 GitHub，打开 [创建仓库](https://github.com/new)。
2. Owner 选择自己的个人账号，仓库名可填写 `SLH_Backup`。
3. Visibility 选择 **Private（私有）**，启用 Add README，初始化仓库。
4. 点击 Create repository。记下 `用户名/仓库名`，保持仓库为私有，不要使用公开源码仓库。

## 2. 创建最小权限的细粒度令牌

打开 [Fine-grained personal access tokens](https://github.com/settings/personal-access-tokens/new)。

- Token name：例如 Steam Localization Hub Backup。
- Expiration：选择合适的有效期，记录到期日期。
- Resource owner：自己的个人账号。
- Repository access：Only select repositories，仅选择上一步创建的私有备份仓库。
- Repository permissions：Contents 设置为 Read and write；Metadata 为 Read-only（通常自动选中）。不额外授予其他权限。

核对范围后生成 Token，立即妥善保管。令牌不会在 GitHub 页面再次完整显示，不要上传截图、发给他人或保存在公开文档中。若泄露，应立即撤销并重新生成。令牌与社区 GitHub OAuth 登录凭据不是一回事。

参考 [GitHub 仓库创建说明](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)、[GitHub 令牌管理说明](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)。

## 3. 在助手中配置

先使用「导出 / 备份」导出 JSON，保留独立本地副本。

1. 打开助手 → 设置 → GitHub 私人云端备份，也可从「导出 / 备份」进入。
2. 在仓库栏输入 `用户名/仓库名`。
3. 点击「配置 / 更换令牌并测试连接」，在浏览器原生输入框粘贴刚创建的 Token。输入框不遮蔽，切勿录屏或截图包含令牌的画面。
4. 核对连接状态。令牌仅由油猴本地保存，不写入导出文件，不发送至 Supabase 社区服务。

## 4. 首次同步与后续自动同步

首次点击「立即合并 / 同步」，阅读确认信息后操作。已有云端数据时先核对本地和云端项目，不要将同步理解为简单覆盖。首次手动确认后，按需点击「开启自动同步」。

自动同步设置与实际运行状态分开显示。查看最近成功同步时间、待同步状态及错误；关掉自动同步仍可手动同步。新设备使用同一 Steam 账号时，配置同一备份仓库及有效令牌，首次手动合并。建议先导出该设备的本地 JSON。

## 5. 历史备份与恢复

点击「历史备份」可查看最近30条备份文件提交。选择历史版本后，可下载历史 JSON，或恢复选中版本的项目。恢复只处理历史版本中存在的项目，不删除其他项目，不覆盖当前设置，恢复前的项目保留到冲突历史。恢复先作用于本地；若启用了自动同步，后续可能同步到云端。

## 6. 令牌过期、故障及断开

- 令牌失效时自动同步暂停；在原仓库重新配置有效令牌，可保留符合条件的原同步基线与自动同步偏好。
- 可使用「设置到期提醒日期」记录有效期；提醒只作参考，实际认证结果为准。
- 使用「同步诊断」核对最近错误分类、请求编号及冷却信息，避免反复重试。
- 「断开并删除本机凭据」只断开本机备份配置，并不等于撤销 GitHub 令牌或删除云端历史。若不再使用，应在 GitHub 令牌设置中撤销对应令牌。

## 7. 隐私与注意事项

备份是普通 JSON，没有额外客户端加密。请始终保持仓库为私有，勿存储密码等敏感内容；更改仓库可见性与同步存在竞态风险。历史提交可能保留旧内容。私人云端备份不受社区处罚影响，不需要在 Supabase 执行 SQL。建议同时定期保留本地 JSON 备份。

[返回项目首页](../README.md) · [隐私与数据说明](privacy.md)
