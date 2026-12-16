/* after — flows
   Each flow is an async function. It talks through `convo`, and returns the
   next flow to run (or [flow, arg]). go() runs that chain and cancels it
   cleanly when the user navigates somewhere else. */
(function () {
  'use strict';
  if (window.__AFTER_INIT__) return;
  window.__AFTER_INIT__ = true;

  const S = window.AfterStore;
  const I = window.AfterInsights;
  const Convo = window.AfterConvo;
  const el = Convo.el;
  let convo;

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const name = () => (S.profile ? S.profile.name : '');
  const ex = () => (S.profile ? S.profile.exName : null);
  const brokeUp = () => (ex() ? `since you and ${ex()} broke up` : 'since the break-up');
  function daysSince() {
    const p = S.profile;
    return p && p.breakupDate ? Math.max(0, S.daysBetween(p.breakupDate, S.today())) : null;
  }
  const longDate = (k) => I.fmtDay(k, { day: 'numeric', month: 'long', year: 'numeric' });

  /* ---------------- navigation ---------------- */
  let runId = 0;
  async function go(flow, arg) {
    const id = ++runId;
    convo.reset();
    window.scrollTo(0, 0);
    let next = flow, a = arg;
    while (next && id === runId) {
      updateHeader(next);
      convo.setPace(next === onboarding ? 'gentle' : S.settings.pace);
      try {
        const r = await next(a);
        if (Array.isArray(r)) { next = r[0]; a = r[1]; } else { next = r; a = undefined; }
      } catch (err) {
        if (Convo.isCancel(err)) return;
        console.error('after:', err);
        convo.reset();
        convo.add(el('p', 'line after-line', 'something went wrong on our side. refresh the page and we’ll pick up where you left off.'));
        return;
      }
    }
  }

  function updateHeader(flow) {
    const onboarded = !!S.profile;
    document.getElementById('nav-settings').hidden = !onboarded;
    document.getElementById('nav-home').disabled = !onboarded;
    document.body.classList.toggle('is-onboarding', flow === onboarding);
  }

  /* a panel with a back button; resolves when they leave */
  function panel(cls) {
    const root = el('section', 'panel ' + (cls || ''));
    const body = el('div', 'panel-body');
    const foot = el('div', 'panel-foot');
    const back = el('button', 'btn btn-ghost', '← back');
    back.type = 'button';
    foot.appendChild(back);
    root.append(body, foot);
    return {
      root, body,
      mount() { convo.show(root); return this; },
      closed() { return convo.waitFor((done) => back.addEventListener('click', () => done())); }
    };
  }

  function section(title, ...kids) {
    const s = el('div', 'panel-section');
    if (title) s.appendChild(el('h2', 'panel-h', title));
    kids.filter(Boolean).forEach(k => s.appendChild(typeof k === 'string' ? el('p', null, k) : k));
    return s;
  }

  function download(filename, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = el('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const exportBackup = () => download(`after-backup-${S.today()}.json`, S.exportJSON());

  /* ---------------- copy ---------------- */
  const MOOD_REPLY = {
    1: [`oh, {n}. we're sorry it's this hard right now.`, 'that sounds really heavy. thank you for telling us.', "we're sorry. today's a hard one."],
    2: ["low days are part of it. they don't undo your progress.", "that's okay. not every day has to be a good one.", 'thanks for being honest. a low day is still a day you got through.'],
    3: ['okay is underrated. okay is enough.', 'steady. that counts for more than you think.', 'okay is a perfectly good place to be.'],
    4: ['good. we love to hear that.', "that's really good to hear.", 'a good day. hold onto that.'],
    5: ["that's brilliant, {n}. really.", "look at you. that's wonderful.", 'a great day. remember this one.']
  };
  const TAG_REPLY = {
    missing: () => `missing ${ex() || 'them'} doesn't mean you made the wrong call. it just means it mattered.`,
    angry: () => "anger's allowed here. it usually means something mattered.",
    lonely: () => 'lonely is one of the hardest ones. is there someone you could message today, even just to say hi?',
    anxious: () => 'anxiety is very sure about how things will turn out. it is usually wrong. this will pass.',
    numb: () => "numb is your mind taking a breather. it's more common than people say.",
    sad: () => 'let yourself feel it. it tends to move through quicker that way.',
    tired: () => 'heartbreak is exhausting. rest is part of healing, not a break from it.',
    confused: () => "it's okay not to have it figured out yet.",
    hopeful: () => "hold onto hopeful. it's a sign of where you're heading.",
    relieved: () => "relief is allowed too. you don't owe anyone sadness.",
    proud: () => 'you should be proud. we are.',
    calm: () => 'calm. enjoy that.'
  };
  const TAG_PRIORITY = ['missing', 'lonely', 'anxious', 'angry', 'numb', 'proud', 'relieved', 'hopeful', 'tired', 'confused', 'sad', 'calm'];

  const PROMPTS = [
    "what's taking up the most space in your head right now?",
    "what do you miss? and what don't you miss at all?",
    'what would you tell a friend going through exactly this?',
    "what's one small thing you're looking forward to?",
    'describe a moment today when you felt okay, even briefly.',
    'what are you ready to stop carrying?',
    'who has shown up for you lately?',
    "what's a part of yourself you want back?",
    'if this time next year looked good, what would it look like?',
    "what's one thing you handled this week that you're proud of?",
    "what are you still angry about? let it out here. nobody's reading.",
    'what did this relationship teach you about what you need?',
    "what's something you can do now that you couldn't before?",
    'what does a kind day for yourself look like tomorrow?'
  ];
  const SAVED = ['saved. that took something.', "got it. it's safe here.", "written down. it's out of your head now."];

  /* ---------------- onboarding ---------------- */
  async function onboarding() {
    const hint = el('p', 'tap-hint', 'tap anywhere to speed up');
    document.body.appendChild(hint);
    setTimeout(() => hint.classList.add('tap-hint--gone'), 9000);
    setTimeout(() => hint.remove(), 11000);

    await convo.say(['hey', 'welcome to after.', "we're glad you're here.", "don't think we've met before...", 'who are we speaking to?']);
    const n = await convo.askText({ placeholder: 'your name', maxLength: 40 });

    await convo.say([`nice to meet you, ${n}`, "we know you probably didn't want to be here...", 'but here you are, so let us help.', "you should be so proud you've made this step."]);
    await convo.clear();

    await convo.say([
      'to really personalise this, it might help to know who this is about.',
      `you don't have to, ${n}. it never leaves this device.`,
      "if you'd like to tell us their name, tell us now."
    ]);
    const exName = await convo.askText({ placeholder: 'their name', skipLabel: "i'd rather not", maxLength: 40 });
    if (exName) await convo.say(["thanks. that was brave. we're proud of you."]);
    else await convo.say(["hey, that's fine. we get it's hard.", "we're not here to judge. just to help, we hope."]);
    await convo.clear();

    await convo.say([
      "it can help to see how far you've come.",
      exName ? `when did you and ${exName} break up?` : 'when did it end?'
    ]);
    const date = await convo.askDate({ max: S.today(), skipLabel: "i'm not sure", format: longDate });
    if (date) {
      const d = S.daysBetween(date, S.today());
      if (d === 0) await convo.say(["today. that's so raw.", "we're really glad you came here."]);
      else if (d < 7) await convo.say([`${d} day${d === 1 ? '' : 's'}. it's all still so new.`, 'be gentle with yourself.']);
      else await convo.say([`${I.humanSpan(d)}. that's ${d} days you've already got through.`]);
    } else {
      await convo.say(["that's okay. you can add it later in settings if you want."]);
    }
    await convo.clear();

    await convo.say([
      "this will help you see how well you're doing.",
      "day 0 or day 100, it helps to know it's behind you.",
      "do you want to hear more about what after is all about?",
      'or would you rather get straight into it?'
    ]);
    const more = await convo.askChoice([
      { label: 'tell me more', value: true },
      { label: 'straight into it', value: false }
    ]);
    await convo.clear();

    if (more) {
      await convo.say([
        `after is designed to be deleted, ${n}.`,
        "we want to be so good that eventually, you don't need us.",
        "a few days, a few months, longer. it doesn't matter.",
        "we'd rather you get through this in whatever way is best for you.",
        'with check-ins, journalling, and a look at how far you have come, we want you to heal and build, and come out of this...'
      ]);
      await convo.say(['stronger.'], { cls: 'line--soft' });
      await convo.say(['happier.'], { cls: 'line--soft' });
      await convo.say(['healed.'], { cls: 'line--soft' });
      await convo.clear();
    }

    await convo.say([
      'one more thing.',
      'everything you tell us stays on this device. no accounts. nothing leaves your browser.',
      "and if it ever feels like too much, tap 'help' at the top. there are real people ready to listen, any time, for free."
    ]);
    S.setProfile({ name: n, exName: exName || null, breakupDate: date || null, createdAt: new Date().toISOString() });
    await convo.say(["let's get started :)"]);
    await convo.clear();
    return [checkin, { first: true }];
  }

  /* ---------------- home ---------------- */
  function greeting(opts) {
    if (opts && opts.afterFirst) {
      return ['this is your space now.', "whenever you come back, you'll land here.", 'what would help right now?'];
    }
    const n = name(), h = new Date().getHours();
    const lines = [];
    if (h < 5) lines.push(`it's late, ${n}.`, "can't sleep? we're here.");
    else if (h < 12) lines.push(`morning, ${n}.`);
    else if (h < 18) lines.push(`hey, ${n}.`);
    else lines.push(`evening, ${n}.`);

    const d = daysSince();
    if (d !== null) {
      const ms = I.milestones(d).reached.slice(-1)[0];
      if (ms && ms.d === d) lines.push(`it's been ${ms.label} ${brokeUp()}. that's worth noticing.`);
      else if (d > 0) lines.push(`day ${d} ${brokeUp()}.`);
    }

    const entries = S.entries;
    const last = entries[entries.length - 1];
    if (last) {
      const gap = S.daysBetween(S.dayKey(last.ts), S.today());
      if (gap === 0) lines.push('good to see you again today.');
      else if (gap >= 4) lines.push("it's been a few days. no pressure. we're just glad you're here.");
    }
    const tr = I.trend(I.dailySeries(entries));
    if (tr.status === 'up' && Math.random() < 0.6) lines.push("your mood's been lifting lately. just so you know.");
    lines.push('what would help right now?');
    return lines;
  }

  async function home(opts) {
    if (!S.profile) return onboarding;
    if (!(opts && opts.afterFirst) && I.graduationReady(S.state)) return graduation;
    await convo.say(greeting(opts));
    const next = await convo.askChoice([
      { label: "log how i'm feeling", value: 'checkin' },
      { label: 'write something', value: 'write' },
      { label: 'read my journal', value: 'journal' },
      { label: "how far i've come", value: 'progress' },
      { label: 'unsent letter', value: 'letter', kind: 'quiet' },
      { label: 'breathe', value: 'breathe', kind: 'quiet' }
    ], { echo: false, layout: 'menu' });
    await convo.clear(600);
    return { checkin, write, journal, progress, letter, breathe: breatheFlow }[next];
  }

  /* ---------------- check-in ---------------- */
  async function checkin(opts = {}) {
    const today = S.today();
    const already = S.entries.some(e => e.mood && S.dayKey(e.ts) === today);
    await convo.say(opts.first ? ['so. how are you feeling right now?']
      : already ? ['back again. how are you feeling now?']
      : [pick(['how are you feeling right now?', "how's it going today?", 'how are you, honestly?'])]);

    const mood = await convo.askMood(S.MOODS);
    const entry = S.addEntry({ mood }); // saved straight away, so nothing is lost if they leave
    await convo.say([pick(MOOD_REPLY[mood]).replace('{n}', name()), 'anything in particular?']);

    const tags = await convo.askTags(S.TAGS.map(t => ({ id: t.id, label: S.tagLabel(t.id) })), { doneLabel: "that's it", skipLabel: 'not really' });
    if (tags.length) {
      S.updateEntry(entry.id, { tags });
      const key = TAG_PRIORITY.find(t => tags.includes(t));
      await convo.say([TAG_REPLY[key]()]);
    }

    if (mood <= 2) {
      const opts2 = [{ label: 'breathe with us for a minute', value: 'breathe' }];
      if (mood === 1) opts2.push({ label: 'talk to someone', value: 'help' });
      opts2.push({ label: 'not now', value: 'no', kind: 'ghost' });
      await convo.say(mood === 1
        ? ['if it’s more than a bad day, you don’t have to carry it on your own.', 'would a minute of slow breathing help? or we can show you people to talk to, right now.']
        : ['would a minute of slow breathing help?']);
      const c = await convo.askChoice(opts2);
      if (c === 'help') {
        const dlg = openHelp();
        await convo.waitFor((done) => dlg.addEventListener('close', () => done(), { once: true }));
        await convo.say(["we'll be right here whenever you need us."]);
        await convo.clear();
        return home;
      }
      if (c === 'breathe') {
        await convo.clear(600);
        await breathing();
        await convo.clear(600);
      }
    }

    await convo.say([opts.first ? "want to write anything down? it can help to get it out of your head." : 'want to write about it?']);
    const w = await convo.askChoice([
      { label: 'write about it', value: true },
      { label: 'not right now', value: false, kind: 'ghost' }
    ]);
    if (w) {
      const text = await convo.askText({
        multiline: true, echo: false, skipLabel: 'actually, not now',
        placeholder: mood <= 2 ? "what's weighing on you?" : mood === 3 ? "what's on your mind?" : 'what made today good?'
      });
      if (text) { S.updateEntry(entry.id, { text }); await convo.say([pick(SAVED)]); }
    }

    if (opts.first) {
      await convo.say(["that's your first check-in done.", 'come back whenever you need to. once a day, ten times a day, or not for a week. there are no rules here.']);
    } else {
      await convo.say([mood <= 2 ? pick(['be gentle with yourself today.', 'one hour at a time is enough.']) : mood === 3 ? 'thanks for checking in.' : pick(['go enjoy it.', 'thanks for sharing the good bits too.'])]);
    }
    await convo.clear();
    return [home, { afterFirst: !!opts.first }];
  }

  /* ---------------- write ---------------- */
  async function write() {
    await convo.say([pick(['the page is yours.', 'go on. nobody else will read this.'])]);
    const wantPrompt = await convo.askChoice([
      { label: 'give me a prompt', value: true },
      { label: 'just write', value: false }
    ]);
    let placeholder = 'start anywhere...';
    if (wantPrompt) { const pr = pick(PROMPTS); await convo.say([pr]); placeholder = ''; }
    const text = await convo.askText({ multiline: true, echo: false, placeholder, skipLabel: 'never mind' });
    if (text) { S.addEntry({ text }); await convo.say([pick(SAVED)]); }
    else await convo.say(["that's okay. some days the words don't come."]);
    await convo.clear();
    return home;
  }

  /* ---------------- journal ---------------- */
  function entryCard(e, onDelete) {
    const card = el('article', 'entry');
    const head = el('header', 'entry-head');
    const when = el('time', 'entry-time', new Date(e.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
    when.dateTime = e.ts;
    head.appendChild(when);
    if (e.mood) {
      const m = S.moodFor(e.mood);
      head.appendChild(el('span', 'entry-mood', `${m.emoji} ${m.label}`));
    }
    const del = el('button', 'link-btn entry-del', 'delete');
    del.type = 'button';
    head.appendChild(del);
    card.appendChild(head);

    if (e.tags.length) {
      const tags = el('div', 'entry-tags');
      e.tags.forEach(t => tags.appendChild(el('span', 'tag', S.tagLabel(t))));
      card.appendChild(tags);
    }
    if (e.text) {
      const p = el('p', 'entry-text', e.text);
      card.appendChild(p);
      if (e.text.length > 600) {
        p.classList.add('entry-text--clamped');
        const more = el('button', 'link-btn', 'read all');
        more.type = 'button';
        more.addEventListener('click', () => { p.classList.remove('entry-text--clamped'); more.remove(); });
        card.appendChild(more);
      }
    }

    del.addEventListener('click', () => {
      const confirmRow = el('div', 'entry-confirm');
      confirmRow.appendChild(el('span', 'muted', 'delete this for good?'));
      const yes = el('button', 'btn btn-danger small', 'delete');
      const no = el('button', 'btn btn-ghost small', 'keep it');
      yes.type = no.type = 'button';
      confirmRow.append(yes, no);
      del.hidden = true;
      card.appendChild(confirmRow);
      no.addEventListener('click', () => { confirmRow.remove(); del.hidden = false; });
      yes.addEventListener('click', () => { S.deleteEntry(e.id); card.classList.add('entry--gone'); setTimeout(() => { card.remove(); onDelete(); }, 500); });
    });
    return card;
  }

  async function journal() {
    const entries = S.entries;
    if (!entries.length) {
      await convo.say(["there's nothing here yet.", 'whenever you check in or write something, it will be kept here.']);
    } else {
      const written = entries.filter(e => e.text).length;
      await convo.say([written ? "here's everything so far." : "here are your check-ins so far. you haven't written anything yet, and that's fine."]);
    }

    const pnl = panel('panel--journal');
    const filters = el('div', 'seg');
    const list = el('div', 'journal-list');
    let mode = 'all';
    [['all', 'everything'], ['written', 'just writing']].forEach(([v, label]) => {
      const b = el('button', 'seg-btn', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(v === mode));
      b.addEventListener('click', () => {
        mode = v;
        filters.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        render();
      });
      filters.appendChild(b);
    });
    const count = el('p', 'muted small-print');

    function render() {
      const items = S.entries.filter(e => mode === 'all' || e.text).slice().reverse();
      const nCheck = S.entries.filter(e => e.mood).length, nWritten = S.entries.filter(e => e.text).length;
      count.textContent = `${nCheck} check-in${nCheck === 1 ? '' : 's'} · ${nWritten} written entr${nWritten === 1 ? 'y' : 'ies'}`;
      list.replaceChildren();
      if (!items.length) { list.appendChild(el('p', 'muted', mode === 'written' ? 'nothing written yet.' : 'nothing here yet.')); return; }
      let lastDay = null, group = null;
      for (const e of items) {
        const k = S.dayKey(e.ts);
        if (k !== lastDay) {
          lastDay = k;
          group = el('div', 'day-group');
          const diff = S.daysBetween(k, S.today());
          const label = diff === 0 ? 'today' : diff === 1 ? 'yesterday' : I.fmtDay(k, { weekday: 'long', day: 'numeric', month: 'long' });
          group.appendChild(el('h3', 'day-head', label));
          list.appendChild(group);
        }
        group.appendChild(entryCard(e, render));
      }
    }
    render();
    if (entries.length) pnl.body.append(filters, count);
    pnl.body.appendChild(list);
    pnl.mount();
    await pnl.closed();
    await convo.clear(600);
    return home;
  }

  /* ---------------- progress & stats ---------------- */
  async function progress() {
    const entries = S.entries;
    const series = I.dailySeries(entries);
    const tr = I.trend(series);
    const d = daysSince();
    const lines = [];
    if (d !== null) lines.push(d === 0 ? `it happened today. you're already here, and that matters.` : `it's been ${I.humanSpan(d)} ${brokeUp()}.`);
    if (tr.status === 'up') lines.push("and your mood's trending upwards. look:");
    else if (tr.status === 'down') lines.push('the last couple of weeks have been harder.', "that's part of it too. healing doesn't go in a straight line.");
    else if (tr.status === 'steady') lines.push('things have been fairly steady lately.');
    else lines.push(series.length ? "check in a few more times and we'll start to show you which way things are heading." : "once you've checked in a few times, we'll show you how things are moving.");
    await convo.say(lines);

    const pnl = panel('panel--progress');

    // time
    if (d !== null) {
      const ms = I.milestones(d);
      const hero = el('div', 'hero');
      hero.append(el('span', 'hero-num', String(d)), el('span', 'hero-label', `day${d === 1 ? '' : 's'} ${brokeUp()}`));
      const row = el('div', 'milestones');
      ms.reached.forEach(m => row.appendChild(el('span', 'milestone milestone--done', '✓ ' + m.label)));
      if (ms.next) row.appendChild(el('span', 'milestone', `next: ${ms.next.label}, in ${ms.inDays} day${ms.inDays === 1 ? '' : 's'}`));
      pnl.body.appendChild(section(null, hero, row));
    } else {
      const since = S.daysBetween(S.dayKey(S.profile.createdAt), S.today()) + 1; // counting today
      const hero = el('div', 'hero');
      hero.append(el('span', 'hero-num', String(since)), el('span', 'hero-label', `day${since === 1 ? '' : 's'} with after`));
      pnl.body.appendChild(section(null, hero, el('p', 'muted small-print', 'add your break-up date in settings to count from then instead.')));
    }

    // mood over time
    if (series.length) {
      const chartWrap = el('div');
      const seg = el('div', 'seg');
      const ranges = [[14, '2 weeks'], [30, 'month'], [90, '3 months'], [0, 'all']];
      let range = 30;
      const drawChart = () => chartWrap.replaceChildren(I.moodChart(series, range));
      ranges.forEach(([v, label]) => {
        const b = el('button', 'seg-btn', label);
        b.type = 'button';
        b.setAttribute('aria-pressed', String(v === range));
        b.addEventListener('click', () => { range = v; seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); drawChart(); });
        seg.appendChild(b);
      });
      drawChart();
      let trendText = null;
      if (tr.status !== 'unknown') {
        const m = I.moodWord(tr.avg);
        const sign = tr.change >= 0 ? '+' : '−';
        trendText = el('div', 'trend trend--' + tr.status);
        trendText.append(
          el('p', 'trend-head', tr.status === 'up' ? 'trending upwards ↗' : tr.status === 'down' ? 'a harder stretch ↘' : 'holding steady →'),
          el('p', 'muted small-print', `last two weeks: average ${m.emoji} ${tr.avg.toFixed(1)} out of 5, ${sign}${Math.abs(tr.change).toFixed(1)} from start to finish`)
        );
      } else {
        trendText = el('p', 'trend muted', `check in on ${tr.need} more day${tr.need === 1 ? '' : 's'} in the next two weeks to see a trend.`);
      }
      pnl.body.appendChild(section('your mood', seg, chartWrap, trendText));
    }

    // then & now
    const tn = I.thenAndNow(series);
    if (tn) {
      const a = I.moodWord(tn.then), b = I.moodWord(tn.now);
      const diff = tn.now - tn.then;
      const box = el('div', 'then-now');
      const col = (label, m, v) => { const c = el('div', 'tn-col'); c.append(el('span', 'tn-emoji', m.emoji), el('span', 'tn-val', v.toFixed(1)), el('span', 'muted small-print', label)); return c; };
      box.append(col('your first week', a, tn.then), el('span', 'tn-arrow', '→'), col('this week', b, tn.now));
      const note = diff >= 0.3 ? "that's real progress. you did that." : diff <= -0.3 ? "this week's been heavier than when you started. that happens. it doesn't erase the good days." : 'about the same as when you started. steady is still moving.';
      pnl.body.appendChild(section('then and now', box, el('p', null, note)));
    }

    // feelings
    const tags = I.topTags(entries).slice(0, 6);
    if (tags.length) {
      const max = tags[0].n;
      const bars = el('div', 'bars');
      tags.forEach(t => {
        const row = el('div', 'bar-row');
        const track = el('div', 'bar-track');
        const fill = el('div', 'bar-fill');
        fill.style.width = Math.max(4, t.n / max * 100) + '%';
        track.appendChild(fill);
        row.append(el('span', 'bar-label', S.tagLabel(t.id)), track, el('span', 'bar-n', String(t.n)));
        bars.appendChild(row);
      });
      const wk = I.weekdayPattern(entries);
      pnl.body.appendChild(section('what you’ve felt most this month', bars,
        wk ? el('p', 'muted', `${wk.hardest} tend to be hardest. ${wk.easiest} tend to be easiest. worth planning something kind for ${wk.hardest}.`) : null));
    }

    // look back
    const lb = I.lookBack(entries);
    if (lb) {
      const ago = S.daysBetween(S.dayKey(lb.ts), S.today());
      const q = el('blockquote', 'look-back', lb.text.length > 400 ? lb.text.slice(0, 400) + '…' : lb.text);
      pnl.body.appendChild(section(`${I.humanSpan(ago)} ago, you wrote`, q, el('p', 'muted', "you've come a long way since then, even if it doesn't always feel like it.")));
    }

    // numbers
    const words = entries.reduce((n, e) => n + (e.text ? e.text.trim().split(/\s+/).length : 0), 0);
    const nums = el('div', 'nums');
    [[entries.filter(e => e.mood).length, 'check-ins'], [entries.filter(e => e.text).length, 'entries written'], [words, 'words written']]
      .forEach(([v, l]) => { const c = el('div', 'num'); c.append(el('span', 'num-v', v.toLocaleString('en-GB')), el('span', 'muted small-print', l)); nums.appendChild(c); });
    pnl.body.appendChild(section('so far', nums));

    pnl.mount();
    await pnl.closed();
    await convo.clear(600);
    return home;
  }

  /* ---------------- B: breathing ---------------- */
  async function breathing() {
    await convo.say(['breathe in as the circle grows, and out as it shrinks.', "we'll do a minute together."]);
    const wrap = el('div', 'breathe');
    const circle = el('div', 'breathe-circle');
    const label = el('p', 'breathe-label', 'get comfortable');
    const stop = el('button', 'btn btn-ghost small', 'stop');
    stop.type = 'button';
    wrap.append(circle, label, stop);
    convo.show(wrap);

    let stopped = false;
    const stopP = convo.waitFor((done) => stop.addEventListener('click', () => { stopped = true; done(); }));
    const phase = async (text, cls, ms) => {
      if (stopped) return;
      label.textContent = text;
      circle.className = 'breathe-circle ' + cls;
      circle.style.transitionDuration = ms + 'ms';
      await Promise.race([convo.sleep(ms, false), stopP]);
    };
    await phase('get comfortable', 'is-small', 2500);
    for (let i = 0; i < 4 && !stopped; i++) {
      await phase('breathe in', 'is-big', 4000);
      await phase('hold', 'is-big is-hold', 4000);
      await phase('and out', 'is-small', 6000);
    }
    stop.disabled = true;
    label.textContent = stopped ? 'that’s okay' : 'well done';
    await convo.say([stopped ? 'even a few breaths help.' : pick(["how's that?", 'a little lighter, maybe.'])]);
    await convo.sleep(1200);
  }

  async function breatheFlow() {
    await breathing();
    await convo.clear();
    return home;
  }

  /* ---------------- A: unsent letter ---------------- */
  async function letter() {
    const who = ex();
    await convo.say([
      who ? `write to ${who}.` : 'write to them.',
      "say everything you never got to say. or everything you did, one more time.",
      "this won't be saved and it won't be sent. it isn't for them. it's for you."
    ]);
    const text = await convo.askText({ multiline: true, echo: false, placeholder: who ? `dear ${who},` : 'dear...', submitLabel: 'let it go', skipLabel: 'not today' });
    if (!text) { await convo.say(["that's okay. it'll be here when you're ready."]); await convo.clear(); return home; }

    // show the letter, then let it dissolve, word by word
    const paper = el('div', 'letter');
    text.split(/(\s+)/).forEach((w) => {
      if (!w.trim()) { paper.appendChild(document.createTextNode(w)); return; }
      const s = el('span', 'letter-word', w);
      s.style.setProperty('--dx', (Math.random() * 60 - 30).toFixed(0) + 'px');
      s.style.setProperty('--dy', (-40 - Math.random() * 80).toFixed(0) + 'px');
      s.style.setProperty('--delay', (Math.random() * 2.2).toFixed(2) + 's');
      paper.appendChild(s);
    });
    convo.show(paper);
    await convo.sleep(1800, false);
    paper.classList.add('letter--go');
    await convo.sleep(Convo.reduceMotion ? 1200 : 5200, false);
    paper.remove();
    await convo.say(["it's gone.", 'nothing was kept. but you said it, and that counts.']);
    await convo.clear();
    return home;
  }

  /* ---------------- C: help ----------------
     an instant overlay, not a flow: it never interrupts anything and
     appears straight away, with no slow typing. */
  function openHelp() {
    const dlg = document.getElementById('help-dialog');
    if (!dlg.open) dlg.showModal();
    return dlg;
  }

  /* ---------------- settings ---------------- */
  async function settings() {
    await convo.say(['your settings. everything here stays on this device.']);
    const p = S.profile;
    const pnl = panel('panel--settings');

    // profile
    const form = el('form', 'form');
    const field = (label, input, note) => {
      const l = el('label', 'form-row');
      l.append(el('span', 'form-label', label), input);
      if (note) l.appendChild(el('span', 'muted small-print', note));
      return l;
    };
    const nameIn = el('input', 'field'); nameIn.value = p.name; nameIn.maxLength = 40; nameIn.required = true;
    const exIn = el('input', 'field'); exIn.value = p.exName || ''; exIn.maxLength = 40; exIn.placeholder = 'leave blank to keep it private';
    const dateIn = el('input', 'field'); dateIn.type = 'date'; dateIn.max = S.today(); dateIn.value = p.breakupDate || '';
    const saveBtn = el('button', 'btn btn-primary', 'save');
    const saved = el('span', 'form-note');
    form.append(field('your name', nameIn), field('their name', exIn), field('when it ended', dateIn), el('div', 'form-actions'));
    form.lastChild.append(saveBtn, saved);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!nameIn.value.trim()) return;
      if (dateIn.value && dateIn.value > S.today()) { saved.textContent = "that date's in the future."; return; }
      S.setProfile({ name: nameIn.value.trim(), exName: exIn.value.trim() || null, breakupDate: dateIn.value || null });
      saved.textContent = 'saved ✓';
      setTimeout(() => (saved.textContent = ''), 2500);
    });

    // pace
    const paceBox = el('div', 'seg');
    [['slow', 'slower'], ['gentle', 'gentle'], ['quick', 'quicker']].forEach(([v, label]) => {
      const b = el('button', 'seg-btn', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(S.settings.pace === v));
      b.addEventListener('click', () => {
        S.setSetting('pace', v);
        paceBox.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      });
      paceBox.appendChild(b);
    });

    // backup
    const expBtn = el('button', 'btn', 'download a backup'); expBtn.type = 'button';
    expBtn.addEventListener('click', exportBackup);
    const impLabel = el('label', 'btn btn-ghost', 'restore a backup');
    const impIn = el('input'); impIn.type = 'file'; impIn.accept = 'application/json,.json'; impIn.className = 'visually-hidden';
    impLabel.appendChild(impIn);
    const impNote = el('p', 'form-note');
    impIn.addEventListener('change', async () => {
      const f = impIn.files && impIn.files[0];
      if (!f) return;
      if (!confirm('restoring replaces everything currently in after with the backup. carry on?')) { impIn.value = ''; return; }
      const res = S.importJSON(await f.text());
      impIn.value = '';
      if (res.ok) { impNote.textContent = 'restored ✓'; setTimeout(() => go(home), 900); }
      else impNote.textContent = res.reason;
    });
    const backupRow = el('div', 'form-actions');
    backupRow.append(expBtn, impLabel);

    // delete
    const delBtn = el('button', 'btn btn-danger', 'delete everything'); delBtn.type = 'button';
    let leaveTo = null;
    const delP = convo.waitFor((done) => delBtn.addEventListener('click', () => { leaveTo = 'delete'; done(); }));

    pnl.body.append(
      section('you', form),
      section('pace', el('p', 'muted', 'how quickly after talks. you can always tap to speed it up.'), paceBox),
      section('backup', el('p', 'muted', "your journal only lives in this browser. clearing your browsing data deletes it, and safari can clear it if you don't visit for a week or so. a backup file keeps it safe."), backupRow, impNote),
      section('delete', el('p', 'muted', 'after is designed to be deleted. when you’re ready, this removes everything for good.'), delBtn)
    );
    pnl.mount();
    await Promise.race([pnl.closed(), delP]);
    await convo.clear(600);
    return leaveTo === 'delete' ? [goodbye, { fromSettings: true }] : home;
  }

  /* ---------------- D: graduation ---------------- */
  async function graduation() {
    S.setSetting('graduation.offeredAt', new Date().toISOString());
    convo.setPace('slow');
    await convo.say([`${name()}, can we tell you something?`]);
    await convo.say([
      "you've been feeling lighter for a while now.",
      'more good days than hard ones.',
      'we said right at the start that after was designed to be deleted.',
      "maybe... you don't need us any more.",
      "and honestly? that's all we ever wanted for you."
    ]);
    const c = await convo.askChoice([
      { label: "you're right. i'm ready to let go.", value: true },
      { label: 'not yet', value: false, kind: 'ghost' }
    ]);
    if (c) { await convo.clear(); return [goodbye, { graduating: true }]; }
    await convo.say(["that's okay. there's no rush.", "we'll be right here."]);
    await convo.clear();
    convo.setPace(S.settings.pace);
    return [home, { afterFirst: false }];
  }

  async function goodbye(opts = {}) {
    const n = name();
    if (opts.graduating) {
      await convo.say(['before you go, do you want to keep a copy of what you wrote?', "you don't have to. sometimes letting it all go is the point."]);
    } else {
      await convo.say(['this deletes everything: your journal, every check-in, your name. all of it.', "there's no undo, and there's no copy anywhere else."]);
    }
    let c = await convo.askChoice([
      { label: opts.graduating ? 'download a copy' : 'download a backup first', value: 'download' },
      { label: opts.graduating ? 'no, let it all go' : 'delete everything', value: 'delete', kind: opts.graduating ? null : 'danger' },
      { label: 'go back', value: 'back', kind: 'ghost' }
    ]);
    if (c === 'download') {
      exportBackup();
      await convo.say(["downloaded. it's yours to keep, or to delete one day."]);
      c = await convo.askChoice([
        { label: opts.graduating ? 'let it all go' : 'delete everything now', value: 'delete', kind: 'danger' },
        { label: 'go back', value: 'back', kind: 'ghost' }
      ]);
    }
    if (c === 'back') { await convo.clear(); return home; }

    await convo.clear();
    S.wipe();
    updateHeader(null);
    document.body.classList.add('is-gone');
    convo.setPace('slow');
    await convo.say([
      `goodbye, ${n}.`,
      opts.graduating ? 'go and live the life that’s waiting for you.' : 'we hope you find what you need.',
      "you're stronger than you were when you got here."
    ]);
    await convo.sleep(1500, false);
    const end = el('div', 'the-end');
    const again = el('a', 'link-btn', 'start again');
    again.href = 'app.html';
    end.append(el('p', 'the-end-logo', 'after'), again);
    convo.show(end);
    return null;
  }

  /* ---------------- init ---------------- */
  document.addEventListener('DOMContentLoaded', () => {
    S.load();
    convo = new Convo(document.getElementById('stage'));
    document.getElementById('nav-home').addEventListener('click', () => S.profile && go(home));
    document.getElementById('nav-help').addEventListener('click', openHelp);
    const dlg = document.getElementById('help-dialog');
    dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.getElementById('nav-settings').addEventListener('click', () => S.profile && go(settings));
    go(S.profile ? home : onboarding);
  });

  // exposed for testing in the browser console only
  window.__after = { go: (f) => go({ home, checkin, write, journal, progress, letter, settings, graduation, breathe: breatheFlow }[f]) };
})();
