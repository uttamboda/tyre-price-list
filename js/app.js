/* Public, read-only tyre list. This page only reads from Firebase; it has no way to change data. */
import { loadCatalog, isConfigured, friendlyError } from './store.js';

const C = TyreCommon;
const $ = id => document.getElementById(id);

let data = { settings: { currency: '' }, tyres: [] };
let activeBrand = ''; // '' = all brands

function renderChips() {
  const brands = C.uniqueBrands(data.tyres);
  const chips = [{ label: 'All brands', value: '' }, ...brands.map(b => ({ label: b, value: b }))];
  $('brandChips').innerHTML = chips.map(c =>
    `<button type="button" class="chip" data-brand="${C.escapeHtml(c.value)}" aria-pressed="${c.value === activeBrand}">${C.escapeHtml(c.label)}</button>`
  ).join('');
}

function renderSizes() {
  const current = $('sizeFilter').value;
  const sizes = C.uniqueSizes(data.tyres);
  $('sizeFilter').innerHTML = '<option value="">All sizes</option>' +
    sizes.map(s => `<option value="${C.escapeHtml(s)}">${C.escapeHtml(s)}</option>`).join('');
  if (sizes.includes(current)) $('sizeFilter').value = current;
}

function renderCategories() {
  const current = $('categoryFilter').value;
  const cats = C.uniqueCategories(data.tyres);
  $('categoryFilter').innerHTML = '<option value="">All categories</option>' +
    cats.map(c => `<option value="${C.escapeHtml(c)}">${C.escapeHtml(c)}</option>`).join('');
  if (cats.includes(current)) $('categoryFilter').value = current;
}

function filtered() {
  const q = $('search').value.trim().toLowerCase();
  const size = $('sizeFilter').value.toUpperCase();
  const cat = $('categoryFilter').value;
  return data.tyres.filter(t =>
    (!cat || t.category === cat) &&
    (!activeBrand || t.brand.toLowerCase() === activeBrand.toLowerCase()) &&
    (!size || t.size.toUpperCase() === size) &&
    (!q || `${t.brand} ${t.category} ${t.size}`.toLowerCase().includes(q))
  );
}

function renderTable() {
  const list = filtered();
  const groups = C.groupByBrand(list);
  $('count').textContent = `${list.length} tyre${list.length === 1 ? '' : 's'} shown`;
  if (!list.length) {
    $('rows').innerHTML = `<tr><td colspan="2" class="empty">${data.tyres.length ? 'No tyres match your search.' : 'No tyres have been added yet.'}</td></tr>`;
    return;
  }
  const cur = data.settings.currency;
  $('rows').innerHTML = groups.map(g =>
    `<tr class="group"><td colspan="2">${C.escapeHtml(g.brand)}<span class="count">${g.tyres.length} size${g.tyres.length === 1 ? '' : 's'}</span></td></tr>` +
    C.groupByCategory(g.tyres).map(cg =>
      `<tr class="subgroup"><td colspan="2">${C.escapeHtml(cg.category)}</td></tr>` +
      C.groupByRim(cg.category, cg.tyres).map(rg =>
        (rg.rim !== null ? `<tr class="rimgroup"><td colspan="2">${C.escapeHtml(String(rg.rim))} inch</td></tr>` : '') +
        rg.tyres.map(t =>
          `<tr><td>${C.escapeHtml(t.size)}</td><td class="num price${C.hasPrice(t) ? '' : ' ask'}">${C.escapeHtml(C.formatPrices(t, cur))}</td></tr>`
        ).join('')
      ).join('')
    ).join('')
  ).join('');
}

function showError(message) {
  $('updated').textContent = '';
  $('rows').innerHTML = `<tr><td colspan="2" class="empty">${C.escapeHtml(message)}</td></tr>`;
}

$('brandChips').addEventListener('click', e => {
  const btn = e.target.closest('.chip');
  if (!btn) return;
  activeBrand = btn.dataset.brand;
  renderChips();
  renderTable();
});
$('search').addEventListener('input', renderTable);
$('sizeFilter').addEventListener('change', renderTable);
$('categoryFilter').addEventListener('change', renderTable);

if (!isConfigured) {
  showError('This website is not connected to its database yet.');
} else {
  loadCatalog()
    .then(raw => {
      data = C.normalizeData(raw);
      if (data.settings.logo) $('shopLogo').src = data.settings.logo;
      $('updated').textContent = data.updated ? `Last updated ${C.formatDate(data.updated)}` : '';
      renderChips();
      renderSizes();
      renderCategories();
      renderTable();
    })
    .catch(err => {
      console.error(err);
      showError(err.code === 'permission-denied'
        ? 'The price list could not be loaded (database rules not published yet).'
        : `The price list could not be loaded. ${friendlyError(err)}`);
    });
}
