// Dark theme CSS injection
function injectDarkThemeStyles() {
  const styleId = "dark-theme-styles";

  // Check if styles already injected
  if (document.getElementById(styleId)) {
    return;
  }

  const darkStyles = `
    /* Dark Theme Styles */
    .dark {
      --bg-primary: #0f172a;
      --bg-secondary: #1e293b;
      --bg-tertiary: #334155;
      --text-primary: #f1f5f9;
      --text-secondary: #cbd5e1;
      --text-tertiary: #94a3b8;
      --border-color: #334155;
      --shadow-color: rgba(0, 0, 0, 0.3);
    }

    .dark body {
      background-color: #0f172a;
      color: #f1f5f9;
    }

    .dark .bg-\\[\\#F8F9FB\\] {
      background-color: #0f172a !important;
    }

    .dark .bg-white {
      background-color: #1e293b;
    }

    .dark .bg-slate-50 {
      background-color: #1e293b;
    }

    .dark .bg-slate-100 {
      background-color: #334155;
    }

    .dark .bg-slate-200 {
      background-color: #475569;
    }

    .dark .bg-slate-900 {
      background-color: #f8fafc;
      color: #0f172a;
    }

    .dark .text-slate-900 {
      color: #f1f5f9;
    }

    .dark .text-slate-800 {
      color: #e2e8f0;
    }

    .dark .text-slate-700 {
      color: #cbd5e1;
    }

    .dark .text-slate-600 {
      color: #cbd5e1;
    }

    .dark .text-slate-500 {
      color: #94a3b8;
    }

    .dark .text-slate-400 {
      color: #64748b;
    }

    .dark .text-slate-300 {
      color: #475569;
    }

    .dark .border-slate-100 {
      border-color: #334155;
    }

    .dark .border-slate-200 {
      border-color: #475569;
    }

    .dark .border-slate-300 {
      border-color: #64748b;
    }

    .dark .shadow-sm,
    .dark .shadow-card,
    .dark .shadow-soft {
      box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.15), 0 1px 2px -1px rgba(0, 0, 0, 0.15);
    }

    .dark .shadow-lg {
      box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.2), 0 4px 6px -4px rgba(0, 0, 0, 0.2);
    }

    .dark .shadow-xl {
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.2);
    }

    .dark .shadow-2xl {
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.35);
    }

    .dark .shadow-slate-900\\/10 {
      --tw-shadow-color: rgba(255, 255, 255, 0.05);
    }

    .dark .shadow-slate-900\\/20 {
      --tw-shadow-color: rgba(255, 255, 255, 0.1);
    }

    /* Hover states */
    .dark .hover\\:bg-slate-50:hover {
      background-color: #334155;
    }

    .dark .hover\\:bg-slate-100:hover {
      background-color: #475569;
    }

    .dark .hover\\:bg-slate-200:hover {
      background-color: #64748b;
    }

    .dark .hover\\:text-slate-600:hover {
      color: #cbd5e1;
    }

    .dark .hover\\:border-slate-300:hover {
      border-color: #64748b;
    }

    /* Indigo colors remain vibrant in dark mode */
    .dark .bg-indigo-50 {
      background-color: #312e81;
    }

    .dark .bg-indigo-600 {
      background-color: #818cf8;
    }

    .dark .hover\\:bg-indigo-700:hover {
      background-color: #6366f1;
    }

    .dark .text-indigo-600 {
      color: #a5b4fc;
    }

    .dark .hover\\:text-indigo-600:hover {
      color: #a5b4fc;
    }

    .dark .hover\\:text-indigo-700:hover {
      color: #818cf8;
    }

    .dark .border-indigo-200 {
      border-color: #4f46e5;
    }

    .dark .hover\\:border-indigo-200:hover {
      border-color: #6366f1;
    }

    .dark .hover\\:border-indigo-300:hover {
      border-color: #818cf8;
    }

    .dark .focus\\:border-indigo-500:focus {
      border-color: #818cf8;
    }

    .dark .ring-indigo-100 {
      --tw-ring-color: rgba(129, 140, 248, 0.2);
    }

    .dark .focus\\:ring-indigo-100:focus {
      --tw-ring-color: rgba(129, 140, 248, 0.2);
    }

    /* Red colors for delete/danger */
    .dark .hover\\:text-red-500:hover {
      color: #f87171;
    }

    /* Form elements */
    .dark input,
    .dark select,
    .dark textarea {
      background-color: #1e293b;
      border-color: #475569;
      color: #f1f5f9;
    }

    .dark input::placeholder,
    .dark select::placeholder,
    .dark textarea::placeholder {
      color: #64748b;
    }

    .dark input:focus,
    .dark select:focus,
    .dark textarea:focus {
      background-color: #334155;
      border-color: #818cf8;
    }

    /* Modal backdrop */
    .dark .bg-slate-900\\/30 {
      background-color: rgba(0, 0, 0, 0.6);
    }

    /* Modal header dark mode */
    .dark .bg-slate-50\\/80 {
      background-color: rgba(30, 41, 59, 0.9);
    }

    .dark .border-slate-100 {
      border-color: #334155;
    }

    /* Modal close button */
    .dark .bg-slate-100 {
      background-color: #334155;
    }

    .dark .bg-slate-100:hover {
      background-color: #475569;
    }

    /* Gradient overlays */
    .dark .from-\\[\\#F8F9FB\\] {
      --tw-gradient-from: #0f172a;
    }

    .dark .via-\\[\\#F8F9FB\\] {
      --tw-gradient-to: #0f172a;
    }

    /* Treemap cells - preserve their gradient backgrounds but adjust borders */
    .dark .treemap-cell {
      border-color: #0f172a;
    }

    /* Bank import specific */
    .dark .bg-indigo-50 {
      background-color: rgba(99, 102, 241, 0.1);
    }

    .dark .hover\\:bg-indigo-50:hover {
      background-color: rgba(99, 102, 241, 0.15);
    }

    /* Color picker */
    .dark .ring-indigo-500 {
      --tw-ring-color: #818cf8;
    }

    /* Selection */
    .dark .selection\\:bg-indigo-100::selection {
      background-color: rgba(129, 140, 248, 0.3);
    }

    .dark .selection\\:text-indigo-900::selection {
      color: #e0e7ff;
    }

    /* Scrollbar (webkit browsers) */
    .dark ::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }

    .dark ::-webkit-scrollbar-track {
      background: #1e293b;
    }

    .dark ::-webkit-scrollbar-thumb {
      background: #475569;
      border-radius: 4px;
    }

    .dark ::-webkit-scrollbar-thumb:hover {
      background: #64748b;
    }

    /* Table view dark mode */
    .dark .data-table th {
      color: #94a3b8;
      border-bottom-color: #334155;
    }

    .dark .data-table th:hover {
      color: #cbd5e1;
    }

    .dark .data-table th.sorted {
      color: #a5b4fc;
    }

    .dark .data-table td {
      border-bottom-color: #334155;
    }

    .dark .data-table tr:hover td {
      background-color: #1e293b;
    }

    .dark .data-table tfoot tr {
      border-top-color: #475569;
    }

    /* Table cell text colors */
    .dark .data-table td .text-slate-900 {
      color: #f1f5f9;
    }

    .dark .data-table td .text-slate-600 {
      color: #94a3b8;
    }

    .dark .data-table td .text-slate-500 {
      color: #64748b;
    }

    .dark .data-table td .font-semibold.text-slate-900,
    .dark .data-table tfoot td.font-bold.text-slate-900 {
      color: #f1f5f9;
    }

    .dark .data-table td .bg-slate-100 {
      background-color: #334155;
    }

    /* Calendar dark mode */
    .dark .calendar-day {
      background-color: #1e293b;
    }

    .dark .calendar-day.today {
      background-color: #312e81;
    }

    .dark .calendar-day.has-payment {
      background-color: #422006;
    }

    .dark .calendar-day span.text-slate-700,
    .dark .calendar-day .font-semibold:not(.text-indigo-600) {
      color: #cbd5e1;
    }

    .dark .calendar-day.today .font-semibold {
      color: #a5b4fc;
    }

    .dark .calendar-grid > .text-slate-400 {
      color: #64748b;
    }

    /* Calendar upcoming payments list */
    .dark #calendar-container .border-t {
      border-color: #334155;
    }

    .dark #calendar-container .text-slate-700 {
      color: #cbd5e1;
    }

    .dark #calendar-container .text-slate-500 {
      color: #94a3b8;
    }

    .dark #calendar-container .text-slate-400 {
      color: #64748b;
    }

    .dark #calendar-container h3 {
      color: #f1f5f9;
    }

    .dark .calendar-day.bg-slate-50\\/50 {
      background-color: #0f172a;
    }

    /* Treemap cells - light text on dark gradient backgrounds */
    .dark .treemap-cell-inner {
      color: #f1f5f9;
    }

    .dark .treemap-cell .text-slate-900,
    .dark .treemap-cell .text-slate-800,
    .dark .treemap-cell .text-slate-700,
    .dark .treemap-cell .text-slate-600 {
      color: #f1f5f9;
    }

    .dark .treemap-cell .text-slate-500 {
      color: rgba(241, 245, 249, 0.65);
    }

    .dark .treemap-cell-inner .text-slate-400 {
      color: rgba(241, 245, 249, 0.5);
    }

    /* Form submit button - use indigo instead of inverted slate-900 */
    .dark #sub-form-submit {
      background: linear-gradient(135deg, #4f46e5 0%, #3730a3 100%) !important;
      color: #ffffff !important;
      border: none !important;
      box-shadow: 0 4px 14px rgba(79, 70, 229, 0.4) !important;
    }

    .dark #sub-form-submit:hover {
      background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%) !important;
    }

    /* Select/dropdown dark mode */
    .dark select option {
      background-color: #1e293b;
      color: #f1f5f9;
    }

    .dark select option:hover,
    .dark select option:focus {
      background-color: #334155;
    }

    .dark .select-wrapper .select-icon {
      color: #64748b;
    }

    .dark .select-wrapper select:focus + .select-icon {
      color: #818cf8;
    }

    /* Custom dropdown dark mode */
    .dark .custom-dropdown-trigger {
      background: linear-gradient(to bottom, #1e293b, #0f172a);
      border-color: #334155;
      color: #f1f5f9;
    }

    .dark .custom-dropdown-trigger:hover {
      background: linear-gradient(to bottom, #334155, #1e293b);
      border-color: #475569;
    }

    .dark .custom-dropdown-trigger:focus,
    .dark .custom-dropdown-trigger.open {
      border-color: #818cf8;
      box-shadow: 0 0 0 3px rgba(129, 140, 248, 0.2);
    }

    .dark .custom-dropdown-icon {
      color: #64748b;
    }

    .dark .custom-dropdown-menu {
      background: #1e293b;
      border-color: #334155;
      box-shadow: 0 10px 40px -5px rgba(0, 0, 0, 0.4), 0 4px 12px -2px rgba(0, 0, 0, 0.3);
    }

    .dark .custom-dropdown-item {
      color: #cbd5e1;
    }

    .dark .custom-dropdown-item:hover {
      background: #334155;
      color: #f1f5f9;
    }

    .dark .custom-dropdown-item.selected {
      background: #312e81;
      color: #a5b4fc;
    }

    .dark .custom-dropdown-item.selected:hover {
      background: #3730a3;
    }

    .dark .custom-dropdown-menu::-webkit-scrollbar-thumb {
      background: #475569;
    }

    .dark .custom-dropdown-menu::-webkit-scrollbar-thumb:hover {
      background: #64748b;
    }

    /* Soft UI dark mode */
    .dark .soft-card {
      background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
      border-color: #334155;
    }

    .dark .soft-input {
      background: linear-gradient(to bottom, #1e293b, #0f172a);
      border-color: #334155;
    }

    .dark .soft-input:hover {
      border-color: #475569;
    }

    .dark .soft-input:focus {
      background: #1e293b;
      border-color: #818cf8;
      box-shadow: 0 0 0 3px rgba(129, 140, 248, 0.2);
    }

    .dark .soft-button {
      background: linear-gradient(to bottom, #1e293b, #0f172a);
      border-color: #334155;
    }

    .dark .soft-button:hover {
      background: linear-gradient(to bottom, #334155, #1e293b);
      border-color: #475569;
    }

    /* Global soft UI dark mode for form inputs */
    .dark input[type="text"],
    .dark input[type="number"],
    .dark input[type="email"],
    .dark input[type="url"],
    .dark textarea {
      background: linear-gradient(to bottom, #1e293b, #0f172a) !important;
      border-color: #334155 !important;
      color: #f1f5f9 !important;
    }

    .dark input[type="text"]:hover,
    .dark input[type="number"]:hover,
    .dark input[type="email"]:hover,
    .dark input[type="url"]:hover,
    .dark textarea:hover {
      border-color: #475569 !important;
    }

    .dark input[type="text"]:focus,
    .dark input[type="number"]:focus,
    .dark input[type="email"]:focus,
    .dark input[type="url"]:focus,
    .dark textarea:focus {
      background: #1e293b !important;
      border-color: #818cf8 !important;
      box-shadow: 0 0 0 3px rgba(129, 140, 248, 0.2) !important;
    }

    .dark input::placeholder {
      color: #64748b !important;
    }

    /* Dark mode for subscription list items */
    .dark #list-container > button {
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2), 0 1px 3px rgba(0, 0, 0, 0.1);
    }

    .dark #list-container > button:hover {
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3), 0 2px 6px rgba(0, 0, 0, 0.15);
    }

    /* Dark mode for presets */
    .dark #presets-grid button {
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
    }

    .dark #presets-grid button:hover {
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
    }

    /* Undo toast ring track - darker in dark mode */
    .dark .undo-ring-track {
      stroke: #334155;
    }
  `;

  const styleEl = document.createElement("style");
  styleEl.id = styleId;
  styleEl.textContent = darkStyles;
  document.head.appendChild(styleEl);
}

// Initialize dark theme on page load
document.addEventListener("DOMContentLoaded", function() {
  injectDarkThemeStyles();

  const savedTheme = loadTheme();
  applyTheme(savedTheme);
});
