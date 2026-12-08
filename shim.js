'use strict';
// Justify Web — мост интерфейса вместо IPC Electron. Три режима:
//  • server     — страницу отдал сам Justify Web Server (window.JUSTIFY_SERVER задан сервером);
//  • remote     — сайт (GitHub Pages) подключён к вашему серверу Justify на ПК (адрес + ключ);
//  • standalone — без сервера: Зайцев.нет и Audius прямо из браузера (window.JW_SRC — сборка источников).
(() => {
  if (window.native) return;
  const W = (window.JW = {});
  window.JUSTIFY_WEB = true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const de = document.documentElement;
  if (ios) de.dataset.os = 'ios';
  if (/Android/i.test(navigator.userAgent)) de.dataset.os = 'android';
  de.dataset.web = '1';

  // ---------- подключение ----------
  const LSK = 'justify:remote';
  const readRemote = () => { try { return JSON.parse(localStorage.getItem(LSK) || 'null'); } catch { return null; } };
  // Ссылка-приглашение: …/#connect=<base64url(JSON{u,k})>
  const m = location.hash.match(/connect=([A-Za-z0-9_-]+)/);
  if (m) {
    try {
      const j = JSON.parse(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (j && /^https?:\/\//.test(j.u) && j.k) localStorage.setItem(LSK, JSON.stringify({ url: j.u.replace(/\/+$/, ''), key: j.k, gist: j.g || '' }));
    } catch {}
    history.replaceState(null, '', location.pathname + location.search);
  }
  let remote = null;
  if (typeof window.JUSTIFY_SERVER === 'string') remote = { url: window.JUSTIFY_SERVER, key: window.JUSTIFY_KEY || '' };
  else remote = readRemote();
  W.mode = typeof window.JUSTIFY_SERVER === 'string' ? 'server' : remote ? 'remote' : 'standalone';
  W.remote = remote;
  W.connect = (url, key) => { localStorage.setItem(LSK, JSON.stringify({ url: String(url).replace(/\/+$/, ''), key: String(key || '') })); location.reload(); };
  W.disconnect = () => { localStorage.removeItem(LSK); location.reload(); };
  de.dataset.webMode = W.mode;

  const mediaUrl = (u) => {
    if (typeof u !== 'string' || !u.startsWith('justify-media://')) return u;
    const base = remote ? remote.url : '';
    const q = remote && remote.key ? `?k=${encodeURIComponent(remote.key)}` : '';
    return `${base}/media/${u.slice('justify-media://'.length)}${q}`;
  };

  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === 'string') input = mediaUrl(input);
    else if (input instanceof Request && input.url.startsWith('justify-media://')) input = new Request(mediaUrl(input.url), input);
    return origFetch(input, init);
  };
  for (const proto of [window.HTMLMediaElement && HTMLMediaElement.prototype, window.HTMLImageElement && HTMLImageElement.prototype]) {
    const d = proto && Object.getOwnPropertyDescriptor(proto, 'src');
    if (d && d.set) Object.defineProperty(proto, 'src', { get: d.get, set(v) { d.set.call(this, mediaUrl(String(v))); }, configurable: true });
  }

  const ls = {
    get: (k) => { try { const v = localStorage.getItem(`justify:${k}`); return v ? JSON.parse(v) : null; } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(`justify:${k}`, JSON.stringify(v)); return true; } catch { return false; } },
  };

  // ---------- server / remote ----------
  // Маяк: при обрыве читаем из секретного gist зашифрованный новый адрес туннеля (см. web/server.js).
  let relayAt = 0;
  const relayRefresh = async () => {
    if (!remote || !remote.gist || Date.now() - relayAt < 8000 || !crypto.subtle) return false;
    relayAt = Date.now();
    try {
      const g = await (await origFetch(`https://api.github.com/gists/${remote.gist}`, { cache: 'no-store' })).json();
      const f = g && g.files && g.files['justify-relay.txt'];
      if (!f || !f.content) return false;
      const raw = Uint8Array.from(atob(f.content.trim().replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const kb = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`justify-relay:${remote.key}`));
      const key = await crypto.subtle.importKey('raw', kb, 'AES-GCM', false, ['decrypt']);
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
      const j = JSON.parse(new TextDecoder().decode(pt));
      if (!j.u || j.u === remote.url) return false;
      remote.url = j.u.replace(/\/+$/, '');
      localStorage.setItem(LSK, JSON.stringify(remote));
      return true;
    } catch { return false; }
  };
  W.relayRefresh = relayRefresh;
  const serverCall = async (method, args, retry = true) => {
    try {
      const r = await origFetch(`${remote.url}/api/call`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(remote.key ? { 'X-Justify-Key': remote.key } : {}) },
        body: JSON.stringify({ method, args }),
      });
      if (r.status === 401) return { error: 'Сервер Justify отклонил ключ доступа — откройте новую ссылку подключения с компьютера' };
      if (r.status >= 500 || !/json/.test(r.headers.get('content-type') || '')) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      if (retry && W.mode === 'remote' && (await relayRefresh())) return serverCall(method, args, false);
      return { error: `Компьютер с Justify недоступен (${e.message}). Запустите «Justify Web — доступ с телефона» на ПК` };
    }
  };

  // ---------- standalone ----------
  // Зайцев.нет отдаёт аудио через редирект без CORS: браузер может его играть, но не пустит в Web Audio.
  // Поэтому в автономном режиме звуковой граф (эквалайзер, DJ-эффекты, спектр) отключён — только чистое воспроизведение.
  if (W.mode === 'standalone') {
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'crossOrigin');
    if (d) Object.defineProperty(HTMLMediaElement.prototype, 'crossOrigin', { get: d.get, set() {}, configurable: true });
    window.addEventListener('DOMContentLoaded', () => {
      if (!window.V) return;
      if (V.eq) { V.eq.attach = () => false; V.eq.ensure = () => false; }
      // без компьютера доступны только источники с открытым CORS
      if (V.store && V.store.sources) { const orig = V.store.sources; V.store.sources = (...a) => { const l = orig(...a).filter((x) => x === 'zaycev' || x === 'audius'); return l.length ? l : ['zaycev', 'audius']; }; }
    });
  }
  const SRC = () => window.JW_SRC || {};
  const merge = (lists, limit) => {
    const out = [];
    const seen = new Set();
    for (let i = 0; out.length < limit; i++) {
      let any = false;
      for (const l of lists) { const t = l[i]; if (!t) continue; any = true; const k = `${t.artist}|${t.title}`.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(t); } }
      if (!any) break;
    }
    return out.slice(0, limit);
  };
  const memo = new Map();
  const cached = (k, ms, fn) => { const c = memo.get(k); if (c && Date.now() - c.at < ms) return c.p; const p = fn(); memo.set(k, { at: Date.now(), p }); p.catch(() => memo.delete(k)); return p; };
  const lrc = async (track) => {
    const u = new URL('https://lrclib.net/api/search');
    u.searchParams.set('track_name', track.title || '');
    if (track.artist) u.searchParams.set('artist_name', String(track.artist).split(/,| feat\.? | & /i)[0]);
    let arr = await (await origFetch(u)).json().catch(() => []);
    if (!arr || !arr.length) { const u2 = new URL('https://lrclib.net/api/search'); u2.searchParams.set('q', `${track.artist} ${track.title}`); arr = await (await origFetch(u2)).json().catch(() => []); }
    const hit = (arr || []).find((x) => x.syncedLyrics) || (arr && arr[0]);
    if (!hit) return { none: true };
    if (hit.instrumental) return { instrumental: true };
    if (hit.syncedLyrics) {
      const synced = [];
      for (const line of hit.syncedLyrics.split(/\r?\n/)) {
        const mm = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s?(.*)$/);
        if (mm) synced.push({ t: +mm[1] * 60 + +mm[2], text: mm[3].trim() });
      }
      if (synced.length) return { synced, plain: hit.plainLyrics || '', source: 'LRCLIB' };
    }
    return hit.plainLyrics ? { plain: hit.plainLyrics, source: 'LRCLIB' } : { none: true };
  };
  const STANDALONE = {
    init: async () => ({
      library: ls.get('library'), settings: ls.get('settings'), stats: ls.get('stats'),
      version: '1.9.0-web', platform: 'web', funding: [], yandex: { loggedIn: false }, ytdlp: { state: 'off' },
    }),
    saveLibrary: (lib) => ls.set('library', lib),
    saveSettings: (s) => ls.set('settings', s),
    saveStats: (s) => ls.set('stats', s),
    search: async ({ source, q, limit = 25 }) => {
      q = String(q || '').trim();
      if (!q) return [];
      const { zaycev, audius } = SRC();
      if (source === 'zaycev') return zaycev.search(q, { limit });
      if (source === 'audius') return audius.search(q, { limit });
      if (source) return [];
      const [a, b] = await Promise.all([zaycev.search(q, { limit }).catch(() => []), audius.search(q, { limit }).catch(() => [])]);
      return merge([a, b], limit);
    },
    searchPlaylists: async ({ q, source }) => (source && source !== 'audius' ? [] : SRC().audius.searchPlaylists(String(q || ''), { limit: 12 })),
    stream: async ({ track }) => {
      const { zaycev, audius } = SRC();
      if (track.src === 'zaycev') return zaycev.stream(track);
      if (track.src === 'audius') return audius.stream(track);
      throw new Error('Этот источник доступен только при подключении к компьютеру с Justify');
    },
    chart: ({ kind = 'week' } = {}) => cached(`chart:${kind}`, 10 * 60e3, () => (kind === 'new' ? SRC().zaycev.newest({ limit: 100 }) : SRC().zaycev.top({ period: kind, limit: 100 }))),
    genre: ({ name, page = 1 }) => SRC().zaycev.genre(name, { page, limit: 60 }),
    trending: () => cached('trend', 10 * 60e3, () => SRC().audius.trending({ limit: 40 })),
    homeSc: async () => ({ bySeed: [], trending: await cached('trend', 10 * 60e3, () => SRC().audius.trending({ limit: 40 })).catch(() => []) }),
    resolveLink: async ({ url }) => {
      if (/audius\.co/.test(url)) return SRC().audius.resolve(url);
      const id = SRC().zaycev.parseLink(url);
      if (id) { const t = await SRC().zaycev.trackInfo(id); return { kind: 'track', service: 'zaycev', title: t.title, cover: t.cover, tracks: [t] }; }
      throw new Error('Без подключения к компьютеру открываются ссылки Зайцев.нет и Audius');
    },
    trackDetails: async ({ track }) => (track.src === 'zaycev' ? SRC().zaycev.details(track) : {}),
    lyrics: ({ track }) => cached(`lyr:${track.id}`, 60 * 60e3, () => lrc(track)).catch(() => ({ none: true })),
    copyText: async ({ text }) => { try { await navigator.clipboard.writeText(String(text || '')); return true; } catch { return false; } },
    readClipboard: async () => { try { return await navigator.clipboard.readText(); } catch { return ''; } },
    openExternal: ({ url }) => { if (/^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener'); return true; },
  };
  for (const k of ['cacheConfig', 'cacheTrack', 'prefetch', 'warm', 'warmMany', 'listensPush', 'mediaKeys', 'cacheForget', 'miniMode', 'titleBar', 'updateState', 'proxySet', 'discordConfig', 'forzaConfig', 'forzaMeta', 'accountNowPlaying']) STANDALONE[k] = async () => null;
  const EMPTY = { ytmRadio: [], scRelated: [], candidates: [], checkFiles: [], ytmMood: { mood: '', tracks: [] }, proxyGet: { mode: 'off' }, gpuInfo: {}, gpuMode: { inProcess: false }, ytdlpStatus: { state: 'off' }, offlineStatus: { count: 0, bytes: 0 }, accountState: { loggedIn: false }, yandexStatus: { loggedIn: false } };

  window.native = {
    call: async (method, args) => {
      if (W.mode !== 'standalone') return serverCall(method, args);
      try {
        if (STANDALONE[method]) { const v = await STANDALONE[method](args || {}); return { ok: v === undefined ? null : v }; }
        if (method in EMPTY) return { ok: EMPTY[method] };
        return { error: 'Эта функция работает при подключении к компьютеру с Justify' };
      } catch (e) {
        return { error: String((e && e.message) || e) };
      }
    },
    on: () => () => {},
    saveSync: (name, data) => {
      if (W.mode === 'standalone') { ls.set(name, data); return; }
      try { navigator.sendBeacon(`${remote.url}/api/beacon?k=${encodeURIComponent(remote.key || '')}&n=${encodeURIComponent(name)}`, new Blob([JSON.stringify(data)], { type: 'text/plain' })); } catch {}
    },
    pathForFile: () => '',
    platform: 'web',
  };
})();
