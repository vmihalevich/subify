// Payment reminders system

// ─── Paid payments storage ────────────────────────────────────────────────────
// Format: { [subId]: "YYYY-MM-DD" }
// The date is the payment date that was marked paid.
// An entry is cleared automatically when the next computed payment date
// advances past the stored date (i.e. a new billing cycle has started).

function loadPaidPayments() {
  try {
    return JSON.parse(localStorage.getItem(PAID_KEY) || '{}');
  } catch (e) {
    return {};
  }
}

function savePaidPayments(data) {
  localStorage.setItem(PAID_KEY, JSON.stringify(data));
}

function dateToKey(date) {
  return date.toISOString().split('T')[0];
}

function markAsPaid(subId, paymentDate) {
  var data = loadPaidPayments();
  data[subId] = dateToKey(paymentDate);
  savePaidPayments(data);

  // Animate the row out, then re-render
  var row = document.querySelector('[data-reminder-id="' + subId + '"]');
  if (row) {
    row.style.transition = 'opacity 0.2s ease, transform 0.2s ease, max-height 0.25s ease 0.15s';
    row.style.opacity = '0';
    row.style.transform = 'translateX(12px)';
    row.style.overflow = 'hidden';
    setTimeout(function() {
      row.style.maxHeight = '0';
      row.style.paddingTop = '0';
      row.style.paddingBottom = '0';
    }, 180);
    setTimeout(function() { checkUpcomingPayments(); }, 420);
  } else {
    checkUpcomingPayments();
  }
}

// ─── Core logic ───────────────────────────────────────────────────────────────

function checkUpcomingPayments() {
  if (typeof subs === 'undefined' || !subs) return;

  var reminderDays = loadReminderDays();
  var today = new Date();
  var paidPayments = loadPaidPayments();
  var upcoming = [];
  var paidChanged = false;

  for (var i = 0; i < subs.length; i++) {
    var sub = subs[i];
    if (!sub.paymentDay) continue;

    var paymentDay = parseInt(sub.paymentDay, 10);
    if (isNaN(paymentDay) || paymentDay < 1 || paymentDay > 31) continue;

    var nextPayment = getNextPaymentDate(paymentDay, sub.cycle);
    if (!nextPayment) continue;

    // Check if this payment was already marked as paid
    if (paidPayments[sub.id]) {
      var paidDate = paidPayments[sub.id]; // "YYYY-MM-DD"
      var nextKey  = dateToKey(nextPayment);
      if (nextKey === paidDate) {
        // Still same billing cycle — skip
        continue;
      } else {
        // New cycle started — clear the paid record
        delete paidPayments[sub.id];
        paidChanged = true;
      }
    }

    var diffDays = Math.ceil((nextPayment - today) / (1000 * 60 * 60 * 24));
    if (diffDays >= 0 && diffDays <= reminderDays) {
      upcoming.push({ sub: sub, date: nextPayment, daysUntil: diffDays });
    }
  }

  if (paidChanged) savePaidPayments(paidPayments);
  upcoming.sort(function(a, b) { return a.date - b.date; });
  renderUpcomingPayments(upcoming);
}

function getNextPaymentDate(paymentDay, cycle) {
  var today = new Date();
  var y = today.getFullYear();
  var m = today.getMonth();
  var next;

  // Anything that is not weekly or yearly is treated on a monthly rhythm —
  // including Quarterly, which has no anchor month stored. Without this branch
  // an unknown cycle returned undefined and the caller then read .date off it.
  if (cycle !== 'Yearly' && cycle !== 'Weekly') {
    next = new Date(y, m, paymentDay);
    if (next <= today) next = new Date(y, m + 1, paymentDay);
    if (next.getDate() !== paymentDay) next = new Date(y, m + 1, 0);
  } else if (cycle === 'Yearly') {
    next = new Date(y, m, paymentDay);
    if (next <= today) next = new Date(y + 1, m, paymentDay);
  } else if (cycle === 'Weekly') {
    var dow = today.getDay();
    var diff = paymentDay - dow;
    if (diff <= 0) diff += 7;
    next = new Date(today);
    next.setDate(today.getDate() + diff);
  }

  return next;
}

// ─── Rendering ────────────────────────────────────────────────────────────────

var _remindersCollapsed = false;

function renderUpcomingPayments(upcoming) {
  var section = document.getElementById('upcoming-payments-section');
  if (!section) return;

  if (upcoming.length === 0) {
    section.classList.add('hidden');
    section.innerHTML = '';
    return;
  }

  var rows = '';
  for (var i = 0; i < upcoming.length; i++) {
    var p = upcoming[i];
    var sub = p.sub;

    var badge;
    if (p.daysUntil === 0)      badge = t('today');
    else if (p.daysUntil === 1) badge = t('tomorrow');
    else                         badge = t('inDays', { days: p.daysUntil });

    var amount = formatOriginalPrice(sub);
    var icon = iconHtml(sub, 'w-8 h-8 shrink-0');
    var dateKey = dateToKey(p.date);

    var rid = typeof safeId === 'function' ? safeId(sub.id) : sub.id;
    rows += '<div class="reminder-row flex items-center gap-3 px-4 py-2.5" data-reminder-id="' + rid + '">';
    rows += icon;
    rows += '<span class="reminder-name flex-1 min-w-0 font-semibold truncate">' + escapeHtml(sub.name) + '</span>';
    rows += '<span class="reminder-badge text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap">' + badge + '</span>';
    rows += '<span class="reminder-amount text-sm tabular-nums">' + amount + '</span>';
    rows += '<button class="reminder-paid-btn shrink-0 ml-1" onclick="markAsPaid(\'' + rid + '\', new Date(\'' + p.date.toISOString() + '\'))" data-tooltip="' + t('markAsPaid') + '" data-tooltip-icon="ph:check-circle-bold">';
    rows += '<span class="iconify h-4 w-4" data-icon="ph:check-circle-bold"></span>';
    rows += '</button>';
    rows += '</div>';
  }

  var collapsed = _remindersCollapsed;
  var chevron = collapsed ? 'ph:caret-down-bold' : 'ph:caret-up-bold';

  section.innerHTML =
    '<div class="reminder-card rounded-2xl overflow-hidden">' +
      '<button class="reminder-header w-full flex items-center gap-2 px-4 py-2.5 cursor-pointer" onclick="toggleReminders()">' +
        '<span class="iconify h-3.5 w-3.5 reminder-icon shrink-0" data-icon="ph:bell-ringing-fill"></span>' +
        '<span class="text-xs font-bold uppercase tracking-wider reminder-title flex-1 text-left">' + t('reminderSettings') + '</span>' +
        '<span class="reminder-count text-xs font-bold reminder-count-badge px-1.5 py-0.5 rounded-md mr-1' + (collapsed ? '' : ' invisible') + '">' + upcoming.length + '</span>' +
        '<span class="iconify h-3.5 w-3.5 reminder-icon reminder-chevron" data-icon="' + chevron + '" style="transition:transform 0.28s cubic-bezier(0.4,0,0.2,1)' + (collapsed ? ';transform:rotate(-180deg)' : '') + '"></span>' +
      '</button>' +
      '<div class="reminder-rows-wrap' + (collapsed ? ' collapsed' : '') + '">' +
        '<div class="reminder-rows-inner reminder-rows divide-y reminder-divider">' + rows + '</div>' +
      '</div>' +
    '</div>';

  section.classList.remove('hidden');
}

function toggleReminders() {
  _remindersCollapsed = !_remindersCollapsed;
  var wrap = document.querySelector('.reminder-rows-wrap');
  var header = document.querySelector('.reminder-header');
  if (!wrap || !header) return;

  var countBadge = header.querySelector('.reminder-count');
  var chevron = header.querySelector('.reminder-chevron');

  if (_remindersCollapsed) {
    wrap.classList.add('collapsed');
    if (countBadge) countBadge.classList.remove('invisible');
    if (chevron) chevron.style.transform = 'rotate(-180deg)';
  } else {
    wrap.classList.remove('collapsed');
    if (countBadge) countBadge.classList.add('invisible');
    if (chevron) chevron.style.transform = 'rotate(0deg)';
  }
}

document.addEventListener('DOMContentLoaded', function() {
  setTimeout(checkUpcomingPayments, 100);
  setInterval(checkUpcomingPayments, 60 * 60 * 1000);
});
