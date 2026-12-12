/* Shared helpers used by both the public page and the admin page. */
const TyreCommon = (() => {
  function normalizeData(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const settings = Object.assign({ currency: '' }, data.settings || {});
    const tyres = Array.isArray(data.tyres) ? data.tyres : [];
    return {
      settings,
      updated: data.updated || null,
      tyres: tyres
        .filter(t => t && t.brand && t.size)
        .map(t => ({
          id: String(t.id || makeId()),
          brand: String(t.brand).trim(),
          size: String(t.size).trim(),
          price: Number(t.price) || 0
        }))
    };
  }

  function makeId() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function cleanText(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  function sortTyres(list) {
    return [...list].sort((a, b) =>
      collator.compare(a.brand, b.brand) || collator.compare(a.size, b.size));
  }

  function groupByBrand(list) {
    const groups = [];
    const byKey = new Map();
    for (const t of sortTyres(list)) {
      const key = t.brand.toLowerCase();
      if (!byKey.has(key)) {
        const g = { brand: t.brand, tyres: [] };
        byKey.set(key, g);
        groups.push(g);
      }
      byKey.get(key).tyres.push(t);
    }
    return groups;
  }

  function uniqueBrands(list) {
    return groupByBrand(list).map(g => g.brand);
  }

  function uniqueSizes(list) {
    const seen = new Map();
    for (const t of list) {
      const k = t.size.toUpperCase();
      if (!seen.has(k)) seen.set(k, t.size);
    }
    return [...seen.values()].sort(collator.compare);
  }

  function formatNumber(value) {
    const n = Number(value) || 0;
    const hasDecimals = Math.round(n * 100) % 100 !== 0;
    return n.toLocaleString('en-US', {
      minimumFractionDigits: hasDecimals ? 2 : 0,
      maximumFractionDigits: 2
    });
  }

  function formatPrice(value, currency) {
    const cur = cleanText(currency);
    const num = formatNumber(value);
    if (!cur) return num;
    return cur.length > 1 ? `${cur} ${num}` : `${cur}${num}`;
  }

  function formatDate(d) {
    return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function formatDateTime(d) {
    return new Date(d).toLocaleString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }


  return {
    normalizeData, makeId, cleanText, sortTyres, groupByBrand,
    uniqueBrands, uniqueSizes, formatNumber, formatPrice, formatDate,
    formatDateTime, escapeHtml, collator
  };
})();
