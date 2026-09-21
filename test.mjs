/**
 * 规则单元测试：node --test
 * 所有用例都以北京时间书写，验证高峰判定与「下一次切换」倒计时的目标时刻。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('./clock.js');
const HL = require('./holidays.js');

const cal = C.makeCalendar(HL.data);

/** 北京时间字面量 → UTC 毫秒 */
const bj = (s) => Date.parse(s);
/** 断言某个北京时刻处于高峰/空闲，并可附带下一次切换的目标时刻 */
function check(at, peak, next) {
  const st = C.statusAt(bj(at), cal);
  assert.equal(st.peak, peak, `${at} 的峰谷判定应为 ${peak ? '高峰' : '空闲'}`);
  if (next !== undefined) {
    assert.equal(
      new Date(st.next).toISOString(),
      new Date(bj(next)).toISOString(),
      `${at} 的下一次切换应发生在 ${next}`
    );
    assert.equal(st.remaining, bj(next) - bj(at));
  }
  return st;
}

test('高峰只落在工作日的两个区间内', () => {
  check('2026-09-21T08:59:59+08:00', false, '2026-09-21T09:00:00+08:00');
  check('2026-09-21T09:00:00+08:00', true, '2026-09-21T12:00:00+08:00');
  check('2026-09-21T11:59:59+08:00', true, '2026-09-21T12:00:00+08:00');
  check('2026-09-21T12:00:00+08:00', false, '2026-09-21T14:00:00+08:00');
  check('2026-09-21T13:59:59+08:00', false, '2026-09-21T14:00:00+08:00');
  check('2026-09-21T14:00:00+08:00', true, '2026-09-21T18:00:00+08:00');
  check('2026-09-21T17:59:59+08:00', true, '2026-09-21T18:00:00+08:00');
  check('2026-09-21T18:00:00+08:00', false, '2026-09-22T09:00:00+08:00');
  check('2026-09-22T00:00:00+08:00', false, '2026-09-22T09:00:00+08:00');
});

test('周末全天空闲，周五收盘后要等到下周一', () => {
  const sat = check('2026-09-19T10:00:00+08:00', false, '2026-09-21T09:00:00+08:00');
  assert.equal(sat.day.kind, 'weekend');

  const fri = check('2026-09-18T18:00:00+08:00', false, '2026-09-21T09:00:00+08:00');
  assert.equal(fri.remaining, 63 * 60 * 60 * 1000, '周五 18:00 到周一 09:00 应为 63 小时');
});

test('调休补班的周末仍按空闲计价', () => {
  // 2026-09-20 是周日，但国务院安排为补班工作日；官方规则里周末全天空闲。
  const st = check('2026-09-20T10:00:00+08:00', false, '2026-09-21T09:00:00+08:00');
  assert.equal(st.day.kind, 'weekend');

  // 2026-10-10 同样是补班的周六
  const st2 = check('2026-10-10T10:00:00+08:00', false, '2026-10-12T09:00:00+08:00');
  assert.equal(st2.day.kind, 'weekend');
});

test('中国法定节假日全天空闲', () => {
  // 中秋节 2026-09-25（周五）
  const midAutumn = check('2026-09-25T10:00:00+08:00', false, '2026-09-28T09:00:00+08:00');
  assert.equal(midAutumn.day.kind, 'holiday');
  assert.equal(midAutumn.day.holiday, '中秋节');

  // 国庆 2026-10-01（周四）→ 假期后第一个工作日是 10-08
  const nationalDay = check('2026-10-01T10:00:00+08:00', false, '2026-10-08T09:00:00+08:00');
  assert.equal(nationalDay.day.kind, 'holiday');
  check('2026-10-07T15:00:00+08:00', false, '2026-10-08T09:00:00+08:00');
  // 假期结束当天恢复高峰
  check('2026-10-08T09:30:00+08:00', true, '2026-10-08T12:00:00+08:00');
  check('2026-10-08T18:30:00+08:00', false, '2026-10-09T09:00:00+08:00');
});

test('判定只取决于时刻本身，与书写方式/运行环境时区无关', () => {
  // 2026-09-21T09:00 Beijing == 2026-09-21T01:00 UTC == 2026-09-20T21:00 New York
  const a = C.statusAt(Date.parse('2026-09-21T09:00:00+08:00'), cal);
  const b = C.statusAt(Date.parse('2026-09-21T01:00:00Z'), cal);
  const c = C.statusAt(Date.parse('2026-09-20T21:00:00-04:00'), cal);
  assert.equal(a.peak, true);
  assert.equal(b.peak, true);
  assert.equal(c.peak, true);
  assert.equal(a.next, b.next);
  assert.equal(b.next, c.next);
});

test('北京墙上时间与时间戳可互相还原', () => {
  const epoch = C.epochOfBeijing(2026, 9, 21, 9, 0, 0);
  const parts = C.beijingParts(epoch);
  assert.equal(parts.ymd, '2026-09-21');
  assert.equal(parts.hhmmss, '09:00:00');
  assert.equal(parts.weekday, 1);
  assert.equal(C.epochOfBeijing(2026, 9, 21, 9, 0, 0) - C.epochOfBeijing(2026, 9, 21, 0, 0, 0), 9 * 3600 * 1000);
});

test('倒计时一律用「时:分:秒」，超过 24 小时不折算成天', () => {
  assert.equal(C.formatDuration(0), '00:00:00');
  assert.equal(C.formatDuration(59 * 1000), '00:00:59');
  assert.equal(C.formatDuration(3600 * 1000), '01:00:00');
  // 周五 18:00 → 周一 09:00
  assert.equal(C.formatDuration(63 * 3600 * 1000), '63:00:00');
  // 长假前的长倒计时，小时数可以到三位
  assert.equal(C.formatDuration(183 * 3600 * 1000), '183:00:00');
  assert.equal(C.formatDuration(25 * 3600 * 1000 + 61 * 1000), '25:01:01');
  // 已经切换的瞬间不显示负数
  assert.equal(C.formatDuration(-5000), '00:00:00');
});

test('倒计时与状态自洽：剩余时间正好等于下一次切换减去此刻', () => {
  for (const at of [
    '2026-09-21T10:30:00+08:00',
    '2026-09-18T19:00:00+08:00',
    '2026-09-30T23:00:00+08:00'
  ]) {
    const st = C.statusAt(Date.parse(at), cal);
    assert.equal(st.remaining, st.next - Date.parse(at));
    assert.equal(C.formatDuration(st.remaining),
      C.formatDuration(st.next - Date.parse(at)));
  }
});

test('缺少节假日数据的年份会明确标记出来', () => {
  const st = C.statusAt(Date.parse('2027-03-02T10:00:00+08:00'), cal);
  assert.equal(st.calendarComplete, false);
  assert.deepEqual(st.missingYears, [2027]);

  const ok = C.statusAt(Date.parse('2026-09-21T10:00:00+08:00'), cal);
  assert.equal(ok.calendarComplete, true);
  assert.deepEqual(ok.missingYears, []);
});

test('价格表与官方口径一致：空闲价 = 高峰价的一半', () => {
  const models = C.PRICING.models;
  assert.deepEqual(models.map((m) => m.name), ['deepseek-flash', 'deepseek-v4-pro']);
  for (const model of models) {
    for (const currency of ['cny', 'usd']) {
      for (const row of ['cacheHit', 'cacheMiss', 'output']) {
        const off = Number(model[currency][row].off);
        const peak = Number(model[currency][row].peak);
        assert.ok(Math.abs(peak - off * 2) < 1e-9, `${model.id}/${currency}/${row} 应满足高峰价 = 空闲价 × 2`);
      }
    }
  }
  // 抽查官方页面上的原始数字
  assert.equal(models[0].cny.output.peak, '8');
  assert.equal(models[1].cny.output.peak, '27');
  assert.equal(models[0].usd.cacheMiss.off, '0.15');
  assert.equal(models[1].usd.output.off, '1.98');
});

test('在线数据解析：只保留放假日，丢掉调休补班与年份不符的条目', () => {
  const R = require('./holidays-remote.js');
  const payload = {
    year: 2026,
    days: [
      { name: '元旦', date: '2026-01-01', isOffDay: true },
      { name: '元旦', date: '2026-01-04', isOffDay: false },
      { name: '春节', date: '2027-02-15', isOffDay: true },
      { name: '劳动节', date: '2026-05-01', isOffDay: true }
    ]
  };
  assert.deepEqual(R.parseYear(payload, 2026), {
    '2026-01-01': '元旦',
    '2026-05-01': '劳动节'
  });
  // 上游返回空列表（年份尚未公布）时是合法的空结果
  assert.deepEqual(R.parseYear({ year: 2027, days: [] }, 2027), {});
  assert.throws(() => R.parseYear(null, 2026));
  assert.throws(() => R.parseYear({ year: 2026 }, 2026));
});

test('在线数据源均为 https 且带年份，可按顺序回退', () => {
  const R = require('./holidays-remote.js');
  assert.ok(R.MIRRORS.length >= 2, '至少要有两个数据源用于回退');
  const ids = new Set();
  for (const mirror of R.MIRRORS) {
    const url = mirror.url(2027);
    assert.match(url, /^https:\/\//);
    assert.ok(url.includes('2027'), 'URL 要带上年份');
    assert.ok(!ids.has(mirror.id), '数据源 id 不能重复');
    ids.add(mirror.id);
  }
  // 解析出的结构可以直接喂给 clock.js
  const cal = C.makeCalendar({ 2026: R.parseYear({ days: [{ name: '元旦', date: '2026-01-01', isOffDay: true }] }, 2026) });
  assert.equal(cal.isHoliday('2026-01-01'), true);
  assert.equal(C.phaseAt(C.epochOfBeijing(2026, 1, 1, 10, 0, 0), cal).peak, false);
});
