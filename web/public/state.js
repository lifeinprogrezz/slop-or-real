'use strict';

(() => {
  const root = document.documentElement;
  const COUNT = 11, CYCLE = 3000, RESUME = 1200, TOUCH = 3000;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const holds = new Set(still ? ['user'] : []);
  let index = 0, timer = 0;
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
  const playing = () => holds.size === 0;
  const arm = (ms) => { clearTimeout(timer); if (playing()) timer = setTimeout(() => api.go(index + 1, 'auto'), ms); };
  const api = {
    count: COUNT,
    get index() { return index; },
    get playing() { return playing(); },
    has: (who) => holds.has(who),
    go(i, by) {
      const next = ((i % COUNT) + COUNT) % COUNT, prev = index;
      if (next !== index) {
        index = next;
        root.dataset.post = String(index + 1);
        root.dataset.by = by;
        emit('slop:change', { index, prev, by });
      }
      arm(by === 'auto' ? CYCLE : TOUCH);
    },
    hold(who) { const was = playing(); holds.add(who); clearTimeout(timer); if (was) { root.dataset.play = 'off'; emit('slop:play', { playing: false }); } },
    release(who) { if (!holds.delete(who)) return; if (playing()) { root.dataset.play = 'on'; emit('slop:play', { playing: true }); arm(RESUME); } },
  };
  window.Slop = api;
  root.classList.add('js');
  root.dataset.post = '1'; root.dataset.by = 'auto'; root.dataset.play = playing() ? 'on' : 'off';
  document.addEventListener('visibilitychange', () => (document.hidden ? api.hold('hidden') : api.release('hidden')));
  // The zones must be ready before the first event: they run in the same task, after this block.
  addEventListener('DOMContentLoaded', () => { emit('slop:change', { index: 0, prev: null, by: 'auto' }); arm(CYCLE); });
})();
