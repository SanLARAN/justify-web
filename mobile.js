'use strict';
// Justify Web — мобильный интерфейс (телефоны). Включается на узких сенсорных экранах.
// Не дублирует логику: те же V.player, V.go, разделы и меню — меняется только оболочка:
// шапка, нижние вкладки, мини-плеер над ними и полноэкранный «Сейчас играет» со свайпом вниз.
(() => {
  const V = window.V;
  if (!V) return;
  const { h, icon } = V;
  const P = () => V.player;
  const mq = matchMedia('(max-width: 760px), (pointer: coarse) and (max-width: 1024px) and (orientation: portrait)');
  let built = false;
  let el = {};

  const fmt = (s) => (V.fmtTime ? V.fmtTime(s || 0) : `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`);
  const cover = (t, cls) => {
    const src = t && V.coverOf ? V.coverOf(t) : null;
    return src ? h('img', { class: cls, src, alt: '', decoding: 'async' }) : h('div', { class: `${cls} m-noart` }, icon('note', 28));
  };
  const haptic = () => { if (V.settings.mobileHaptics === false) return; try { navigator.vibrate && navigator.vibrate(8); } catch {} };

  // ---------- вкладки ----------
  const TABS = [
    { id: 'home', label: 'Главная', ic: 'home', icOn: 'homeFill', go: () => V.go('home') },
    { id: 'search', label: 'Поиск', ic: 'search', go: () => V.go('search', { q: (el.q && el.q.value.trim()) || '' }) },
    { id: 'library', label: 'Медиатека', ic: 'library', go: () => openLib() },
    { id: 'liked', label: 'Любимые', ic: 'heart', icOn: 'heartFill', go: () => V.go('liked') },
  ];
  const activeTab = () => {
    if (document.body.classList.contains('m-lib')) return 'library';
    const r = V.route && V.route.name;
    if (r === 'search' || r === 'genre' || r === 'chart') return 'search';
    if (r === 'liked') return 'liked';
    if (r === 'playlist' || r === 'smart' || r === 'artist' || r === 'album') return 'library';
    return r === 'home' ? 'home' : '';
  };
  const hasIcon = (n) => { try { return !!icon(n, 1); } catch { return false; } };

  function build() {
    built = true;
    // В телефоне медиатека — полноэкранный лист, автосворачивание десктопа ей не нужно.
    if (V.autoCollapsed) { const orig = V.autoCollapsed; V.autoCollapsed = () => (mq.matches ? false : orig()); }
    if (V.settings.sbCollapsed && mq.matches) { V.settings.sbCollapsed = false; }
    if (V.renderSidebar) V.renderSidebar();
    document.body.classList.add('m-ui');
    // шапка
    el.q = h('input', { class: 'm-q', type: 'search', placeholder: 'Исполнитель, трек или ссылка', enterkeyhint: 'search', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Поиск' });
    const goQ = V.debounce(() => V.go('search', { q: el.q.value.trim() }, { replace: V.route.name === 'search' }), 380);
    el.q.addEventListener('input', goQ);
    el.q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { goQ.cancel && goQ.cancel(); el.q.blur(); V.store.addSearch && V.store.addSearch(el.q.value.trim()); V.go('search', { q: el.q.value.trim() }, { replace: V.route.name === 'search' }); } });
    el.back = h('button', { class: 'm-ib m-back', 'aria-label': 'Назад', onclick: () => { haptic(); if (document.body.classList.contains('m-rp')) closeQueue(); else if (document.body.classList.contains('m-lib')) { closeLib(); routeUpd(); } else V.back(); } }, icon('left', 24));
    el.title = h('div', { class: 'm-title' });
    el.head = h('header', { class: 'm-head' },
      el.back,
      h('div', { class: 'm-brand', onclick: () => V.go('home') }, h('span', { class: 'm-logo' }, V.logoMark ? V.logoMark(16) : 'J'), el.title),
      h('div', { class: 'm-search' }, icon('search', 18), el.q),
      h('button', { class: 'm-ib', 'aria-label': 'Настройки', onclick: () => V.go('settings') }, icon('settings', 22)));
    // мини-плеер
    el.mArt = h('div', { class: 'm-mini-art' });
    el.mT = h('div', { class: 'm-mini-t' });
    el.mA = h('div', { class: 'm-mini-a' });
    el.mPlay = h('button', { class: 'm-ib m-mini-play', 'aria-label': 'Пауза/воспроизведение', onclick: (e) => { e.stopPropagation(); haptic(); P().toggle(); } });
    el.mNext = h('button', { class: 'm-ib', 'aria-label': 'Следующий', onclick: (e) => { e.stopPropagation(); haptic(); P().next(); } }, icon('next', 24));
    el.mBar = h('i');
    el.mini = h('div', { class: 'm-mini', role: 'button', 'aria-label': 'Открыть плеер', onclick: () => openNp() },
      h('div', { class: 'm-mini-prog' }, el.mBar), el.mArt, h('div', { class: 'm-mini-txt' }, el.mT, el.mA), el.mPlay, el.mNext);
    swipe(el.mini, { up: openNp });
    dragSkip(el.mini, { left: () => P().next(), right: () => P().prev(), rotate: false });
    // вкладки
    el.tabs = h('nav', { class: 'm-tabs', 'aria-label': 'Разделы' }, TABS.map((t) => {
      const b = h('button', { class: 'm-tab', dataset: { tab: t.id }, onclick: () => { haptic(); closeQueue(); if (t.id !== 'library') closeLib(); t.go(); if (t.id === 'search') setTimeout(() => el.q.focus(), 60); } },
        h('span', { class: 'm-tab-ic' }), h('span', { class: 'm-tab-l' }, t.label));
      b._t = t;
      return b;
    }));
    // «Сейчас играет»
    el.npBg = h('div', { class: 'm-np-bg' });
    el.npArt = h('div', { class: 'm-np-art' });
    el.npT = h('div', { class: 'm-np-t' });
    el.npA = h('div', { class: 'm-np-a' });
    el.npLike = h('button', { class: 'm-ib m-np-like', 'aria-label': 'Нравится', onclick: () => { const t = P().current; if (!t) return; haptic(); V.store.toggleLike(t); upd(); el.npLike.classList.remove('pop'); void el.npLike.offsetWidth; el.npLike.classList.add('pop'); } });
    el.seek = h('input', { class: 'm-seek', type: 'range', min: 0, max: 1000, value: 0, step: 1, 'aria-label': 'Позиция' });
    el.tCur = h('span');
    el.tDur = h('span');
    let seeking = false;
    el.seek.addEventListener('input', () => { seeking = true; const d = P().duration(); el.tCur.textContent = fmt((el.seek.value / 1000) * d); paintSeek(); });
    el.seek.addEventListener('change', () => { const d = P().duration(); if (d) P().seek((el.seek.value / 1000) * d); seeking = false; });
    el.seeking = () => seeking;
    el.npPlay = h('button', { class: 'm-np-play', 'aria-label': 'Пауза/воспроизведение', onclick: () => { haptic(); P().toggle(); } });
    el.shuf = h('button', { class: 'm-ib m-np-sm', 'aria-label': 'Перемешать', onclick: () => { haptic(); P().setShuffle(!P().shuffle); upd(); } }, icon('shuffle', 22));
    el.rep = h('button', { class: 'm-ib m-np-sm', 'aria-label': 'Повтор', onclick: () => { haptic(); P().cycleRepeat(); upd(); } }, icon('repeat', 22));
    const tool = (ic, label, fn) => h('button', { class: 'm-np-tool', onclick: () => { haptic(); fn(); } }, icon(ic, 22), h('span', null, label));
    el.np = h('div', { class: 'm-np', role: 'dialog', 'aria-label': 'Сейчас играет', 'aria-hidden': 'true' },
      el.npBg,
      h('div', { class: 'm-np-in' },
        h('div', { class: 'm-np-top' },
          h('button', { class: 'm-ib', 'aria-label': 'Свернуть', onclick: () => closeNp() }, icon('down', 28)),
          h('div', { class: 'm-np-ctx' }, h('small', null, 'Сейчас играет'), el.npCtx = h('b')),
          h('button', { class: 'm-ib', 'aria-label': 'Ещё', onclick: (e) => { const t = P().current; if (t && V.ui && V.ui.trackMenu) V.ui.trackMenu([t], { x: innerWidth - 16, y: 70, alignRight: innerWidth - 16 }, {}); } }, icon('more', 24))),
        h('div', { class: 'm-np-grab' }),
        el.npArt,
        h('div', { class: 'm-np-meta' }, h('div', { class: 'm-np-txt' }, el.npT, el.npA), el.npLike),
        h('div', { class: 'm-np-seek' }, el.seek, h('div', { class: 'm-np-times' }, el.tCur, el.tDur)),
        h('div', { class: 'm-np-ctl' },
          el.shuf,
          h('button', { class: 'm-ib m-np-big', 'aria-label': 'Предыдущий', onclick: () => { haptic(); P().prev(); } }, icon('prev', 36)),
          el.npPlay,
          h('button', { class: 'm-ib m-np-big', 'aria-label': 'Следующий', onclick: () => { haptic(); P().next(); } }, icon('next', 36)),
          el.rep),
        h('div', { class: 'm-np-tools' },
          tool('mic', 'Текст', () => { closeNp(); V.go('lyrics'); }),
          tool('queue', 'Очередь', () => { closeNp(); openQueue(); }),
          V.wave && tool('wave', 'Волна', () => V.wave.toggle()),
          V.wave && V.wave.fullscreen && tool('fs', 'Визуал', () => { closeNp(); V.wave.fullscreen(); }))));
    dragClose(el.np);
    dragSkip(el.npArt, { left: () => P().next(), right: () => P().prev() });

    document.body.append(el.head, el.mini, el.tabs, el.np);
    V.bus.on('player', upd);
    V.bus.on('np', upd);
    V.bus.on('time', tick);
    V.bus.on('route', routeUpd);
    V.bus.on('likes', upd);
    // Роутер не всегда шлёт событие — следим за сменой раздела сами.
    let lastRoute = '';
    setInterval(() => { const k = JSON.stringify(V.route); if (k !== lastRoute) { lastRoute = k; routeUpd(); } }, 250);
    setInterval(tick, 500);
    upd();
    routeUpd();
  }

  // ---------- медиатека: боковая панель десктопа как полноэкранный лист ----------
  function openLib() { closeQueue(); document.body.classList.add('m-lib'); routeUpd(); }
  function openQueue() {
    if (V.settings.rightPanel !== 'queue' && V.toggleRight) V.toggleRight('queue');
    document.body.classList.add('m-rp');
    routeUpd();
  }
  function closeQueue() { if (!document.body.classList.contains('m-rp')) return; document.body.classList.remove('m-rp'); routeUpd(); }
  function closeLib() { if (!document.body.classList.contains('m-lib')) return; document.body.classList.remove('m-lib'); if (built) routeUpd(); }
  document.addEventListener('click', (e) => {
    if (!built || !document.body.classList.contains('m-lib')) return;
    if (e.target.closest('#sidebar .sb-item')) setTimeout(() => { closeLib(); routeUpd(); }, 30);
  }, true);

  // ---------- «Сейчас играет» ----------
  function openNp() {
    if (!P().current) return;
    haptic();
    el.np.classList.add('open');
    el.np.setAttribute('aria-hidden', 'false');
    document.body.classList.add('m-np-on');
    upd();
  }
  function closeNp() {
    el.np.classList.remove('open');
    el.np.style.transform = '';
    el.np.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('m-np-on');
  }
  V.mobile = { openNp, closeNp, openLib, closeLib, openQueue, closeQueue, active: () => built && mq.matches };

  function dragClose(node) {
    let y0 = null, x0 = 0, dy = 0, t0 = 0;
    node.addEventListener('touchstart', (e) => {
      if (e.target.closest('input, .m-np-tools, .m-np-ctl')) return;
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0; t0 = Date.now();
      node.style.transition = 'none';
    }, { passive: true });
    node.addEventListener('touchmove', (e) => {
      if (y0 === null) return;
      dy = Math.max(0, e.touches[0].clientY - y0);
      if (Math.abs(e.touches[0].clientX - x0) > dy && dy < 20) return;
      node.style.transform = `translateY(${dy}px)`;
      el.npBg.style.opacity = String(Math.max(0.35, 1 - dy / 600));
    }, { passive: true });
    node.addEventListener('touchend', () => {
      if (y0 === null) return;
      node.style.transition = '';
      el.npBg.style.opacity = '';
      const fast = dy > 60 && Date.now() - t0 < 260;
      if (dy > 160 || fast) closeNp(); else node.style.transform = '';
      y0 = null;
    });
  }
  // Свайп-трек с анимацией: обложка следует за пальцем и улетает за край в сторону пропуска.
  const swipesOn = () => V.settings.mobileSwipes !== false;
  function dragSkip(node, { left, right, rotate = true }) {
    let x0 = null, y0 = 0, dx = 0, active = false, horiz = null;
    const reset = () => {
      node.style.transition = 'transform .3s cubic-bezier(.25, 1.4, .4, 1), opacity .25s';
      node.style.transform = '';
      node.style.opacity = '';
      setTimeout(() => { node.style.transition = ''; }, 320);
    };
    node.addEventListener('touchstart', (e) => {
      if (!swipesOn()) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; horiz = null; active = true;
      node.style.transition = 'none';
    }, { passive: true });
    node.addEventListener('touchmove', (e) => {
      if (!active || x0 === null) return;
      const cx = e.touches[0].clientX - x0, cy = e.touches[0].clientY - y0;
      if (horiz === null && (Math.abs(cx) > 12 || Math.abs(cy) > 12)) horiz = Math.abs(cx) > Math.abs(cy) * 1.3;
      if (!horiz) return;
      dx = cx;
      const damp = Math.sign(dx) * Math.min(Math.abs(dx), 170);
      node.style.transform = `translateX(${damp}px)${rotate ? ` rotate(${damp / 26}deg)` : ''}`;
      node.style.opacity = String(Math.max(.55, 1 - Math.abs(damp) / 300));
    }, { passive: true });
    node.addEventListener('touchend', () => {
      if (!active) return;
      active = false;
      if (x0 === null) return;
      x0 = null;
      if (!horiz || Math.abs(dx) < 64) { if (horiz) reset(); horiz = null; dx = 0; return; }
      const dir = dx < 0 ? -1 : 1;
      node.style.transition = 'transform .22s ease-in, opacity .2s';
      node.style.transform = `translateX(${dir * (innerWidth * .9)}px)${rotate ? ` rotate(${dir * 14}deg)` : ''}`;
      node.style.opacity = '0';
      haptic();
      const fn = dir < 0 ? left : right;
      if (fn) fn();
      setTimeout(() => { node.style.transition = 'none'; node.style.transform = dir < 0 ? 'translateX(46px)' : 'translateX(-46px)'; setTimeout(reset, 30); }, 240);
      horiz = null; dx = 0;
    }, { passive: true });
  }

  function swipe(node, { up, left, right }) {
    let x0 = null, y0 = 0;
    node.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    node.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (up && dy < -40 && Math.abs(dy) > Math.abs(dx)) { up(); return; }
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { haptic(); (dx < 0 ? left : right) && (dx < 0 ? left : right)(); }
    });
  }

  // ---------- обновление ----------
  let lastId = null;
  function upd() {
    if (!built) return;
    const p = P();
    const t = p.current;
    document.body.classList.toggle('m-has-track', !!t);
    const playing = p.state === 'playing' || (p.isPlaying && p.isPlaying() && p.state !== 'paused');
    el.mPlay.replaceChildren(icon(playing ? 'pause' : 'play', 26));
    el.npPlay.replaceChildren(icon(playing ? 'pause' : 'play', 34));
    el.np.classList.toggle('playing', !!playing);
    el.shuf.classList.toggle('on', !!p.shuffle);
    el.rep.classList.toggle('on', p.repeat && p.repeat !== 'off');
    el.rep.replaceChildren(icon(p.repeat === 'one' && hasIcon('repeatOne') ? 'repeatOne' : 'repeat', 22));
    if (!t) return;
    const liked = V.store.isLiked && V.store.isLiked(t.id);
    el.npLike.classList.toggle('on', !!liked);
    el.npLike.replaceChildren(icon(liked && hasIcon('heartFill') ? 'heartFill' : 'heart', 26));
    if (t.id === lastId) return;
    lastId = t.id;
    el.mT.textContent = el.npT.textContent = t.title || '';
    el.mA.textContent = el.npA.textContent = t.artist || '';
    el.mArt.replaceChildren(cover(t, 'm-img'));
    const big = cover(t, 'm-img');
    el.npArt.replaceChildren(big);
    el.npArt.classList.remove('in'); void el.npArt.offsetWidth; el.npArt.classList.add('in');
    el.npCtx.textContent = (p.context && (p.context.title || p.context.name)) || (V.wave && V.wave.isWave && V.wave.isWave() ? 'Моя волна' : 'Очередь');
    const src = V.coverOf ? V.coverOf(t) : null;
    el.npBg.style.backgroundImage = src ? `url("${String(src).replace(/"/g, '%22')}")` : '';
    if (V.coverColor && src) V.coverColor(src).then((c) => { if (c && lastId === t.id) { document.body.style.setProperty('--m-cc', c); } }).catch(() => {});
    if ('mediaSession' in navigator && src) {
      try { navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, artwork: [{ src, sizes: '512x512' }] }); } catch {}
    }
  }
  function paintSeek() { el.seek.style.setProperty('--p', `${el.seek.value / 10}%`); }
  function tick() {
    if (!built || !P().current) return;
    const d = P().duration() || 0, c = P().time() || 0;
    const f = d ? Math.min(1, c / d) : 0;
    el.mBar.style.transform = `scaleX(${f})`;
    if (!el.np.classList.contains('open') || el.seeking()) return;
    el.seek.value = Math.round(f * 1000);
    paintSeek();
    el.tCur.textContent = fmt(c);
    el.tDur.textContent = d ? `-${fmt(Math.max(0, d - c))}` : '';
  }
  const TITLES = { home: '', search: 'Поиск', liked: 'Любимые треки', settings: 'Настройки', lyrics: 'Текст песни', smart: 'Подборка', recap: 'Итоги', quiz: 'Викторина' };
  function routeUpd() {
    if (!built) return;
    const r = (V.route && V.route.name) || 'home';
    const tab = activeTab();
    for (const b of el.tabs.children) {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      const t = b._t;
      b.firstChild.replaceChildren(icon(on && t.icOn && hasIcon(t.icOn) ? t.icOn : t.ic, 26));
    }
    document.body.dataset.mRoute = document.body.classList.contains('m-lib') ? 'library' : r;
    document.body.classList.toggle('m-sub', r !== 'home' || document.body.classList.contains('m-lib') || document.body.classList.contains('m-rp'));
    el.title.textContent = document.body.classList.contains('m-rp') ? 'Очередь' : document.body.classList.contains('m-lib') ? 'Медиатека' : TITLES[r] != null ? TITLES[r] : '';
    if (r === 'search' && V.route.params && typeof V.route.params.q === 'string' && document.activeElement !== el.q) el.q.value = V.route.params.q;
    if (r === 'lyrics') closeNp();
  }

  // ---------- тап по строке трека = воспроизведение (на десктопе — двойной клик) ----------
  document.addEventListener('click', (e) => {
    if (!built || !mq.matches) return;
    const r = e.target.closest('.tr');
    if (!r || e.target.closest('button, a, input, .badge')) return;
    const play = r.querySelector('.play');
    if (play) { e.stopPropagation(); e.preventDefault(); haptic(); play.click(); }
  }, true);
  // Долгое нажатие на строку — меню трека.
  let lp = null;
  document.addEventListener('touchstart', (e) => {
    if (!built || !mq.matches) return;
    const r = e.target.closest('.tr');
    if (!r) return;
    clearTimeout(lp);
    lp = setTimeout(() => { const m = r.querySelector('.more'); if (m) { haptic(); m.click(); } }, 520);
  }, { passive: true });
  for (const ev of ['touchend', 'touchmove', 'touchcancel']) document.addEventListener(ev, () => clearTimeout(lp), { passive: true });

  // Медиаклавиши экрана блокировки / наушников
  if ('mediaSession' in navigator) {
    const ms = navigator.mediaSession;
    const set = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
    set('play', () => P().play());
    set('pause', () => P().pause());
    set('nexttrack', () => P().next());
    set('previoustrack', () => P().prev());
    set('seekto', (d) => { if (d && d.seekTime != null) P().seek(d.seekTime); });
  }

  const apply = () => {
    if (mq.matches && !built) build();
    document.body.classList.toggle('m-ui', mq.matches);
    if (!mq.matches) { closeLib(); if (el.np) closeNp(); }
  };
  V.bus.on('ready', () => { apply(); setTimeout(() => document.body.classList.add('m-ready'), 50); });
  mq.addEventListener('change', apply);
  if (V.route && V.route.name) apply();
})();

// ---------- веб: блок «Подключение к компьютеру» в настройках ----------
(() => {
  const V = window.V, JW = window.JW;
  if (!V || !JW || JW.mode === 'server') return;
  const { h } = V;
  const card = () => {
    const st = JW.mode === 'remote'
      ? h('p', null, 'Подключено к вашему компьютеру: все источники, YouTube через ваш прокси, общая медиатека.')
      : h('p', null, 'Сейчас — автономный режим: Зайцев.нет и Audius прямо в браузере, медиатека хранится на этом устройстве. ',
        'Чтобы получить всё (YouTube Music, SoundCloud, медиатеку с компьютера, эквалайзер), запустите на ПК «Justify Web — телефон» и отсканируйте QR-код.');
    const inp = h('input', { class: 'jw-in', placeholder: 'Или вставьте ссылку подключения', autocomplete: 'off' });
    const go = () => { const m = inp.value.match(/connect=([A-Za-z0-9_-]+)/); if (!m) { V.toast('Это не ссылка подключения Justify', { type: 'error' }); return; } location.hash = `connect=${m[1]}`; location.reload(); };
    return h('div', { class: 'jw-card' },
      h('div', { class: 'jw-h' }, h('span', { class: `jw-dot ${JW.mode}` }), JW.mode === 'remote' ? 'Justify на компьютере' : 'Автономный режим'),
      st,
      JW.mode === 'remote'
        ? h('button', { class: 'btn btn-white btn-sm', onclick: () => JW.disconnect() }, 'Отключиться')
        : h('div', { class: 'jw-row' }, inp, h('button', { class: 'btn btn-white btn-sm', onclick: go }, 'Подключить')));
  };
  let last = '';
  setInterval(() => {
    const view = document.getElementById('view');
    if (!view || !V.route || V.route.name !== 'settings') { last = ''; return; }
    if (view.querySelector('.jw-card')) return;
    const k = String(Date.now());
    if (last === k) return;
    last = k;
    view.prepend(card());
  }, 300);
})();

// ---------- веб: сканер QR камерой + режим «Пульт» ----------
(() => {
  const V = window.V, JW = window.JW;
  if (!V || !JW) return;
  const { h, icon } = V;

  // ---------- сканер QR ----------
  // jsQR подгружаем только при открытии сканера — 250 КБ не нужны каждому посетителю.
  const loadJsqr = () => new Promise((ok, no) => {
    if (window.jsQR) return ok();
    const s = document.createElement('script');
    s.src = 'jsqr.min.js';
    s.onload = () => ok();
    s.onerror = () => no(new Error('Не загрузился модуль сканера'));
    document.head.append(s);
  });
  async function scanQr() {
    try { await loadJsqr(); } catch (e) { V.toast(e.message, { type: 'error' }); return; }
    let stream = null, raf = 0, done = false;
    const video = h('video', { class: 'jw-scan-v', playsinline: true, muted: true });
    const close = () => {
      done = true;
      cancelAnimationFrame(raf);
      try { stream && stream.getTracks().forEach((t) => t.stop()); } catch {}
      ov.remove();
    };
    const ov = h('div', { class: 'jw-scan-ov', onclick: (e) => { if (e.target === ov) close(); } },
      h('div', { class: 'jw-scan-box' },
        h('div', { class: 'jw-scan-h' }, h('b', null, 'Сканирование QR-кода'), h('button', { class: 'm-ib', 'aria-label': 'Закрыть', onclick: close }, icon('close', 24))),
        video,
        h('p', null, 'Наведите камеру на QR-код в настройках Justify на компьютере')));
    document.body.append(ov);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch {
      close();
      V.toast('Камера недоступна — проверьте разрешение в браузере', { type: 'error' });
      return;
    }
    video.srcObject = stream;
    await video.play().catch(() => {});
    const cv = document.createElement('canvas');
    const cx = cv.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      if (done) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth) {
        cv.width = video.videoWidth;
        cv.height = video.videoHeight;
        cx.drawImage(video, 0, 0);
        try {
          const img = cx.getImageData(0, 0, cv.width, cv.height);
          const qr = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
          if (qr && qr.data) {
            const m = String(qr.data).match(/connect=([A-Za-z0-9_-]+)/);
            if (m) {
              close();
              V.toast('Код считан — подключаюсь', { type: 'ok' });
              location.hash = `connect=${m[1]}`;
              setTimeout(() => location.reload(), 300);
              return;
            }
          }
        } catch {}
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  }
  JW.scanQr = scanQr;

  // Кнопка сканера в карточке подключения (рядом с полем ссылки).
  setInterval(() => {
    const card = document.querySelector('.jw-card .jw-row');
    if (!card || card.querySelector('.jw-scanbtn') || !/Android|iPhone|iPad/i.test(navigator.userAgent)) return;
    card.append(h('button', { class: 'btn btn-outline btn-sm jw-scanbtn', onclick: scanQr }, 'Сканировать QR'));
  }, 600);

  // ---------- режим «Пульт» ----------
  // Телефон управляет плеером на компьютере. Включается кнопкой в «Сейчас играет»:
  // V.player подменяется фасадом, который шлёт команды на ПК и читает его состояние,
  // поэтому весь интерфейс (мини-плеер, seek, кнопки, обложка) работает прозрачно.
  if (JW.mode !== 'remote') return;
  const rc = { on: false, st: null, pollAt: 0 };
  JW.rc = rc;
  const cmd = (c, value) => { V.api('remoteCmd', { cmd: c, value }).catch(() => {}); setTimeout(poll, 400); };
  rc.cmd = cmd;
  async function poll() {
    try {
      const st = await V.api('remoteState');
      if (st) {
        const had = rc.st && rc.st.t && rc.st.t.id;
        rc.st = st;
        rc.pollAt = Date.now();
        V.bus.emit('player');
        if (st.t && st.t.id !== had) V.bus.emit('time');
      }
    } catch {}
  }
  rc.poll = poll;
  setInterval(() => { if (rc.on) poll(); }, 2500);

  // Позиция между опросами докручивается локально, если на ПК играет.
  const rcPos = () => {
    if (!rc.st) return 0;
    if (!rc.st.playing) return rc.st.pos || 0;
    return Math.min(rc.st.dur || Infinity, (rc.st.pos || 0) + (Date.now() - rc.pollAt) / 1000);
  };
  const trackOf = (t) => (t ? { id: t.id, title: t.title, artist: t.artist, duration: t.duration, src: t.src, cover: t.cover } : null);
  const facade = {
    queue: [], order: [], pos: -1, manual: [], attached: false, error: null, buffering: false,
    get current() { return trackOf(rc.st && rc.st.t); },
    get state() { return rc.st ? rc.st.state || (rc.st.playing ? 'playing' : 'paused') : 'idle'; },
    get shuffle() { return !!(rc.st && rc.st.shuffle); },
    get repeat() { return (rc.st && rc.st.repeat) || 'off'; },
    get context() { return rc.st && rc.st.ctx ? { title: `${rc.st.ctx} · на ПК` } : { title: 'На компьютере' }; },
    isPlaying: () => !!(rc.st && rc.st.playing),
    isCurrent: (t) => !!(rc.st && rc.st.t && t && rc.st.t.id === t.id),
    toggle: () => cmd('toggle'),
    play: () => cmd('play'),
    pause: () => cmd('pause'),
    next: () => cmd('next'),
    prev: () => cmd('prev'),
    seek: (t) => { cmd('seek', Math.round(t * 10) / 10); if (rc.st) { rc.st.pos = t; rc.pollAt = Date.now(); } },
    seekBy: (d) => cmd('seekBy', d),
    setShuffle: (on) => cmd('shuffle', on),
    cycleRepeat: () => cmd('repeat', 'cycle'),
    time: rcPos,
    duration: () => (rc.st && rc.st.dur) || (rc.st && rc.st.t && rc.st.t.duration) || 0,
    nextTrack: () => trackOf(rc.st && rc.st.next),
    upcoming: () => [],
    volume: () => (rc.st && rc.st.vol != null ? rc.st.vol : 1),
    setVolume: (v) => cmd('volume', v),
  };

  let realPlayer = null;
  function setRc(on) {
    if (on === rc.on) return;
    rc.on = on;
    if (on) {
      realPlayer = V.player;
      V.player = facade;
      poll();
      V.toast('Пульт: управляете плеером компьютера', { type: 'ok' });
    } else {
      if (realPlayer) V.player = realPlayer;
      realPlayer = null;
    }
    document.body.classList.toggle('m-rc-on', on);
    const b = document.querySelector('.jw-rcbtn');
    if (b) b.classList.toggle('on', on);
    V.bus.emit('player');
  }
  rc.setRc = setRc;

  const iv = setInterval(() => {
    const tools = document.querySelector('.m-np-tools');
    if (!tools) return;
    clearInterval(iv);
    const hapt = () => { try { navigator.vibrate && navigator.vibrate(8); } catch {} };
    tools.append(h('button', { class: 'm-np-tool jw-rcbtn', onclick: () => { hapt(); setRc(!rc.on); } },
      icon('cast', 22), h('span', null, 'Пульт')));
  }, 700);
})();

// ---------- iOS: подсказка «Добавить на экран Домой» ----------
// iOS не показывает баннер установки сам — только инструкция. Показываем один раз в несколько
// дней и только в Safari в браузере (в уже установленном PWA navigator.standalone === true).
(() => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  if (!ios || standalone) return;
  const LSK = 'justify:installhint';
  let last = 0;
  try { last = +localStorage.getItem(LSK) || 0; } catch {}
  if (Date.now() - last < 4 * 864e5) return;
  const V = window.V;
  if (!V || !V.h) return;
  const { h, icon } = V;
  const show = () => {
    if (!document.body || document.querySelector('.jw-install')) return;
    const close = () => { try { localStorage.setItem(LSK, String(Date.now())); } catch {} ov.remove(); };
    const ov = h('div', { class: 'jw-install', onclick: (e) => { if (e.target === ov) close(); } },
      h('div', { class: 'jw-install-card' },
        h('img', { class: 'jw-install-icon', src: 'apple-touch-icon.png', alt: '' }),
        h('b', null, 'Justify как приложение'),
        h('p', null, 'Добавьте на экран «Домой» — будет открываться на весь экран, без браузера, со своей иконкой.'),
        h('ol', null,
          h('li', null, 'Нажмите ', h('span', { class: 'jw-share-ic' }, '⎋'), ' «Поделиться» внизу Safari'),
          h('li', null, 'Прокрутите и выберите «На экран „Домой"»'),
          h('li', null, 'Готово — значок Justify появится рядом с приложениями')),
        h('div', { class: 'jw-install-btns' },
          h('button', { class: 'btn btn-white', onclick: close }, 'Понятно'))));
    document.body.append(ov);
  };
  // только когда интерфейс прогрелся и если это телефонный режим
  const t = setInterval(() => {
    if (!document.body || !document.body.classList.contains('m-ui')) return;
    clearInterval(t);
    setTimeout(show, 4000);
  }, 800);
  setTimeout(() => clearInterval(t), 15000);
})();

// ---------- отдельные настройки телефона (веб) ----------
(() => {
  const V = window.V;
  if (!V || !window.JUSTIFY_WEB) return;
  const { h } = V;
  const mkSwitch = (key, label) => {
    const b = h('button', { class: `switch ${V.settings[key] !== false ? 'on' : ''}`, role: 'switch', 'aria-checked': V.settings[key] !== false ? 'true' : 'false', 'aria-label': label });
    b.addEventListener('click', () => {
      const nv = !b.classList.contains('on');
      b.classList.toggle('on', nv);
      b.setAttribute('aria-checked', nv ? 'true' : 'false');
      V.settings[key] = nv;
      V.store.saveSettings();
      if (key === 'mobileGlass') document.documentElement.dataset.os = nv ? 'ios' : 'ios-plain';
    });
    return b;
  };
  V.webSettingsSection = (row) => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const sec = h('section', { class: 'set-section', 'data-sec': 'phone-m' }, h('h2', null, 'Телефон'),
      row('Свайпы переключают треки', 'Смахивание обложки и мини-плеера влево и вправо — следующий и предыдущий трек.', mkSwitch('mobileSwipes', 'Свайпы переключают треки')),
      row('Вибрация при нажатиях', 'Лёгкий отклик на кнопки, вкладки и переключение треков.', mkSwitch('mobileHaptics', 'Вибрация при нажатиях')),
      ios ? row('Стеклянное оформление', 'Прозрачные панели с размытием в стиле iOS. Выключите, если телефон подтормаживает.', mkSwitch('mobileGlass', 'Стеклянное оформление')) : null,
      h('div', { class: 'set-row' }, h('div', null, h('div', { class: 't' }, 'Приложение на экране «Домой»'),
        h('div', { class: 'd' }, ios ? 'Safari → «Поделиться» → «На экран „Домой"» — полноэкранный режим без браузера.' : 'Меню браузера → «Установить приложение» или «Добавить на главный экран».'))));
    return sec;
  };
  // стекло уважаем сразу при загрузке
  const applyGlass = () => {
    if (V.settings && V.settings.mobileGlass === false && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
      document.documentElement.dataset.os = 'ios-plain';
    }
  };
  if (V.bus) V.bus.on('ready', applyGlass);
})();
