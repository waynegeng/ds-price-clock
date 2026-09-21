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

  function pick(data, years) {
    var out = {};
    years.forEach(function (year) {
      if (hasOwn(data, String(year))) out[year] = data[year];
    });
    return out;
  }

  function covers(data, years) {
    return years.every(function (year) {
      return hasOwn(data, String(year));
    });
  }

  function staleResult(cache, years, reason) {
    return {
      data: pick(cache.data, years),
      fetchedAt: cache.fetchedAt,
      source: cache.source,
      fromCache: true,
      stale: true,
      reason: reason
    };
  }

  function fetchFromMirror(mirror, years) {
    var controller = typeof global.AbortController === 'function' ? new global.AbortController() : null;
    var timer = global.setTimeout(function () {
      if (controller) controller.abort();
    }, REQUEST_TIMEOUT);
    var signal = controller ? controller.signal : undefined;

    var requests = years.map(function (year) {
      return global
        .fetch(mirror.url(year), { credentials: 'omit', cache: 'no-store', signal: signal })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (payload) {
          return { year: year, map: parseYear(payload, year) };
        });
    });

    return Promise.all(requests).then(
      function (list) {
        global.clearTimeout(timer);
        var data = {};
        list.forEach(function (item) {
          data[item.year] = item.map;
        });
        return { data: data, source: mirror.id };
      },
      function (err) {
        global.clearTimeout(timer);
        throw err;
      }
    );
  }

  /**
   * 取若干年份的节假日数据。
   * @param {number[]} years 例如 [2026, 2027]
   * @param {Object}   [options] { ttl, force, mirrors }
   * @returns {Promise<{data:Object, fetchedAt:number, source:string, fromCache:boolean, stale?:boolean}>}
   */
  function load(years, options) {
    var opts = options || {};
    var ttl = typeof opts.ttl === 'number' ? opts.ttl : CACHE_TTL;
    var wanted = years.filter(function (year, index) {
      return years.indexOf(year) === index;
    });
    var cache = readCache();

    // 缓存够新且覆盖了所有年份：直接返回，不发请求。
    if (cache && !opts.force && Date.now() - cache.fetchedAt < ttl &&
        covers(cache.data, wanted)) {
      return Promise.resolve({
        data: pick(cache.data, wanted),
        fetchedAt: cache.fetchedAt,
        source: cache.source,
        fromCache: true,
        stale: false
      });
    }

    if (typeof global.fetch !== 'function') {
      return cache
        ? Promise.resolve(staleResult(cache, wanted, 'no-fetch'))
        : Promise.reject(new Error('当前环境不支持 fetch'));
    }

    var mirrors = opts.mirrors || MIRRORS;
    var failures = [];

    function attempt(index) {
      if (index >= mirrors.length) {
        return Promise.reject(new Error('所有数据源都不可用：' + failures.join(' | ')));
      }
      return fetchFromMirror(mirrors[index], wanted).catch(function (err) {
        failures.push(mirrors[index].id + ' ' + (err && err.message ? err.message : err));
        return attempt(index + 1);
      });
    }

    return attempt(0)
      .then(function (result) {
        var entry = {
          fetchedAt: Date.now(),
          source: result.source,
          // 与旧缓存合并，之前抓到的年份继续保留
          data: Object.assign({}, cache && cache.data, result.data)
        };
        writeCache(entry);
        return {
          data: result.data,
          fetchedAt: entry.fetchedAt,
          source: result.source,
          fromCache: false,
          stale: false
        };
      })
      .catch(function (err) {
        if (cache) return staleResult(cache, wanted, err && err.message);
        throw err;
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
