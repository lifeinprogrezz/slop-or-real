'use strict';
// The posts of X. The front one, the next one and the one before: three frames at the most, asked for one at a time.
// Each takes about 45 MB of memory and 1 MB of video, played or not. Data saver or a 2G line: our numbers, no posts.
(() => {
  const root = document.documentElement, slots = [...document.querySelectorAll('.slot')], COUNT = slots.length, HOST = 'https://platform.twitter.com';
  const SRC = (id) => `${HOST}/embed/Tweet.html?id=${id}&theme=light&dnt=true&hideThread=true&lang=en`;
  const WAIT = 10000, SILENT = 4000, SLOW = 1400, line = navigator.connection;   // ms: no post after WAIT; no word at all after the frame has loaded; from SLOW on, the sheets that wait show our numbers
  const frames = new Map();                     // contentWindow -> slot
  let busy = null, timer = 0;                   // data-frame says what X did. stage.js decides when a post that is ready shows itself (data-shown)
  const off = (yes) => { if (yes) root.dataset.x = 'off'; else delete root.dataset.x; };
  off(Boolean(line?.saveData || /2g/.test(line?.effectiveType)));

  function ask() {
    if (busy || root.dataset.x === 'off' || frames.size > 2) return;
    const slot = [0, 1, COUNT - 1].map((k) => slots[(Slop.index + k) % COUNT]).find((s) => !s.dataset.frame);
    if (!slot) return;
    busy = slot; slot.dataset.frame = 'loading';
    const f = document.createElement('iframe');
    f.className = 'frame'; f.title = `Post ${slot.dataset.n} of ${COUNT} on X`; f.setAttribute('inert', ''); f.tabIndex = -1;
    f.width = '550'; f.height = '1300'; f.setAttribute('scrolling', 'no'); f.referrerPolicy = 'no-referrer';
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    f.addEventListener('load', () => { if (slot === busy) { clearTimeout(timer); timer = setTimeout(late, f.spoke ? WAIT : SILENT, slot); } });
    f.src = SRC(slot.dataset.id);
    slot.querySelector('.window').append(f);
    frames.set(f.contentWindow, slot);
    timer = setTimeout(late, WAIT, slot);
    setTimeout(() => { if (slot === busy) root.dataset.slow = ''; }, SLOW);
  }
  function settle(slot, state) {
    slot.dataset.frame = state;
    if (state === 'ready') off(false);          // also a late post: the way is open after all
    if (slot === busy || state === 'ready') { clearTimeout(timer); busy = null; }
    document.dispatchEvent(new CustomEvent('slop:post', { detail: { index: slots.indexOf(slot), state } }));
    ask();
  }
  // No answer, and no post has come yet: a blocker or the network stops them all. Ask no more, say nothing.
  function late(slot) { if (!slots.some((s) => s.dataset.frame === 'ready')) off(true); settle(slot, 'failed'); }
  function drop(slot) {
    const f = slot.querySelector('.frame');
    if (f) { frames.delete(f.contentWindow); f.remove(); }
    delete slot.dataset.frame; delete slot.dataset.shown;
    if (slot === busy) { clearTimeout(timer); busy = null; }
  }
  // The frame says "initialized" before it has drawn the post: only "rendered" counts.
  addEventListener('message', (e) => {
    const slot = e.origin === HOST && frames.get(e.source);
    let call; try { call = (typeof e.data === 'string' ? JSON.parse(e.data) : e.data)['twttr.embed']; } catch { return; }
    if (!slot || !call) return;
    const f = slot.querySelector('.frame'); f.spoke = true;
    if (call.method === 'twttr.private.resize') f.setAttribute('height', String(Math.ceil(call.params[0].height)));
    if (call.method === 'twttr.private.rendered') settle(slot, 'ready');
    if (call.method === 'twttr.private.no_results') settle(slot, 'failed');
  });

  // A frame leaves only when its card is out of the picture. Then there is room for the next one. A far choice sends the neighbours out first.
  const clean = () => {
    slots.forEach((s, k) => { const d = Math.abs(k - Slop.index); if (s.dataset.frame && Math.min(d, COUNT - d) > 1 && !Slop.seen(k)) drop(s); });
    ask();
  };
  for (const name of ['slop:change', 'slop:out', 'slop:land']) document.addEventListener(name, clean);
})();
