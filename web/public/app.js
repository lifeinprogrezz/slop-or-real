// The page works without this file: the button is then a link to the panel, and the panel shows both texts.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const dialog = $('connect');
  const open = $('open-connect');
  const close = $('close-connect');
  const status = $('copy-status');

  // The two links act as buttons once the script runs.
  const asButton = (el, act) => {
    el.setAttribute('role', 'button');
    el.addEventListener('click', (e) => { e.preventDefault(); act(); });
    el.addEventListener('keydown', (e) => { if (e.key === ' ') { e.preventDefault(); act(); } });
  };
  if (typeof dialog.showModal === 'function') {
    open.setAttribute('aria-haspopup', 'dialog');
    const show = () => { if (!dialog.open) { Slop.hold('dialog'); dialog.showModal(); } };
    asButton(open, show);
    asButton(close, () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => { Slop.release('dialog'); open.focus(); });
    if (location.hash === '#connect') show();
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

  // The play control follows the hold of the user only: a hold by pointer or focus does not change it.
  const play = $('play');
  const paint = () => {
    const off = Slop.has('user');
    play.textContent = off ? 'Play' : 'Pause';
    play.dataset.state = off ? 'paused' : 'playing';
  };
  play.addEventListener('click', () => {
    if (Slop.has('user')) Slop.release('user'); else Slop.hold('user');
    paint();
  });
  paint();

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
