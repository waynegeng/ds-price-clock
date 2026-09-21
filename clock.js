/*!
 * ds-price-clock · 核心规则（零依赖、无 DOM，可在 Node 里直接单测）
 *
 * 规则来源：DeepSeek 官方价格页（2026-09-21 抓取）
 *   中文 https://api-docs.deepseek.com/zh-cn/quick_start/pricing
 *   英文 https://api-docs.deepseek.com/quick_start/pricing
 *
 * 官方原文：「空闲时段价格为高峰时段价格的一半。北京时间周一至周五（不含中国法定节假日）
 * 9:00 - 12:00、14:00 - 18:00 为高峰时段；其余时段，包括周末及中国法定节假日全天均为空闲时段。」
 *
 * 两条容易写错的地方（很多老项目就错在这里）：
 *   1. 高峰只在工作日，周末与法定节假日全天都是空闲价，不能只看钟点。
 *   2. 调休补班的周末虽然是「上班日」，但仍是周末 → 全天按空闲价。
 */
(function (global, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (global) global.DSClock = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SECOND = 1000;
  var MINUTE = 60 * SECOND;
  var HOUR = 60 * MINUTE;
  var DAY = 24 * HOUR;

  // 中国自 1991 年起不再实行夏令时，Asia/Shanghai 恒为 UTC+8，
  // 因此北京时间可以用固定偏移做算术，不受运行环境时区影响。
  var BEIJING_OFFSET = 8 * HOUR;

  // 高峰区间 [开始小时, 结束小时)，北京时间。
  var PEAK_WINDOWS = [[9, 12], [14, 18]];

  var PRICING = {
    updated: '2026-09-21',
    source: {
      zh: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing',
      en: 'https://api-docs.deepseek.com/quick_start/pricing'
    },
    models: [
      {
        id: 'flash',
        name: 'deepseek-flash',
        version: 'DeepSeek-V4.1-Flash',
        cny: {
          cacheHit: { off: '0.02', peak: '0.04' },
          cacheMiss: { off: '1', peak: '2' },
          output: { off: '4', peak: '8' }
        },
        usd: {
          cacheHit: { off: '0.003', peak: '0.006' },
          cacheMiss: { off: '0.15', peak: '0.3' },
          output: { off: '0.6', peak: '1.2' }
        }
      },
      {
        id: 'pro',
        name: 'deepseek-v4-pro',
        version: 'DeepSeek-V4-Pro-0813',
        cny: {
          cacheHit: { off: '0.15', peak: '0.3' },
          cacheMiss: { off: '4.5', peak: '9' },
          output: { off: '13.5', peak: '27' }
        },
        usd: {
          cacheHit: { off: '0.022', peak: '0.044' },
          cacheMiss: { off: '0.66', peak: '1.32' },
          output: { off: '1.98', peak: '3.96' }
        }
      }
    ]
  };

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /**
   * 倒计时格式化：一律用「时:分:秒」，超过 24 小时也照常累加小时
   * （周五 18:00 → 周一 09:00 显示 63:00:00，长假前可能到三位数小时）。
   */
  function formatDuration(ms) {
    var total = Math.max(0, Math.round(ms / SECOND));
    var seconds = total % 60;
    var minutes = Math.floor(total / 60) % 60;
    var hours = Math.floor(total / 3600);
    return pad2(hours) + ':' + pad2(minutes) + ':' + pad2(seconds);
  }

  /**
   * 把 holidays.js 的原始数据编译成查询表。
   * @param {Object} data 形如 { "2026": { "2026-10-01": "国庆节" } }
   */
  function makeCalendar(data) {
    var names = Object.create(null);
    var years = [];
    var src = data || {};
    Object.keys(src).forEach(function (year) {
      var map = src[year] || {};
      var dates = Object.keys(map);
      if (dates.length) years.push(Number(year));
      dates.forEach(function (date) {
        names[date] = map[date];
      });
    });
    return {
      years: years,
      hasYear: function (year) {
        return years.indexOf(Number(year)) !== -1;
      },
      isHoliday: function (ymd) {
        return Object.prototype.hasOwnProperty.call(names, ymd);
      },
      holidayName: function (ymd) {
        return names[ymd] || null;
      }
    };
  }

  /** 把「北京时间日序号」转成日期各部分（无夏令时，可直接取整）。 */
  function dateOfDayIndex(index) {
    var d = new Date(index * DAY);
    var year = d.getUTCFullYear();
    var month = d.getUTCMonth() + 1;
    var day = d.getUTCDate();
    return {
      index: index,
      year: year,
      month: month,
      day: day,
      weekday: d.getUTCDay(),
      ymd: year + '-' + pad2(month) + '-' + pad2(day)
    };
  }

  /** 某个时间点落在北京时间的哪一个自然日。 */
  function dayIndexOf(epoch) {
    return Math.floor((epoch + BEIJING_OFFSET) / DAY);
  }

  /** 北京时间某一天 00:00 对应的 UTC 毫秒数。 */
  function startOfDayIndex(index) {
    return index * DAY - BEIJING_OFFSET;
  }

  /** 由北京时间「墙上时间」构造 UTC 毫秒数，与运行环境时区无关。 */
  function epochOfBeijing(year, month, day, hour, minute, second) {
    return Date.UTC(
      year,
      month - 1,
      day,
      hour || 0,
      minute || 0,
      second || 0
    ) - BEIJING_OFFSET;
  }

  /** 北京时间所在日 + 当天已过毫秒数。 */
  function beijingParts(epoch) {
    var index = dayIndexOf(epoch);
    var date = dateOfDayIndex(index);
    var sinceMidnight = epoch - startOfDayIndex(index);
    date.sinceMidnight = sinceMidnight;
    date.hour = Math.floor(sinceMidnight / HOUR);
    date.minute = Math.floor(sinceMidnight / MINUTE) % 60;
    date.second = Math.floor(sinceMidnight / SECOND) % 60;
    date.hhmm = pad2(date.hour) + ':' + pad2(date.minute);
    date.hhmmss = date.hhmm + ':' + pad2(date.second);
    return date;
  }

  /** 这一天属于工作日、周末还是法定节假日（周末优先，调休补班也算周末）。 */
  function dayInfoOf(index, calendar) {
    var date = dateOfDayIndex(index);
    if (date.weekday === 0 || date.weekday === 6) {
      date.kind = 'weekend';
    } else if (calendar && calendar.isHoliday(date.ymd)) {
      date.kind = 'holiday';
      date.holiday = calendar.holidayName(date.ymd);
    } else {
      date.kind = 'workday';
    }
    return date;
  }

  /** 当前是高峰还是空闲。 */
  function phaseAt(epoch, calendar) {
    var index = dayIndexOf(epoch);
    var date = dayInfoOf(index, calendar);
    date.sinceMidnight = epoch - startOfDayIndex(index);
    date.hour = Math.floor(date.sinceMidnight / HOUR);
    var window = null;
    if (date.kind === 'workday') {
      for (var i = 0; i < PEAK_WINDOWS.length; i++) {
        var w = PEAK_WINDOWS[i];
        if (date.sinceMidnight >= w[0] * HOUR && date.sinceMidnight < w[1] * HOUR) {
          window = w;
          break;
        }
      }
    }
    return {
      peak: !!window,
      window: window,
      day: date,
      hour: date.hour
    };
  }

  /** 下一个高峰时段的开始时刻（严格晚于 epoch）。 */
  function nextPeakStart(epoch, calendar) {
    var first = dayIndexOf(epoch);
    for (var i = 0; i <= 400; i++) {
      var index = first + i;
      if (dayInfoOf(index, calendar).kind !== 'workday') continue;
      var base = startOfDayIndex(index);
      for (var j = 0; j < PEAK_WINDOWS.length; j++) {
        var start = base + PEAK_WINDOWS[j][0] * HOUR;
        if (start > epoch) return start;
      }
    }
    return null;
  }

  /** 下一次价格切换的时刻。 */
  function nextTransition(epoch, calendar) {
    var phase = phaseAt(epoch, calendar);
    if (phase.peak) {
      return startOfDayIndex(phase.day.index) + phase.window[1] * HOUR;
    }
    return nextPeakStart(epoch, calendar);
  }

  /** 界面需要的全部状态。 */
  function statusAt(epoch, calendar) {
    var phase = phaseAt(epoch, calendar);
    var next = nextTransition(epoch, calendar);
    var nextDay = dateOfDayIndex(dayIndexOf(next));
    return {
      now: epoch,
      peak: phase.peak,
      window: phase.window,
      hour: phase.hour,
      day: phase.day,
      beijing: beijingParts(epoch),
      next: next,
      nextIsPeak: !phase.peak,
      nextDay: nextDay,
      remaining: Math.max(0, next - epoch),
      // 节假日数据是否覆盖了当前与下一次切换所在的年份
      calendarComplete:
        !!calendar &&
        calendar.hasYear(phase.day.year) &&
        calendar.hasYear(nextDay.year),
      missingYears: (function () {
        var out = [];
        if (!calendar) return out;
        if (!calendar.hasYear(phase.day.year)) out.push(phase.day.year);
        if (!calendar.hasYear(nextDay.year) && out.indexOf(nextDay.year) === -1) {
          out.push(nextDay.year);
        }
        return out;
      })()
    };
  }

  return {
    SECOND: SECOND,
    MINUTE: MINUTE,
    HOUR: HOUR,
    DAY: DAY,
    BEIJING_OFFSET: BEIJING_OFFSET,
    PEAK_WINDOWS: PEAK_WINDOWS,
    PRICING: PRICING,
    makeCalendar: makeCalendar,
    formatDuration: formatDuration,
    dateOfDayIndex: dateOfDayIndex,
    dayIndexOf: dayIndexOf,
    startOfDayIndex: startOfDayIndex,
    epochOfBeijing: epochOfBeijing,
    beijingParts: beijingParts,
    dayInfoOf: dayInfoOf,
    phaseAt: phaseAt,
    nextPeakStart: nextPeakStart,
    nextTransition: nextTransition,
    statusAt: statusAt
  };
});
