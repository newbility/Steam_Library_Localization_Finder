# GitHub 私人云端备份 · 图文使用教程

Steam 游戏汉化综合助手（Steam Localization Hub）· V1.1.2

私人云端备份默认关闭，与社区账号、公开登记和 Supabase 服务完全独立。无需开启社区共享即可使用。本功能同步个人项目记录、冲突历史及悬停预览偏好等，不自动上传完整游戏库；筛选条件留在本机。本文截图为操作示例，私人仓库信息已遮挡。

## 1. 创建本人专用的私有仓库

1. 登录 GitHub，打开 [创建仓库](https://github.com/new)。
2. Owner 选择自己的个人账号，Repository name 可填写 `SLH_Backup`。
3. Visibility 选择 **Private（私有）**，Add README 设置为 On，初始化仓库。
4. 点击 Create repository。

![创建私有仓库并初始化 README](screenshots/v1.1.2/17-create-private-repo.webp)

创建成功后核对 Private 标识和 README.md，记下 `用户名/仓库名`。必须保持私有，不能使用项目公开源码仓库。

![私有仓库创建成功](screenshots/v1.1.2/18-private-repo-created.webp)

## 2. 创建最小权限细粒度令牌

打开 [Fine-grained personal access tokens](https://github.com/settings/personal-access-tokens/new)。

- Token name：例如 Steam Localization Hub Backup。
- Resource owner：自己的个人账号。
- Expiration：选择适合的期限，记录到期日期；优先使用有限有效期。

![创建细粒度令牌并选择有效期](screenshots/v1.1.2/19-create-token.webp)

Repository access 选择 **Only select repositories**，只勾选上一步创建的私有备份仓库。不要选择 All repositories。

![仅授权指定的私有仓库](screenshots/v1.1.2/20-token-repository.webp)

在 Permissions 中点击 Add permissions，添加 **Contents**。

![添加 Contents 权限](screenshots/v1.1.2/21a-add-permission.webp)

核对权限：Contents 设置为 **Read and write**，Metadata 保持 **Read-only（Required）**，Account 权限不需要增加。点击 Generate token，妥善保管生成的令牌。

![Contents 读写、Metadata 只读](screenshots/v1.1.2/21b-token-permissions.webp)

**安全提醒：** GitHub 不会再次完整显示生成的令牌。不要把令牌发给他人、粘贴到 Issue 或教程截图中。若泄露应立即撤销并重新生成。令牌与社区 GitHub OAuth 登录凭据不是一回事。

参考 [GitHub 创建仓库说明](https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-new-repository)、[GitHub 令牌管理说明](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)。

## 3. 在助手中配置令牌并测试连接

先使用「导出 / 备份」导出 JSON，保留独立本地副本。打开助手 → 设置 → GitHub 私人云端备份，也可通过「导出 / 备份」进入。

![设置中的私人备份入口](screenshots/v1.1.2/15a-backup-entry.webp)

在仓库栏输入自己的 `用户名/仓库名`。点击「配置 / 更换令牌并测试连接」，在弹出的浏览器原生输入框粘贴刚生成的 Token，点击确定。

![空白令牌输入框，切勿截取填入令牌后的画面](screenshots/v1.1.2/22-token-prompt.webp)

输入框不遮蔽；切勿在填入令牌后录屏或截图。令牌仅由油猴本地保存，不写入导出文件，不发送至 Supabase 社区服务。若连接失败，先核对仓库所有者、Private 标识、令牌有效期和权限范围。

## 4. 首次同步与自动同步

连接成功后，首次点击「立即合并 / 同步」，阅读确认信息再确认。已有云端数据时先核对本地和云端记录，勿将同步理解为简单覆盖。首次手动确认后按需点击「开启自动同步」。

下面是已经开启自动同步并成功同步后的实机状态示例，并非首次确认画面。

![私人备份配置、同步按钮与自动同步就绪状态（仓库信息已遮挡）](screenshots/v1.1.2/15b-backup-settings.webp)

自动同步设置与实际运行状态分开显示。查看最近成功同步时间、待同步状态及错误；关闭自动同步后仍可手动同步。新设备使用同一 Steam 账号时，配置同一备份仓库及有效令牌，首次手动合并；建议先导出该设备的本地 JSON。

## 5. 历史备份与恢复

点击「历史备份」可查看最近30条备份文件提交。选择版本后可下载历史 JSON，或恢复选中版本的项目。

![历史版本选择及恢复](screenshots/v1.1.2/25-backup-history.webp)

恢复仅处理历史版本中存在的项目，不删除其他项目、不覆盖当前设置，恢复前的项目保留到冲突历史。恢复先作用于本地；若已开启自动同步，后续可能同步到云端。建议先下载历史 JSON 并保留当前本地备份。

## 6. 令牌过期、同步故障及断开

- 令牌失效时自动同步暂停；在原仓库重新配置有效令牌，可保留符合条件的原同步基线与自动同步偏好。
- 使用「设置到期提醒日期」记录有效期；提醒只作参考，实际认证结果为准。
- 使用「同步诊断」核对最近错误分类、请求编号及冷却信息，避免反复重试。
- 「断开并删除本机凭据」只断开本机备份配置，并不等于撤销 GitHub 令牌或删除云端历史。不再使用时应在 GitHub 令牌设置中撤销对应令牌。

## 7. 隐私与注意事项

备份是普通 JSON，没有额外客户端加密。务必保持仓库私有，勿存储密码等敏感内容；更改仓库可见性与同步存在竞态风险。历史提交可能保留旧内容。私人云备份不受社区处罚影响，不需要在 Supabase 执行 SQL。建议同时定期保留本地 JSON 备份。

[返回完整图文教程](tutorial.md) · [返回项目首页](../README.md) · [隐私与数据说明](privacy.md)
