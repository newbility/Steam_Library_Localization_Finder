# Steam 游戏库汉化筛选助手

Steam Library Localization Finder · V1.0.5

将个人游戏库和 Steam 家庭共享游戏库合并，以列表方式筛选无官方中文、未收录汉化补丁的游戏，辅助挑选汉化项目。

## 安装与自动更新

1. 安装 [Tampermonkey](https://www.tampermonkey.net/) 浏览器扩展。
2. [一键安装 / 更新正式版](https://raw.githubusercontent.com/newbility/Steam_Library_Localization_Finder/main/steam-library-localization-finder.user.js)。
3. 登录 Steam 网页，打开 [Steam 家庭管理](https://store.steampowered.com/account/familymanagement)，点击右下角「游戏汉化筛选」。
4. 在 Tampermonkey 设置中启用脚本更新检查；也可在筛选面板点击「版本 / 更新」检查版本。V1.0.2 用户可原位更新，无需删除旧脚本；建议先导出 JSON 备份。

## 功能

- 合并个人与家庭游戏库，按 AppID 去重；保留正式游戏及 Mod，排除 DLC、试玩版、软件和工具等。
- 官方语言、汉化补丁、来源、评价、发行日期、标签等组合筛选（标签空格分隔、支持引号短语；支持语言弹窗多选，筛选区可折叠）；默认无简中、无繁中、汉化索引未收录、未处理，不限其他语言。
- 名称及封面悬停预览、静音视频和截图。
- 待汉化、汉化中、待测试、已完成、已发布、已忽略等状态，备注及项目链接，CSV 导出、JSON 备份。
- 本地 IndexedDB 缓存。游戏库打开时同步，正常商店信息缓存 7 天，失败按分类退避；汉化索引打开时及面板开启期间每 30 分钟检查。
- 汉化索引使用 [steam-patch-badge](https://github.com/lanlanLZ/steam-patch-badge) 的在线数据，源自 [SteamPatchLibrary](https://gitlab.com/wknet1988/steampatchlibrary)，支持多源切换。索引未收录不等于不存在补丁，语言未知不等于无中文。

## 实际界面截图（V1.0.5）

### 游戏汉化筛选入口

打开 Steam 家庭管理页面后，点击右下角的「游戏汉化筛选」。

![游戏汉化筛选入口](docs/screenshots/launch-button.webp)

### 游戏库与组合筛选

合并个人库与家庭共享库，按官方语言、汉化索引等条件筛选。

![游戏库与组合筛选](docs/screenshots/library-overview.webp)

### 汉化补丁详情

查看已收录的汉化补丁及来源。

![汉化补丁详情](docs/screenshots/patch-details.webp)

### 汉化项目管理

设置项目状态、备注和发布链接。

![汉化项目管理](docs/screenshots/project-edit.webp)

## 隐私与限制

游戏库、汉化计划及缓存存于浏览器本地；脚本读取 Steam 网页登录会话所能访问的数据，不要求输入账号密码，不上传个人游戏库到本项目。Steam 内部接口可能调整，下架、锁区或缺少元数据的游戏可能无法核实。脚本不下载或安装汉化补丁。上游索引的发布及 CDN 缓存可能影响同步时效。

## 开发与反馈

运行 `node --check steam-library-localization-finder.user.js` 与 `node tests/test.js` 进行静态及逻辑测试。模拟测试不等于真实 Steam 登录环境验收。

[更新日志](CHANGELOG.md) · [问题反馈](https://github.com/newbility/Steam_Library_Localization_Finder/issues) · [历史版本](https://github.com/newbility/Steam_Library_Localization_Finder/releases)

## 许可与免责

- 代码采用 MIT 许可。
- 补丁索引的数据来自 SteamPatchLibrary，版权归原作者
- 第三方补丁索引、补丁文件、Steam 媒体资源归各自权利人所有。本项目并非 Valve 官方产品。
