'use strict';

(() => {
  const box = document.getElementById('posts'), pulls = [...box.querySelectorAll('.pull')], trs = pulls.map((b) => b.closest('tr'));
  const now = box.querySelector('.now');
  const cell = (tr, c) => tr.querySelector('td' + c).textContent;
  document.addEventListener('slop:change', ({ detail: { index } }) => {
    pulls.forEach((b, k) => { b.tabIndex = k === index ? 0 : -1; if (k === index) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    trs.forEach((tr, k) => tr.classList.toggle('on', k === index));
    // Phone: one line with the numbers of the current post, under the chart.
    const tr = trs[index], time = cell(tr, '.t');
    const b = document.createElement('b'); b.textContent = pulls[index].textContent;
    now.replaceChildren(b, ...[time === 'not said' ? 'time not said' : `in ${time}`, `${cell(tr, '.v')} views`].map((t) => { const s = document.createElement('span'); s.textContent = t; return s; }));
  });
  const rows = box.querySelector('.rows');
  rows.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') Slop.hold('table'); });
  rows.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') Slop.release('table'); });
  pulls.forEach((b, k) => {
    trs[k].addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') Slop.go(k, 'table'); });
    trs[k].addEventListener('click', () => Slop.go(k, 'table'));
    b.addEventListener('keydown', (e) => {
      const to = { ArrowDown: Slop.index + 1, ArrowRight: Slop.index + 1, ArrowUp: Slop.index - 1, ArrowLeft: Slop.index - 1, Home: 0, End: 10 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); Slop.go(to, 'key'); pulls[Slop.index].focus();
    });
  });
  box.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) Slop.hold('focus-table'); });
  box.addEventListener('focusout', () => Slop.release('focus-table'));
})();
