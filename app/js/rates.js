// Exchange rate caching and API integration
const CACHE_KEY = "SUBIFY:exchangeRates";
const DATE_KEY = "SUBIFY:ratesLastUpdate";
// Configurable refresh interval (default 12h = 2x/day). Override via SUBIFY:ratesRefreshHours in localStorage
function _getRatesRefreshMs() {
  try {
    var h = parseInt(localStorage.getItem('SUBIFY:ratesRefreshHours') || '', 10);
    if (!isNaN(h) && h > 0) return h * 60 * 60 * 1000;
  } catch(e) {}
  return 12 * 60 * 60 * 1000; // default: 12 hours
}

// Configuration for API endpoint
const API_ENDPOINT = (function() {
  var h = window.location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return window.location.origin + '/api/rates';
  if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return window.location.origin + '/api/rates';
  return '/api/rates';
})();

function getCachedRates() {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    const lastUpdate = localStorage.getItem(DATE_KEY);
    if (!cached) return null;
    return { rates: JSON.parse(cached), lastUpdate: parseInt(lastUpdate) };
  } catch {
    return null;
  }
}

function saveRates(rates) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(rates));
    localStorage.setItem(DATE_KEY, Date.now());
  } catch (err) {
    console.warn('failed to cache exchange rates:', err);
  }
}

async function fetchRatesFromAPI() {
  try {
    const response = await fetch(`${API_ENDPOINT}?base=USD`);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();

    if (data.success && data.rates) {
      saveRates(data.rates);
      return data.rates;
    }

    // If response indicates fallback rates, still use them
    if (data.rates && data.provider === 'fallback') {
      console.warn('Using fallback exchange rates');
      saveRates(data.rates);
      return data.rates;
    }

    throw new Error("Invalid API response format");
  } catch (error) {
    console.warn("Exchange rates API unavailable, using fallback:", error.message);
    return null;
  }
}

async function loadRates() {
  const cachedRates = getCachedRates();

  if (cachedRates) {
    const timeElapsed = Date.now() - cachedRates.lastUpdate;

    // If cached rates are fresh enough, use them
    if (timeElapsed < _getRatesRefreshMs()) {
      return cachedRates.rates;
    } else {
      // Try to refresh, but fall back to cached if it fails
      const refreshedRates = await fetchRatesFromAPI();
      return refreshedRates || cachedRates.rates;
    }
  } else {
    // No cached rates, must fetch
    const refreshedRates = await fetchRatesFromAPI();
    if (!refreshedRates) {
      console.warn("Failed to fetch rates, using hardcoded fallback.");
      // Return null to trigger hardcoded fallback in app.js
      return null;
    }
    return refreshedRates;
  }
}

async function initRates() {
  const rates = await loadRates();
  if (rates && window.currencies) {
    Object.keys(window.currencies).forEach((currency) => {
      if (rates[currency]) {
        window.currencies[currency].rate = rates[currency];
      }
    });
  }
}

window.initRates = initRates;
