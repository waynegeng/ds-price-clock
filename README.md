# ds-price-clock

> [!WARNING]
> 本项目已停止维护，价格信息可能已过时，请以 [DeepSeek 官方定价](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)为准。

**简体中文** | [English](README.en.md)

极简的 DeepSeek 峰谷时钟：打开一个网页，就知道**现在算高峰还是空闲**、**距离切换还有多久**、**当前价格是多少**。

纯静态、零依赖、无构建、无后端 —— 直接打开 `index.html` 就能用。

**👉 在线使用：<https://waynegeng.github.io/ds-price-clock/>**

![license](https://img.shields.io/badge/license-MITNC--1.0-blue.svg)
![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)
![tests](https://img.shields.io/badge/tests-17%20passing-brightgreen.svg)

<table>
  <tr>
    <td><img src="docs/preview-peak-light.png" width="300" alt="高峰时段：红灯，价格表默认收起"></td>
    <td><img src="docs/preview-offpeak-dark.png" width="300" alt="空闲时段：绿灯，展开价格表"></td>
  </tr>
  <tr>
    <td align="center">高峰时段 · 红 <span>｜</span> 价格表默认收起</td>
    <td align="center">空闲时段 · 绿 <span>｜</span> 展开价格表</td>
  </tr>
</table>

## 判定规则

规则与价格全部来自 DeepSeek 官方价格页（2026-09-21 抓取）：

- 中文 <https://api-docs.deepseek.com/zh-cn/quick_start/pricing>
- 英文 <https://api-docs.deepseek.com/quick_start/pricing>

> 空闲时段价格为高峰时段价格的一半。北京时间周一至周五（不含中国法定节假日）9:00 - 12:00、14:00 - 18:00 为高峰时段；其余时段，包括周末及中国法定节假日全天均为空闲时段。

### 两条容易踩坑的地方

1. **不能只看钟点。** 周末和中国法定节假日全天都是空闲价，很多同类工具漏掉了这一条 —— 国庆假期里的工作日上午 10 点其实是空闲价。
2. **调休补班的周末仍算空闲。** 官方规则写的是「周一至周五」，补班的周六周日在日历上依然是周末，全天按空闲价。所以本项目只收录「放假日」，不需要补班日数据。

## 功能

- 🔴 高峰亮**红灯**、🟢 空闲亮**绿灯**，整页强调色、页面标题和 favicon 一起变；高峰时灯有轻微呼吸动画
- 大号倒计时到下一次价格切换；一律按小时累加，跨越周末/假期会显示成 `63:00:00` 这样，不折算成天
- 读取浏览器时区：同时给出北京时间、本地时间，以及切换时刻在本地是几点
- 读取浏览器语言：简体中文 / 繁体中文 / English 自动切换，右上角按钮可手动轮换
- 显示 `deepseek-flash` 与 `deepseek-v4-pro` 的实时价格，人民币 / 美元可切换（两套数字都抄自官方页面，不做汇率换算）；价格表默认收起，点标题展开，展开状态会被记住
- **节假日数据不用维护**：运行时自动从公共数据源拉取最新安排，缓存 24 小时；离线或数据源不可用时自动退回内置快照
- 判定始终以北京时间（UTC+8）为准，与运行环境时区无关
- 深/浅色跟随系统，可加到手机桌面（含 `manifest.webmanifest`），离线也能打开

## 使用

已经部署在 GitHub Pages 上，直接打开即可：<https://waynegeng.github.io/ds-price-clock/>

想在本地跑，直接双击 `index.html`（`file://` 也能正常工作），或起一个静态服务器：

```powershell
npx serve .
```

换到 Cloudflare Pages / 任意静态托管时，把仓库根目录当作站点目录即可，不需要任何构建步骤。

### URL 参数（可选）

| 参数 | 作用 | 示例 |
| --- | --- | --- |
| `lang` | 强制语言：`zh-Hans` / `zh-Hant` / `en` | `?lang=en` |
| `cur` | 强制币种：`cny` / `usd` | `?cur=usd` |
| `tz` | 覆盖时区，用于查看「别人那边几点」 | `?tz=America/New_York` |
| `at` | 冻结时间，便于截图或复现某个时刻 | `?at=2026-10-01T10:00:00+08:00` |
| `net` | 关掉联网，只用内置快照：`0` / `off` | `?net=0` |
| `price` | 指定价格表初始状态：`open` / `close` | `?price=open` |

手动选择的语言、币种、价格表展开状态都会记在 `localStorage` 里。

## 节假日数据从哪来

高峰判定要「排除中国法定节假日」，所以需要一张放假日期表。为避免每年手动更新，页面按下面的顺序取数：

1. **本地缓存**：每个年份分别缓存 24 小时，该年份缓存有效时不发请求；
2. **在线获取**：各年份独立尝试 jsDelivr（`cdn` / `fastly` / `gcore` 三个域名）和 GitHub 原始地址，成功的年份写入缓存；未公布的年份不会影响已有数据；
3. **内置快照**：全部失败（离线、被墙、超时）时用 `holidays.js` 里那份，界面照常工作。

页面底部会写明这一行数据的来历：`在线获取` / `本地缓存` / `内置快照`。新一年的放假数据在镜像可用后会自动生效，**不需要改代码**；离线快照目前覆盖到 2027 年。没有节假日数据的年份会按「工作日」估算，并给出黄色提示。

数据上游是 [holiday-cn](https://github.com/NateScarlet/holiday-cn)，原始出处是国务院办公厅的节假日安排通知。想加国内镜像，在 `holidays-remote.js` 的 `MIRRORS` 里追加一项即可（数组里越靠前越优先）。

隐私：请求就是普通的 GET，不带参数、不带标识，也不上传页面上的任何信息；但数据源能看到你的 IP。介意就用 `?net=0` 关掉联网。

## 文件结构

```
index.html            页面骨架
style.css             样式（深/浅色跟随系统）
app.js                界面逻辑：时区、语言、倒计时、价格渲染
clock.js              核心规则：峰谷判定与下一次切换（无 DOM，可单测）
holidays.js           中国法定节假日内置快照（离线兜底）
holidays-remote.js    节假日数据在线更新：多源回退 + 本地缓存
icon.svg              图标（同时作为 favicon）
manifest.webmanifest  加到手机桌面的元数据
test.mjs              规则单元测试
docs/                 README 用到的预览图
```

## 测试

```powershell
node --test
```

测试覆盖两个高峰区间的边界（09:00 / 12:00 / 14:00 / 18:00）、周末、调休补班的周末、中秋/国庆长假、跨年缺数据提示、「同一时刻用不同时区写法结果一致」、倒计时格式，以及在线数据的解析规则与多源回退。这套测试也在 `America/New_York`、`Asia/Tokyo`、`Europe/Berlin`、`Pacific/Kiritimati`、`UTC` 五种 `TZ` 环境下跑过，结果一致。

## 维护

**价格变了**：改 `clock.js` 里的 `PRICING`，并在 `PRICING.updated` 记下抓取日期。人民币和美元两套数字都来自官方页面，是分别抄录的原始值。这是唯一需要人工维护的地方 —— 价格变动频率很低，官方页面也会公告。

**节假日数据**：不需要维护。国务院一般在上一年的 11 月前后发布次年安排，页面会在 24 小时内自动取到。`holidays.js` 只是离线兜底，长期不更新也没关系，联网正常时永远以在线数据为准。如果你希望仓库里完全不存任何节假日数据，删掉 `index.html` 里的 `<script src="holidays.js">` 那一行即可，代价是首次加载若断网就只能按「工作日」估算。

## 说明

本项目只是本地计算的展示工具，不调用 DeepSeek 接口、不上报任何数据，与 DeepSeek 官方无关联。价格与时段以官方页面为准；如官方规则调整，请以官方页面为最终依据。

## License

自本次修订起，waynegeng 的原创部分采用 [MITNC-1.0](LICENSE)（MIT + NO CLAUDE）。排除对象及使用限制见第 2 条。历史版本沿用原许可，第三方内容按各自条款使用。

节假日数据整理自 [holiday-cn](https://github.com/NateScarlet/holiday-cn)，保留[原 MIT 许可和署名](licenses/holiday-cn-MIT.txt)。
