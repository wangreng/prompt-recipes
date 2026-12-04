// One-click copy for the prompts and commands on the page.
(function () {
  function textOf(el) {
    if (!el) return '';
    return el.innerText.replace(/ /g, ' ').trim();
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('.copy, .chip');
    if (!btn) return;
    var text = btn.hasAttribute('data-text')
      ? btn.getAttribute('data-text')
      : textOf(document.getElementById(btn.getAttribute('data-target')));
    if (!text) return;
    var label = btn.textContent;
    copy(text).then(function () {
      btn.textContent = 'Copied';
      btn.classList.add('is-done');
      setTimeout(function () {
        btn.textContent = label;
        btn.classList.remove('is-done');
      }, 1600);
    });
  });
})();
