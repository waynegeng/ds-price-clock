/*!
 * ds-price-clock · 节假日数据在线更新
 *
 * 思路：holidays.js 里那份内置数据只作为「离线兜底」，正常运行时就近从公共数据源
 * 拉取最新安排，成功后写进 localStorage（默认 24 小时），所以不需要每年手动维护。
 *
 * 隐私：只是普通的 GET 请求，不带任何参数或标识，也不上传页面上的任何信息；
 * 但请求本身会让数据源看到你的 IP，介意的话用 ?net=0 关闭（详见 README）。
 */
(function (global, factory) {
  var api = factory(global);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (global) global.DSHolidaysRemote = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (global) {
  'use strict';

  var CACHE_KEY = 'ds-price-clock:holidays';
  var CACHE_TTL = 24 * 60 * 60 * 1000; // 缓存 24 小时
  // 单个请求超时。页面先用内置快照秒开，这里是后台请求，给宽松一点更容易成功；
  // 超时或被墙也只是退回内置数据，不影响界面。
  var REQUEST_TIMEOUT = 9000;

  // 按顺序尝试，命中一个就够。jsDelivr 的几个域名在国内的可访问性不一样，
  // 都失败再用 GitHub 原始地址；想加国内镜像在这里追加一项即可。
  var MIRRORS = [
    {
      id: 'jsdelivr',
      url: function (year) {
        return 'https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/' + year + '.json';
      }
    },
    {
      id: 'jsdelivr-fastly',
      url: function (year) {
        return 'https://fastly.jsdelivr.net/gh/NateScarlet/holiday-cn@master/' + year + '.json';
      }
    },
    {
      id: 'jsdelivr-gcore',
      url: function (year) {
        return 'https://gcore.jsdelivr.net/gh/NateScarlet/holiday-cn@master/' + year + '.json';
      }
    },
    {
      id: 'github-raw',
      url: function (year) {
        return 'https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/' + year + '.json';
      }
    }
  ];

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /**
   * 把上游 JSON 转成 clock.js 需要的 { 'YYYY-MM-DD': '节假日名' }。
   * 只保留 isOffDay === true 的放假日：调休补班的周末按官方规则属于空闲时段，不需要收录。
   */
  function parseYear(payload, year) {
    if (!payload || !Array.isArray(payload.days)) throw new Error('数据结构异常');
    var map = {};
    payload.days.forEach(function (day) {
      if (!day || day.isOffDay !== true) return;
      var date = String(day.date || '');
      if (date.slice(0, 4) !== String(year)) return; // 上游文件与请求年份不符时忽略
      map[date] = String(day.name || '');
    });
    return map;
  }

  function readCache() {
    try {
      var raw = global.localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.fetchedAt !== 'number' || !parsed.data) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function writeCache(entry) {
    try {
      global.localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
    } catch (e) { /* 隐私模式/配额不足时忽略 */ }
  }

  // 旧缓存只有全局时间戳；新缓存按年份记录，避免刷新某年时把其他年份也标成最新。
  function cachedYear(cache, year) {
    if (!cache || !hasOwn(cache.data, year)) return null;
    var map = cache.data[year];
    if (!map || !Object.keys(map).length) return null;
    var meta = cache.years && cache.years[year] || cache;
    return { year: year, map: map, fetchedAt: meta.fetchedAt, source: meta.source, fromCache: true };
  }

  function fetchYear(mirror, year) {
    var controller = typeof global.AbortController === 'function' ? new global.AbortController() : null;
    var timer = global.setTimeout(function () {
      if (controller) controller.abort();
    }, REQUEST_TIMEOUT);
    var signal = controller ? controller.signal : undefined;
    return global.fetch(mirror.url(year), { credentials: 'omit', cache: 'no-store', signal: signal })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (payload) {
        var map = parseYear(payload, year);
        if (!Object.keys(map).length) throw new Error('节假日尚未公布');
        return { year: year, map: map, fetchedAt: Date.now(), source: mirror.id, fromCache: false };
      })
      .finally(function () { global.clearTimeout(timer); });
  }

  /**
   * 各年份独立尝试数据源。只有拿不到任何在线或缓存数据时才拒绝。
   * @param {number[]} years 例如 [2026, 2027]
   * @param {Object}   [options] { ttl, force, mirrors }
   */
  function load(years, options) {
    var opts = options || {};
    var ttl = typeof opts.ttl === 'number' ? opts.ttl : CACHE_TTL;
    var wanted = years.filter(function (year, index) {
      return years.indexOf(year) === index;
    });
    var cache = readCache();
    var mirrors = opts.mirrors || MIRRORS;

    function resolveYear(year) {
      var previous = cachedYear(cache, year);
      if (previous && !opts.force && Date.now() - previous.fetchedAt < ttl) {
        return Promise.resolve(previous);
      }
      function attempt(index) {
        if (typeof global.fetch !== 'function' || index >= mirrors.length) {
          if (previous) previous.stale = true;
          return Promise.resolve(previous);
        }
        return Promise.resolve().then(function () {
          return fetchYear(mirrors[index], year);
        }).catch(function () { return attempt(index + 1); });
      }
      return attempt(0);
    }

    return Promise.all(wanted.map(resolveYear)).then(function (results) {
      var found = results.filter(Boolean);
      if (!found.length) throw new Error('没有可用的节假日数据');
      var fresh = found.filter(function (item) { return !item.fromCache; });
      var newest = (fresh.length ? fresh : found).reduce(function (a, b) {
        return a.fetchedAt >= b.fetchedAt ? a : b;
      });
      var data = {};
      found.forEach(function (item) { data[item.year] = item.map; });

      if (fresh.length) {
        var entry = { data: {}, years: {}, fetchedAt: newest.fetchedAt, source: newest.source };
        function saveYear(item) {
          entry.data[item.year] = item.map;
          entry.years[item.year] = { fetchedAt: item.fetchedAt, source: item.source };
        }
        if (cache) Object.keys(cache.data).forEach(function (year) {
          var existing = cachedYear(cache, year);
          if (existing) saveYear(existing);
        });
        fresh.forEach(saveYear);
        writeCache(entry);
      }

      return {
        data: data,
        fetchedAt: newest.fetchedAt,
        source: newest.source,
        fromCache: !fresh.length,
        stale: found.some(function (item) { return item.stale; })
      };
    });
  }

  return {
    CACHE_KEY: CACHE_KEY,
    CACHE_TTL: CACHE_TTL,
    REQUEST_TIMEOUT: REQUEST_TIMEOUT,
    MIRRORS: MIRRORS,
    parseYear: parseYear,
    readCache: readCache,
    load: load
  };
});
