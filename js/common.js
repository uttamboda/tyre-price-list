/* Shared helpers used by both the public page and the admin page. */
const TyreCommon = (() => {
  function normalizeData(raw) {
    const data = raw && typeof raw === 'object' ? raw : {};
    const settings = Object.assign({ currency: '', logo: '' }, data.settings || {});
    const tyres = Array.isArray(data.tyres) ? data.tyres : [];
    return {
      settings,
      updated: data.updated || null,
      tyres: tyres
        .filter(t => t && t.brand && t.size)
        .map(t => {
          const tyre = {
            id: String(t.id || makeId()),
            brand: String(t.brand).trim(),
            category: cleanText(t.category) || DEFAULT_CATEGORY,
            size: String(t.size).trim(),
            // A tyre with no price yet keeps price: null and shows "Ask for price".
            price: (t.price === null || t.price === undefined || t.price === '') ? null : (Number(t.price) || 0)
          };
          // Extra prices for the same size, e.g. "11500 / 10800" or "3400 / 3600 TT".
          const more = (Array.isArray(t.more) ? t.more : [])
            .map(m => ({ amount: Number(m && m.amount), label: cleanText(m && m.label) }))
            .filter(m => Number.isFinite(m.amount) && m.amount >= 0);
          if (more.length) tyre.more = more;
          // Text written with the first price, e.g. "TT" in "3400 TT".
          const priceLabel = cleanText(t.priceLabel);
          if (priceLabel && tyre.price !== null) tyre.priceLabel = priceLabel;
          return tyre;
        })
    };
  }

  // Tyres saved before categories existed are shown as Car Tyres.
  const DEFAULT_CATEGORY = 'Car Tyres';
  const CATEGORY_ORDER = ['Car Tyres', 'LT Tyres', 'Tractor Tyres', 'Scooty Tyres'];

  function categoryRank(c) {
    const i = CATEGORY_ORDER.indexOf(c);
    return i === -1 ? CATEGORY_ORDER.length : i;
  }

  function uniqueCategories(list) {
    const found = [...new Set(list.map(t => t.category))];
    return found.sort((a, b) => categoryRank(a) - categoryRank(b) || collator.compare(a, b));
  }

  // All prices of a tyre as [{amount, label}], main price first.
  function allPrices(t) {
    return [{ amount: t.price, label: t.priceLabel || '' }, ...(t.more || [])];
  }

  const NO_PRICE_TEXT = 'Ask for price';
  const hasPrice = t => t.price !== null && t.price !== undefined;

  // "₹11,500 / ₹10,800" or "3,400 / 3,600 TT"
  function formatPrices(t, currency) {
    if (!hasPrice(t)) return NO_PRICE_TEXT;
    return allPrices(t).map(p => formatPrice(p.amount, currency) + (p.label ? ' ' + p.label : '')).join(' / ');
  }

  function makeId() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function cleanText(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  // Rim size (inches) = the last number of the size: "235/65 R17" → 17, "90/100-10" → 10.
  function sizeNumbers(size) {
    return (String(size).replace(/\(.*?\)/g, '').match(/\d+(?:\.\d+)?/g) || []).map(Number); // ignore notes like "(to confirm 1)"
  }
  function rimOf(size) {
    const n = sizeNumbers(size);
    return n.length ? n[n.length - 1] : null;
  }
  const variantRank = size => / R$/.test(size) ? 1 : / F$/.test(size) ? 2 : /\(confirm/i.test(size) ? 3 : 0; // scooty: R = rear, F = front

  // Smallest rim first, then width and profile; "Rear" before "Front".
  function compareSizes(a, b) {
    const na = sizeNumbers(a), nb = sizeNumbers(b);
    if (na.length && nb.length) {
      const ra = na[na.length - 1], rb = nb[nb.length - 1];
      if (ra !== rb) return ra - rb;
      for (let i = 0; i < Math.min(na.length, nb.length) - 1; i++) {
        if (na[i] !== nb[i]) return na[i] - nb[i];
      }
    }
    return variantRank(a) - variantRank(b) || collator.compare(a, b);
  }

  function sortTyres(list) {
    return [...list].sort((a, b) =>
      collator.compare(a.brand, b.brand) ||
      categoryRank(a.category) - categoryRank(b.category) ||
      collator.compare(a.category || '', b.category || '') ||
      compareSizes(a.size, b.size));
  }

  // Car tyres are shown under "12 inch", "13 inch"… like the price list. Other categories have no rim headings.
  function groupByRim(category, list) {
    if (category !== 'Car Tyres') return [{ rim: null, tyres: list }];
    const groups = [];
    for (const t of list) {
      const rim = rimOf(t.size);
      let g = groups[groups.length - 1];
      if (!g || g.rim !== rim) { g = { rim, tyres: [] }; groups.push(g); }
      g.tyres.push(t);
    }
    return groups;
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

  // Splits one brand's tyres into [{category, tyres}] in display order.
  function groupByCategory(list) {
    const groups = [];
    for (const t of sortTyres(list)) {
      let g = groups[groups.length - 1];
      if (!g || g.category !== t.category) { g = { category: t.category, tyres: [] }; groups.push(g); }
      g.tyres.push(t);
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
    compareSizes, NO_PRICE_TEXT, hasPrice, groupByRim, DEFAULT_CATEGORY, CATEGORY_ORDER, uniqueCategories, groupByCategory, allPrices, formatPrices,
    uniqueBrands, uniqueSizes, formatNumber, formatPrice, formatDate,
    formatDateTime, escapeHtml, collator
  };
})();
