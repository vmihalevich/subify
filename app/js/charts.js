// Charts module - Trend and Category visualizations using Chart.js

let trendChart = null;
let categoryChart = null;

// Render spending breakdown chart (horizontal bar chart by subscription)
async function renderTrendChart() {
  const container = document.getElementById('trends-container');
  if (!container) return;

  await ensureChart(); // Chart.js is fetched on first use, not on page load

  var srcItemsForHeight = (window._catMode && typeof _getCatItems === 'function') ? _getCatItems() : subs;
  var minRowH = 48;
  var chartH = Math.max(300, srcItemsForHeight.length * minRowH + 60);
  container.innerHTML = '<div class="chart-container" style="height:' + chartH + 'px"><canvas id="trends-chart"></canvas></div>';

  const canvas = document.getElementById('trends-chart');
  if (!canvas) return;

  if (trendChart) {
    trendChart.destroy();
    trendChart = null;
  }

  const isDark = document.documentElement.classList.contains('dark');

  // Sort subscriptions by monthly cost descending
  var srcItems = (window._catMode && typeof _getCatItems === 'function') ? _getCatItems() : subs;
  const sorted = srcItems.slice().sort(function(a, b) { return toMonthly(b) - toMonthly(a); });

  const labels = sorted.map(function(s) { return s.name; });
  const values = sorted.map(function(s) { return toMonthly(s); });
  const bgColors = sorted.map(function(s) {
    const c = getColor(s.color);
    return isDark ? c.darkAccent : c.accent;
  });

  const gridColor = isDark ? '#1e293b' : '#f1f5f9';
  const tickColor = isDark ? '#64748b' : '#94a3b8';

  // Custom plugin: draw price labels on bars
  const barValueLabels = {
    id: 'barValueLabels',
    afterDatasetsDraw: function(chart) {
      var ctx = chart.ctx;
      var xScale = chart.scales.x;
      var isDarkNow = document.documentElement.classList.contains('dark');
      var zeroX = xScale.getPixelForValue(0);

      chart.getDatasetMeta(0).data.forEach(function(bar, i) {
        var value = chart.data.datasets[0].data[i];
        var text = formatCurrencyShort(value);
        var barEnd = bar.x;
        var barLen = barEnd - zeroX;
        var y = bar.y;

        ctx.save();
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.textBaseline = 'middle';

        var textW = ctx.measureText(text).width;

        if (barLen > textW + 20) {
          ctx.textAlign = 'right';
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.fillText(text, barEnd - 8, y);
        } else {
          ctx.textAlign = 'left';
          ctx.fillStyle = isDarkNow ? '#94a3b8' : '#475569';
          ctx.fillText(text, barEnd + 6, y);
        }
        ctx.restore();
      });
    }
  };

  const tooltipBg = isDark ? '#1e293b' : '#fff';
  const tooltipBorder = isDark ? '#334155' : '#e2e8f0';
  const tooltipTitle = isDark ? '#f1f5f9' : '#1e293b';
  const tooltipBody = isDark ? '#94a3b8' : '#64748b';

  const ctx = canvas.getContext('2d');
  trendChart = new Chart(ctx, {
    type: 'bar',
    plugins: [barValueLabels],
    data: {
      labels: labels,
      datasets: [{
        data: values,
        backgroundColor: bgColors,
        borderRadius: { topLeft: 0, bottomLeft: 0, topRight: 6, bottomRight: 6 },
        borderSkipped: false,
        barThickness: 28,
        maxBarThickness: 36
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { right: 20 } },
      // Make entire row area clickable/hoverable for tooltip (not just the bar)
      interaction: {
        mode: 'index',
        axis: 'y',
        intersect: false
      },
      events: ['mousemove', 'mouseout', 'click', 'touchstart', 'touchmove'],
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: tooltipBg,
          borderColor: tooltipBorder,
          borderWidth: 1,
          titleColor: tooltipTitle,
          bodyColor: tooltipBody,
          titleFont: { family: "'Plus Jakarta Sans', sans-serif", weight: '700', size: 13 },
          bodyFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12 },
          padding: 12,
          cornerRadius: 12,
          callbacks: {
            label: function(context) {
              return ' ' + formatCurrency(context.parsed.x) + t('perMonth');
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: {
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 },
            color: tickColor,
            callback: function(value) { return formatCurrencyShort(value); }
          }
        },
        y: {
          grid: { display: false },
          ticks: {
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 },
            color: tickColor
          }
        }
      },
    }
  });

  // Native click on canvas — only label area (left of chart area) opens edit modal
  canvas.addEventListener('click', function(e) {
    if (!trendChart || !trendChart.chartArea) return;
    var rect = canvas.getBoundingClientRect();
    var mouseX = e.clientX - rect.left;
    var mouseY = e.clientY - rect.top;
    // Only trigger for clicks in the label area (left of chart area)
    if (mouseX >= trendChart.chartArea.left) return;
    var yScale = trendChart.scales.y;
    for (var i = 0; i < sorted.length; i++) {
      var tickY = yScale.getPixelForTick(i);
      if (Math.abs(mouseY - tickY) < 20) {
        editSub(sorted[i].id);
        return;
      }
    }
  });
  // Pointer cursor only on label area
  canvas.addEventListener('mousemove', function(e) {
    if (!trendChart || !trendChart.chartArea) return;
    var mouseX = e.clientX - canvas.getBoundingClientRect().left;
    canvas.style.cursor = mouseX < trendChart.chartArea.left ? 'pointer' : 'default';
  });
}

// Render category breakdown donut chart
async function renderCategoryChart() {
  const container = document.getElementById('category-container');
  if (!container) return;

  await ensureChart();

  const isDarkCat = document.documentElement.classList.contains('dark');
  const bgClass = isDarkCat ? 'bg-slate-800' : 'bg-slate-50';
  container.innerHTML = '<div class="chart-container" style="min-height:280px;padding:8px"><canvas id="category-chart"></canvas></div>';

  const canvas = document.getElementById('category-chart');
  if (!canvas) return;

  // Destroy existing chart
  if (categoryChart) {
    categoryChart.destroy();
    categoryChart = null;
  }

  // Group subscriptions by category using stored sub.category
  const categoryTotals = {};

  subs.forEach(sub => {
    const category = sub.category || 'Other';
    const monthly = toMonthly(sub);
    if (!categoryTotals[category]) categoryTotals[category] = 0;
    categoryTotals[category] += monthly;
  });

  // Sort by amount descending
  const entries = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
  const labels = entries.map(e => {
    var key = 'cat_' + e[0].replace(/\s+/g, '');
    var tr = (typeof t === 'function') ? t(key) : key;
    return tr !== key ? tr : e[0];
  });
  const data = entries.map(e => e[1]);
  const total = data.reduce((a, b) => a + b, 0);

  // Category color palette (consistent)
  const palette = [
    '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316',
    '#eab308', '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6',
    '#a855f7', '#10b981', '#f59e0b', '#ef4444', '#64748b',
    '#0ea5e9', '#d946ef', '#84cc16', '#fb923c', '#94a3b8'
  ];

  const isDark = document.documentElement.classList.contains('dark');
  const tickColor = isDark ? '#64748b' : '#94a3b8';
  const gridColor = isDark ? '#1e293b' : '#f1f5f9';
  const tooltipBg = isDark ? '#1e293b' : '#fff';
  const tooltipBorder = isDark ? '#334155' : '#e2e8f0';
  const tooltipTitle = isDark ? '#f1f5f9' : '#1e293b';

  // Custom plugin: draw amount labels on bars
  const catValueLabels = {
    id: 'catValueLabels',
    afterDatasetsDraw: function(chart) {
      var ctx = chart.ctx;
      var xScale = chart.scales.x;
      var isDarkNow = document.documentElement.classList.contains('dark');
      var zeroX = xScale.getPixelForValue(0);
      chart.getDatasetMeta(0).data.forEach(function(bar, i) {
        var value = chart.data.datasets[0].data[i];
        var pct = total > 0 ? ((value / total) * 100).toFixed(1) + '%' : '';
        var text = formatCurrencyShort(value) + ' · ' + pct;
        var barEnd = bar.x;
        var barLen = barEnd - zeroX;
        var y = bar.y;
        ctx.save();
        ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
        ctx.textBaseline = 'middle';
        var textW = ctx.measureText(text).width;
        if (barLen > textW + 20) {
          ctx.textAlign = 'right';
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          ctx.fillText(text, barEnd - 8, y);
        } else {
          ctx.textAlign = 'left';
          ctx.fillStyle = isDarkNow ? '#94a3b8' : '#475569';
          ctx.fillText(text, barEnd + 6, y);
        }
        ctx.restore();
      });
    }
  };

  var minRowH = 44;
  var chartH = Math.max(260, labels.length * minRowH + 60);
  container.querySelector('.chart-container').style.height = chartH + 'px';

  const ctx = canvas.getContext('2d');
  categoryChart = new Chart(ctx, {
    type: 'bar',
    plugins: [catValueLabels],
    data: {
      labels: labels,
      datasets: [{
        data: data,
        backgroundColor: labels.map((_, i) => palette[i % palette.length]),
        borderRadius: { topLeft: 0, bottomLeft: 0, topRight: 6, bottomRight: 6 },
        borderSkipped: false,
        barThickness: 26,
        maxBarThickness: 34
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { right: 20 } },
      interaction: { mode: 'index', axis: 'y', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: tooltipBg,
          borderColor: tooltipBorder,
          borderWidth: 1,
          titleColor: tooltipTitle,
          bodyColor: tickColor,
          titleFont: { family: "'Plus Jakarta Sans', sans-serif", weight: '700', size: 13 },
          bodyFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12 },
          padding: 12,
          cornerRadius: 12,
          callbacks: {
            label: function(context) {
              var val = context.parsed.x;
              var pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0';
              return ' ' + formatCurrency(val) + '/mo · ' + pct + '%';
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: {
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 },
            color: tickColor,
            callback: function(value) { return formatCurrencyShort(value); }
          }
        },
        y: {
          grid: { display: false },
          ticks: {
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11 },
            color: tickColor
          }
        }
      }
    }
  });
}
