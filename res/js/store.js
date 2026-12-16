/* after — local data store
   Everything lives in this browser's localStorage under one key.
   Nothing is ever sent anywhere. */
(function () {
  'use strict';

  const KEY = 'after.v1';
  const VERSION = 1;

  // Old keys from release 0.2 — migrated once, then removed.
  const LEGACY = ['afterName', 'afterExName', 'afterEndDate', 'afterMood', 'afterJournal'];

  const MOODS = [
    { value: 1, emoji: '😭', label: 'awful' },
    { value: 2, emoji: '😔', label: 'low' },
    { value: 3, emoji: '😐', label: 'okay' },
    { value: 4, emoji: '🙂', label: 'good' },
    { value: 5, emoji: '😊', label: 'great' }
  ];

  const TAGS = [
    { id: 'sad', label: 'sad' },
    { id: 'angry', label: 'angry' },
    { id: 'anxious', label: 'anxious' },
    { id: 'lonely', label: 'lonely' },
    { id: 'missing', label: 'missing them' },
    { id: 'numb', label: 'numb' },
    { id: 'tired', label: 'tired' },
    { id: 'confused', label: 'confused' },
    { id: 'hopeful', label: 'hopeful' },
    { id: 'relieved', label: 'relieved' },
    { id: 'calm', label: 'calm' },
    { id: 'proud', label: 'proud' }
  ];

  function emptyState() {
    return {
      version: VERSION,
      profile: null, // { name, exName|null, breakupDate|null, createdAt }
      entries: [],   // { id, ts, mood|null, tags[], text|null }
      settings: { pace: 'gentle', graduation: { offeredAt: null } }
    };
  }

  /* ---------- dates (always local time, never UTC) ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function dayKey(d) {
    d = d instanceof Date ? d : new Date(d);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function parseDay(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function daysBetween(fromKey, toKey) {
    // calendar days, DST-safe
    const a = parseDay(fromKey), b = parseDay(toKey);
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }
  function addDays(key, n) {
    const d = parseDay(key);
    d.setDate(d.getDate() + n);
    return dayKey(d);
  }
  function today() { return dayKey(new Date()); }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /* ---------- load / save ---------- */
  let state = null;

  function sanitize(raw) {
    const s = emptyState();
    if (!raw || typeof raw !== 'object') return s;
    if (raw.profile && typeof raw.profile === 'object' && typeof raw.profile.name === 'string') {
      s.profile = {
        name: raw.profile.name.slice(0, 60),
        exName: typeof raw.profile.exName === 'string' && raw.profile.exName ? raw.profile.exName.slice(0, 60) : null,
        breakupDate: /^\d{4}-\d{2}-\d{2}$/.test(raw.profile.breakupDate || '') ? raw.profile.breakupDate : null,
        createdAt: raw.profile.createdAt || new Date().toISOString()
      };
    }
    if (Array.isArray(raw.entries)) {
      s.entries = raw.entries
        .filter(e => e && typeof e.ts === 'string' && !isNaN(Date.parse(e.ts)))
        .map(e => ({
          id: typeof e.id === 'string' ? e.id : uid(),
          ts: e.ts,
          mood: Number.isInteger(e.mood) && e.mood >= 1 && e.mood <= 5 ? e.mood : null,
          tags: Array.isArray(e.tags) ? e.tags.filter(t => TAGS.some(x => x.id === t)) : [],
          text: typeof e.text === 'string' && e.text.trim() ? e.text : null
        }))
        .filter(e => e.mood !== null || e.text !== null)
        .sort((a, b) => a.ts.localeCompare(b.ts));
    }
    if (raw.settings && typeof raw.settings === 'object') {
      if (['slow', 'gentle', 'quick'].includes(raw.settings.pace)) s.settings.pace = raw.settings.pace;
      if (raw.settings.graduation && typeof raw.settings.graduation === 'object') {
        s.settings.graduation.offeredAt = raw.settings.graduation.offeredAt || null;
      }
    }
    return s;
  }

  function migrateLegacy() {
    const name = localStorage.getItem('afterName');
    let journal = [];
    try { journal = JSON.parse(localStorage.getItem('afterJournal') || '[]'); } catch { journal = []; }
    if (!name && !(Array.isArray(journal) && journal.length)) return null;

    const s = emptyState();
    if (name) {
      const ex = localStorage.getItem('afterExName');
      const end = localStorage.getItem('afterEndDate');
      s.profile = {
        name,
        // 0.2 stored the literal word "them" when the ex's name was skipped
        exName: ex && ex !== 'them' ? ex : null,
        breakupDate: /^\d{4}-\d{2}-\d{2}$/.test(end || '') ? end : null,
        createdAt: new Date().toISOString()
      };
    }
    if (Array.isArray(journal)) {
      for (const j of journal) {
        if (!j || typeof j.text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(j.date || '')) continue;
        s.entries.push({ id: uid(), ts: new Date(parseDay(j.date).setHours(12)).toISOString(), mood: null, tags: [], text: j.text });
      }
    }
    return s;
  }

  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { raw = null; }
    if (raw) {
      state = sanitize(raw);
    } else {
      const migrated = migrateLegacy();
      state = migrated ? sanitize(migrated) : emptyState();
      if (migrated) persist();
    }
    LEGACY.forEach(k => localStorage.removeItem(k));
    return state;
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.error('after: could not save', err);
      return false;
    }
  }

  /* ---------- public API ---------- */
  const Store = {
    MOODS, TAGS,
    dayKey, parseDay, daysBetween, addDays, today, uid,

    get state() { return state || load(); },
    load,

    moodFor(value) { return MOODS.find(m => m.value === value) || null; },
    tagLabel(id) {
      if (id === 'missing') {
        const ex = Store.state.profile && Store.state.profile.exName;
        return ex ? `missing ${ex}` : 'missing them';
      }
      const t = TAGS.find(x => x.id === id);
      return t ? t.label : id;
    },

    get profile() { return Store.state.profile; },
    get entries() { return Store.state.entries; },
    get settings() { return Store.state.settings; },

    setProfile(p) {
      Store.state.profile = Object.assign({ createdAt: new Date().toISOString() }, Store.state.profile || {}, p);
      return persist();
    },

    addEntry({ mood = null, tags = [], text = null } = {}) {
      const e = { id: uid(), ts: new Date().toISOString(), mood, tags: tags.slice(), text: text && text.trim() ? text.trim() : null };
      Store.state.entries.push(e);
      persist();
      return e;
    },

    updateEntry(id, patch) {
      const e = Store.state.entries.find(x => x.id === id);
      if (!e) return null;
      Object.assign(e, patch);
      if (typeof e.text === 'string') e.text = e.text.trim() || null;
      persist();
      return e;
    },

    deleteEntry(id) {
      Store.state.entries = Store.state.entries.filter(e => e.id !== id);
      persist();
    },

    setSetting(path, value) {
      if (path === 'pace') Store.state.settings.pace = value;
      if (path === 'graduation.offeredAt') Store.state.settings.graduation.offeredAt = value;
      persist();
    },

    exportJSON() {
      return JSON.stringify(Object.assign({ app: 'after', exportedAt: new Date().toISOString() }, Store.state), null, 2);
    },

    importJSON(text) {
      let raw;
      try { raw = JSON.parse(text); } catch { return { ok: false, reason: "that file isn't readable." }; }
      if (!raw || raw.app !== 'after') return { ok: false, reason: "that doesn't look like an after backup." };
      const s = sanitize(raw);
      if (!s.profile) return { ok: false, reason: 'that backup has no profile in it.' };
      state = s;
      persist();
      return { ok: true };
    },

    wipe() {
      localStorage.removeItem(KEY);
      LEGACY.forEach(k => localStorage.removeItem(k));
      state = emptyState();
    }
  };

  window.AfterStore = Store;
})();
