'use strict';
// Обратный канал «телефон — пульт»: команды приходят из главного процесса (main/remote.js),
// а состояние плеера уходит обратно — телефон показывает, что играет на ПК, и управляет им.
(() => {
  const V = window.V;
  if (!V || !window.native) return;

  const P = () => V.player;

  V.bus.on('native:remote-cmd', ({ cmd, value } = {}) => {
    const p = P();
    if (!p) return;
    try {
      if (cmd === 'toggle') p.toggle();
      else if (cmd === 'play') p.play();
      else if (cmd === 'pause') p.pause();
      else if (cmd === 'next') p.next(false, 'remote');
      else if (cmd === 'prev') p.prev();
      else if (cmd === 'seek' && Number.isFinite(+value)) p.seek(+value);
      else if (cmd === 'seekBy' && Number.isFinite(+value)) p.seekBy(+value);
      else if (cmd === 'volume' && Number.isFinite(+value)) p.setVolume(Math.max(0, Math.min(1, +value)));
      else if (cmd === 'shuffle') p.setShuffle(!!value);
      else if (cmd === 'repeat') { if (value === 'cycle' || !['off', 'all', 'one'].includes(value)) p.cycleRepeat(); else { while (p.repeat !== value) p.cycleRepeat(); } }
    } catch {}
    push(true);
  });

  const trackOf = (t) => (t ? {
    id: t.id, title: t.title, artist: t.artist, duration: t.duration, src: t.src,
    cover: V.coverOf ? V.coverOf(t) : (t.cover || ''),
  } : null);

  const collect = () => {
    const p = P();
    if (!p) return { state: 'idle', t: null };
    return {
      t: trackOf(p.current),
      next: trackOf(p.nextTrack ? p.nextTrack() : null),
      state: p.state,
      playing: p.state === 'playing' || (p.state === 'loading' && !!p.current),
      pos: p.time ? p.time() : 0,
      dur: p.duration ? p.duration() : 0,
      vol: p.volume ? p.volume() : (V.settings.volume != null ? V.settings.volume : 1),
      shuffle: !!p.shuffle,
      repeat: p.repeat || 'off',
      ctx: (p.context && (p.context.title || p.context.name)) || '',
    };
  };

  let lastPush = 0;
  let lastJson = '';
  function push(force) {
    const now = Date.now();
    if (!force && now - lastPush < 1500) return;
    lastPush = now;
    const st = collect();
    const j = JSON.stringify(st);
    if (!force && j === lastJson) return;
    lastJson = j;
    if (V.api) V.api('remotePush', st).catch(() => {});
  }

  V.bus.on('player', () => push(false));
  V.bus.on('time', () => push(false));
  setInterval(() => push(false), 2500);
  setTimeout(() => push(true), 3000);
})();
