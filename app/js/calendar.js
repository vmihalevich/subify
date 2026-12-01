// Payment Calendar view

var _calYear = null;
var _calMonth = null; // 0-based

function renderCalendar() {
  var container = document.getElementById('calendar-container');
  if (!container) return;

  var today = new Date();
  if (_calYear === null) { _calYear = today.getFullYear(); _calMonth = today.getMonth(); }

  var isDark = document.documentElement.classList.contains('dark');
  _renderCalendarHtml(container, _calYear, _calMonth, today, isDark);
}

function _renderCalendarHtml(container, year, month, today, isDark) {
  var monthDate = new Date(year, month, 1);
  var monthName = monthDate.toLocaleString(
    typeof currentLang !== 'undefined' ? (_calLocaleMap[currentLang] || 'en') : 'en',
    { month: 'long', year: 'numeric' }
  );

  // Collect payments for this month
  var payments = _getPaymentsForMonth(year, month);

  // Build calendar grid
  var firstDow = monthDate.getDay(); // 0=Sun
  // Convert to Mon-first: Mon=0..Sun=6
  var startOffset = (firstDow === 0) ? 6 : firstDow - 1;
  var daysInMonth = new Date(year, month + 1, 0).getDate();

  var bg = isDark ? '#0f172a' : '#ffffff';
  var cellBg = isDark ? '#1e293b' : '#f8fafc';
  var cellBorder = isDark ? '#334155' : '#e2e8f0';
  var headerColor = isDark ? '#94a3b8' : '#94a3b8';
  var dayColor = isDark ? '#e2e8f0' : '#1e293b';
  var todayBorder = '#6366f1';
  var weekdayNames = (typeof t === 'function') ? [t('calMon'), t('calTue'), t('calWed'), t('calThu'), t('calFri'), t('calSat'), t('calSun')] : ['Mo','Tu','We','Th','Fr','Sa','Su'];

  var html = '<div class="cal-wrapper" style="font-family:\'Plus Jakarta Sans\',system-ui,sans-serif;">';

  // Header: nav + month name
  html += '<div class="cal-header" style="display:flex;align-items:center;justify-content:space-between;padding:12px 4px 16px;">';
  html += '<button onclick="calNav(-1)" style="background:none;border:none;cursor:pointer;padding:8px;border-radius:10px;color:' + headerColor + ';" class="cal-nav-btn">';
  html += '<span class="iconify" data-icon="ph:caret-left-bold" style="width:18px;height:18px;display:block;"></span></button>';
  html += '<span style="font-size:17px;font-weight:800;color:' + dayColor + ';">' + _capitalize(monthName) + '</span>';
  html += '<button onclick="calNav(1)" style="background:none;border:none;cursor:pointer;padding:8px;border-radius:10px;color:' + headerColor + ';" class="cal-nav-btn">';
  html += '<span class="iconify" data-icon="ph:caret-right-bold" style="width:18px;height:18px;display:block;"></span></button>';
  html += '</div>';

  // Weekday headers (Mon–Sun)
  html += '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-bottom:4px;">';
  for (var d = 0; d < 7; d++) {
    html += '<div style="text-align:center;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:' + headerColor + ';padding:2px 0;">' + weekdayNames[d] + '</div>';
  }
  html += '</div>';

  // Calendar grid
  html += '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;">';

  // Empty cells before first day
  for (var e = 0; e < startOffset; e++) {
    html += '<div style="aspect-ratio:1;border-radius:10px;"></div>';
  }

  // Day cells
  for (var day = 1; day <= daysInMonth; day++) {
    var isToday = (day === today.getDate() && month === today.getMonth() && year === today.getFullYear());
    var dayPayments = payments[day] || [];
    var hasPayments = dayPayments.length > 0;

    var borderStyle = isToday ? 'border:2px solid ' + todayBorder + ';' : 'border:1px solid ' + cellBorder + ';';
    var bgStyle = isToday ? (isDark ? 'background:#1e1b4b;' : 'background:#eef2ff;') : 'background:' + cellBg + ';';

    html += '<div style="aspect-ratio:1;border-radius:10px;padding:4px;display:flex;flex-direction:column;align-items:center;overflow:hidden;' + borderStyle + bgStyle + '">';
    html += '<div style="font-size:11px;font-weight:' + (isToday ? '800' : '600') + ';color:' + (isToday ? todayBorder : headerColor) + ';margin-bottom:2px;line-height:1;">' + day + '</div>';

    if (hasPayments) {
      var count = dayPayments.length;
      html += '<div style="display:flex;justify-content:center;align-items:center;flex:1;">';
      if (count === 1) {
        html += _calIconHtml(dayPayments[0]);
      } else if (count === 2) {
        var sepColor = isDark ? '#0f172a' : '#f8fafc';
        html += '<div style="position:relative;width:30px;height:22px;flex-shrink:0;">';
        html += '<div style="position:absolute;left:0;top:0;">' + _calIconHtml(dayPayments[0]) + '</div>';
        html += '<div style="position:absolute;left:8px;top:0;z-index:1;border-radius:6px;box-shadow:0 0 0 1.5px ' + sepColor + ';">' + _calIconHtml(dayPayments[1]) + '</div>';
        html += '</div>';
      } else {
        var sepColor = isDark ? '#0f172a' : '#f8fafc';
        var badgeBg = isDark ? '#334155' : '#e2e8f0';
        var badgeColor = isDark ? '#94a3b8' : '#64748b';
        html += '<div style="position:relative;width:30px;height:22px;flex-shrink:0;">';
        html += '<div style="position:absolute;left:0;top:0;">' + _calIconHtml(dayPayments[0]) + '</div>';
        html += '<div style="position:absolute;left:8px;top:1px;z-index:1;width:20px;height:20px;border-radius:5px;background:' + badgeBg + ';display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 1.5px ' + sepColor + ';">';
        html += '<span style="font-size:' + (count - 1 >= 10 ? '6' : '7') + 'px;font-weight:800;color:' + badgeColor + ';">+' + (count - 1) + '</span>';
        html += '</div>';
        html += '</div>';
      }
      html += '</div>';
    }

    html += '</div>';
  }

  html += '</div>';

  // Monthly summary
  var monthTotal = 0;
  Object.values(payments).forEach(function(ps) {
    ps.forEach(function(sub) {
      // Only count once per sub (some cycles may appear multiple times)
      monthTotal += toMonthly(sub);
    });
  });

  // Deduplicate: count each sub once
  var seenIds = {};
  var totalForMonth = 0;
  var subCount = 0;
  Object.values(payments).forEach(function(ps) {
    ps.forEach(function(sub) {
      if (!seenIds[sub.id]) {
        seenIds[sub.id] = true;
        totalForMonth += toMonthly(sub);
        subCount++;
      }
    });
  });

  html += '<div style="margin-top:16px;padding:12px 16px;border-radius:14px;background:' + cellBg + ';border:1px solid ' + cellBorder + ';display:flex;justify-content:space-between;align-items:center;">';
  html += '<div>';
  html += '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:' + headerColor + ';">' + (typeof t === 'function' ? t('calThisMonth') : 'This Month') + '</div>';
  html += '<div style="font-size:18px;font-weight:800;color:' + dayColor + ';">' + (typeof formatCurrency === 'function' ? formatCurrency(totalForMonth) : totalForMonth.toFixed(2)) + '</div>';
  html += '</div>';
  html += '<div style="text-align:right;">';
  html += '<div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:' + headerColor + ';">' + (typeof t === 'function' ? t('calSubscriptions') : 'Subscriptions') + '</div>';
  html += '<div style="font-size:18px;font-weight:800;color:' + dayColor + ';">' + subCount + '</div>';
  html += '</div>';
  html += '</div>';

  html += '</div>'; // cal-wrapper

  container.innerHTML = html;

  // Re-trigger Iconify rendering for newly added icons
  if (window.Iconify) {
    try { Iconify.scan(container); } catch(e) {}
  }
}

var _calLocaleMap = {
  en:'en-US', ru:'ru-RU', pl:'pl-PL', uk:'uk-UA', tr:'tr-TR',
  fr:'fr-FR', de:'de-DE', it:'it-IT', es:'es-ES', zh:'zh-CN',
  ko:'ko-KR', ja:'ja-JP', pt:'pt-BR'
};

function _capitalize(s) {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function _getPaymentsForMonth(year, month) {
  var result = {}; // day → [sub, ...]
  var daysInMonth = new Date(year, month + 1, 0).getDate();

  for (var i = 0; i < subs.length; i++) {
    var sub = subs[i];
    if (!sub.paymentDay) continue;

    var days = [];

    // Same rule as reminders.js: anything that is not weekly or yearly is drawn
    // on a monthly rhythm, so an unrecognised cycle still shows up.
    if (sub.cycle !== 'Yearly' && sub.cycle !== 'Weekly') {
      // Cap to last day of month
      var d = Math.min(sub.paymentDay, daysInMonth);
      days.push(d);
    } else if (sub.cycle === 'Yearly') {
      // Show only if same month
      if (sub.paymentMonth !== undefined) {
        if (sub.paymentMonth === month + 1) {
          var d = Math.min(sub.paymentDay, daysInMonth);
          days.push(d);
        }
      } else {
        // No month stored — show on payment day regardless
        var d = Math.min(sub.paymentDay, daysInMonth);
        days.push(d);
      }
    } else if (sub.cycle === 'Weekly') {
      // Find all Fridays/etc in month matching the weekday
      var targetDow = sub.paymentDay; // 0=Sun..6=Sat
      for (var d = 1; d <= daysInMonth; d++) {
        var dow = new Date(year, month, d).getDay();
        if (dow === targetDow) days.push(d);
      }
    }

    for (var di = 0; di < days.length; di++) {
      var day = days[di];
      if (!result[day]) result[day] = [];
      result[day].push(sub);
    }
  }

  return result;
}

function _calIconHtml(sub) {
  return '<div style="width:22px;height:22px;flex-shrink:0;border-radius:6px;overflow:hidden;">' +
    (typeof iconHtml === 'function' ? iconHtml(sub, 'w-full h-full') : escapeHtml(String(sub.name || '').charAt(0))) +
    '</div>';
}

function calNav(delta) {
  _calMonth += delta;
  if (_calMonth > 11) { _calMonth = 0; _calYear++; }
  if (_calMonth < 0) { _calMonth = 11; _calYear--; }

  var container = document.getElementById('calendar-container');
  if (!container) { renderCalendar(); return; }

  var inner = container.firstElementChild;
  var dir = delta > 0 ? 1 : -1;

  if (inner) {
    inner.style.transition = 'opacity 0.14s ease, transform 0.14s ease';
    inner.style.opacity = '0';
    inner.style.transform = 'translateX(' + (-dir * 36) + 'px)';
    setTimeout(function() {
      renderCalendar();
      var newInner = container.firstElementChild;
      if (newInner) {
        newInner.style.transition = 'none';
        newInner.style.opacity = '0';
        newInner.style.transform = 'translateX(' + (dir * 36) + 'px)';
        void newInner.offsetWidth;
        newInner.style.transition = 'opacity 0.2s ease, transform 0.24s cubic-bezier(0.34,1.56,0.64,1)';
        newInner.style.opacity = '1';
        newInner.style.transform = 'translateX(0)';
        setTimeout(function() {
          newInner.style.transition = '';
          newInner.style.opacity = '';
          newInner.style.transform = '';
        }, 260);
      }
    }, 155);
  } else {
    renderCalendar();
  }
}
