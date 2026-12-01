<div align="center">

# 四级记忆 · 每日单词小助手

**6516 词 CET-4 词库 · 每天 50 个 · 乱序背诵 · 错词只加不减 · 导出 Word**

[![Android](https://img.shields.io/badge/Android-5.0%2B-3DDC84?logo=android&logoColor=white)](#安装)
[![APK](https://img.shields.io/badge/APK-237%20KB-success)](#安装)
[![PWA](https://img.shields.io/badge/PWA-可装到主屏-5A0FC8)](#在浏览器里直接跑)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

<img src="docs/screenshot.png" width="330" alt="四级记忆首页截图">

</div>

---

## 这是什么

一个只干一件事的背单词 App：**每天 50 个四级词，乱序出现，背完打卡，不会的自动进错词本，随时能导出成 Word 打印出来**。

没有花哨的课程包、没有排行榜、没有"再学 3 分钟送 10 个钻石"。打开就是今天的 50 个词，背完就关掉。

词库 **6516 条**，按考频分 4 级：核心必考 / 高频常考 / 常考一般 / 认知拓展。释义带词性，部分词条带例句。

## 功能

**背单词**

- 每天目标可选 50 / 100 / 150 / 200 / 300 个，随时改
- **乱序**出现，每天都不同；刷完可以 `🔀 重新打乱` 剩下的词
- 三步节奏：看单词 → 自己先想 → 点「我会了 / 还不会」→ **第一次一定先给你看中文** → 再点一次同一个按钮才翻下一个（防止手滑刷过）
- 点小喇叭 `🔊` 听发音（系统朗读 / 在线发音，可切换）
- 连续打卡天数、已掌握数、小星星奖励

**错词本**

- 点了"还不会"的词自动入池，`待复习 / 已掌握` 两态可筛
- **错词只加不减**：答对后变绿色"已掌握"，但不会从错词本里消失 —— 错过的词，永远值得再看一眼
- 「复习已掌握单词」把绿词再过一遍，又想不起来就自动回到"待复习"

**导出与备份**

- 导出今天 / 全部 / 已掌握 / 不会的单词成 **Word（.docx）** —— 纯前端生成，手机上有 WPS 就能直接打开打印
- 学习记录导出为几 KB 的 `.json`，蓝牙 / 数据线 / 微信传给另一台设备后导入，**两边合并计算**，不会丢进度
- 可开启"退出时自动备份"

**其它**

- 词库浏览：按"全部 / 今天学会 / 已掌握"筛，按字母或 1–4 级排序，支持搜索（带最近搜索记录、可一键清空）
- 每页 50 / 100 / 200 条可切
- 提醒时间设置（18:00–21:00），到点没背完，打开 App 就提醒
- 下拉刷新进度；PWA 可"添加到主屏幕"，离线也能开

## 词库构成

| 等级 | 含义 | 数量级 |
| --- | --- | --- |
| 1 | 核心必考（最高频） | 最核心的一批，先啃这里 |
| 2 | 高频常考 | 真题里反复出现 |
| 3 | 常考一般 | 认识即可，看到不慌 |
| 4 | 认知拓展 | 拔高与阅读词汇 |

合计 **6516 条**，格式为 `单词 | 等级 | 词性释义（可选例句）`，见 `app/words.js` 文件头注释，加词直接照格式补一行。

## 安装

1. 下载 [`apk/cet4-memo-v1.0.apk`](apk/cet4-memo-v1.0.apk)（237 KB）

> 也可以直接在 [Releases](https://github.com/zbzxqwq/cet4-memo\README.md/releases) 页面下载最新安装包。
2. 手机上安装，允许"安装未知来源应用"
3. 打开即用；首次进入建议在「设置」里把**每天学习数量**调成自己吃得消的数字

要求 Android 5.0+（`minSdkVersion 21`，`targetSdkVersion 29`）。
权限说明：`INTERNET`（在线发音）、`ACCESS_NETWORK_STATE`（判断在线/离线）、
`READ/WRITE_EXTERNAL_STORAGE`（把导出的 Word / 备份文件存到手机）、`VIBRATE`、`WAKE_LOCK`（背单词时不自动锁屏）。

## 在浏览器里直接跑

```bash
git clone https://github.com/zbzxqwq/cet4-memo.git
cd cet4-memo/app
python -m http.server 8000   # 打开 http://localhost:8000
```

因为有 `fetch` / Service Worker，用本地服务打开体验最完整；Chrome / Edge 地址栏右侧可以直接「安装」成桌面应用。

## 项目结构

```
.
├── app/
│   ├── index.html          # 页面骨架
│   ├── app.js              # 全部业务逻辑（学习流程、错词、统计、导出、备份）
│   ├── words.js            # 词库（6516 条，文本格式）
│   ├── manifest.json       # PWA 清单
│   ├── sw.js               # Service Worker（离线缓存）
│   ├── favicon.png
│   ├── icon-192.png
│   └── icon-512.png
├── apk/
│   └── cet4-memo-v1.0.apk
├── docs/
│   └── screenshot.png
├── LICENSE
└── README.md
```

## 技术实现

- **原生 JS，零依赖零构建**：整个 App 就是 `index.html + app.js + words.js`，没有框架、没有 npm。
- **词库是纯文本**：`words.js` 里一行一个词 `word|等级|释义`，解析一次进内存；改词库不需要动逻辑代码。
- **`.docx` 纯前端生成**：没有引入任何库，手写 OOXML + ZIP（store 方式、不压缩），拼出 `word/document.xml` 再触发下载 —— 所以导出的文件是真 Word 能打开的 `.docx`，不是改后缀的 HTML。
- **PWA 离线**：`sw.js` 把 `index.html / app.js / words.js / manifest.json / 图标` 全部预缓存，断网也能开；改了页面记得把 `CACHE` 版本号 +1。
- **持久化**：`localStorage` 键 `cet4_memo_v1`（学习进度、错词、设置），`cet4_memo_autobackup`（自动备份快照）。
- **Android 壳**：`WebView` 加载 `file:///android_asset/index.html`，开启 JS / DOM Storage / FileAccess。

数据结构（`localStorage` 里大致长这样）：

```js
{
  done: { "abandon": 1700000000000 },   // 已掌握：词 -> 首次掌握时间
  wrong: { "abandon": { n: 2, first: "2026-11-30" } }, // 错词：次数 + 首次记错日期
  today: { date: "2026-12-01", queue: [...], pos: 12 },
  setting: { daily: 50, remind: "19:00", voice: "auto" }
}
```

## 数据与隐私

- 词库与进度都在本地：安装包内 + `localStorage`，**没有任何服务器，没有账号体系，不上传学习数据**。
- 唯一会用网络的地方是「在线发音」（可切回系统朗读，那就是纯离线）。
- 导出的 `.docx` / `.json` 由你自己决定发给谁。

## 免责声明

- 词库整理自公开的四级词汇表，释义为便于记忆的简化写法，**仅供个人学习**，不作考试依据。
- 释义、等级划分存在主观成分，发现错误欢迎提 PR 修正。
- "CET-4 / 四级" 指大学英语四级考试，本项目与考试主办机构无任何关系。

## 贡献

- 补词：在 `app/words.js` 里按 `单词|等级|词性.释义；释义/词性.释义` 加一行。
- 改功能：直接改 `app/app.js`，没有构建步骤，改完刷新即可；提 PR 前记得把 `sw.js` 的 `CACHE` 版本号加一。

## License

[MIT](LICENSE) © 2026 石家乐 (zbzxqwq)
