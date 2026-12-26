# ds-price-clock

> [!WARNING]
> This project is no longer maintained. Prices may be out of date. See [DeepSeek’s official pricing](https://api-docs.deepseek.com/quick_start/pricing) for current rates.

A minimal clock for DeepSeek API peak / off-peak pricing: open the page and you instantly know **whether you are on peak or off-peak right now**, **how long until the next switch**, and **what the current price is**.

Static, zero dependency, no build step, no backend — just open `index.html`.

[简体中文](README.md) | **English**

**👉 Live: <https://waynegeng.github.io/ds-price-clock/>**

![license](https://img.shields.io/badge/license-MITNC--1.0-blue.svg)
![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)
![tests](https://img.shields.io/badge/tests-17%20passing-brightgreen.svg)

<table>
  <tr>
    <td><img src="docs/preview-en-peak-light.png" width="300" alt="Peak hours: red light, price table collapsed"></td>
    <td><img src="docs/preview-en-offpeak-dark.png" width="300" alt="Off-peak hours: green light, price table expanded"></td>
  </tr>
  <tr>
    <td align="center">Peak hours · red <span>｜</span> price table collapsed</td>
    <td align="center">Off-peak hours · green <span>｜</span> price table expanded</td>
  </tr>
</table>

## How peak hours are defined

Both the rules and the prices come from the official DeepSeek pricing page (captured 2026-09-21):

- English: <https://api-docs.deepseek.com/quick_start/pricing>
- 中文: <https://api-docs.deepseek.com/zh-cn/quick_start/pricing>

> Off-peak rates are half of the peak rates. Peak hours are 01:00 - 04:00 and 06:00 - 10:00 UTC, Monday through Friday, excluding Chinese public holidays. All other hours are off-peak, including weekends and Chinese public holidays in full.

The same thing in Beijing time (UTC+8), which is what this page computes internally: **weekdays 09:00–12:00 and 14:00–18:00, excluding Chinese public holidays**.

### Two things most tools get wrong

1. **The clock alone is not enough.** Weekends and Chinese public holidays are off-peak all day long. Many similar tools miss this, so 10:00 on a weekday during National Day week is shown as peak when it is actually off-peak.
2. **Make-up workdays that fall on a weekend are still off-peak.** The rule says "Monday through Friday"; a Saturday you have to work is still a Saturday on the calendar, so it is billed at off-peak rates all day. That is why this project only ships the list of *holidays* and never needs the list of make-up workdays.

## Features

- 🔴 peak lights up **red**, 🟢 off-peak lights up **green** — the accent colour, page title and favicon follow along; the light pulses gently while on peak
- Big countdown to the next price switch. It always counts in hours, so a weekend-long wait reads `63:00:00` instead of "2 d 15:00:00"
- Reads your timezone: shows Beijing time, your local time, and what the switch time means locally
- Reads your language: Simplified Chinese / Traditional Chinese / English are picked automatically, and the button in the top-right cycles them
- Shows live prices for `deepseek-flash` and `deepseek-v4-pro`, switchable between CNY and USD (both sets are transcribed from the official page, never converted at some exchange rate). The price table is collapsed by default, expands on click, and remembers your choice
- **No holiday maintenance**: the holiday calendar is fetched from public sources at runtime and cached for 24 hours; if the network is unavailable it silently falls back to a bundled snapshot
- All decisions are made in Beijing time (UTC+8), independent of the machine's timezone
- Light/dark follows the system, installable to a phone home screen (`manifest.webmanifest`), and works offline

## Usage

It is already deployed to GitHub Pages — just open <https://waynegeng.github.io/ds-price-clock/>.

To run it locally, double-click `index.html` (working from `file://` is fine), or serve the folder:

```powershell
npx serve .
```

Any static host (Cloudflare Pages, Netlify, S3, …) works: point it at the repository root, there is no build step.

### URL parameters (optional)

| Parameter | Effect | Example |
| --- | --- | --- |
| `lang` | Force the language: `zh-Hans` / `zh-Hant` / `en` | `?lang=en` |
| `cur` | Force the currency: `cny` / `usd` | `?cur=usd` |
| `tz` | Override the timezone, e.g. to see what time it is for someone else | `?tz=America/New_York` |
| `at` | Freeze time, handy for screenshots or reproducing an instant | `?at=2026-10-01T10:00:00+08:00` |
| `net` | Turn networking off and use the bundled snapshot only: `0` / `off` | `?net=0` |
| `price` | Initial state of the price table: `open` / `close` | `?price=open` |

Your language, currency and price-table choices are remembered in `localStorage`.

## Where the holiday data comes from

Peak hours exclude Chinese public holidays, so the page needs a list of holiday dates. To avoid maintaining it by hand every year, data is resolved in this order:

1. **Local cache** — each year is cached for 24 hours and does not need a request while fresh;
2. **Online** — each year independently tries jsDelivr (`cdn` / `fastly` / `gcore`) and then the GitHub raw URL. A missing year does not discard available data;
3. **Bundled snapshot** — if everything fails (offline, blocked, timeout) the copy in `holidays.js` is used and the page keeps working.

The footer always states where the data came from: `fetched online` / `cached locally` / `bundled snapshot`. New holiday data takes effect once available from a mirror, **without touching any code**. The offline snapshot covers through 2027; if a year has no holiday data the page falls back to the weekday rule and shows a yellow note.

Upstream data is [holiday-cn](https://github.com/NateScarlet/holiday-cn), whose source is the State Council holiday arrangement notice. To add a mirror, append an entry to `MIRRORS` in `holidays-remote.js` (earlier entries win).

Privacy: these are plain GET requests with no parameters, no identifiers, and nothing from the page is uploaded — but the data source can see your IP. Use `?net=0` if that bothers you.

## Project layout

```
index.html            page skeleton
style.css             styles (light/dark follows the system)
app.js                UI logic: timezone, language, countdown, price rendering
clock.js              core rules: peak detection and next switch (no DOM, unit tested)
holidays.js           bundled Chinese public holiday snapshot (offline fallback)
holidays-remote.js    runtime holiday updates: multi-mirror fallback + local cache
icon.svg              icon (also the favicon)
manifest.webmanifest  metadata for "add to home screen"
test.mjs              unit tests for the rules
docs/                 screenshots used by the READMEs
```

`clock.js` contains no DOM code on purpose, so the rules can be tested in Node:

## Tests

```powershell
node --test
```

Tests cover both peak windows' boundaries (09:00 / 12:00 / 14:00 / 18:00), weekends, make-up workdays that fall on a weekend, the Mid-Autumn and National Day holidays, the missing-data warning across a year boundary, "the same instant written in different timezones decides identically", the countdown format, and the online data parsing and mirror fallback rules.

The suite has also been run under `America/New_York`, `Asia/Tokyo`, `Europe/Berlin`, `Pacific/Kiritimati` and `UTC` with identical results.

## Maintenance

**When prices change**: edit `PRICING` in `clock.js` and update `PRICING.updated` with the date you captured them. The CNY and USD numbers are transcribed separately from the official page rather than converted. This is the only place that needs human attention, and prices change rarely.

**Holiday data**: nothing to do. The State Council publishes next year's arrangement around November, and the page picks it up within 24 hours. `holidays.js` is only an offline fallback, so it is fine for it to go stale — whenever the network works, online data wins. If you would rather not keep any holiday data in the repository at all, delete the `<script src="holidays.js">` line from `index.html`; the cost is that a first load without a network can only fall back to the "weekday" rule.

## Notes

This is a local display tool only: it never calls the DeepSeek API and never reports anything anywhere. It is not affiliated with DeepSeek. Prices and peak hours are governed by the official page — if the rules change, the official page is the source of truth.

## License

[MITNC-1.0](LICENSE) (MIT + NO CLAUDE) applies to original work by waynegeng from this revision onward. Section 2 defines the excluded parties and uses. Earlier versions retain their original terms. Third-party material remains under its own terms.

Holiday data adapted from [holiday-cn](https://github.com/NateScarlet/holiday-cn) retains its [MIT license and attribution](licenses/holiday-cn-MIT.txt).
