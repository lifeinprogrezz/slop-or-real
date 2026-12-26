'use strict';
// One number moves the picture: `pos`, the place of the carousel (2.0 = post 3 in front). Card, veil, shadow, claim, numbers
// and index are drawn from it, so they cannot be out of step. The second number is `t`, the scroll from picture 1 to picture 2.
// Three rules hold everywhere. A post at rest gets its stamp. The stamp takes its place when it falls and never moves again.
// What was judged stays on the card: a post that comes after its verdict waits until the verdict is gone.
(() => {
  const $ = (id) => document.getElementById(id), root = document.documentElement;
  const stage = $('stage'), deck = $('deck'), claimBox = $('claims'), index = $('index'), tickBox = $('ticks'), ask = $('ask');
  const slots = [...deck.children], claims = [...claimBox.children], facts = [...index.querySelectorAll('.fact')], ticks = [...tickBox.children];
  const part = (cls) => slots.map((s) => s.querySelector(cls));
  const cards = part('.card'), far = part('.far'), near = part('.near'), veils = part('.veil'), inks = part('.ink'), windows = part('.window');

  const COUNT = slots.length;
  const MOVE = 1400, HAND = 1000;               // ms: a post that comes by itself; a post that a person asks for
  const READ = 900, BREATH = 260, SHADE = 190, FALL = 130, ANSWER = 420, DRY = 870, STILL = 5000;   // in this order. READ: only the first post, from the moment when all of it is there
  const LATE = 4000, RESUME = 2500, FADE = 550; // the longest wait for a post before the hit; the rest after a person leaves; how long a post takes to appear
  const CARD = 1.8;                             // the card follows the scroll, but it takes half a second at the least for the whole passage
  const LIFT = .7;                              // the part of the passage where the question is there, and the verdict is taken back
  // Where the play button of each post stands, in px of the X frame, at the three widths of the frame that we use. The stamp stands over it.
  const PLAY = { 550: [631, 535, 607, 559, 631, 559, 583, 535, 631, 583, 583], 500: [606, 534, 582, 534, 630, 558, 582, 534, 630, 606, 582], 440: [600, 504, 600, 528, 600, 552, 552, 528, 600, 576, 552] };
  // The stamp, in % of the card: its width, and its middle. It ends before the label "Watch on X", which has the same size in px in each frame.
  // Third: half the height of the picture, in px of the frame.
  const INK = { 550: [70, 41, 258], 500: [67, 39.5, 233], 440: [64, 37.5, 203] };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const cut = (x) => Math.max(0, Math.min(1, x)), mix = (a, b, k) => a + (b - a) * k;
  const ramp = (a, b, x) => { const k = cut((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const ring = (k) => ((k % COUNT) + COUNT) % COUNT;
  const turn = (d) => { const r = ring(d); return r > COUNT / 2 ? r - COUNT : r; };   // the short way round: -5.5 … 5.5
  // cubic-bezier(.45, 0, .2, 1): a slow start, because paper has weight, and a long arrival. From a card that moves: only the arrival.
  const glide = (x) => { let lo = 0, hi = 1, u = x; for (let i = 0; i < 18; i++) { u = (lo + hi) / 2; const v = 1.35 * u * (1 - u) ** 2 + .6 * u * u * (1 - u) + u ** 3; if (v < x) lo = u; else hi = u; } return u * u * (3 - 2 * u); };
  const settle = (x) => 1 - (1 - x) ** 3;
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

  /* ---- what the picture is made of ---- */
  let pos = 0, goal = 0, speed = 0, run = null, spring = false, finger = null;
  let jump = null, queued = null, ghost = null, sides = 1;   // a far post waits under the front one, which then leaves; `ghost`: a choice that was taken back; `sides`: are the neighbours there
  let told = null;                              // the post that a person asked for: claim and numbers speak of it at once
  let t = 0, tGoal = 0;                         // the passage
  let needle = null, needleAt = 0, reach = 0;   // the pointer on the index: its place, the place that is drawn, its strength
  const inked = new Set(), shown = [];          // the posts that have their stamp; when each post was all there
  let asked = -1;                               // the post that was struck again beside the question: once for each post
  let M = {};

  function measure() {
    const w = stage.clientWidth, h = stage.clientHeight, cw = deck.offsetWidth, ch = deck.offsetHeight, x = deck.offsetLeft, y = deck.offsetTop, phone = w < 700;
    const margin = parseFloat(getComputedStyle(claimBox).left), upright = innerWidth < 700 || innerWidth <= innerHeight;
    const flows = getComputedStyle(stage).position === 'sticky', full = flows ? Math.max(1, root.scrollHeight - innerHeight) : 0;
    // The side posts stand on the margins, but never more than half a card away from the front one. Where the room is small, they are smaller.
    const small = phone ? .92 : Math.max(.5, Math.min(2 / 3, (w / 2 - margin - cw / 2 - 32) / cw) , Math.min(.8, w / 3400)), half = (1 + small) * cw / 2;
    const side = phone ? half + 9 : Math.max(Math.min(w / 2 - margin - small * cw / 2, half + 272), half + 32);
    // Picture 2. Wide: the card stands where the post before it stood. Upright: it steps back, whole, into the room over the question.
    // `h` and not the window: the bar of a phone browser comes and goes, and the card must keep its size. Only its place follows the question.
    const h1 = ask.querySelector('h1').getBoundingClientRect().top + scrollY - full, air = phone ? 32 : 56;
    const size = upright ? Math.max(.4, Math.min(2 / 3, (h1 + h - innerHeight - air - margin * .8) / ch)) : 1;
    // The words of picture 1 make room when the question reaches them, not before.
    const gone = (el) => (h1 + full - el.offsetTop - el.offsetHeight) / Math.max(1, full);
    const bar = M.w === w && M.h === h && M.size === size && !calm, endY = Math.round(upright ? h1 - air - size * ch / 2 - y - ch / 2 : (h - ch) / 2 - y);
    M = { w, h, flows, small, side, size, range: Math.max(1, full), index: gone(index), claim: gone(claimBox), near: 84 / Math.max(1, full), out: Math.max(w / 2, side) + small * cw * .75,
      endX: Math.round(upright ? margin + size * cw / 2 - x - cw / 2 : Math.max(margin, w / 2 - side - small * cw / 2) - x), endY: bar ? M.endY : endY, toY: endY };
    // The X frame. A phone gets the post as X sets it for a phone, not a small picture of the wide one: its text is then 16 px and not 12.
    const frame = !phone ? 550 : ch / cw < 1.3 ? 500 : 440, k = (cw + 2) / frame;
    root.style.setProperty('--frame', frame + 'px'); root.style.setProperty('--k', String(k));
    slots.forEach((s, i) => {
      const [wide, middle, half] = INK[frame], play = PLAY[frame][i] * k, disc = 34 * k, edge = 18 * k - 1;
      // On a low card the picture ends over its play button, not across it, and the stamp is as small as the picture that is left.
      const end = play - disc < ch - edge && play + disc + 2 > ch - edge ? ch - play + disc + 5 : edge;
      const ink = Math.max(52, Math.min(wide, (ch - end - play + half * k) / cw * 100 / .6));
      for (const [name, v] of [['--play', play.toFixed(1) + 'px'], ['--end', end.toFixed(1) + 'px'], ['--w', ink.toFixed(1)], ['--x', (middle - (wide - ink) / 2).toFixed(1)]]) s.style.setProperty(name, v);
    });
    // The numbers touch the mark that they describe: they start on it, and in the right half they end on it. Where the scale is too short
    // for that, they slide from its start to its end with the mark. Each mark starts on a whole pixel of the screen.
    const all = index.clientWidth, dpr = devicePixelRatio, last = COUNT - 1, halves = Math.max(...facts.map((el) => el.offsetWidth)) < all * .5;
    facts.forEach((el, i) => { const at = all * i / last, own = el.offsetWidth; el.style.translate = `${Math.round(!halves ? at - own * i / last : i > last / 2 ? at - own : at)}px`; });
    ticks.forEach((el) => { el.style.left = ''; });
    ticks.map((el) => el.getBoundingClientRect().left * dpr).forEach((l, i) => { ticks[i].style.left = `${((Math.round(l) - l) / dpr).toFixed(4)}px`; });
    if (flows) holds.delete('scroll');          // a phone that was turned upright: only the flat page knows this hold
    scrolled(); if (!bar) t = tGoal; draw(); wake();
  }

  // Where post k stands: its place (0 = front, ±1 = side), how near it is, and how much of it is there. Behind a side there is nothing.
  function stand(k) {
    if (jump?.to === k) return [0, ramp(0, .9, jump.s), 1];
    if (ghost?.k === k) return [0, ghost.near, ghost.life];
    if (jump?.from === k) { const d = mix(jump.base, -jump.dir, jump.s); return [d, cut(1 - Math.abs(d)), 1 - ramp(.72, 1, jump.s)]; }
    const d = turn(k - pos), n = cut(1 - Math.abs(d));
    return [d, n, (jump ? sides : mix(sides, 1, n)) * (1 - ramp(1, 1.35, Math.abs(d)))];
  }

  function draw() {
    const outs = ramp(0, .3, t), front = ramp(.02, .5, t), left = (at) => (M.flows ? 1 - ramp(Math.max(0, at - M.near), at, t) : 1), foot = left(M.index);
    slots.forEach((el, k) => {
      const [d, n, there] = stand(k), a = Math.abs(d), on = there > .004 || el.contains(document.activeElement), under = jump?.to === k || ghost?.k === k;
      if (on !== (el.style.visibility === 'visible')) { el.style.visibility = on ? 'visible' : 'hidden'; if (!on) { clean(k); emit('slop:out', { index: k }); } }
      if (!on) return;
      const dir = Math.sign(d), x = (a <= 1 ? d * M.side : dir * mix(M.side, M.out, a - 1)) + (1 - n) * dir * outs * (M.out - M.side) * 1.2 + n * front * M.endX;
      el.style.transform = `translate(${x.toFixed(2)}px, ${(n * front * M.endY).toFixed(2)}px) scale(${(mix(under ? .95 : M.small, 1, n) * mix(1, M.size, n * front)).toFixed(4)})`;
      el.style.opacity = there.toFixed(3);
      el.style.zIndex = ghost?.k === k ? 2 : under ? 1 : k === (jump ? jump.from : ring(goal)) ? 4 : 3;
      far[k].style.opacity = n.toFixed(3);
      near[k].style.opacity = mix(.4, 1, n).toFixed(3);
      veils[k].style.opacity = (1 - n).toFixed(3);
      windows[k].style.filter = n < .999 ? `grayscale(${(1 - n).toFixed(2)})` : '';
      inks[k].style.opacity = (inked.has(k) * mix(.3, 1, n)).toFixed(3);
    });
    const say = (el, k, one) => { el.style.opacity = one !== null ? +(k === one) : cut((.5 - Math.abs(turn(k - pos))) * 8).toFixed(3); };
    const pointed = needle !== null ? Math.round(needle) : told;
    claims.forEach((el, k) => say(el, k, told)); facts.forEach((el, k) => say(el, k, pointed));
    ticks.forEach((el, k) => {
      const own = Math.exp(-(((jump ? k - jump.mark : turn(k - pos)) / .5) ** 2)), other = reach * .62 * Math.exp(-(((k - needleAt) / .8) ** 2)), i = el.firstElementChild;
      i.style.transform = `scaleY(${(.5 + .5 * Math.max(own, other)).toFixed(3)})`;
      i.style.opacity = (.7 + .3 * Math.max(own, reach * +(k === pointed))).toFixed(3);
      i.style.setProperty('--on', own.toFixed(3));
    });
    root.classList.toggle('told', pointed !== null);
    root.style.setProperty('--foot', foot.toFixed(3)); root.style.setProperty('--said', left(M.claim).toFixed(3)); root.classList.toggle('away', !foot);
    // A jump of the page (End, Space, Tab): the question waits until the card is out of its place.
    ask.style.opacity = (1 - ramp(.12, .28, tGoal - t) * (1 - ramp(.45, .65, t))).toFixed(3);
  }

  /* ---- the ink, and the post under it ---- */
  function clean(k) { inked.delete(k); delete slots[k].dataset.ink; }
  // A post that has loaded shows itself at once, or with the next move: not under a verdict, and not beside a post that is still.
  function reveal() {
    const k = ring(goal), still = !calm && !moving() && inked.has(k);
    slots.forEach((s, i) => {
      if (s.dataset.frame !== 'ready' || s.dataset.shown || inked.has(i) || (still && i !== k)) return;
      s.dataset.shown = 'yes'; shown[i] = performance.now() + FADE;
    });
  }

  /* ---- the loop: it runs only while something moves ---- */
  let raf = 0, last = 0;
  // Real time, not frames: a move takes as long at 30 Hz as at 120 Hz. `last` is set only when the loop starts from rest.
  const wake = () => { if (!raf) { last ||= performance.now(); raf = requestAnimationFrame(frame); } };
  function frame(now) {
    const dt = Math.max(1, Math.min(100, now - last)) / 1000; last = now; raf = 0;
    let busy = false, landed = false;
    if (jump) {
      // The neighbours go, the mark runs over the scale, and the front one leaves the post that was asked for. A next choice makes it hurry.
      jump.run = cut(jump.run + dt / .45); jump.mark = mix(jump.mark0, jump.to, ramp(0, 1, jump.run));
      jump.p = cut(jump.p + dt * 1000 / HAND * (queued === null ? 1 : 2.2));
      jump.s = (jump.moved ? settle : glide)(jump.p); busy = true;
      if (jump.p === 1) { pos = goal = jump.to; jump = null; landed = true; }
    } else if (run) {
      const was = pos; run.p = cut(run.p + dt * 1000 / run.ms);
      pos = mix(run.from, goal, (run.moved ? settle : glide)(run.p)); speed = (pos - was) / dt;
      if (run.p === 1) { run = null; landed = true; } else busy = true;
    } else if (spring) {
      for (let i = 0; i < 4; i++) { speed += (150 * (goal - pos) - 22 * speed) * dt / 4; pos += speed * dt / 4; }
      if (Math.abs(goal - pos) < .0008 && Math.abs(speed) < .01) { spring = false; landed = true; } else busy = true;
    }
    if (landed) { pos = goal = ring(goal); speed = 0; since = rest = performance.now(); if (queued === null) told = null; root.classList.add('begun'); }
    if (ghost) { ghost.life -= dt / .2; if (ghost.life <= 0) ghost = null; busy = true; }
    if (sides !== +!jump) { sides = cut(sides + (jump ? -dt / .2 : dt / .35)); busy = true; }
    // The card has mass: it follows the scroll with a short delay. The question does not, it is the page itself.
    if (Math.abs(tGoal - t) > .0004) { t += Math.max(-CARD * dt, Math.min(CARD * dt, (tGoal - t) * (1 - Math.exp(-dt / .07)))); busy = true; } else t = tGoal;
    if (Math.abs(M.toY - M.endY) > .2) { M.endY += (M.toY - M.endY) * (1 - Math.exp(-dt / .07)); busy = true; } else M.endY = M.toY;
    if (needle !== null || reach > .004) {
      const to = +(needle !== null), was = [needleAt, reach];
      if (needle !== null) needleAt += (needle - needleAt) * (1 - Math.exp(-dt / .05));
      reach += (to - reach) * (1 - Math.exp(-dt / .07));
      if (Math.abs(was[0] - needleAt) + Math.abs(was[1] - reach) > .0005) busy = true;
    } else reach = 0;
    draw();
    if (landed) {
      emit('slop:land', { index: goal });
      if (queued !== null) { const to = queued; queued = null; api.go(to, 'queue'); } else plan();
    }
    if (busy) wake(); else if (!raf) last = 0;
  }

  /* ---- the clock: arrive, breathe, hit, be still ---- */
  let clock = 0, since = performance.now(), rest = since, struck = -1e9, first = true;   // since: when the post in front arrived; rest: when all came to rest; struck: the last contact
  const holds = new Set(calm ? ['user'] : []);
  const moving = () => Boolean(jump || run || spring || finger?.drag);
  const waits = (k) => root.dataset.x !== 'off' && (!slots[k].dataset.frame || slots[k].dataset.frame === 'loading');
  function plan(wait = 0) {
    clearTimeout(clock);
    const k = ring(goal), now = performance.now();
    if (moving() || document.hidden) return;
    if (!inked.has(k)) {
      const late = since + LATE - now;
      clock = waits(k) && late > 0 ? setTimeout(plan, late) : setTimeout(hit, Math.max(0, Math.max(rest, shown[k] ?? 0) + (first ? READ : BREATH) - now));
    } else if (tGoal < .02 && !holds.size) clock = setTimeout(() => api.go(goal + 1, 'auto'), Math.max(wait, struck + DRY + STILL - now, since + STILL - now));
  }
  function hit() {
    const k = ring(goal), slot = slots[k], body = slot.firstElementChild, stamp = body.querySelector('.stamp'), contact = SHADE + FALL, all = contact + ANSWER;
    slot.dataset.ink = slot.dataset.shown ? 'post' : 'ours'; inked.add(k); if (tGoal >= LIFT) asked = k;
    first = false; struck = performance.now() + contact; draw();
    if (calm) { stamp.animate([{ opacity: 0 }, { opacity: .95 }], 250); return; }
    // The stamp comes between the window and the paper: its shade falls on the whole sheet and draws together. The sheet rises a little
    // to meet it, takes the hit, and lies down again.
    body.querySelector('.shade').animate([{ opacity: 0, transform: 'translate(-5%, -9%) scale(1.5)', easing: 'cubic-bezier(.3, 0, .6, 1)' }, { opacity: 1, transform: 'scale(1.06)', offset: SHADE / contact, easing: 'ease-in' }, { opacity: 0, transform: 'scale(.9)' }], contact);
    stamp.animate([{ transform: 'translate(-2%, -5%) rotate(calc(var(--tilt) - 3deg)) scale(1.6)' }, { transform: 'rotate(var(--tilt)) scale(1)' }], { delay: SHADE, duration: FALL, fill: 'backwards', easing: 'cubic-bezier(.55, 0, .95, .45)' });
    stamp.animate([{ opacity: 0 }, { opacity: 1 }], { delay: SHADE, duration: 60, fill: 'backwards' });
    stamp.animate([{ opacity: 1 }, { opacity: .95 }], { delay: contact, duration: DRY, easing: 'cubic-bezier(.1, .8, .3, 1)' });
    const at = (ms) => ms / all, soft = 'cubic-bezier(.4, 0, .2, 1)';
    body.animate([{ transform: 'none', easing: soft }, { transform: 'translate(-1px, -2px)', offset: at(SHADE) }, { transform: 'translate(-1px, -2px)', offset: at(contact), easing: 'cubic-bezier(.1, .9, .3, 1)' }, { transform: 'translate(1px, 3px)', offset: at(contact + 70), easing: soft }, { transform: 'translate(0, -.6px)', offset: at(contact + 260) }, { transform: 'none' }], all);
    far[k].animate([{ transform: 'none', opacity: 1, easing: soft }, { transform: 'translate(3px, 5px)', opacity: 1, offset: at(SHADE) }, { transform: 'translate(3px, 5px)', opacity: 1, offset: at(contact), easing: 'ease-out' }, { transform: 'none', opacity: .5, offset: at(contact + 70), easing: 'ease-out' }, { transform: 'none', opacity: 1 }], all);
    plan();
  }

  /* ---- Slop: the one way to change the post ---- */
  let current = 0;
  const api = window.Slop = {
    get index() { return current; },
    seen: (k) => slots[k].style.visibility === 'visible',
    go(i, by) {
      const next = ring(i), prev = current, to = by === 'drag' ? i : goal + turn(next - goal), moved = Boolean(run || spring);
      if (calm) { pos = goal = next; since = rest = performance.now(); if (next !== prev) slots.forEach((s, k) => clean(k)); }
      else if (by === 'drag') goal = i;
      else if (jump) {
        // The newest choice wins. Early in the move the post under the front one is changed. Later the move ends quickly, and then goes on.
        if (next === jump.to) queued = null;
        else if (jump.s > .5) queued = next;
        else {
          ghost = { k: jump.to, near: ramp(0, .9, jump.s), life: 1 };
          if (next === jump.from) { const d = stand(next)[0]; pos = next - d; goal = next; run = { from: pos, p: 0, ms: HAND, moved: true }; jump = null; }
          else { if (ghost.k === next) ghost = null; Object.assign(jump, { to: next, mark0: jump.mark, run: 0 }); }
        }
      } else if (Math.abs(to - pos) <= (moved ? 2 : 1.001)) {
        if (to !== pos) { goal = to; spring = false; run = { from: pos, p: 0, auto: by === 'auto', ms: (by === 'auto' ? MOVE : HAND) + 110 * Math.max(0, Math.abs(to - pos) - 1), moved }; }
      } else {
        // Far away. The post that is nearest to the front leaves, from where it is and in the direction in which it moves.
        const from = ring(Math.round(pos)), base = turn(from - pos);
        jump = { from, to: next, base, dir: moved ? Math.sign(speed) || 1 : Math.sign(next - from), moved, mark0: ring(pos), mark: ring(pos), run: 0, p: 0, s: 0 };
        run = null; spring = false;
      }
      if (next !== prev) {
        current = next; asked = -1; mark(); emit('slop:change', { index: next, prev, by });
        told = calm || by === 'auto' || by === 'drag' ? null : next;
      }
      reveal(); if (calm) draw();
      wake(); plan();
    },
    hold(who) { const was = holds.size; holds.add(who); if (!was) plan(); },
    // The still seconds after a hit are never cut short: a pointer that only crosses the post changes nothing.
    release(who) { if (holds.delete(who)) plan(RESUME); },
  };
  // Only the post in front is there for a screen reader, with its claim: the eleven marks reach the others. A focus on the card goes with the front.
  function mark() {
    const s = slots[current], follow = cards.includes(document.activeElement) && document.activeElement !== cards[current];
    cards[current].tabIndex = 0; s.removeAttribute('aria-hidden');
    if (follow) { s.style.visibility = 'visible'; if (!stand(current)[2]) s.style.opacity = 0; cards[current].focus({ preventScroll: true }); }
    slots.forEach((el, k) => { el.classList.toggle('front', k === current); if (k !== current) el.setAttribute('aria-hidden', 'true'); });
    claims.forEach((el, k) => el.setAttribute('aria-hidden', String(k !== current)));
    for (const list of [cards, ticks]) list.forEach((el, k) => { el.tabIndex = k === current ? 0 : -1; if (k === current) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current'); });
  }
  document.addEventListener('slop:post', (e) => {
    const k = e.detail.index; if (e.detail.state !== 'ready') shown[k] = performance.now() + 300;   // our numbers appear
    reveal(); if (k === ring(goal) && !inked.has(k)) plan();
  });

  /* ---- the hand on the row ---- */
  // A finger can push the row anywhere on picture 1, a mouse only on the posts: there it can also select the words.
  let dragged = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary || t > .02 || jump || tickBox.contains(e.target) || (e.pointerType === 'mouse' && !deck.contains(e.target))) return;
    finger = { id: e.pointerId, x: e.clientX, trail: [], drag: false };
  });
  addEventListener('pointermove', (e) => {
    if (!finger || e.pointerId !== finger.id) return;
    if (e.pointerType === 'mouse' && !e.buttons) { drop(e); return; }          // released where we could not see it
    if (!finger.drag) {
      if (Math.abs(e.clientX - finger.x) < 6) return;
      stage.setPointerCapture(e.pointerId); Slop.hold('finger'); root.classList.add('drag');
      // A second pull during the first counts from the post that the first one asked for.
      Object.assign(finger, { drag: true, x: e.clientX, from: pos, start: run?.auto ? Math.round(pos) : goal }); clearTimeout(clock);
      run = queued = told = null; spring = false; reveal();
    }
    finger.pull = (finger.x - e.clientX) / M.side;
    pos = Math.max(finger.start - 1, Math.min(finger.start + 1, finger.from + finger.pull));
    finger.trail.push([e.timeStamp, pos]); while (finger.trail.length > 2 && e.timeStamp - finger.trail[0][0] > 90) finger.trail.shift();
    wake();
  });
  const drop = (e) => {
    if (!finger || e.pointerId !== finger.id) return;
    const f = finger; finger = null;
    if (!f.drag) return;
    dragged = e.timeStamp; root.classList.remove('drag');
    const a = f.trail[0], z = f.trail.at(-1);
    speed = calm || e.timeStamp - z[0] > 60 || z[0] === a[0] ? 0 : Math.max(-9, Math.min(9, (z[1] - a[1]) / (z[0] - a[0]) * 1000));
    // Where the row would stop by itself. A fifth of the window, or a short, quick flick, is enough for one post.
    const way = f.pull + speed * .22, to = f.start + (Math.abs(way) * M.side > Math.min(85, innerWidth * .22) ? Math.sign(way) : 0);
    spring = !calm; api.go(to, 'drag'); Slop.release('finger');
  };
  addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
  deck.addEventListener('dragstart', (e) => e.preventDefault());
  deck.addEventListener('click', (e) => { if (e.timeStamp - dragged < 80) { e.preventDefault(); e.stopPropagation(); } }, true);
  // Two fingers sideways on a trackpad: one post for each stroke.
  let stroke = 0, quiet = 0;
  stage.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || t > .02) return;
    e.preventDefault(); clearTimeout(quiet); quiet = setTimeout(() => { stroke = 0; }, 140);
    if (stroke === null) return;
    stroke += e.deltaX; if (Math.abs(stroke) > 40) { api.go(current + Math.sign(stroke), 'wheel'); stroke = null; }
  }, { passive: false });

  const mouse = (el, who) => {
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') Slop.hold(who); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') Slop.release(who); });
  };
  mouse(deck, 'pointer'); mouse(tickBox, 'index');
  for (const list of [cards, ticks]) list.forEach((el, k) => {
    el.addEventListener('click', (e) => { if (current !== k) { e.preventDefault(); api.go(k, 'click'); } });
    el.addEventListener('keydown', (e) => {
      const to = { ArrowRight: current + 1, ArrowDown: current + 1, ArrowLeft: current - 1, ArrowUp: current - 1, Home: 0, End: COUNT - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); leave(); api.go(to, 'key'); list[current].focus({ preventScroll: true }); }
    });
  });
  stage.addEventListener('focusin', (e) => {
    if (!e.target.matches(':focus-visible')) return;
    if (e.target.closest('.posts')) Slop.hold('focus');
    if (M.flows && t > .02) scrollTo({ top: 0 });
  });
  stage.addEventListener('focusout', () => Slop.release('focus'));

  /* ---- the pointer on the index ---- */
  const point = (e) => { const r = tickBox.getBoundingClientRect(); needle = cut((e.clientX - r.left) / r.width) * (COUNT - 1); if (reach < .02) needleAt = needle; wake(); };
  function leave() { if (needle !== null) { needle = null; wake(); } }
  tickBox.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) point(e); });
  tickBox.addEventListener('pointerdown', point);
  tickBox.addEventListener('pointerleave', leave); tickBox.addEventListener('pointercancel', leave);
  // A finger can slide over the marks: the last one counts, not the first.
  tickBox.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse' && needle !== null) { api.go(Math.round(needle), 'index'); leave(); } });

  /* ---- the passage ---- */
  function scrolled() {
    if (!M.flows) { if (scrollY > stage.offsetHeight * .4) Slop.hold('scroll'); else Slop.release('scroll'); return; }
    const was = tGoal, k = ring(goal);
    tGoal = cut(scrollY / M.range); if (tGoal > .995) tGoal = 1;
    if (calm) {
      // The same two pictures with a cut between them, before the question comes in.
      tGoal = t = +(tGoal > .08); if (t !== was) { draw(); deck.animate([{ opacity: 0 }, { opacity: 1 }], 250); }
      return;
    }
    // The question is there: the verdict rises from the paper. When the page rests, it falls again.
    if (tGoal >= LIFT && was < LIFT && inked.has(k) && asked !== k && !moving()) {
      inked.delete(k); inks[k].animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate(-2%, -10%) scale(1.22)' }], { duration: 280, easing: 'cubic-bezier(.3, 0, .7, .6)' })
        .finished.then(() => { if (!inked.has(k)) { clean(k); reveal(); } }, () => {});
    }
    // Each step of the scroll starts the breath again, so nothing falls while the page moves.
    if (was !== tGoal) rest = performance.now() + 340;
    if (!inked.has(k) || (was < .02) !== (tGoal < .02)) plan(RESUME);
    wake();
  }
  addEventListener('scroll', scrolled, { passive: true });
  addEventListener('resize', measure);
  // A page that was opened behind another one: the time to read the first post starts when a person sees it.
  document.addEventListener('visibilitychange', () => { if (document.hidden) Slop.hold('hidden'); else { holds.delete('hidden'); rest = Math.max(rest, performance.now()); plan(RESUME); } });

  // posts.js listens before the first event: it runs in the same turn, after this file.
  addEventListener('DOMContentLoaded', () => {
    root.classList.add('on'); mark(); measure();
    emit('slop:change', { index: 0, prev: null, by: 'auto' }); plan();
    document.fonts?.ready.then(measure);
  });
})();
