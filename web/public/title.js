'use strict';

(() => {
  const prints = [...document.querySelectorAll('#title .print')], fig = document.getElementById('title');
  let trail = [10, 9, 8], first = true; // last posts shown, newest first: on load, posts 11, 10, 9
  fig.classList.add('boot');
  document.addEventListener('slop:change', ({ detail: { index, prev } }) => {
    if (prev !== null) trail = [prev, ...trail.filter((k) => k !== prev)];
    trail = trail.filter((k) => k !== index).slice(0, 3);
    prints.forEach((p, k) => {
      p.classList.toggle('on', k === index);
      const age = trail.indexOf(k);
      if (age >= 0) p.dataset.age = String(age + 1); else delete p.dataset.age;
    });
    const p = prints[index], t = (s) => p.querySelector(s).textContent;
    fig.setAttribute('aria-label', `Post ${index + 1} of 11 says: $${t('.s')} to $${t('.e')}, ${t('.l2 .n:not(.w)')} trades, ${t('.w')}% wins, by ${t('.g')}`);
    if (first) { first = false; requestAnimationFrame(() => requestAnimationFrame(() => fig.classList.remove('boot'))); }
    else fig.classList.add('live');
  });
})();
