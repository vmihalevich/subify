// dots go on x-axis by value, then get pushed up/down to avoid overlap

class Beeswarm {
  constructor(width, height, padding = 20, isMobile = false) {
    this.width = width;
    this.height = height;
    this.padding = padding;
    this.centerY = height / 2;
    this.isMobile = isMobile;
  }

  layout(items) {
    if (!items.length) return [];

    // process cheap items first - they cluster on the left and this
    // gives a more balanced distribution when we push dots up/down
    const sorted = [...items].sort((a, b) => a.cost - b.cost);

    const costs = sorted.map(d => d.cost);
    const minCost = Math.min(...costs);
    const maxCost = Math.max(...costs);

    // fewer pixels to work with on mobile, so smaller dots
    const maxRadius = this.isMobile ? 18 : 28;
    const minRadius = this.isMobile ? 11 : 16;
    const spacing = this.isMobile ? 2.6 : 2.0;

    const baseRadius = Math.min(
      maxRadius,
      Math.max(minRadius, (this.width - this.padding * 2) / (items.length * spacing))
    );

    const xScale = (cost) => {
      if (maxCost === minCost) return this.width / 2;
      const ratio = (cost - minCost) / (maxCost - minCost);
      return this.padding + baseRadius + ratio * (this.width - this.padding * 2 - baseRadius * 2);
    };

    const placed = [];

    const positioned = sorted.map(item => {
      const x = xScale(item.cost);
      const y = this._findYPosition(x, baseRadius, placed);

      const result = { ...item, x, y, radius: baseRadius };
      placed.push(result);
      return result;
    });

    return this._normalizeY(positioned);
  }

  _findYPosition(x, radius, placed) {
    // start center, then zigzag up/down until we find a free spot
    let y = this.centerY;
    let offset = 0;
    let direction = 1;
    const step = radius * 0.8;

    while (this._hasCollision(x, y, radius, placed)) {
      offset += step;
      y = this.centerY + offset * direction;
      direction *= -1;

      if (offset > this.height) break; // shouldn't happen but just in case
    }

    return y;
  }

  _hasCollision(x, y, radius, placed) {
    // 1.6x radius — slightly tighter for square-ish icons
    const minDistance = radius * 1.6;

    for (const item of placed) {
      const dx = x - item.x;
      const dy = y - item.y;
      if (Math.sqrt(dx * dx + dy * dy) < minDistance) {
        return true;
      }
    }
    return false;
  }

  _normalizeY(items) {
    if (!items.length) return items;

    // the zigzag placement can make the swarm off-center or overflow
    // so we scale and recenter everything to fit nicely
    const ys = items.map(d => d.y);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const rangeY = maxY - minY;

    const availableHeight = this.height - this.padding * 2;
    const scale = rangeY > 0 ? Math.min(1, availableHeight / rangeY) : 1;
    const centerCurrent = (minY + maxY) / 2;

    return items.map(item => ({
      ...item,
      y: this.centerY + (item.y - centerCurrent) * scale,
    }));
  }
}

function renderBeeswarm() {
  const container = document.getElementById("beeswarm-container");
  if (!container || !subs.length) {
    if (container) {
      container.innerHTML = `
        <div class="flex items-center justify-center h-full text-slate-400">
          <p>Add subscriptions to see the beeswarm plot</p>
        </div>
      `;
    }
    return;
  }

  const rect = container.getBoundingClientRect();
  const width = rect.width || 800;
  const height = rect.height || 600;
  const isMobile = width < 500;
  const padding = isMobile ? 20 : 40;

  var srcItems = (window._catMode && typeof _getCatItems === 'function') ? _getCatItems() : subs;
  const items = srcItems.map(sub => ({ ...sub, cost: toMonthly(sub) }));
  const beeswarm = new Beeswarm(width, height, padding, isMobile);
  const positioned = beeswarm.layout(items);

  const costs = positioned.map(d => d.cost);
  const minCost = Math.min(...costs);
  const maxCost = Math.max(...costs);

  let html = `
    <div class="absolute left-4 right-4 sm:left-10 sm:right-10 top-1/2 h-0.5 bg-slate-200 -translate-y-1/2"></div>
    <div class="beeswarm-label absolute left-4 sm:left-10 top-1/2 mt-2 sm:mt-4 text-sm sm:text-md text-slate-400 font-semibold" style="z-index:10;transform:translateX(-15px);">
      ${formatCurrencyShort(minCost)}
    </div>
    <div class="beeswarm-label absolute right-4 sm:right-10 top-1/2 mt-2 sm:mt-4 text-sm sm:text-md text-slate-400 font-semibold" style="z-index:10;transform:translateX(15px);">
      ${formatCurrencyShort(maxCost)}
    </div>
    <div class="absolute left-1/2 -translate-x-1/2 bottom-2 sm:bottom-4 text-[10px] sm:text-xs text-slate-500 font-semibold uppercase tracking-wider" style="z-index:10">
      ${t('monthlyCost')}
    </div>
  `;

  const isDark = document.documentElement.classList.contains('dark');

  positioned.forEach(item => {
    const color = getColor(item.color);
    const bg = isDark ? (color.darkBg || color.bg) : color.bg;
    const accent = isDark ? (color.darkAccent || color.accent) : color.accent;
    const size = item.radius * 2;
    const domain = item.isCategory ? '' : extractDomain(item.url);
    const logoUrl = domain ? getLogoUrl(domain) : null;

    // Category mode: show category icon instead of letter
    let innerContent;
    if (item.isCategory && typeof getCategoryIcon === 'function') {
      const iconColor = isDark ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.5)';
      innerContent = `<span class="iconify" style="width:55%;height:55%;color:${iconColor}" data-icon="${getCategoryIcon(item.category)}"></span>`;
    } else {
      const av = getLetterAvatar(domain, item.name);
      innerContent = `<span class="text-sm sm:text-base font-bold" style="color: ${isDark ? '#f1f5f9' : accent};">${av.letter}</span>`;
      if (logoUrl) {
        innerContent += `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(item.name)}" class="absolute inset-0 w-full h-full object-cover" style="border-radius:8px;opacity:0;transition:opacity .2s" onload="this.style.opacity='1';this.parentNode.style.background='transparent';this.previousElementSibling.style.display='none'" onerror="this.remove()">`;
      }
    }

    html += `
      <div
        class="beeswarm-dot absolute cursor-pointer group"
        data-id="${item.id}"
        style="left: ${item.x}px; top: ${item.y}px; width: ${size}px; height: ${size}px; transform: translate(-50%, -50%);"
      >
        <div
          class="w-full h-full transition-all duration-200 hover:scale-110 relative flex items-center justify-center overflow-hidden beeswarm-dot-inner"
          style="border-radius: 8px; background: linear-gradient(135deg, ${accent}, ${bg});"
        >
          ${innerContent}
        </div>
        <div class="beeswarm-tooltip absolute bottom-full left-1/2 -translate-x-1/2 mb-2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-20">
          <div class="text-xs sm:text-sm rounded-xl px-3 py-2 sm:px-4 sm:py-2.5 whitespace-nowrap shadow-xl text-center" style="background:${isDark ? '#1e293b' : '#fff'}; border:1px solid ${isDark ? '#334155' : '#e2e8f0'};">
            <div class="font-bold" style="color:${isDark ? '#f1f5f9' : '#1e293b'}">${escapeHtml(item.name)}</div>
            <div class="font-semibold mt-0.5" style="color:${isDark ? '#94a3b8' : '#64748b'}">${formatCurrency(item.cost)}/mo</div>
          </div>
          <div class="absolute top-full left-1/2 -translate-x-1/2" style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:6px solid ${isDark ? '#1e293b' : '#fff'};filter:drop-shadow(0 1px 1px ${isDark ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.08)'})"></div>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;

  // mobile needs tap-to-show-tooltip, then tap-again-to-edit
  // desktop just clicks to edit directly
  // Active-tooltip state lives on the container so the once-bound outside-click
  // handler (below) and the per-render dot handlers share it across re-renders.
  container._bsActiveTooltip = null;

  container.querySelectorAll(".beeswarm-dot").forEach(dot => {
    let tapCount = 0;
    let tapTimer = null;

    dot.addEventListener("click", e => {
      if (window.innerWidth < 500) {
        tapCount++;
        if (tapCount === 1) {
          if (container._bsActiveTooltip && container._bsActiveTooltip !== dot) {
            container._bsActiveTooltip.classList.remove("active");
          }
          dot.classList.add("active");
          container._bsActiveTooltip = dot;
          tapTimer = setTimeout(() => { tapCount = 0; }, 300);
        } else {
          clearTimeout(tapTimer);
          tapCount = 0;
          if (window._catMode || dot.dataset.id.startsWith('cat_')) return;
          editSub(dot.dataset.id);
        }
      } else {
        if (window._catMode || dot.dataset.id.startsWith('cat_')) return;
        editSub(dot.dataset.id);
      }
    });
  });

  // Bind the outside-click handler once — renderBeeswarm re-runs on every view
  // switch / theme toggle / resize, and the container persists across renders.
  if (!container._bsOutsideClickBound) {
    container._bsOutsideClickBound = true;
    container.addEventListener("click", e => {
      if (!e.target.closest(".beeswarm-dot") && container._bsActiveTooltip) {
        container._bsActiveTooltip.classList.remove("active");
        container._bsActiveTooltip = null;
      }
    });
  }
}

function extractDomain(url) {
  if (!url) return "";
  try {
    if (!url.startsWith("http")) url = "https://" + url;
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url.replace("www.", "");
  }
}
