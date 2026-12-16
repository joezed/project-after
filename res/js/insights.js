/* after — insights: mood maths, progress and the mood chart */
(function () {
  'use strict';
  const S = window.AfterStore;
  const el = window.AfterConvo.el;

  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

  /* one point per calendar day that has a mood: { day, avg, n } */
  function dailySeries(entries) {
    const byDay = new Map();
    for (const e of entries) {
      if (!e.mood) continue;
      const k = S.dayKey(e.ts);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(e.mood);
    }
    return [...byDay.entries()]
      .map(([day, ms]) => ({ day, avg: mean(ms), n: ms.length }))
      .sort((a, b) => a.day.localeCompare(b.day));
  }

  /* 7-day rolling average of daily averages, for every calendar day in [from, to] */
  function rolling(series, from, to, win = 7) {
    const map = new Map(series.map(p => [p.day, p.avg]));
    const out = [];
    for (let d = from; d <= to; d = S.addDays(d, 1)) {
      const vals = [];
      for (let i = 0; i < win; i++) { const v = map.get(S.addDays(d, -i)); if (v !== undefined) vals.push(v); }
      out.push({ day: d, avg: vals.length >= 2 ? mean(vals) : null });
    }
    return out;
  }

  /* least-squares slope over the last `days` calendar days.
     change = fitted difference from start to end of the window, in mood points. */
  function trend(series, days = 14) {
    const t = S.today();
    const start = S.addDays(t, -(days - 1));
    const pts = series.filter(p => p.day >= start && p.day <= t).map(p => ({ x: S.daysBetween(start, p.day), y: p.avg }));
    if (pts.length < 4) return { status: 'unknown', points: pts.length, need: 4 - pts.length };
    const mx = mean(pts.map(p => p.x)), my = mean(pts.map(p => p.y));
    let num = 0, den = 0;
    for (const p of pts) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
    const slope = den ? num / den : 0;
    const change = slope * (days - 1);
    const status = change >= 0.4 ? 'up' : change <= -0.4 ? 'down' : 'steady';
    return { status, change, slope, points: pts.length, avg: my };
  }

  /* average of the first week you used after vs the most recent week */
  function thenAndNow(series) {
    if (!series.length) return null;
    const first = series[0].day, t = S.today();
    if (S.daysBetween(first, t) < 13) return null;
    const a = series.filter(p => p.day <= S.addDays(first, 6));
    const b = series.filter(p => p.day > S.addDays(t, -7));
    if (a.length < 2 || b.length < 2) return null;
    return { then: mean(a.map(p => p.avg)), now: mean(b.map(p => p.avg)), from: first };
  }

  function topTags(entries, days = 30) {
    const since = S.addDays(S.today(), -(days - 1));
    const counts = new Map();
    for (const e of entries) {
      if (S.dayKey(e.ts) < since) continue;
      for (const t of e.tags) counts.set(t, (counts.get(t) || 0) + 1);
    }
    return [...counts.entries()].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n);
  }

  const WEEKDAYS = ['sundays', 'mondays', 'tuesdays', 'wednesdays', 'thursdays', 'fridays', 'saturdays'];
  function weekdayPattern(entries) {
    const moods = entries.filter(e => e.mood);
    if (moods.length < 14) return null;
    const buckets = Array.from({ length: 7 }, () => []);
    for (const e of moods) buckets[new Date(e.ts).getDay()].push(e.mood);
    const avgs = buckets.map((b, i) => ({ i, n: b.length, avg: b.length >= 2 ? mean(b) : null })).filter(x => x.avg !== null);
    if (avgs.length < 4) return null;
    avgs.sort((a, b) => a.avg - b.avg);
    const low = avgs[0], high = avgs[avgs.length - 1];
    if (high.avg - low.avg < 0.5) return null;
    return { hardest: WEEKDAYS[low.i], easiest: WEEKDAYS[high.i] };
  }

  /* something you wrote a while ago — ideally about a month back */
  function lookBack(entries) {
    const t = S.today();
    const written = entries.filter(e => e.text && S.daysBetween(S.dayKey(e.ts), t) >= 7);
    if (!written.length) return null;
    const target = 30;
    written.sort((a, b) =>
      Math.abs(S.daysBetween(S.dayKey(a.ts), t) - target) - Math.abs(S.daysBetween(S.dayKey(b.ts), t) - target));
    return written[0];
  }

  const MILESTONES = [
    { d: 1, label: 'one day' }, { d: 7, label: 'one week' }, { d: 14, label: 'two weeks' },
    { d: 30, label: 'one month' }, { d: 60, label: 'two months' }, { d: 90, label: 'three months' },
    { d: 100, label: '100 days' }, { d: 182, label: 'six months' }, { d: 365, label: 'one year' }
  ];
  function milestones(days) {
    const reached = MILESTONES.filter(m => days >= m.d);
    const next = MILESTONES.find(m => days < m.d) || null;
    return { reached, next, inDays: next ? next.d - days : null };
  }

  function humanSpan(days) {
    if (days <= 0) return 'today';
    if (days === 1) return '1 day';
    if (days < 14) return `${days} days`;
    if (days < 60) { const w = Math.floor(days / 7); return `${w} week${w === 1 ? '' : 's'}`; }
    if (days < 365) { const m = Math.floor(days / 30.44); return `${m} month${m === 1 ? '' : 's'}`; }
    const y = Math.floor(days / 365.25), m = Math.floor((days - y * 365.25) / 30.44);
    return `${y} year${y === 1 ? '' : 's'}${m ? `, ${m} month${m === 1 ? '' : 's'}` : ''}`;
  }

  /* D — is it time to gently suggest they might not need us? */
  function graduationReady(state) {
    const p = state.profile;
    if (!p) return false;
    const t = S.today();
    const offered = state.settings.graduation.offeredAt;
    if (offered && S.daysBetween(S.dayKey(offered), t) < 30) return false;
    if (S.daysBetween(S.dayKey(p.createdAt), t) < 21) return false;
    const series = dailySeries(state.entries);
    const recent = series.filter(x => x.day > S.addDays(t, -28));
    if (recent.length < 10) return false;
    const last14 = series.filter(x => x.day > S.addDays(t, -14));
    const prev14 = series.filter(x => x.day > S.addDays(t, -28) && x.day <= S.addDays(t, -14));
    if (last14.length < 5) return false;
    const now = mean(last14.map(x => x.avg));
    const tr = trend(series, 21);
    if (tr.status === 'down') return false;
    if (now >= 4) return true;
    return prev14.length >= 3 && now >= 3.5 && now - mean(prev14.map(x => x.avg)) >= 0.5;
  }

  function fmtDay(key, opts = { day: 'numeric', month: 'short' }) {
    return S.parseDay(key).toLocaleDateString('en-GB', opts).toLowerCase();
  }
  function moodWord(v) {
    const r = Math.round(v);
    const m = S.moodFor(Math.min(5, Math.max(1, r)));
    return m;
  }

  /* ---------- the chart ----------
     one measure (mood, 1–5), two marks: daily dots + 7-day line. */
  function moodChart(series, rangeDays) {
    const t = S.today();
    const firstData = series.length ? series[0].day : t;
    let from = rangeDays ? S.addDays(t, -(rangeDays - 1)) : firstData;
    if (!rangeDays && S.daysBetween(from, t) < 13) from = S.addDays(t, -13);
    const span = Math.max(1, S.daysBetween(from, t));
    const pts = series.filter(p => p.day >= from);
    const roll = rolling(series, from, t);

    const W = 640, H = 230, L = 40, R = 14, T = 14, B = 30;
    const x = (day) => L + (S.daysBetween(from, day) / span) * (W - L - R);
    const y = (v) => T + (5 - v) / 4 * (H - T - B);
    const NS = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

    const fig = el('figure', 'chart');
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', class: 'chart-svg' });
    const last = roll.filter(r => r.avg !== null).pop();
    svg.setAttribute('aria-label', `mood from ${fmtDay(from)} to today. ${pts.length} days with a check-in.` +
      (last ? ` latest 7-day average ${last.avg.toFixed(1)} out of 5.` : ''));

    // grid + y labels (emoji scale)
    for (let v = 1; v <= 5; v++) {
      svg.appendChild(svgEl('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'chart-grid' }));
      const lab = svgEl('text', { x: L - 12, y: y(v) + 5, class: 'chart-ylab', 'text-anchor': 'middle' });
      lab.textContent = S.moodFor(v).emoji;
      svg.appendChild(lab);
    }
    // x labels: start, middle, today
    const ticks = [from, S.addDays(from, Math.round(span / 2)), t];
    ticks.forEach((d, i) => {
      const lab = svgEl('text', { x: x(d), y: H - 8, class: 'chart-xlab', 'text-anchor': i === 0 ? 'start' : i === 2 ? 'end' : 'middle' });
      lab.textContent = i === 2 ? 'today' : fmtDay(d);
      svg.appendChild(lab);
    });

    // 7-day line (broken where there isn't enough data)
    let dPath = '', pen = false;
    for (const r of roll) {
      if (r.avg === null) { pen = false; continue; }
      dPath += `${pen ? 'L' : 'M'}${x(r.day).toFixed(1)},${y(r.avg).toFixed(1)}`;
      pen = true;
    }
    if (dPath) svg.appendChild(svgEl('path', { d: dPath, class: 'chart-line' }));

    // daily dots
    const dotR = span > 60 ? 3.5 : 4.5;
    for (const p of pts) svg.appendChild(svgEl('circle', { cx: x(p.day), cy: y(p.avg), r: dotR, class: 'chart-dot' }));

    // hover layer: crosshair + tooltip, nearest day
    const cross = svgEl('line', { y1: T, y2: H - B, class: 'chart-cross', visibility: 'hidden' });
    const ring = svgEl('circle', { r: dotR + 3, class: 'chart-ring', visibility: 'hidden' });
    svg.append(cross, ring);
    const hit = svgEl('rect', { x: L, y: 0, width: W - L - R, height: H, fill: 'transparent' });
    svg.appendChild(hit);
    const tip = el('div', 'chart-tip');
    tip.hidden = true;
    const rollMap = new Map(roll.map(r => [r.day, r.avg]));
    const ptMap = new Map(pts.map(p => [p.day, p]));

    function showAt(clientX) {
      const box = svg.getBoundingClientRect();
      const sx = (clientX - box.left) / box.width * W;
      const offset = Math.round((sx - L) / (W - L - R) * span);
      const day = S.addDays(from, Math.max(0, Math.min(span, offset)));
      const p = ptMap.get(day), r = rollMap.get(day);
      cross.setAttribute('x1', x(day)); cross.setAttribute('x2', x(day));
      cross.setAttribute('visibility', 'visible');
      if (p) { ring.setAttribute('cx', x(day)); ring.setAttribute('cy', y(p.avg)); ring.setAttribute('visibility', 'visible'); }
      else ring.setAttribute('visibility', 'hidden');
      tip.replaceChildren(
        el('strong', null, fmtDay(day, { weekday: 'short', day: 'numeric', month: 'short' })),
        el('span', null, p ? `${moodWord(p.avg).emoji} ${p.avg.toFixed(1)} · ${p.n} check-in${p.n === 1 ? '' : 's'}` : 'no check-in'),
        el('span', 'muted', r !== null && r !== undefined ? `7-day average ${r.toFixed(1)}` : '')
      );
      tip.hidden = false;
      const px = x(day) / W * box.width;
      tip.style.left = Math.min(Math.max(px, 70), box.width - 70) + 'px';
    }
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); ring.setAttribute('visibility', 'hidden'); };
    hit.addEventListener('pointermove', (e) => showAt(e.clientX));
    hit.addEventListener('pointerdown', (e) => showAt(e.clientX));
    hit.addEventListener('pointerleave', hide);

    const legend = el('div', 'chart-legend');
    const k1 = el('span', 'key key--dot', 'each day');
    const k2 = el('span', 'key key--line', '7-day average');
    legend.append(k1, k2);

    const plot = el('div', 'chart-plot');
    plot.append(svg, tip);
    fig.append(legend, plot);

    // table view — same data, readable without the picture
    const det = el('details', 'chart-table');
    det.appendChild(el('summary', null, 'show as a list'));
    const table = el('table');
    const thead = el('tr');
    ['day', 'mood', 'check-ins', '7-day avg'].forEach(h => thead.appendChild(el('th', null, h)));
    table.appendChild(thead);
    for (const p of pts.slice().reverse()) {
      const tr = el('tr');
      const r = rollMap.get(p.day);
      [fmtDay(p.day, { weekday: 'short', day: 'numeric', month: 'short' }), `${moodWord(p.avg).emoji} ${p.avg.toFixed(1)}`, String(p.n), r != null ? r.toFixed(1) : '–']
        .forEach(c => tr.appendChild(el('td', null, c)));
      table.appendChild(tr);
    }
    det.appendChild(table);
    fig.appendChild(det);
    return fig;
  }

  window.AfterInsights = {
    dailySeries, rolling, trend, thenAndNow, topTags, weekdayPattern, lookBack,
    milestones, humanSpan, graduationReady, moodChart, fmtDay, moodWord, mean
  };
})();
