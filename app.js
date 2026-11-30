(function () {
  'use strict';

  const ledger = window.DailyLedger;
  const key = 'daily-ledger-web:expenses:v1';
  const $ = id => document.getElementById(id);
  const entryDialog = $('entry-dialog');
  const exportDialog = $('export-dialog');
  const exportStart = $('export-start');
  const exportEnd = $('export-end');
  const format = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const categoryMarks = ['食', '行', '购', '学', '家', '健', '乐', '其'];
  let entries = [];
  let today = ledger.localDay();
  let viewMonth = today.slice(0, 7);
  let editing = null;
  let preset = null;
  let noticeTimer;

  const money = cents => '¥' + format.format(cents / 100);
  const monthLabel = month => Number(month.slice(0, 4)) + '年' + Number(month.slice(5, 7)) + '月';

  function element(tag, className, content) {
    const node = document.createElement(tag);
    node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function message(id, text = '') {
    const node = $(id);
    node.textContent = text;
    node.hidden = text === '';
  }

  function notify(text) {
    clearTimeout(noticeTimer);
    message('notice', text);
    noticeTimer = setTimeout(() => message('notice'), 2600);
  }

  function refreshStorage() {
    try {
      entries = ledger.readEntries(window.localStorage, key);
      message('storage-error');
    } catch {
      message('storage-error', '暂时无法读取本机账本。请保留浏览器数据并稍后重试。');
    }
  }

  function writeEntries(transform) {
    const storage = window.localStorage;
    const next = transform(ledger.readEntries(storage, key));
    storage.setItem(key, JSON.stringify(next));
    entries = next;
    message('storage-error');
  }

  function calendarLabel(day) {
    const [year, month, date] = day.split('-').map(Number);
    const local = new Date(0);
    local.setFullYear(year, month - 1, date);
    const suffix = day === today ? '今天' : weekdays[local.getDay()];
    return month + '月' + date + '日 · ' + suffix;
  }

  function drawGroup(day, items) {
    const group = element('section', 'day-group');
    const heading = element('div', 'day-heading');
    heading.append(element('h3', '', calendarLabel(day)),
      element('span', '', money(ledger.summary(items).cents)));
    const list = element('ul', 'entry-list');
    for (const entry of items) {
      const listItem = element('li', '');
      const button = element('button', 'entry-row');
      button.type = 'button';
      const categoryIndex = ledger.categories.indexOf(entry.category);
      const mark = element('span', 'category-mark category-' + categoryIndex, categoryMarks[categoryIndex]);
      mark.setAttribute('aria-hidden', 'true');
      const detail = element('span', 'entry-detail');
      detail.append(element('strong', '', entry.title), element('span', '', entry.category));
      button.append(mark, detail, element('span', 'entry-value', money(entry.cents)),
        element('span', 'chevron right entry-chevron'));
      button.addEventListener('click', () => openEntry(entry));
      listItem.append(button);
      list.append(listItem);
    }
    group.append(heading, list);
    return group;
  }

  function renderHome() {
    const currentMonth = today.slice(0, 7);
    const monthly = ledger.summary(ledger.rangeEntries(entries, ...ledger.monthRange(currentMonth)));
    const daily = ledger.summary(ledger.rangeEntries(entries, today, today));
    $('month-badge').textContent = monthLabel(currentMonth);
    $('month-total').textContent = money(monthly.cents);
    $('today-total').textContent = money(daily.cents);
    $('month-count').textContent = monthly.count + ' 笔';
    $('view-month').textContent = monthLabel(viewMonth);
    $('current-month').hidden = viewMonth === currentMonth;
    $('prev-month').disabled = viewMonth === '0001-01';
    $('next-month').disabled = viewMonth === '9999-12';

    const history = $('history-content');
    history.replaceChildren();
    const byDay = new Map();
    for (const entry of ledger.rangeEntries(entries, ...ledger.monthRange(viewMonth)).reverse()) {
      if (!byDay.has(entry.date)) byDay.set(entry.date, []);
      byDay.get(entry.date).push(entry);
    }
    if (byDay.size === 0) {
      const empty = element('div', 'empty-state');
      const icon = element('span', 'empty-icon');
      icon.setAttribute('aria-hidden', 'true');
      empty.append(icon, element('strong', '', '这个月还没有记录'),
        element('p', '', '点下方「记一笔」添加一笔消费。'));
      history.append(empty);
    } else {
      for (const [day, items] of byDay) history.append(drawGroup(day, items));
    }
  }

  function refreshToday() {
    const updated = ledger.localDay();
    if (updated === today) return;
    if (viewMonth === today.slice(0, 7)) viewMonth = updated.slice(0, 7);
    today = updated;
    renderHome();
  }

  function openEntry(entry = null) {
    refreshToday();
    editing = entry?.id ?? null;
    $('entry-heading').textContent = entry ? '编辑记录' : '记一笔';
    $('entry-amount').value = entry ? ledger.decimal(entry.cents) : '';
    $('entry-title').value = entry?.title ?? '';
    $('entry-category').value = entry?.category ?? '其他';
    $('entry-day').value = entry?.date ?? today;
    $('delete-entry').hidden = !entry;
    message('entry-error');
    entryDialog.showModal();
  }

  function saveEntry(event) {
    event.preventDefault();
    const cents = ledger.parseCents($('entry-amount').value);
    const title = $('entry-title').value.trim();
    const date = $('entry-day').value;
    const category = $('entry-category').value;
    if (cents === null) {
      message('entry-error', '请输入 0.01 到 999999.99 之间的金额，最多两位小数。');
      $('entry-amount').focus();
      return;
    }
    if (!title) {
      message('entry-error', '请填写消费内容。');
      $('entry-title').focus();
      return;
    }
    if (!ledger.validDay(date)) {
      message('entry-error', '请选择有效的消费日期。');
      $('entry-day').focus();
      return;
    }
    try {
      writeEntries(current => {
        if (editing !== null) {
          const existing = current.find(entry => entry.id === editing);
          if (!existing) throw new Error('missing');
          return current.map(entry => entry.id === editing ? { ...entry, title, cents, date, category } : entry);
        }
        const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('');
        return [...current, { id, title, cents, date, category, created: Date.now() }];
      });
    } catch (error) {
      message('entry-error', error.message === 'missing' ? '这笔记录已被删除。请关闭后刷新账单。'
        : '未能保存。请检查浏览器存储是否可用，再试一次。');
      return;
    }
    viewMonth = date.slice(0, 7);
    entryDialog.close();
    renderHome();
    $('open-add').focus();
    notify(editing === null ? '已记一笔' : '记录已更新');
  }

  function deleteEntry() {
    if (editing === null || !window.confirm('要删除这笔记录吗？')) return;
    try {
      writeEntries(current => current.filter(entry => entry.id !== editing));
    } catch {
      message('entry-error', '没能删除。请检查浏览器存储是否可用，再试一次。');
      return;
    }
    entryDialog.close();
    renderHome();
    $('open-add').focus();
    notify('记录已删除');
  }

  function selectRange(choice) {
    refreshToday();
    preset = choice;
    const range = {
      today: [today, today],
      month: ledger.monthRange(today.slice(0, 7)),
      recent: [ledger.shiftDay(today, -29), today],
      viewed: ledger.monthRange(viewMonth),
    }[choice];
    [exportStart.value, exportEnd.value] = range;
    drawExport();
  }

  function exportSelection() {
    const start = exportStart.value;
    const end = exportEnd.value;
    if (!ledger.validDay(start) || !ledger.validDay(end) || start > end) return null;
    return { start, end, entries: ledger.rangeEntries(entries, start, end) };
  }

  function drawExport() {
    const selected = exportSelection();
    const totals = ledger.summary(selected?.entries ?? []);
    $('export-total').textContent = selected ? money(totals.cents) : '—';
    $('export-count').textContent = totals.count + ' 笔';
    $('export-download').disabled = totals.count === 0;
    $('export-share').disabled = totals.count === 0;
    $('export-hint').textContent = selected && totals.count === 0 ? '这个日期范围内没有消费记录。'
      : 'CSV 包含日期、消费内容、分类和金额。';
    let error = '';
    if (!selected) {
      error = ledger.validDay(exportStart.value) && ledger.validDay(exportEnd.value)
        ? '开始日期不能晚于结束日期。' : '请选择有效的开始和结束日期。';
    }
    message('export-error', error);
    for (const button of document.querySelectorAll('[data-range]')) {
      button.setAttribute('aria-pressed', String(button.dataset.range === preset));
    }
  }

  function exportResult() {
    const selected = exportSelection();
    if (!selected?.entries.length) return null;
    const { start, end, entries: chosen } = selected;
    const name = '每日记账_' + start + (end !== start ? '_至_' + end : '') + '.csv';
    return { name, csv: ledger.makeCSV(chosen) };
  }

  function downloadCSV() {
    const result = exportResult();
    if (!result) return;
    const url = URL.createObjectURL(new Blob([result.csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = result.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function fileShareSupported() {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
    try {
      return navigator.canShare({ files: [new File(['日期'], '账单.csv', { type: 'text/csv' })] });
    } catch {
      return false;
    }
  }

  async function shareCSV() {
    const result = exportResult();
    if (!result) return;
    try {
      const file = new File([result.csv], result.name, { type: 'text/csv' });
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== 'AbortError') message('export-error', '系统分享暂时不可用。可用「下载 CSV」保存文件。');
    }
  }

  for (const category of ledger.categories) $('entry-category').add(new Option(category, category));
  $('open-add').addEventListener('click', () => openEntry());
  $('entry-form').addEventListener('submit', saveEntry);
  $('delete-entry').addEventListener('click', deleteEntry);
  $('prev-month').addEventListener('click', () => { viewMonth = ledger.shiftMonth(viewMonth, -1); renderHome(); });
  $('next-month').addEventListener('click', () => { viewMonth = ledger.shiftMonth(viewMonth, 1); renderHome(); });
  $('current-month').addEventListener('click', () => { viewMonth = today.slice(0, 7); renderHome(); });
  $('open-export').addEventListener('click', () => {
    refreshToday();
    selectRange(viewMonth === today.slice(0, 7) ? 'month' : 'viewed');
    $('export-share').hidden = !fileShareSupported();
    exportDialog.showModal();
  });
  for (const button of document.querySelectorAll('[data-close]')) {
    button.addEventListener('click', () => $(button.dataset.close).close());
  }
  for (const button of document.querySelectorAll('[data-range]')) {
    button.addEventListener('click', () => selectRange(button.dataset.range));
  }
  for (const input of [exportStart, exportEnd]) {
    input.addEventListener('input', () => { preset = null; drawExport(); });
  }
  $('export-download').addEventListener('click', downloadCSV);
  $('export-share').addEventListener('click', shareCSV);
  window.addEventListener('storage', event => {
    if (event.key !== key && event.key !== null) return;
    refreshStorage();
    renderHome();
    if (exportDialog.open) drawExport();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshToday();
  });
  setInterval(refreshToday, 60_000);
  refreshStorage();
  renderHome();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}());
