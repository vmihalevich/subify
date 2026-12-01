// Table view - sortable data table for subscriptions

let tableSortColumn = 'monthly';
let tableSortDirection = 'desc';

function renderTable() {
  const container = document.getElementById('table-container');
  if (!container) return;

  // Calculate totals
  var srcItems = (window._catMode && typeof _getCatItems === 'function') ? _getCatItems() : subs;
  const totalMonthly = srcItems.reduce((sum, sub) => sum + toMonthly(sub), 0);

  // Prepare data with calculated values
  const data = srcItems.map(sub => ({
    sub,
    name: sub.name,
    monthly: toMonthly(sub),
    yearly: toMonthly(sub) * 12,
    percent: totalMonthly > 0 ? (toMonthly(sub) / totalMonthly) * 100 : 0,
    paymentDay: sub.isCategory ? null : (sub.paymentDay || null)
  }));

  // Sort data
  data.sort((a, b) => {
    let aVal = a[tableSortColumn];
    let bVal = b[tableSortColumn];

    // Handle null values
    if (aVal === null) aVal = tableSortDirection === 'asc' ? Infinity : -Infinity;
    if (bVal === null) bVal = tableSortDirection === 'asc' ? Infinity : -Infinity;

    // String comparison for name
    if (tableSortColumn === 'name') {
      aVal = aVal.toLowerCase();
      bVal = bVal.toLowerCase();
      return tableSortDirection === 'asc'
        ? aVal.localeCompare(bVal)
        : bVal.localeCompare(aVal);
    }

    // Numeric comparison
    return tableSortDirection === 'asc' ? aVal - bVal : bVal - aVal;
  });

  const sortIcon = (col) => {
    if (tableSortColumn !== col) return '';
    return tableSortDirection === 'asc'
      ? '<span class="iconify h-3 w-3 ml-1" data-icon="ph:caret-up-bold"></span>'
      : '<span class="iconify h-3 w-3 ml-1" data-icon="ph:caret-down-bold"></span>';
  };

  const thClass = (col) => tableSortColumn === col ? 'sorted' : '';

  let html = `
    <div class="overflow-x-auto">
      <table class="data-table">
        <thead>
          <tr>
            <th class="${thClass('name')} sticky-col" onclick="sortTable('name')">
              ${t('subscription')}${sortIcon('name')}
            </th>
            <th class="${thClass('monthly')} col-monthly" onclick="sortTable('monthly')">
              ${t('monthly')}${sortIcon('monthly')}
            </th>
            <th class="${thClass('yearly')} col-yearly" onclick="sortTable('yearly')">
              ${t('yearly')}${sortIcon('yearly')}
            </th>
            <th class="${thClass('percent')}" onclick="sortTable('percent')">
              ${t('percent')}${sortIcon('percent')}
            </th>
            <th class="${thClass('paymentDay')}" onclick="sortTable('paymentDay')">
              ${t('paymentDay')}${sortIcon('paymentDay')}
            </th>
          </tr>
        </thead>
        <tbody>
  `;

  data.forEach(item => {
    const color = getColor(item.sub.color);
    html += `
      <tr onclick="${item.sub.isCategory ? '' : `editSub('${safeId(item.sub.id)}')`}" style="cursor:${item.sub.isCategory ? 'default' : 'pointer'}">
        <td class="sticky-col">
          <div class="flex items-center gap-3">
            <div class="cell-icon" style="background-color:${item.sub.isCategory ? 'transparent' : color.bg}">
              ${iconHtml(item.sub, 'w-full h-full')}
            </div>
            <span class="font-semibold text-slate-900 leading-tight">${escapeHtml(item.name)}</span>
          </div>
        </td>
        <td class="font-semibold text-slate-900">${formatCurrency(item.monthly)}</td>
        <td class="text-slate-600">${formatCurrency(item.yearly)}</td>
        <td>
          <div class="flex items-center gap-2">
            <div class="w-16 h-2 bg-slate-100 rounded-full overflow-hidden">
              <div class="h-full rounded-full" style="width: ${Math.min(item.percent, 100)}%; background-color: ${color.accent}"></div>
            </div>
            <span class="text-slate-500 text-xs">${item.percent.toFixed(1)}%</span>
          </div>
        </td>
        <td class="text-slate-500">${item.paymentDay ? escapeHtml(item.paymentDay) : '—'}</td>
      </tr>
    `;
  });

  // Total row
  const totalYearly = totalMonthly * 12;
  html += `
        </tbody>
        <tfoot>
          <tr class="border-t-2 border-slate-200">
            <td class="font-bold text-slate-900 sticky-col">${t('totalMonth')}</td>
            <td class="font-bold text-slate-900">${formatCurrency(totalMonthly)}</td>
            <td class="font-bold text-indigo-600">${formatCurrency(totalYearly)}</td>
            <td class="text-slate-400">100%</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
  `;

  container.innerHTML = html;
}

function sortTable(column) {
  if (tableSortColumn === column) {
    tableSortDirection = tableSortDirection === 'asc' ? 'desc' : 'asc';
  } else {
    tableSortColumn = column;
    tableSortDirection = column === 'name' ? 'asc' : 'desc';
  }
  renderTable();
}
