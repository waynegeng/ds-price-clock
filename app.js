/*!
 * ds-price-clock · 界面逻辑：时区 / 语言 / 倒计时 / 实时价格
 * 规则与价格全部来自 clock.js，这里只负责显示。
 */
(function () {
  'use strict';

  var C = window.DSClock;
  if (!C) return;

  var HOLIDAYS = window.DSHolidays || { data: {}, updated: null };
  var remote = window.DSHolidaysRemote || null;
  var calendar = C.makeCalendar(HOLIDAYS.data);
  // 节假日数据的来历：bundled（内置快照）/ network（在线获取）/ cache（本地缓存）
  var holidaysMeta = { mode: 'bundled', date: HOLIDAYS.updated || null };

  var STORE_LANG = 'ds-price-clock:lang';
  var STORE_CUR = 'ds-price-clock:cur';
  var STORE_PRICE = 'ds-price-clock:price';
  var TICK_MS = 200;
  var LANG_ORDER = ['zh-Hans', 'zh-Hant', 'en'];
  var BEIJING_TZ = ['Asia/Shanghai', 'Asia/Chongqing', 'Asia/Harbin', 'PRC'];

  var I18N = {
    'zh-Hans': {
      htmlLang: 'zh-Hans', locale: 'zh-CN', chip: '中', currency: 'cny',
      title: 'DeepSeek 峰谷时钟',
      peak: '高峰时段', offpeak: '空闲时段',
      toPeak: '距离高峰时段开始', toOff: '距离高峰时段结束',
      weekend: '周末 · 全天空闲', holiday: '法定节假日 · 全天空闲',
      before: '等待 09:00 进入高峰',
      lunch: '午间空档 12:00–14:00',
      night: '夜间时段 18:00–次日 09:00',
      beijing: '北京时间', local: '本地时间', bjShort: '北京', localShort: '本地',
      priceTable: '价格表', unitCny: '元 / 百万 tokens', unitUsd: '美元 / 百万 tokens',
      priceToggle: '点击展开 / 收起',
      cacheHit: '输入 · 缓存命中', cacheMiss: '输入 · 缓存未命中', output: '输出',
      colOff: '空闲', colPeak: '高峰',
      sourceLabel: '数据来源', colon: '：', sourceText: 'DeepSeek 官方价格页',
      holidayData: '节假日数据',
      holidayMode: { network: '在线获取', cache: '本地缓存', bundled: '内置快照' },
      updated: '更新于', day: '天',
      frozen: '已按 ?at= 冻结时间',
      missing: function (y) { return '缺少 ' + y + ' 年节假日数据，已按「工作日」估算'; },
      wd: ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
    },
    'zh-Hant': {
      htmlLang: 'zh-Hant', locale: 'zh-TW', chip: '繁', currency: 'cny',
      title: 'DeepSeek 峰谷時鐘',
      peak: '高峰時段', offpeak: '空閒時段',
      toPeak: '距離高峰時段開始', toOff: '距離高峰時段結束',
      weekend: '週末 · 全天空閒', holiday: '國定假日 · 全天空閒',
      before: '等待 09:00 進入高峰',
      lunch: '午間空檔 12:00–14:00',
      night: '夜間時段 18:00–次日 09:00',
      beijing: '北京時間', local: '本地時間', bjShort: '北京', localShort: '本地',
      priceTable: '價格表', unitCny: '元 / 百萬 tokens', unitUsd: '美元 / 百萬 tokens',
      priceToggle: '點擊展開 / 收起',
      cacheHit: '輸入 · 快取命中', cacheMiss: '輸入 · 快取未命中', output: '輸出',
      colOff: '空閒', colPeak: '高峰',
      sourceLabel: '資料來源', colon: '：', sourceText: 'DeepSeek 官方價格頁',
      holidayData: '假日資料',
      holidayMode: { network: '線上取得', cache: '本機快取', bundled: '內建快照' },
      updated: '更新於', day: '天',
      frozen: '已依 ?at= 凍結時間',
      missing: function (y) { return '缺少 ' + y + ' 年假日資料，已按「平日」估算'; },
      wd: ['週日', '週一', '週二', '週三', '週四', '週五', '週六']
    },
    'en': {
      htmlLang: 'en', locale: 'en-US', chip: 'EN', currency: 'usd',
      title: 'DeepSeek Peak-Hour Clock',
      peak: 'Peak hours', offpeak: 'Off-peak hours',
      toPeak: 'Time until peak hours', toOff: 'Time until off-peak hours',
      weekend: 'Weekend · off-peak all day', holiday: 'Public holiday · off-peak all day',
      before: 'Waiting for the 09:00 peak',
      lunch: 'Midday gap 12:00–14:00',
      night: 'Night 18:00 – next 09:00',
      beijing: 'Beijing time', local: 'Local time', bjShort: 'Beijing', localShort: 'Local',
      priceTable: 'Price table', unitCny: 'CNY / 1M tokens', unitUsd: 'USD / 1M tokens',
      priceToggle: 'Click to expand / collapse',
      cacheHit: 'Input · cache hit', cacheMiss: 'Input · cache miss', output: 'Output',
      colOff: 'Off-peak', colPeak: 'Peak',
      sourceLabel: 'Source', colon: ': ', sourceText: 'DeepSeek official pricing',
      holidayData: 'Holiday data',
      holidayMode: { network: 'fetched online', cache: 'cached locally', bundled: 'bundled snapshot' },
      updated: 'Updated', day: 'd',
      frozen: 'Time frozen via ?at=',
      missing: function (y) { return 'No holiday data for ' + y + ' — weekday rule assumed'; },
      wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    }
  };

  /* ---------------- 环境探测：语言 / 时区 / 币种 ---------------- */

  function query(name) {
    try {
      return new URLSearchParams(window.location.search).get(name);
    } catch (e) {
      return null;
    }
  }

  function storage(key, value) {
    try {
      if (value === undefined) return window.localStorage.getItem(key);
      window.localStorage.setItem(key, value);
    } catch (e) { /* 隐私模式下忽略 */ }
    return value;
  }

  function matchLang(tag) {
    if (!tag) return null;
    var t = String(tag).toLowerCase();
    if (t.indexOf('zh') === 0) {
      return /hant|tw|hk|mo/.test(t) ? 'zh-Hant' : 'zh-Hans';
    }
    if (t.indexOf('en') === 0) return 'en';
    return null;
  }

  function detectLang() {
    var candidates = [query('lang'), storage(STORE_LANG)];
    if (navigator.languages && navigator.languages.length) {
      candidates = candidates.concat(navigator.languages);
    }
    candidates.push(navigator.language, navigator.userLanguage);
    for (var i = 0; i < candidates.length; i++) {
      var hit = matchLang(candidates[i]);
      if (hit) return hit;
    }
    return 'en';
  }

  function detectCurrency(lang) {
    var q = (query('cur') || '').toLowerCase();
    if (q === 'cny' || q === 'rmb' || q === '¥' || q === 'yuan') return 'cny';
    if (q === 'usd' || q === '$' || q === 'dollar') return 'usd';
    var saved = storage(STORE_CUR);
    if (saved === 'cny' || saved === 'usd') return saved;
    return I18N[lang].currency;
  }

  function detectZone() {
    var q = query('tz');
    if (q) {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: q }).format(0);
        return q;
      } catch (e) { /* 非法时区，忽略 */ }
    }
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (e) {
      return 'UTC';
    }
  }

  function detectFreeze() {
    var at = query('at');
    if (!at) return null;
    // 地址栏里的 "+08:00" 经 URLSearchParams 解码后会变成空格，这里还原回来。
    at = at.trim().replace(/ (\d{2}:\d{2})$/, '+$1');
    var ms = Date.parse(at);
    return isNaN(ms) ? null : ms;
  }

  var lang = detectLang();
  var currency = detectCurrency(lang);
  var tz = detectZone();
  var frozen = detectFreeze();
  var isBeijingLocal = BEIJING_TZ.indexOf(tz) !== -1;

  /* ---------------- 时间格式化 ---------------- */

  var fmtCache = Object.create(null);

  function zoneFormatter(locale, zone, withWeekday) {
    var key = locale + '|' + zone + '|' + (withWeekday ? 1 : 0);
    if (fmtCache[key]) return fmtCache[key];
    var opts = {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    };
    if (withWeekday) opts.weekday = 'short';
    var fmt;
    try {
      fmt = new Intl.DateTimeFormat(locale, opts);
    } catch (e) {
      fmt = new Intl.DateTimeFormat(locale, { timeZone: 'UTC' });
    }
    fmtCache[key] = fmt;
    return fmt;
  }

  function zoneParts(fmt, epoch) {
    var out = {};
    fmt.formatToParts(epoch).forEach(function (p) {
      if (p.type !== 'literal') out[p.type] = p.value;
    });
    return out;
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function formatDuration(ms, t) {
    var total = Math.max(0, Math.round(ms / 1000));
    var s = total % 60;
    var m = Math.floor(total / 60) % 60;
    var h = Math.floor(total / 3600) % 24;
    var d = Math.floor(total / 86400);
    var clock = pad2(h) + ':' + pad2(m) + ':' + pad2(s);
    return d > 0 ? d + t.day + ' ' + clock : clock;
  }

  /* ---------------- 文案 ---------------- */

  // 节假日名称来自数据文件，统一为简体；繁体界面下做个简单映射。
  var HANT_NAMES = {
    '元旦': '元旦', '春节': '春節', '清明节': '清明節', '劳动节': '勞動節',
    '端午节': '端午節', '中秋节': '中秋節', '国庆节': '國慶節',
    '国庆节、中秋节': '國慶節、中秋節'
  };

  function holidayName(name, t) {
    if (!name) return '';
    if (lang === 'zh-Hant') return HANT_NAMES[name] || name;
    return name;
  }

  function reasonText(st, t) {
    if (st.day.kind === 'weekend') return t.weekend;
    if (st.day.kind === 'holiday') {
      return t.holiday + (st.day.holiday ? ' · ' + holidayName(st.day.holiday, t) : '');
    }
    // 高峰时段不再重复罗列作息区间，这一行留空。
    if (st.peak) return '';
    if (st.hour < C.PEAK_WINDOWS[0][0]) return t.before;
    if (st.hour >= C.PEAK_WINDOWS[0][1] && st.hour < C.PEAK_WINDOWS[1][0]) return t.lunch;
    return t.night;
  }

  function whenText(st, t) {
    var bj = C.beijingParts(st.next);
    var head = t.bjShort + ' ' + pad2(bj.month) + '-' + pad2(bj.day) + ' ' +
      t.wd[bj.weekday] + ' ' + bj.hhmm;
    if (isBeijingLocal) return head;
    var p = zoneParts(zoneFormatter(t.locale, tz, true), st.next);
    return head + ' · ' + t.localShort + ' ' +
      p.month + '-' + p.day + ' ' + p.weekday + ' ' + p.hour + ':' + p.minute;
  }

  function clocksText(now, t) {
    var bj = C.beijingParts(now);
    var out = t.beijing + ' ' + bj.ymd + ' ' + bj.hhmmss + ' ' + t.wd[bj.weekday];
    if (!isBeijingLocal) {
      var p = zoneParts(zoneFormatter(t.locale, tz, true), now);
      out += ' · ' + t.local + ' ' + p.year + '-' + p.month + '-' + p.day + ' ' +
        p.hour + ':' + p.minute + ':' + p.second + ' ' + p.weekday + ' (' + tz + ')';
    }
    return out;
  }

  /* ---------------- 渲染 ---------------- */

  var el = {};
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  var faviconLink = document.getElementById('favicon');
  var lastStaticSig = null;
  var lastPhaseSig = null;

  function collect() {
    ['brand', 'langBtn', 'curBtn', 'phase', 'note', 'countLabel', 'countValue',
      'countWhen', 'priceBox', 'priceSummary', 'price', 'clocks', 'source', 'warn'].forEach(function (id) {
      el[id] = document.getElementById(id);
    });
  }

  function setFavicon(color) {
    if (!faviconLink) return;
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
      '<circle cx="16" cy="16" r="13" fill="' + color + '"/></svg>';
    faviconLink.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  function renderPrices(isPeak, t) {
    var unit = currency === 'cny' ? t.unitCny : t.unitUsd;
    el.priceSummary.textContent = t.priceTable;
    el.priceSummary.title = t.priceToggle;
    var rows = [
      ['cacheHit', t.cacheHit],
      ['cacheMiss', t.cacheMiss],
      ['output', t.output]
    ];
    var html =
      '<caption>' + unit + '</caption>' +
      '<colgroup><col style="width:52%"><col style="width:24%"><col style="width:24%"></colgroup>' +
      '<thead><tr><th></th>' +
      '<th class="' + (isPeak ? '' : 'on') + '">' + t.colOff + '</th>' +
      '<th class="' + (isPeak ? 'on' : '') + '">' + t.colPeak + '</th></tr></thead>';

    C.PRICING.models.forEach(function (model) {
      html += '<tbody><tr class="group"><th colspan="3">' + model.name +
        '<span>' + model.version + '</span></th></tr>';
      rows.forEach(function (row) {
        var price = model[currency][row[0]];
        html += '<tr><th>' + row[1] + '</th>' +
          '<td class="' + (isPeak ? 'dim' : 'on') + '">' + price.off + '</td>' +
          '<td class="' + (isPeak ? 'on' : 'dim') + '">' + price.peak + '</td></tr>';
      });
      html += '</tbody>';
    });
    el.price.innerHTML = html;
  }

  function renderSource(t) {
    var url = lang === 'en' ? C.PRICING.source.en : C.PRICING.source.zh;
    var parts = [t.sourceLabel + t.colon + '<a href="' + url + '" target="_blank" rel="noopener">' +
      t.sourceText + '</a>'];
    parts.push(t.updated + ' ' + C.PRICING.updated);
    if (holidaysMeta.date) {
      parts.push(t.holidayData + t.colon + t.holidayMode[holidaysMeta.mode] +
        ' ' + holidaysMeta.date);
    }
    el.source.innerHTML = parts.join(' · ');
  }

  function renderWarn(st, t) {
    var messages = st.missingYears.map(t.missing);
    if (frozen !== null) messages.push(t.frozen);
    el.warn.textContent = messages.join(' · ');
    el.warn.hidden = messages.length === 0;
  }

  function render() {
    var t = I18N[lang];
    var now = frozen === null ? Date.now() : frozen;
    var st = C.statusAt(now, calendar);
    var isPeak = st.peak;

    document.body.classList.toggle('peak', isPeak);
    document.body.classList.toggle('off', !isPeak);

    el.phase.textContent = isPeak ? t.peak : t.offpeak;
    var note = reasonText(st, t);
    el.note.textContent = note;
    el.note.hidden = note === '';
    el.countLabel.textContent = isPeak ? t.toOff : t.toPeak;
    el.countValue.textContent = formatDuration(st.remaining, t);
    el.countWhen.textContent = whenText(st, t);
    el.clocks.textContent = clocksText(now, t);
    el.curBtn.textContent = currency === 'cny' ? '¥' : '$';
    el.langBtn.textContent = t.chip;

    var staticSig = lang + '|' + currency + '|' + (isPeak ? 'p' : 'o');
    if (staticSig !== lastStaticSig) {
      lastStaticSig = staticSig;
      renderPrices(isPeak, t);
      renderSource(t);
      renderWarn(st, t);
    }

    if (staticSig !== lastPhaseSig) {
      lastPhaseSig = staticSig;
      document.title = (isPeak ? t.peak : t.offpeak) + ' · ' + t.title;
      document.documentElement.lang = t.htmlLang;
      el.brand.textContent = t.title;
      setFavicon(isPeak ? '#ff453a' : '#2fd35c');
      if (themeMeta) themeMeta.content = isPeak ? '#ff453a' : '#2fd35c';
    }
  }

  function rerender() {
    lastStaticSig = null;
    lastPhaseSig = null;
    render();
  }

  /* ---------------- 节假日数据：在线更新（失败就用内置快照） ---------------- */

  var REFRESH_INTERVAL = 60 * 60 * 1000;
  var lastRefreshAt = 0;

  function offlineByChoice() {
    var net = (query('net') || '').toLowerCase();
    return net === '0' || net === 'off' || net === 'false';
  }

  function refreshHolidays(force) {
    if (!remote || offlineByChoice()) return;
    if (!force && Date.now() - lastRefreshAt < REFRESH_INTERVAL) return;
    lastRefreshAt = Date.now();

    var thisYear = C.beijingParts(Date.now()).year;
    remote.load([thisYear, thisYear + 1]).then(function (result) {
      var merged = {};
      Object.keys(HOLIDAYS.data).forEach(function (year) {
        merged[year] = Object.assign({}, HOLIDAYS.data[year]);
      });
      Object.keys(result.data).forEach(function (year) {
        // 上游对尚未公布的年份会返回空列表，这种情况保留本地已有数据
        if (Object.keys(result.data[year]).length) merged[year] = result.data[year];
      });
      calendar = C.makeCalendar(merged);
      holidaysMeta = {
        mode: result.fromCache ? 'cache' : 'network',
        date: C.beijingParts(result.fetchedAt).ymd
      };
      rerender();
    }).catch(function () {
      // 离线或数据源都不可用：继续用内置快照，界面不报错
    });
  }

  function bind() {
    // 价格表默认收起，记住用户的选择；?price=open / ?price=close 可强制指定
    var priceParam = (query('price') || '').toLowerCase();
    el.priceBox.open = priceParam
      ? priceParam === 'open' || priceParam === '1'
      : storage(STORE_PRICE) === 'open';
    el.priceBox.addEventListener('toggle', function () {
      storage(STORE_PRICE, el.priceBox.open ? 'open' : 'closed');
    });

    el.langBtn.addEventListener('click', function () {
      lang = LANG_ORDER[(LANG_ORDER.indexOf(lang) + 1) % LANG_ORDER.length];
      storage(STORE_LANG, lang);
      rerender();
    });
    el.curBtn.addEventListener('click', function () {
      currency = currency === 'cny' ? 'usd' : 'cny';
      storage(STORE_CUR, currency);
      rerender();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        render();
        refreshHolidays();
      }
    });
  }

  collect();
  bind();
  render();
  refreshHolidays();
  window.setInterval(render, TICK_MS);
  // 页面长期开着时，最多每小时检查一次数据源（命中缓存则不发请求）
  window.setInterval(refreshHolidays, 15 * 60 * 1000);
})();
