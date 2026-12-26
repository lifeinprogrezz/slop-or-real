// The page works without this file: the button is then a link to the panel, and the panel shows both texts.
'use strict';
(() => {
  const $ = (id) => document.getElementById(id), dialog = $('connect'), close = $('close-connect'), status = $('copy-status');

  // The links act as buttons once the script runs.
  const asButton = (el, act) => {
    el.setAttribute('role', 'button');
    el.addEventListener('click', (e) => { e.preventDefault(); act(el); });
    el.addEventListener('keydown', (e) => { if (e.key === ' ') { e.preventDefault(); act(el); } });
  };
  if (typeof dialog.showModal === 'function') {
    let from = $('open-connect');
    const early = document.querySelector('.early');
    const show = (el) => { if (el) from = el; if (!dialog.open) { dialog.showModal(); window.Slop?.hold('dialog'); } dialog.querySelector('.copy').focus({ preventScroll: true }); dialog.scrollTop = 0; };
    for (const a of document.querySelectorAll('a[href="#connect"]')) { a.setAttribute('aria-haspopup', 'dialog'); asButton(a, show); }
    asButton(close, () => dialog.close());
    // A press on the ground closes it. A press on its own scrollbar does not.
    dialog.addEventListener('pointerdown', ({ clientX: x, clientY: y }) => { const r = dialog.getBoundingClientRect(); if (x < r.left || x > r.right || y < r.top || y > r.bottom) dialog.close(); });
    dialog.addEventListener('close', () => {
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      window.Slop?.release('dialog'); from.focus({ preventScroll: true });
    });
    // The address …/#connect opens the panel, on a new page and on an open one. The browser moves the focus to the target of an address: wait for it.
    const address = () => { if (location.hash === '#connect') show(document.documentElement.classList.contains('away') ? null : early); };
    addEventListener('hashchange', address);
    if (document.readyState === 'complete') address(); else addEventListener('load', () => setTimeout(address));
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.className = 'sr';
      area.setAttribute('readonly', '');
      (dialog.open ? dialog : document.body).append(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      area.remove();
      return ok;
    }
  }

  const timers = new WeakMap();
  for (const button of document.querySelectorAll('.copy')) {
    button.addEventListener('click', async () => {
      const code = button.parentElement.querySelector('code');
      const ok = await copy(code.textContent);
      if (!ok) {
        // No clipboard: select the text, so that the user can copy it by hand.
        getSelection().selectAllChildren(code);
        status.textContent = 'Not copied. The text is selected: copy it with your keyboard.';
        return;
      }
      button.textContent = 'Copied';
      button.classList.add('done');
      status.textContent = 'Copied';
      clearTimeout(timers.get(button));
      timers.set(button, setTimeout(() => {
        button.textContent = 'Copy';
        button.classList.remove('done');
        status.textContent = '';
      }, 1800));
    });
  }
})();
