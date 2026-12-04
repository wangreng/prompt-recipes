// One-click copy for the prompt and the chips on the page.
// The button says "Copied" only when the text really reached the clipboard. When the browser blocks
// both clipboard paths it says so, selects the text and leaves it selected, so it can still be
// copied by hand with Ctrl+C / Cmd+C.
(function () {
  function textOf(el) {
    return el ? el.textContent.replace(/\u00a0/g, ' ').trim() : '';
  }

  // The legacy path. It reports true only when the browser confirms a real copy.
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy') === true; } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // Resolves to true only when a clipboard write was confirmed.
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      var p;
      try { p = navigator.clipboard.writeText(text); } catch (e) { p = Promise.reject(e); }
      return p.then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function selectText(el) {
    if (!el || !window.getSelection || !document.createRange) return false;
    try {
      var range = document.createRange();
      range.selectNodeContents(el);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    } catch (e) { return false; }
  }

  var toast = null;
  var toastTimer = 0;
  function say(msg) {
    if (!toast) {
      toast = document.createElement('p');
      toast.className = 'toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-on'); }, 6000);
  }

  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest('.copy, .chip');
    if (!btn) return;
    var source = btn.hasAttribute('data-target') ? document.getElementById(btn.getAttribute('data-target')) : null;
    var text = btn.hasAttribute('data-text') ? btn.getAttribute('data-text') : textOf(source);
    if (!text) return;
    if (!btn.hasAttribute('data-label')) btn.setAttribute('data-label', btn.textContent);
    var label = btn.getAttribute('data-label');
    clearTimeout(btn._timer);

    copy(text).then(function (ok) {
      if (ok) {
        btn.textContent = 'Copied';
        btn.classList.add('is-done');
        btn.classList.remove('is-fail');
        btn.removeAttribute('title');
        btn._timer = setTimeout(function () {
          btn.textContent = label;
          btn.classList.remove('is-done');
        }, 1600);
        return;
      }
      // Both clipboard paths were blocked: never claim success.
      btn.textContent = 'Copy failed';
      btn.classList.add('is-fail');
      btn.classList.remove('is-done');
      var hint = 'The browser blocked the clipboard. The text is selected: press Ctrl+C (Cmd+C on a Mac).';
      btn.setAttribute('title', hint);
      var selected = selectText(source);
      say(selected ? hint : 'The browser blocked the clipboard. Select the text and copy it by hand.');
      btn._timer = setTimeout(function () {
        btn.textContent = label;
        btn.classList.remove('is-fail');
        btn.removeAttribute('title');
      }, 6000);
    });
  });
})();
