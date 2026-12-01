// Lightweight tooltip system
// Usage: add data-tooltip="Text" to any element

(function () {
  let tip = null;
  let showTimer = null;
  let hideTimer = null;

  function getOrCreateTip() {
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'subify-tooltip';
      document.body.appendChild(tip);
    }
    return tip;
  }

  function show(el) {
    const text = el.getAttribute('data-tooltip');
    const icon = el.getAttribute('data-tooltip-icon') || '';
    if (!text) return;

    clearTimeout(hideTimer);
    clearTimeout(showTimer);

    const t = getOrCreateTip();
    t.innerHTML = icon
      ? '<span class="iconify subify-tooltip-icon" data-icon="' + icon + '"></span>' + text
      : text;

    // Force reflow to measure
    t.style.opacity = '0';
    t.style.visibility = 'visible';
    t.style.transform = 'translateX(-50%) translateY(4px) scale(0.95)';

    position(el, t);

    showTimer = setTimeout(() => {
      t.style.opacity = '1';
      t.style.transform = 'translateX(-50%) translateY(0) scale(1)';
    }, 30);
  }

  function hide() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    if (!tip) return;
    tip.style.opacity = '0';
    tip.style.transform = 'translateX(-50%) translateY(4px) scale(0.95)';
    hideTimer = setTimeout(() => {
      if (tip) tip.style.visibility = 'hidden';
    }, 150);
  }

  function position(el, t) {
    const r = el.getBoundingClientRect();
    const tw = t.offsetWidth || 120;
    const th = t.offsetHeight || 30;

    let left = r.left + r.width / 2;
    let top = r.top - th - 8;

    // Flip to bottom if not enough room above
    let above = true;
    if (top < 6) {
      top = r.bottom + 8;
      above = false;
    }

    // Clamp horizontally
    left = Math.max(tw / 2 + 6, Math.min(window.innerWidth - tw / 2 - 6, left));

    t.style.left = left + 'px';
    t.style.top = top + 'px';
    t.classList.toggle('subify-tooltip--below', !above);
  }

  // Event delegation on document
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[data-tooltip]');
    if (el) show(el);
  });

  document.addEventListener('mouseout', (e) => {
    const el = e.target.closest('[data-tooltip]');
    if (el) hide();
  });

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-tooltip]');
    if (el) hide();
  });

  window.addEventListener('scroll', hide, true);
})();
