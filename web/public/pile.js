'use strict';

(() => {
  const pile = document.getElementById('pile'), slots = [...pile.querySelectorAll('.slot')], cards = slots.map((s) => s.querySelector('.card'));
  const deck = pile.querySelector('.deck');

  // The posts. A frame is asked for the post in front and the next one, one at a time. X fetches about 1 MB of video for each,
  // played or not, so a visitor pays only for the posts that they stay for. Data saver or a 2G line: our numbers, no posts.
  const SRC = (id) => `https://platform.twitter.com/embed/Tweet.html?id=${id}&theme=light&dnt=true&hideThread=true&lang=en`;
  const WAIT = 10000, AHEAD = 1, line = navigator.connection;
  const frames = new Map();                     // contentWindow -> slot
  let busy = null, timer = 0, dead = Boolean(line?.saveData || /2g/.test(line?.effectiveType));
  const ask = () => {
    if (busy || dead) return;
    const slot = Array.from({ length: AHEAD + 1 }, (_, k) => slots[(Slop.index + k) % slots.length]).find((s) => !s.dataset.frame);
    if (!slot) return;
    busy = slot;
    const f = document.createElement('iframe');
    f.className = 'frame'; f.title = `Post ${slot.dataset.n} of 11 on X`; f.setAttribute('inert', ''); f.tabIndex = -1;
    f.width = '550'; f.height = '1300'; f.setAttribute('scrolling', 'no'); f.referrerPolicy = 'no-referrer';
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    f.src = SRC(slot.dataset.id);
    slot.dataset.frame = 'loading';
    slot.querySelector('.sheet').prepend(f);
    frames.set(f.contentWindow, slot);
    timer = setTimeout(() => late(slot), WAIT);
  };
  function settle(slot, state) {
    slot.dataset.frame = state;
    if (state === 'ready' && dead) { dead = false; busy = null; ask(); return; }   // a late post: the way is open after all
    if (slot !== busy) return;
    clearTimeout(timer); busy = null;
    ask();
  }
  function drop(slot) {
    const f = slot.querySelector('.frame');
    if (f) { frames.delete(f.contentWindow); f.remove(); }
    delete slot.dataset.frame;
    if (slot === busy) { clearTimeout(timer); busy = null; }
  }
  // No answer in time, and no post has come yet: a blocker or the network stops them all. Ask no more, say nothing.
  const late = (slot) => { if (slots.some((s) => s.dataset.frame === 'ready')) settle(slot, 'failed'); else { slot.dataset.frame = 'failed'; dead = true; } };
  // The frame says "initialized" before it has drawn the post: only "rendered" counts.
  addEventListener('message', (e) => {
    if (e.origin !== 'https://platform.twitter.com') return;
    const slot = frames.get(e.source);
    let call; try { call = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data)['twttr.embed']; } catch { return; }
    if (!slot || !call) return;
    if (call.method === 'twttr.private.resize') slot.querySelector('.frame').setAttribute('height', String(Math.ceil(call.params[0].height)));
    if (call.method === 'twttr.private.rendered') settle(slot, 'ready');
    if (call.method === 'twttr.private.no_results') settle(slot, 'failed');
  });

  document.addEventListener('slop:change', ({ detail: { index, prev, by } }) => {
    slots.forEach((s, k) => s.classList.toggle('on', k === index));
    cards.forEach((c, k) => { c.tabIndex = k === index ? 0 : -1; if (k === index) c.setAttribute('aria-current', 'true'); else c.removeAttribute('aria-current'); });
    // Each post holds about 45 MB of memory. Keep the one in front and the next one, and the last one if a person is choosing.
    // The browser cache has the others.
    const keep = [index, (index + 1) % slots.length, by === 'auto' ? index : prev];
    slots.forEach((s, k) => { if (s.dataset.frame && !keep.includes(k)) drop(s); });
    ask();
  });
  deck.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') Slop.hold('pile'); });
  deck.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') Slop.release('pile'); });
  cards.forEach((c, k) => {
    c.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') Slop.go(k, 'pile'); });
    c.addEventListener('click', (e) => { if (Slop.index !== k) { e.preventDefault(); Slop.go(k, 'pile'); } });
    c.addEventListener('keydown', (e) => {
      const to = { ArrowRight: Slop.index + 1, ArrowDown: Slop.index + 1, ArrowLeft: Slop.index - 1, ArrowUp: Slop.index - 1, Home: 0, End: 10 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); Slop.go(to, 'key'); cards[Slop.index].focus();
    });
  });
  pile.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) Slop.hold('focus-pile'); });
  pile.addEventListener('focusout', () => Slop.release('focus-pile'));
})();
