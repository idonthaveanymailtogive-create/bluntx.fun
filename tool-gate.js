/* Hide a tool page when its same-origin flag is off. Does not fetch anything else. */
(function () {
  'use strict';
  function apply() {
    var id = document.body && document.body.getAttribute('data-tool');
    if (!id) return;
    var flags = window.BluntXToolFlags || {};
    if (flags[id] !== false) return;
    var main = document.querySelector('main');
    if (!main) return;
    while (main.firstChild) main.removeChild(main.firstChild);
    var wrap = document.createElement('div');
    wrap.className = 'bx-wrap bx-tool-page';
    var box = document.createElement('div');
    box.className = 'bx-tool-intro';
    var h = document.createElement('h1');
    h.textContent = 'This tool is turned off';
    var p = document.createElement('p');
    p.textContent = 'This page is disabled on this site right now. Other BluntX tools are unchanged.';
    box.appendChild(h);
    box.appendChild(p);
    wrap.appendChild(box);
    main.appendChild(wrap);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
