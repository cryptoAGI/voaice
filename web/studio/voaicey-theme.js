// SPDX-License-Identifier: MIT
// voaicey: the theme, set before the page paints so nothing flashes. algofi is the page's own look and follows the
// system's light or dark; terminal and cypherpunk are fixed. The choice is kept in this browser and sent nowhere.
(function () {
  'use strict';
  var KEY = 'voaicey.theme', LIST = ['algofi', 'terminal', 'cypherpunk'];
  function get() { try { var t = localStorage.getItem(KEY); return LIST.indexOf(t) >= 0 ? t : 'algofi'; } catch (e) { return 'algofi'; } }
  function set(t) { if (LIST.indexOf(t) < 0) t = 'algofi'; if (t === 'algofi') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem(KEY, t); } catch (e) { /* kept for this visit only */ } document.dispatchEvent(new CustomEvent('voaicey:theme', { detail: t })); return t; }
  var asked = null; try { asked = new URLSearchParams(location.search).get('theme'); } catch (e) { /* no address to read */ }
  set(LIST.indexOf(asked) >= 0 ? asked : get());
  window.VoaiceyTheme = { get: get, set: set, list: LIST };
})();
