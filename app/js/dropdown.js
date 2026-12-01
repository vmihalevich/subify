// Custom Dropdown Component
// Replaces native select elements with styled dropdowns

const dropdownInstances = new Map();

class CustomDropdown {
  constructor(selectElement) {
    this.select = selectElement;
    this.isOpen = false;
    this.selectedIndex = selectElement.selectedIndex;
    this.options = Array.from(selectElement.options);

    this.init();
    dropdownInstances.set(selectElement.id, this);
    selectElement._customDropdown = this;
  }

  init() {
    // Create wrapper
    this.wrapper = document.createElement('div');
    this.wrapper.className = 'custom-dropdown';

    // Create trigger button
    this.trigger = document.createElement('button');
    this.trigger.type = 'button';
    this.trigger.className = 'custom-dropdown-trigger';
    this.updateTriggerText();

    // Create dropdown icon
    this.icon = document.createElement('span');
    this.icon.className = 'custom-dropdown-icon';
    this.icon.innerHTML = '<span class="iconify h-4 w-4" data-icon="ph:caret-down-bold"></span>';
    this.trigger.appendChild(this.icon);

    // Create dropdown menu — appended to body to avoid overflow:hidden clipping from modals
    this.menu = document.createElement('div');
    this.menu.className = 'custom-dropdown-menu';

    // Add search input if there are many options (>5)
    if (this.options.length > 5) {
      this.searchBox = document.createElement('div');
      this.searchBox.className = 'custom-dropdown-search';

      const searchIcon = document.createElement('span');
      searchIcon.className = 'custom-dropdown-search-icon';
      searchIcon.innerHTML = '<span class="iconify" data-icon="ph:magnifying-glass-bold"></span>';

      this.searchInput = document.createElement('input');
      this.searchInput.type = 'text';
      this.searchInput.placeholder = 'Search...';
      this.searchInput.className = 'custom-dropdown-search-input';

      this.searchInput.addEventListener('input', (e) => {
        this.filterOptions(e.target.value);
      });

      this.searchInput.addEventListener('click', (e) => {
        e.stopPropagation();
      });

      this.searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') this.close();
      });

      this.searchBox.appendChild(searchIcon);
      this.searchBox.appendChild(this.searchInput);
      this.menu.appendChild(this.searchBox);
    }

    // Create options container
    this.optionsContainer = document.createElement('div');
    this.optionsContainer.className = 'custom-dropdown-options';
    this.menu.appendChild(this.optionsContainer);

    this.renderOptions();

    // Assemble trigger into wrapper
    this.wrapper.appendChild(this.trigger);

    // Append menu to body so it's never clipped by modal overflow:hidden
    document.body.appendChild(this.menu);

    // Insert wrapper after select and hide select
    this.select.parentNode.insertBefore(this.wrapper, this.select.nextSibling);
    this.select.style.display = 'none';

    // Remove old caret icon if exists (sibling of select in same parent div)
    const oldCaret = this.select.parentNode.querySelector('.iconify[data-icon="ph:caret-down-bold"]');
    if (oldCaret) {
      oldCaret.style.display = 'none';
    }

    // Event listeners
    this.trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggle();
    });

    // Close on outside click — capture phase to bypass modal stopPropagation
    document.addEventListener('click', (e) => {
      if (this.isOpen && !this.wrapper.contains(e.target) && !this.menu.contains(e.target)) {
        this.close();
      }
    }, true);

    // Close on escape
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });

    // Reposition on scroll or resize
    window.addEventListener('scroll', () => { if (this.isOpen) this.positionMenu(); }, true);
    window.addEventListener('resize', () => { if (this.isOpen) this.positionMenu(); });
  }

  positionMenu() {
    const rect = this.wrapper.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const menuMaxH = 260;

    this.menu.style.width = rect.width + 'px';
    this.menu.style.left = rect.left + 'px';

    if (spaceBelow < menuMaxH && spaceAbove > spaceBelow) {
      // Open above trigger
      this.menu.classList.add('above');
      this.menu.style.top = '';
      this.menu.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
    } else {
      this.menu.classList.remove('above');
      this.menu.style.bottom = '';
      this.menu.style.top = (rect.bottom + 4) + 'px';
    }
  }

  renderOptions(filteredOptions = null) {
    const optionsToRender = filteredOptions || this.options;
    this.optionsContainer.innerHTML = '';

    if (optionsToRender.length === 0) {
      const emptyMsg = document.createElement('div');
      emptyMsg.className = 'custom-dropdown-empty';
      emptyMsg.textContent = 'No results found';
      this.optionsContainer.appendChild(emptyMsg);
      return;
    }

    optionsToRender.forEach((option) => {
      const originalIndex = this.options.indexOf(option);
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'custom-dropdown-item';
      if (originalIndex === this.selectedIndex) {
        item.classList.add('selected');
      }

      const flagCode = option.dataset.flag;
      const symbol = option.dataset.symbol;
      const code = option.dataset.code;

      if (flagCode) {
        // Language item with flag
        const flag = document.createElement('span');
        flag.className = 'lang-item-flag fi fi-' + flagCode;

        const name = document.createElement('span');
        name.className = 'lang-item-name';
        name.textContent = option.textContent;

        item.appendChild(flag);
        item.appendChild(name);
      } else if (symbol !== undefined && code !== undefined) {
        // Currency item: symbol | CODE badge | name
        const symEl = document.createElement('span');
        symEl.className = 'currency-item-symbol';
        symEl.textContent = symbol;

        const codeEl = document.createElement('span');
        codeEl.className = 'currency-item-code';
        codeEl.textContent = code;

        const text = option.textContent;
        const parts = text.split(' - ');
        const nameEl = document.createElement('span');
        nameEl.className = 'currency-item-name';
        nameEl.textContent = parts.length > 1 ? parts.slice(1).join(' - ') : '';

        item.appendChild(symEl);
        item.appendChild(codeEl);
        item.appendChild(nameEl);
      } else {
        // Fallback: plain text or "main - secondary" split
        const text = option.textContent;
        const parts = text.split(' - ');
        if (parts.length > 1) {
          const mainText = document.createElement('span');
          mainText.className = 'custom-dropdown-item-main';
          mainText.textContent = parts[0];

          const secondaryText = document.createElement('span');
          secondaryText.className = 'custom-dropdown-item-secondary';
          secondaryText.textContent = parts.slice(1).join(' - ');

          item.appendChild(mainText);
          item.appendChild(secondaryText);
        } else {
          item.textContent = text;
        }
      }

      item.dataset.value = option.value;

      item.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.selectOption(originalIndex);
      });

      this.optionsContainer.appendChild(item);
    });
  }

  filterOptions(query) {
    const q = query.toLowerCase().trim();
    if (q === '') {
      this.renderOptions();
    } else {
      const filtered = this.options.filter(option =>
        option.textContent.toLowerCase().includes(q)
      );
      this.renderOptions(filtered);
    }
  }

  updateTriggerText() {
    const selectedOption = this.options[this.selectedIndex];
    let textSpan = this.trigger.querySelector('.custom-dropdown-text');
    if (!textSpan) {
      textSpan = document.createElement('span');
      textSpan.className = 'custom-dropdown-text';
      this.trigger.insertBefore(textSpan, this.trigger.firstChild);
    }

    if (!selectedOption) { textSpan.textContent = ''; return; }

    const flagCode = selectedOption.dataset.flag;
    const symbol = selectedOption.dataset.symbol;
    const code = selectedOption.dataset.code;

    if (flagCode) {
      textSpan.innerHTML =
        '<span class="lang-item-flag fi fi-' + flagCode + '"></span>' +
        '<span>' + selectedOption.textContent + '</span>';
    } else if (symbol !== undefined && code !== undefined) {
      textSpan.innerHTML =
        '<span class="currency-trigger-symbol">' + symbol + '</span>' +
        '<span class="currency-trigger-code">' + code + '</span>';
    } else {
      textSpan.textContent = selectedOption.textContent;
    }
  }

  selectOption(index) {
    this.selectedIndex = index;
    this.select.selectedIndex = index;

    this.renderOptions();
    this.updateTriggerText();
    this.close();

    // Trigger change event on original select
    const event = new Event('change', { bubbles: true });
    this.select.dispatchEvent(event);
  }

  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  open() {
    // Close all other open dropdowns
    dropdownInstances.forEach((dd) => {
      if (dd !== this && dd.isOpen) dd.close();
    });

    this.isOpen = true;
    this.wrapper.classList.add('open');
    this.trigger.classList.add('open');

    this.positionMenu();
    this.menu.classList.add('open');

    if (this.searchInput) {
      this.searchInput.value = '';
      this.renderOptions();
      setTimeout(() => { this.searchInput.focus(); }, 100);
    }

    // Scroll selected item into view
    setTimeout(() => {
      const selectedItem = this.optionsContainer.querySelector('.selected');
      if (selectedItem) selectedItem.scrollIntoView({ block: 'nearest' });
    }, 50);
  }

  close() {
    this.isOpen = false;
    this.wrapper.classList.remove('open');
    this.trigger.classList.remove('open');
    this.menu.classList.remove('open');
  }

  // Call this when the underlying <select> options change
  refresh() {
    this.options = Array.from(this.select.options);
    this.selectedIndex = this.select.selectedIndex;
    this.renderOptions();
    this.updateTriggerText();
  }
}

// Initialize custom dropdowns for known selects
function initCustomDropdowns() {
  const selectorsToConvert = [
    '#language-selector',
    '#currency-selector',
    '#sub-currency',
    '#cycle',
    '#sub-category-select'
  ];

  selectorsToConvert.forEach(selector => {
    const select = document.querySelector(selector);
    // Only convert if select exists, has options, and hasn't been converted yet
    if (select && select.options && select.options.length > 0 && !select.dataset.customDropdown) {
      select.dataset.customDropdown = 'true';
      try {
        new CustomDropdown(select);
      } catch (e) {
        console.warn('Failed to init dropdown for ' + selector, e);
      }
    }
  });
}

// Refresh a specific dropdown when its underlying select changes
function refreshDropdown(selectId) {
  const select = document.getElementById(selectId);
  if (select && select._customDropdown) {
    select._customDropdown.refresh();
  }
}

// Set a select value and sync the custom dropdown UI
function setDropdownValue(selectId, value) {
  const select = document.getElementById(selectId);
  if (!select) return;
  select.value = value;
  if (select._customDropdown) select._customDropdown.refresh();
}

window.setDropdownValue = setDropdownValue;

// Close all open dropdowns (call this when modals close)
function closeAllDropdowns() {
  dropdownInstances.forEach((dd) => dd.close());
}

window.initCustomDropdowns = initCustomDropdowns;
window.reinitDropdowns = initCustomDropdowns;
window.refreshDropdown = refreshDropdown;
window.closeAllDropdowns = closeAllDropdowns;
