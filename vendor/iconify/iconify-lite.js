/* iconify-lite — the whole icon runtime, ~120 lines, zero network.
 *
 * WHY NOT THE REAL ICONIFY RUNTIME
 * --------------------------------
 * The obvious alternative was to vendor code.iconify.design/3/3.1.1/iconify.min.js
 * (25.7 KB minified) and feed it the icon data with Iconify.addCollection(), so it
 * would find every icon locally. Two reasons this file exists instead:
 *
 *   1. Size. Everything the app ever asked Iconify for is "swap <span data-icon>
 *      for the matching <svg>". That is what is below, in ~4 KB unminified. The
 *      other 25 KB of the upstream bundle is the API client, the localStorage
 *      icon cache, the async loading queue, the provider registry and the
 *      Iconify Icon web component — machinery for fetching icons at runtime,
 *      which is precisely the thing being removed.
 *
 *   2. It still phones home. addCollection() only pre-fills the cache. Ask the
 *      upstream runtime for a name that is *not* in the collection — a stale
 *      share link, a typo in the markup, a picker entry added to icons.json
 *      without re-running the fetch script — and it goes to api.iconify.design
 *      for it. Silencing that needs a custom-provider config, i.e. more moving
 *      parts than the renderer itself. This file has no fetch in it at all: an
 *      unknown name renders an empty <svg>, so it occupies its layout box and
 *      shows nothing. Blank space, never a broken-image box.
 *
 * Icon data comes from vendor/iconify/icons-ph.js (generated — see
 * scripts/fetch-vendor-icons.js). Load that file first.
 *
 * Compatibility with the call sites that already existed:
 *   - window.Iconify.scan(root) still works (analytics.js, app.js, calendar.js,
 *     icon-picker.js, tips.js call it after injecting markup).
 *   - the rendered node keeps class="iconify" and its data-icon, so
 *     el.querySelector('.iconify') still finds it and setAttribute('data-icon', …)
 *     still swaps the glyph (photo-import.js, text-import.js, url-params.js).
 *   - a data-icon swap re-renders the SAME <svg> node in place, never replaces
 *     it: the callers keep a reference and set icon.style.animation right after,
 *     which would be lost on a node swap.
 *   - data-width / data-height are honoured (the landing uses data-width).
 *   - width/height go on as SVG presentation attributes, not inline styles, so
 *     Tailwind's h-5 w-5 and rules like `.segmented-btn .iconify { width: 20px }`
 *     keep winning — same as upstream.
 */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var RENDERED = 'data-icon-rendered';
  var parsed = {};          // icon id -> parsed <svg> template (children get cloned)
  var scheduled = false;

  function collection() {
    return window.__subifyIconSet || null;
  }

  // Parse the icon body once. DOMParser rather than svg.innerHTML, which is not
  // reliable on every engine for SVG elements.
  function template(id) {
    if (parsed[id] !== undefined) return parsed[id];

    var set = collection();
    var out = null;
    if (set) {
      var parts = id.split(':');
      var icon = parts.length === 2 && parts[0] === set.prefix ? set.icons[parts[1]] : null;
      if (icon) {
        var w = icon.width || set.width;
        var h = icon.height || set.height;
        var doc = new DOMParser().parseFromString(
          '<svg xmlns="' + SVG_NS + '" viewBox="0 0 ' + w + ' ' + h + '">' + icon.body + '</svg>',
          'image/svg+xml'
        );
        var root = doc.documentElement;
        if (root && root.namespaceURI === SVG_NS) out = { node: root, w: w, h: h };
      }
    }
    parsed[id] = out;
    return out;
  }

  // "1em" by default; data-width/data-height override, the missing one is
  // derived from the icon's aspect ratio.
  function sizes(el, tpl) {
    var dw = el.getAttribute('data-width');
    var dh = el.getAttribute('data-height');
    if (!dw && !dh) return { w: '1em', h: '1em' };
    var ratio = tpl ? tpl.w / tpl.h : 1;
    if (dw && dh) return { w: dw, h: dh };
    if (dw) return { w: dw, h: String(Math.round((parseFloat(dw) / ratio) * 100) / 100) };
    return { w: String(Math.round(parseFloat(dh) * ratio * 100) / 100), h: dh };
  }

  function fill(svg, id) {
    var tpl = template(id);
    var size = sizes(svg, tpl);

    svg.setAttribute('viewBox', tpl ? '0 0 ' + tpl.w + ' ' + tpl.h : '0 0 1 1');
    svg.setAttribute('width', size.w);
    svg.setAttribute('height', size.h);
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('role', 'img');
    svg.setAttribute('focusable', 'false');

    while (svg.firstChild) svg.removeChild(svg.firstChild);
    if (tpl) {
      var kids = tpl.node.childNodes;
      for (var i = 0; i < kids.length; i++) svg.appendChild(kids[i].cloneNode(true));
    }
    svg.setAttribute(RENDERED, id);
  }

  function render(el) {
    var id = el.getAttribute('data-icon');
    if (!id) return;
    if (el.getAttribute(RENDERED) === id) return;

    // Already an <svg> from a previous pass — refresh it in place.
    if (el.namespaceURI === SVG_NS) { fill(el, id); return; }

    var svg = document.createElementNS(SVG_NS, 'svg');
    var attrs = el.attributes;
    for (var i = 0; i < attrs.length; i++) svg.setAttribute(attrs[i].name, attrs[i].value);
    fill(svg, id);
    if (el.parentNode) el.parentNode.replaceChild(svg, el);
  }

  function scan(root) {
    var node = root || document;
    if (!node.querySelectorAll) return;
    var list = node.querySelectorAll('.iconify[data-icon]');
    for (var i = 0; i < list.length; i++) render(list[i]);
    if (node.nodeType === 1 && node.classList && node.classList.contains('iconify')) render(node);
  }

  // The app renders lists, modals and toasts long after load, so watch the
  // document instead of asking every call site to remember Iconify.scan().
  // One debounced full pass per frame: cheap, and re-entrant by construction
  // (a pass that finds nothing rendered writes nothing, so it settles at once).
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () { scheduled = false; scan(document); });
  }

  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-icon', 'data-width', 'data-height'],
  });

  scan(document);
  document.addEventListener('DOMContentLoaded', function () { scan(document); });

  window.Iconify = window.Iconify || {};
  window.Iconify.scan = scan;
})();
