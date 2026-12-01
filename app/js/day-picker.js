// Day / Range Picker — custom numeric selector
// Modes:
//   - Day-of-month (min=1, max=31): shows "15th of month"
//   - Range (data-picker-suffix="days"): shows "3 days" / "Disable" for 0

class DayPicker {
  constructor(inputEl) {
    this.input = inputEl;
    this.min = parseInt(inputEl.min, 10);
    this.max = parseInt(inputEl.max, 10);
    if (isNaN(this.min)) this.min = 1;
    if (isNaN(this.max)) this.max = 31;
    this.suffix = inputEl.dataset.pickerSuffix || null;
    this.value = inputEl.value !== '' ? parseInt(inputEl.value, 10) : null;
    this.isOpen = false;
    this._positionFn = () => { if (this.isOpen) this.position(); };
    this.init();
  }

  get isRangeMode() { return !!this.suffix; }

  ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return s[(v - 20) % 10] || s[v] || s[0];
  }

  init() {
    this.trigger = document.createElement('button');
    this.trigger.type = 'button';
    this.trigger.className = 'custom-dropdown-trigger day-picker-trigger';
    this.renderTrigger();

    this.popover = document.createElement('div');
    this.popover.className = 'day-picker-popover';
    this.renderPopover();
    document.body.appendChild(this.popover);

    this.input.parentNode.insertBefore(this.trigger, this.input.nextSibling);
    this.input.style.display = 'none';

    this.trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggle();
    });

    // Use capture=true to fire before stopPropagation() in modal inner handlers
    document.addEventListener('click', (e) => {
      if (this.isOpen && !this.trigger.contains(e.target) && !this.popover.contains(e.target)) {
        this.close();
      }
    }, true);

    document.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') { this.close(); return; }
      // Enter closes if not inside typein (typein handles its own Enter)
      if (e.key === 'Enter' && e.target !== this.popover.querySelector('.day-picker-typein')) {
        this.close();
      }
    }, true);

    window.addEventListener('scroll', this._positionFn, true);
    window.addEventListener('resize', this._positionFn);
  }

  renderTrigger() {
    const tFn = window.t || ((k) => k);
    const icon = '<span class="custom-dropdown-icon day-picker-cal-icon"><span class="iconify h-4 w-4" data-icon="ph:calendar-blank-bold"></span></span>';
    const hasValue = this.value !== null && this.value !== undefined;

    if (hasValue) {
      let label;
      if (this.isRangeMode) {
        if (this.value === 0) {
          label = '<span class="day-picker-label-suffix day-picker-disable">' + tFn('pickerDisable') + '</span>';
        } else {
          label = this.value + '<span class="day-picker-label-suffix"> ' + tFn('pickerSuffixDays') + '</span>';
        }
      } else {
        label = this.value +
          '<span class="day-picker-ordinal">' + this.ordinal(this.value) + '</span>' +
          '<span class="day-picker-label-suffix"> ' + tFn('pickerOfMonth') + '</span>';
      }
      this.trigger.innerHTML =
        '<span class="custom-dropdown-text day-picker-value">' + label + '</span>' + icon;
    } else {
      const ph = this.isRangeMode
        ? (this.min + '–' + this.max + ' ' + tFn('pickerSuffixDays'))
        : tFn('paymentDateHint');
      this.trigger.innerHTML =
        '<span class="custom-dropdown-text day-picker-placeholder">' + ph + '</span>' + icon;
    }
  }

  renderPopover() {
    const tFn = window.t || ((k) => k);
    const title = this.isRangeMode ? tFn('reminderSettings') : tFn('paymentDate');
    const count = this.max - this.min + 1;
    const remainder = count % 7;
    const emptyCount = remainder === 0 ? 0 : 7 - remainder;

    let html =
      '<div class="day-picker-header">' +
        '<span class="day-picker-title">' + title + '</span>' +
        '<button type="button" class="day-picker-clear-btn" data-action="clear">—</button>' +
      '</div>' +
      '<div class="day-picker-typein-wrap">' +
        '<input type="number" class="day-picker-typein" min="' + this.min + '" max="' + this.max + '" ' +
          'placeholder="' + this.min + '–' + this.max + '" autocomplete="off">' +
      '</div>' +
      '<div class="day-picker-grid">';

    for (let d = this.min; d <= this.max; d++) {
      const sel = d === this.value ? ' selected' : '';
      const late = (!this.isRangeMode && d >= 29) ? ' late' : '';
      const title = (!this.isRangeMode && d >= 29) ? ' title="May not exist in all months"' : '';
      html += '<button type="button" class="day-picker-day' + sel + late + '"' + title + ' data-day="' + d + '">' + d + '</button>';
    }
    for (let i = 0; i < emptyCount; i++) {
      html += '<div class="day-picker-day-empty"></div>';
    }
    html += '</div>';

    this.popover.innerHTML = html;

    // Clear button
    this.popover.querySelector('[data-action="clear"]').addEventListener('click', (e) => {
      e.stopPropagation();
      this.commit(null);
    });

    // Day buttons — commit and close
    this.popover.querySelectorAll('.day-picker-day').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.commit(parseInt(btn.dataset.day, 10));
      });
    });

    // Type-in: auto-commit without closing so user sees the selection
    const typeIn = this.popover.querySelector('.day-picker-typein');
    typeIn.addEventListener('input', () => {
      const n = parseInt(typeIn.value, 10);
      if (!isNaN(n) && n >= this.min && n <= this.max) {
        this.commit(n, true); // commit but keep open
      }
    });
    typeIn.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const n = parseInt(typeIn.value, 10);
        if (!isNaN(n) && n >= this.min && n <= this.max) {
          this.commit(n); // commit and close
        }
      }
      if (e.key === 'Escape') this.close();
    });
    typeIn.addEventListener('click', (e) => e.stopPropagation());
  }

  // commit: set value, update UI. keepOpen=true to not close the popover.
  commit(day, keepOpen = false) {
    this.value = (day !== null && day !== undefined) ? day : null;
    this.input.value = this.value !== null ? this.value : '';
    this.input.dispatchEvent(new Event('change', { bubbles: true }));
    this.renderTrigger();

    // Update selected state in grid without full re-render
    this.popover.querySelectorAll('.day-picker-day').forEach(btn => {
      btn.classList.toggle('selected', parseInt(btn.dataset.day, 10) === this.value);
    });

    if (!keepOpen) {
      this.renderPopover(); // full re-render only when closing (resets typein)
      this.close();
    }
  }

  setValue(day) {
    this.value = (day !== null && day !== undefined && day !== '') ? parseInt(day, 10) : null;
    this.input.value = this.value !== null ? this.value : '';
    this.renderTrigger();
    this.renderPopover();
  }

  refresh() {
    this.renderTrigger();
    this.renderPopover();
  }

  position() {
    const rect = this.trigger.getBoundingClientRect();
    const popoverH = 300;
    const spaceBelow = window.innerHeight - rect.bottom;
    const margin = 8;

    // On narrow screens cap width so it fits with margin on both sides
    const maxW = window.innerWidth - margin * 2;
    const minWidth = 220;
    const popW = Math.min(Math.max(rect.width, minWidth), maxW);
    this.popover.style.width = popW + 'px';

    // Align to trigger's left edge, then clamp so it never leaves the viewport
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - popW - margin));
    this.popover.style.left = left + 'px';

    if (spaceBelow < popoverH && rect.top > spaceBelow) {
      this.popover.classList.add('above');
      this.popover.style.top = '';
      this.popover.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
    } else {
      this.popover.classList.remove('above');
      this.popover.style.bottom = '';
      this.popover.style.top = (rect.bottom + 4) + 'px';
    }
  }

  toggle() { this.isOpen ? this.close() : this.open(); }

  open() {
    if (typeof closeAllDropdowns === 'function') closeAllDropdowns();
    document.querySelectorAll('.day-picker-popover.open').forEach(p => {
      if (p !== this.popover) p.classList.remove('open');
    });
    document.querySelectorAll('.day-picker-trigger.open').forEach(t => {
      if (t !== this.trigger) t.classList.remove('open');
    });

    this.isOpen = true;
    this.trigger.classList.add('open');
    this.position();
    this.popover.classList.add('open');

    setTimeout(() => {
      const typeIn = this.popover.querySelector('.day-picker-typein');
      if (typeIn) { typeIn.value = ''; typeIn.focus(); }
    }, 120);
  }

  close() {
    this.isOpen = false;
    this.trigger.classList.remove('open');
    this.popover.classList.remove('open');
  }
}

function initDayPickers() {
  document.querySelectorAll('input[data-day-picker]').forEach(input => {
    if (!input._dayPicker) {
      input._dayPicker = new DayPicker(input);
    }
  });
}

function refreshDayPickers() {
  document.querySelectorAll('input[data-day-picker]').forEach(input => {
    if (input._dayPicker) input._dayPicker.refresh();
  });
}

window.DayPicker = DayPicker;
window.initDayPickers = initDayPickers;
window.refreshDayPickers = refreshDayPickers;
