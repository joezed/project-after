/* after — conversation engine
   after "speaks" one line at a time with a typing indicator.
   Tapping anywhere while after is talking speeds the current lines up.
   reset() cancels whatever is in progress so navigation is always safe. */
(function () {
  'use strict';

  const CANCEL = Symbol('after.cancel');
  const PACE = { slow: 1.3, gentle: 1, quick: 0.45 };
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  class Convo {
    constructor(stage) {
      this.stage = stage;
      this.screen = null;
      this.factor = PACE.gentle;
      this.hurry = false;
      this.speaking = false;
      this.pending = new Set(); // { resolve, reject, timer }

      stage.addEventListener('click', (e) => {
        if (!this.speaking) return;
        if (e.target.closest('button, input, textarea, a, label, select')) return;
        this.hurryUp();
      });
      document.addEventListener('keydown', (e) => {
        if (this.speaking && (e.key === ' ' || e.key === 'Enter') &&
            !e.target.closest('input, textarea, button')) {
          e.preventDefault();
          this.hurryUp();
        }
      });
    }

    setPace(name) { this.factor = PACE[name] || PACE.gentle; }

    hurryUp() {
      this.hurry = true;
      for (const p of this.pending) {
        if (p.timer && p.hurriable) { clearTimeout(p.timer); this.pending.delete(p); p.resolve(); }
      }
    }

    /* cancel everything in flight; flows awaiting us get rejected with CANCEL */
    reset() {
      for (const p of this.pending) { if (p.timer) clearTimeout(p.timer); p.reject(CANCEL); }
      this.pending.clear();
      this.speaking = false;
      this.hurry = false;
      this.stage.classList.remove('is-speaking');
      this.stage.replaceChildren();
      this.screen = null;
    }

    static isCancel(err) { return err === CANCEL; }

    /* a wait that tap-to-hurry can cut short, and reset() can cancel */
    sleep(ms, hurriable = true) {
      if (hurriable && this.hurry) ms = Math.min(ms, 60);
      return new Promise((resolve, reject) => {
        const p = { resolve, reject, timer: null, hurriable };
        p.timer = setTimeout(() => { this.pending.delete(p); resolve(); }, ms);
        this.pending.add(p);
      });
    }

    /* a promise that waits on the user; reset() rejects it */
    waitFor(executor) {
      return new Promise((resolve, reject) => {
        const p = { resolve, reject, timer: null };
        this.pending.add(p);
        executor((v) => { this.pending.delete(p); resolve(v); });
      });
    }

    ensureScreen() {
      if (!this.screen) {
        this.screen = el('div', 'screen');
        this.stage.appendChild(this.screen);
      }
      return this.screen;
    }

    add(node) {
      this.ensureScreen().appendChild(node);
      // keep the newest thing in view without jumping
      requestAnimationFrame(() => node.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' }));
      return node;
    }

    /* after speaks. lines: string | string[] */
    async say(lines, opts = {}) {
      if (!Array.isArray(lines)) lines = [lines];
      lines = lines.filter(Boolean);
      if (!lines.length) return;
      this.hurry = false;
      this.speaking = true;
      this.stage.classList.add('is-speaking');
      try {
        for (let i = 0; i < lines.length; i++) {
          const text = lines[i];
          const typing = this.add(el('p', 'line typing'));
          typing.setAttribute('aria-hidden', 'true');
          typing.append(el('span'), el('span'), el('span'));
          const base = i === 0 && !opts.typeFirst ? 650 : 750 + text.length * 26;
          await this.sleep(Math.min(Math.max(base, 650), 2400) * this.factor);
          typing.remove();
          const line = el('p', 'line after-line' + (opts.cls ? ' ' + opts.cls : ''), text);
          this.add(line);
          await this.sleep((i === lines.length - 1 ? 700 : 550) * this.factor);
        }
      } finally {
        this.speaking = false;
        this.stage.classList.remove('is-speaking');
      }
    }

    /* the user's reply, shown softly on the right */
    echo(text) {
      if (!text) return;
      this.add(el('p', 'line you-line', text));
    }

    /* fade the current screen away */
    async clear(ms = 900) {
      const screen = this.screen;
      this.screen = null;
      if (!screen) return;
      screen.classList.add('screen--leaving');
      await this.sleep(reduceMotion ? 150 : ms, false);
      screen.remove();
    }

    /* free text. returns the string, or null if skipped */
    askText({ placeholder = '', multiline = false, submitLabel = null, skipLabel = null,
              maxLength = multiline ? 20000 : 60, echo = true, initial = '' } = {}) {
      const wrap = el('div', 'ask ask-text' + (multiline ? ' ask-text--multi' : ''));
      const field = multiline ? el('textarea', 'field field--multi') : el('input', 'field');
      if (!multiline) { field.type = 'text'; field.autocomplete = 'off'; field.enterKeyHint = 'send'; }
      field.placeholder = placeholder;
      field.maxLength = maxLength;
      field.value = initial;
      field.setAttribute('aria-label', placeholder || 'your answer');

      const actions = el('div', 'ask-actions');
      const send = el('button', 'btn btn-primary', submitLabel || (multiline ? 'save' : '→'));
      send.type = 'button';
      if (!submitLabel && !multiline) send.setAttribute('aria-label', 'send');
      actions.appendChild(send);
      let skip = null;
      if (skipLabel) { skip = el('button', 'btn btn-ghost', skipLabel); skip.type = 'button'; actions.appendChild(skip); }

      if (multiline) {
        wrap.append(field, actions);
        const hint = el('p', 'hint', 'ctrl + enter to save');
        if (!('ontouchstart' in window)) actions.appendChild(hint);
      } else {
        const row = el('div', 'field-row');
        row.append(field, send);
        wrap.appendChild(row);
        if (skip) { const r2 = el('div', 'ask-actions'); r2.appendChild(skip); wrap.appendChild(r2); }
      }

      const sync = () => { send.disabled = !field.value.trim(); };
      const grow = () => { if (multiline) { field.style.height = 'auto'; field.style.height = Math.min(field.scrollHeight + 2, window.innerHeight * 0.55) + 'px'; } };
      field.addEventListener('input', () => { sync(); grow(); });
      sync();

      this.add(wrap);
      setTimeout(() => { field.focus({ preventScroll: true }); grow(); }, 80);

      return this.waitFor((done) => {
        const finish = (val) => {
          field.disabled = true; send.disabled = true; if (skip) skip.disabled = true;
          wrap.classList.add('ask--done');
          setTimeout(() => wrap.remove(), 350);
          if (echo && val) this.echo(val);
          done(val);
        };
        send.addEventListener('click', () => { const v = field.value.trim(); if (v) finish(v); });
        if (skip) skip.addEventListener('click', () => finish(null));
        field.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' || e.isComposing) return;
          if (multiline && !(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          const v = field.value.trim();
          if (v) finish(v);
        });
      });
    }

    /* options: [{ label, value, kind?: 'primary'|'ghost'|'quiet' }] */
    askChoice(options, { echo = true, layout = 'stack' } = {}) {
      const wrap = el('div', 'ask ask-choice ask-choice--' + layout);
      const buttons = options.map((o, i) => {
        const b = el('button', 'choice' + (o.kind ? ' choice--' + o.kind : ''), o.label);
        b.type = 'button';
        b.style.animationDelay = (i * 0.12) + 's';
        wrap.appendChild(b);
        return b;
      });
      this.add(wrap);
      return this.waitFor((done) => {
        buttons.forEach((b, i) => b.addEventListener('click', () => {
          buttons.forEach(x => (x.disabled = true));
          wrap.classList.add('ask--done');
          setTimeout(() => wrap.remove(), 350);
          if (echo && options[i].echo !== false) this.echo(options[i].echoText || options[i].label);
          done(options[i].value);
        }));
      });
    }

    askMood(moods) {
      const wrap = el('div', 'ask ask-mood');
      wrap.setAttribute('role', 'group');
      wrap.setAttribute('aria-label', 'how you feel');
      const buttons = moods.map((m, i) => {
        const b = el('button', 'mood');
        b.type = 'button';
        b.style.animationDelay = (i * 0.1) + 's';
        b.setAttribute('aria-label', m.label);
        b.append(el('span', 'mood-emoji', m.emoji), el('span', 'mood-label', m.label));
        wrap.appendChild(b);
        return b;
      });
      this.add(wrap);
      return this.waitFor((done) => {
        buttons.forEach((b, i) => b.addEventListener('click', () => {
          buttons.forEach(x => (x.disabled = true));
          b.classList.add('mood--picked');
          wrap.classList.add('ask--done');
          setTimeout(() => wrap.remove(), 450);
          this.echo(moods[i].emoji);
          done(moods[i].value);
        }));
      });
    }

    /* multi-select chips. returns array of ids (may be empty) */
    askTags(tags, { doneLabel = 'done', skipLabel = 'skip' } = {}) {
      const wrap = el('div', 'ask ask-tags');
      const chips = el('div', 'chips');
      const picked = new Set();
      tags.forEach((t, i) => {
        const c = el('button', 'chip', t.label);
        c.type = 'button';
        c.style.animationDelay = (i * 0.04) + 's';
        c.setAttribute('aria-pressed', 'false');
        c.addEventListener('click', () => {
          if (picked.has(t.id)) picked.delete(t.id); else picked.add(t.id);
          c.setAttribute('aria-pressed', String(picked.has(t.id)));
          go.textContent = picked.size ? doneLabel : skipLabel;
          go.classList.toggle('btn-primary', picked.size > 0);
          go.classList.toggle('btn-ghost', picked.size === 0);
        });
        chips.appendChild(c);
      });
      const actions = el('div', 'ask-actions');
      const go = el('button', 'btn btn-ghost', skipLabel);
      go.type = 'button';
      actions.appendChild(go);
      wrap.append(chips, actions);
      this.add(wrap);
      return this.waitFor((done) => {
        go.addEventListener('click', () => {
          wrap.querySelectorAll('button').forEach(b => (b.disabled = true));
          wrap.classList.add('ask--done');
          setTimeout(() => wrap.remove(), 350);
          const out = tags.filter(t => picked.has(t.id));
          if (out.length) this.echo(out.map(t => t.label).join(', '));
          done(out.map(t => t.id));
        });
      });
    }

    /* returns 'YYYY-MM-DD' or null if skipped */
    askDate({ max = null, skipLabel = null, format = (v) => v } = {}) {
      const wrap = el('div', 'ask ask-date');
      const row = el('div', 'field-row');
      const field = el('input', 'field field--date');
      field.type = 'date';
      if (max) field.max = max;
      field.setAttribute('aria-label', 'date');
      const send = el('button', 'btn btn-primary', '→');
      send.type = 'button';
      send.setAttribute('aria-label', 'save date');
      send.disabled = true;
      row.append(field, send);
      wrap.appendChild(row);
      const err = el('p', 'hint hint--warn');
      wrap.appendChild(err);
      let skip = null;
      if (skipLabel) {
        const r2 = el('div', 'ask-actions');
        skip = el('button', 'btn btn-ghost', skipLabel);
        skip.type = 'button';
        r2.appendChild(skip);
        wrap.appendChild(r2);
      }
      const valid = () => !!field.value && (!max || field.value <= max);
      field.addEventListener('input', () => {
        send.disabled = !valid();
        err.textContent = field.value && max && field.value > max ? "that's in the future. pick a day that's already happened." : '';
      });
      this.add(wrap);
      setTimeout(() => field.focus({ preventScroll: true }), 80);
      return this.waitFor((done) => {
        const finish = (v) => {
          wrap.querySelectorAll('button, input').forEach(b => (b.disabled = true));
          wrap.classList.add('ask--done');
          setTimeout(() => wrap.remove(), 350);
          if (v) this.echo(format(v));
          done(v);
        };
        send.addEventListener('click', () => valid() && finish(field.value));
        field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && valid()) { e.preventDefault(); finish(field.value); } });
        if (skip) skip.addEventListener('click', () => finish(null));
      });
    }

    /* put an arbitrary node (a panel) on screen */
    show(node) {
      node.classList.add('panel-in');
      return this.add(node);
    }
  }

  Convo.el = el;
  Convo.reduceMotion = reduceMotion;
  window.AfterConvo = Convo;
})();
