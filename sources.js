'use strict';
// Собрано web/build.js из resources/app/main/sources — не редактировать вручную.
(() => {
  const defs = {}, cache = {};
  const def = (n, f) => { defs[n] = f; };
  const req = (n) => {
    if (cache[n]) return cache[n].exports;
    const m = (cache[n] = { exports: {} });
    defs[n](m, m.exports, req);
    return m.exports;
  };
  def('crypto', function (module) { module.exports = { createHash: () => ({ update() { return this; }, digest: () => '' }) }; });
  def('../http', function (module) {
const UA = '';
function withQuery(url, query) {
  if (!query) return url;
  const u = new URL(url);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  return u.toString();
}
async function request(url, opts = {}) {
  const { method = 'GET', headers = {}, body, timeout = 15000, type = 'json', query } = opts;
  const h = {};
  for (const [k, v] of Object.entries(headers)) if (!/^(referer|user-agent|origin|cookie)$/i.test(k)) h[k] = v;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(withQuery(url, query), { method, headers: h, body, signal: ctrl.signal });
    if (type === 'response') return res;
    const text = await res.text();
    if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
    if (type === 'text') return text;
    try { return JSON.parse(text); } catch { throw new Error('Сервер вернул неожиданный ответ'); }
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Сервер не ответил вовремя');
    if (e instanceof TypeError) throw new Error('Нет соединения с источником');
    throw e;
  } finally { clearTimeout(timer); }
}
module.exports = { request, finalUrl: async (u) => u, withQuery, UA };
  });
  def("../util", function (module, exports, require) {
'use strict';
const crypto = require('crypto');

const sha1 = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');

function parseDuration(s) {
  if (typeof s === 'number') return Math.round(s);
  if (!s) return 0;
  const parts = String(s).trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => Number.isNaN(n))) return 0;
  return parts.reduce((a, b) => a * 60 + b, 0);
}

const RU = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'i', є: 'e', ґ: 'g' };
const translit = (s) => s.replace(/[а-яіїєґ]/g, (c) => RU[c] ?? c);

function normalize(s) {
  return String(s || '')
    .normalize('NFKC') // «𝒔𝒍𝒐𝒘𝒆𝒅», полноширинные символы и т.п. → обычные буквы
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/&/g, ' and ')
    .replace(/[’'`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
const tokens = (s) => normalize(s).split(' ').filter(Boolean);

// Убираем «мусор» из названий видео: (Official Video), [Lyrics], | Премьера клипа и т.п.
const JUNK = /\s*[([【]\s*(?:official\s*)?(?:music\s*|lyric[s]?\s*|hd\s*|hq\s*|4k\s*)?(?:video|audio|visuali[sz]er|lyrics?|клип|премьера(?:\s+клипа)?|аудио|official|текст|full\s*album|mv|m\/v)[^)\]】]*[)\]】]/gi;
function cleanTitle(s) {
  return String(s || '')
    .replace(JUNK, '')
    .replace(/\s*\|\s*.*$/, '')
    .replace(/\s+(?:official\s+(?:music\s+)?video|official\s+audio|lyric\s+video|lyrics)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function splitArtistTitle(s) {
  const m = String(s || '').match(/^(.{1,80}?)\s+[-–—]\s+(.{1,})$/);
  if (!m) return null;
  return { artist: m[1].trim(), title: m[2].trim() };
}

const primaryArtist = (a) => String(a || '').split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b|\bvs\.?|×)\s*/i)[0].trim();

function pLimit(n) {
  let active = 0;
  const queue = [];
  const next = () => {
    if (active >= n || !queue.length) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve().then(fn).then(resolve, reject).finally(() => { active--; next(); });
  };
  return (fn) => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); });
}

// Мягкая проверка релевантности результата запросу.
function relevant(query, track) {
  const q = tokens(query).filter((t) => t.length >= 2);
  if (!q.length) return true;
  const hay = normalize(`${track.artist} ${track.title}`);
  const hayT = translit(hay);
  return q.some((t) => hay.includes(t) || hayT.includes(translit(t)));
}

module.exports = { sha1, parseDuration, translit, normalize, tokens, cleanTitle, splitArtistTitle, primaryArtist, pLimit, relevant };

});
  def("zaycev", function (module, exports, require) {
'use strict';
const { request } = require('../http');
const { parseDuration, relevant } = require('../util');

const B = 'https://zaycev.net/api/external';
const H = { Accept: 'application/json', Referer: 'https://zaycev.net/' };

function mapTrack(id, t) {
  if (!t) return null;
  return {
    id: `zn:${id}`,
    src: 'zaycev',
    znId: Number(id),
    title: t.track || 'Без названия',
    artist: t.artistName || 'Неизвестный исполнитель',
    duration: t.durationTime || t.lengthTime || parseDuration(t.duration),
    cover: t.bigImageJpg || t.imageJpg || null,
    link: `https://zaycev.net/pages/${t.artistId || 0}/${id}.shtml`,
    explicit: !!t.explicit,
    playable: t.playbackEnabled !== false && t.notAvailable !== true,
  };
}

function fromList(d) {
  const info = d.tracksInfo || d.info || {};
  const ids = d.trackIds || d.list || [];
  return ids.map((id) => mapTrack(id, info[id])).filter((t) => t && t.playable);
}

async function search(q, { page = 1, limit = 25 } = {}) {
  const d = await request(`${B}/pages/search/tracks`, { headers: H, query: { q, page, limit } });
  // Если совпадений нет, Зайцев.нет отдаёт общий топ — отбрасываем нерелевантное.
  return fromList(d).filter((t) => relevant(q, t));
}

async function top({ period = 'week', limit = 40 } = {}) {
  const d = await request(`${B}/pages/index/top`, { headers: H, query: { page: 1, limit, period, entity: 'track' } });
  return fromList(d);
}

async function newest({ limit = 40 } = {}) {
  const d = await request(`${B}/pages/new`, { headers: H, query: { page: 1, limit, limitRecommended: 0 } });
  return fromList(d);
}

async function genre(name, { page = 1, limit = 60 } = {}) {
  const d = await request(`${B}/pages/genres/${encodeURIComponent(name)}/tracks`, { headers: H, query: { limit, page, sort: 'popularity' } });
  return fromList(d);
}

async function trackPage(id) {
  return request(`${B}/pages/track`, { headers: H, query: { id } });
}

async function trackInfo(id) {
  const d = await trackPage(id);
  return mapTrack(id, d.info);
}

async function details(track) {
  const d = await trackPage(track.znId || String(track.id).replace(/^zn:/, ''));
  const info = d.info || {};
  return {
    cover: info.bigImageJpg || null,
    lyrics: Array.isArray(info.lyrics) && info.lyrics.length ? info.lyrics.join('\n\n') : null,
  };
}

async function stream(track) {
  const id = Number(track.znId || String(track.id).replace(/^zn:/, ''));
  const meta = await request(`${B}/track/filezmeta`, {
    method: 'POST',
    headers: { ...H, 'Content-Type': 'application/json' },
    body: JSON.stringify({ trackIds: [id], subscription: false }),
  });
  const hash = meta.tracks && meta.tracks[0] && meta.tracks[0].streaming;
  if (!hash) throw new Error('Трек недоступен для прослушивания на Зайцев.нет');
  const play = await request(`${B}/track/play/${hash}`, { headers: H });
  if (!play.url) throw new Error('Зайцев.нет не выдал ссылку на поток');
  return { type: 'direct', url: play.url, ttl: 10 * 60e3 };
}

function parseLink(url) {
  const m = String(url).match(/zaycev\.net\/pages\/\d+\/(\d+)\.shtml/) || String(url).match(/zaycev\.net\/(?:track|musicset\/play)\/(\d+)/);
  return m ? m[1] : null;
}

module.exports = { search, top, newest, genre, stream, details, trackInfo, parseLink, mapTrack };

});
  def("audius", function (module, exports, require) {
'use strict';
const { request } = require('../http');

const API = 'https://api.audius.co/v1';
const APP = 'JustifyPlayer';

function mapTrack(t) {
  if (!t || !t.id) return null;
  const art = t.artwork || {};
  return {
    id: `au:${t.id}`,
    src: 'audius',
    auId: t.id,
    title: t.title || 'Без названия',
    artist: (t.user && t.user.name) || 'Audius',
    duration: Math.round(t.duration || 0),
    cover: art['480x480'] || art['1000x1000'] || art['150x150'] || null,
    link: t.permalink ? `https://audius.co${t.permalink}` : 'https://audius.co',
    playable: t.is_streamable !== false && !t.is_delete && !(t.access && t.access.stream === false),
  };
}

async function search(q, { limit = 25 } = {}) {
  const d = await request(`${API}/tracks/search`, { query: { query: q, limit: limit + 10, app_name: APP } });
  return (d.data || []).map(mapTrack).filter((t) => t && t.playable).slice(0, limit);
}

async function trending({ limit = 30 } = {}) {
  const d = await request(`${API}/tracks/trending`, { query: { limit, app_name: APP } });
  return (d.data || []).map(mapTrack).filter((t) => t && t.playable);
}

async function stream(track) {
  return { type: 'direct', url: `${API}/tracks/${encodeURIComponent(track.auId || String(track.id).replace(/^au:/, ''))}/stream?app_name=${APP}`, ttl: 4 * 60e3 };
}

async function resolve(url) {
  const d = await request(`${API}/resolve`, { query: { url, app_name: APP } });
  const obj = d.data;
  if (!obj) throw new Error('Ссылка Audius не распознана');
  if (Array.isArray(obj)) return { kind: 'playlist', service: 'audius', title: 'Audius', tracks: obj.map(mapTrack).filter(Boolean) };
  if (obj.playlist_name) {
    const tr = await request(`${API}/playlists/${obj.id}/tracks`, { query: { app_name: APP } });
    const art = obj.artwork || {};
    return { kind: 'playlist', service: 'audius', title: obj.playlist_name, cover: art['480x480'] || null, tracks: (tr.data || []).map(mapTrack).filter((t) => t && t.playable) };
  }
  const t = mapTrack(obj);
  return { kind: 'track', service: 'audius', title: t.title, cover: t.cover, tracks: [t] };
}


// Плейлисты/альбомы Audius — открытый endpoint, как у треков.
async function searchPlaylists(q, { limit = 12 } = {}) {
  const d = await request(`${API}/playlists/search`, { query: { query: q, limit, app_name: APP } });
  return (d.data || []).map((p) => ({
    kind: 'playlist',
    src: 'audius',
    id: `aupl:${p.id}`,
    title: p.playlist_name || 'Плейлист',
    owner: (p.user && p.user.name) || 'Audius',
    count: p.track_count || (p.tracks && p.tracks.length) || 0,
    cover: (p.artwork && (p.artwork['480x480'] || p.artwork['1000x1000'] || p.artwork['150x150'])) || '',
    url: p.permalink ? `https://audius.co${p.permalink}` : '',
  })).filter((p) => p.url);
}

module.exports = { search, searchPlaylists, trending, stream, resolve };

});
  window.JW_SRC = { zaycev: req('zaycev'), audius: req('audius') };
})();
