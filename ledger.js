(function () {
  'use strict';

  const two = value => String(value).padStart(2, '0');
  const categories = ['餐饮', '交通', '购物', '学习', '生活', '健康', '娱乐', '其他'];

  function localDay(date = new Date()) {
    return [String(date.getFullYear()).padStart(4, '0'), two(date.getMonth() + 1), two(date.getDate())].join('-');
  }

  function shiftDay(day, offset) {
    const [year, month, date] = day.split('-').map(Number);
    const shifted = new Date(0);
    shifted.setFullYear(year, month - 1, date + offset);
    return localDay(shifted);
  }

  function validDay(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && value >= '0001-01-01' && shiftDay(value, 0) === value;
  }

  function shiftMonth(month, offset) {
    const [year, number] = month.split('-').map(Number);
    const shifted = new Date(0);
    shifted.setFullYear(year, number - 1 + offset, 1);
    return localDay(shifted).slice(0, 7);
  }

  function monthRange(month) {
    const [year, number] = month.split('-').map(Number);
    const last = new Date(0);
    last.setFullYear(year, number, 0);
    return [month + '-01', localDay(last)];
  }

  function parseCents(input) {
    const text = input.normalize('NFKC').trim();
    if (!/^(?:\d{1,6}(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null;
    const [whole, fraction = ''] = text.split('.');
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    return cents > 0 ? cents : null;
  }

  function decimal(cents) {
    return Math.floor(cents / 100) + '.' + two(cents % 100);
  }

  function rangeEntries(entries, start, end) {
    return entries.filter(entry => entry.date >= start && entry.date <= end)
      .sort((first, second) => first.date.localeCompare(second.date) || first.created - second.created);
  }

  function summary(entries) {
    return { count: entries.length, cents: entries.reduce((sum, entry) => sum + entry.cents, 0) };
  }

  function csvText(value) {
    const text = /^[\s\uFEFF]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function makeCSV(entries) {
    const header = '\uFEFF日期,消费内容,分类,金额（元）\r\n';
    return header + entries.map(entry =>
      [entry.date, csvText(entry.title), csvText(entry.category), decimal(entry.cents)].join(',') + '\r\n'
    ).join('');
  }

  function readEntries(storage, key) {
    const raw = storage.getItem(key);
    const entries = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(entries) || !entries.every(entry => entry
      && typeof entry.id === 'string' && typeof entry.title === 'string'
      && validDay(entry.date) && categories.includes(entry.category)
      && Number.isSafeInteger(entry.cents) && entry.cents > 0 && entry.cents <= 99_999_999
      && Number.isFinite(entry.created))) {
      throw new Error('Invalid ledger data');
    }
    return entries;
  }

  const ledger = { categories, localDay, validDay, shiftDay, shiftMonth, monthRange, parseCents, decimal,
    rangeEntries, summary, makeCSV, readEntries };
  if (typeof module === 'object' && module.exports) module.exports = ledger;
  else window.DailyLedger = ledger;
}());
