/* Admin page: log in, edit tyres, change prices, save to Firebase, generate and share PDFs. */
import { isConfigured, signIn, logOut, onAdminChange, loadCatalog, saveCatalog, friendlyError } from './store.js';
import { usernameDomain } from './firebase-config.js';

(() => {
  const C = TyreCommon;
  const $ = id => document.getElementById(id);

  let saved = null;      // tyre list as it is in Firebase
  let work = null;       // tyre list being edited
  let editingId = null;
  let lastPdf = null;

  const pdfExcludedBrands = new Set(); // lower-case brand names left out of the PDF
  const pdfExcludedSizes = new Set();  // upper-case sizes left out of the PDF

  const clone = o => JSON.parse(JSON.stringify(o));
  const key = (brand, size, category) => `${C.cleanText(brand).toLowerCase()}|${C.cleanText(category || C.DEFAULT_CATEGORY).toLowerCase()}|${C.cleanText(size).toUpperCase()}`;
  const pricesSig = t => JSON.stringify([t.price, t.priceLabel || '', t.more || []]);

  /* ---------- Messages ---------- */
  function show(el, type, text) {
    el.className = `notice ${type}`;
    el.textContent = text;
  }
  function hide(el) { el.className = 'notice hidden'; }
  function flash(el, type, text, ms = 6000) {
    show(el, type, text);
    clearTimeout(el._t);
    el._t = setTimeout(() => hide(el), ms);
  }

  /* ---------- Screens ---------- */
  function showScreen(name) { // 'start' | 'login' | 'app'
    $('startCard').classList.toggle('hidden', name !== 'start');
    $('loginCard').classList.toggle('hidden', name !== 'login');
    $('connectedCard').classList.toggle('hidden', name !== 'app');
    $('app').classList.toggle('hidden', name !== 'app');
    if (name !== 'app') $('saveBar').classList.add('hidden');
  }

  function showStartMessage(html) {
    $('startText').innerHTML = html;
    showScreen('start');
  }

  /* ---------- Login ---------- */
  async function login(e) {
    e.preventDefault();
    const btn = $('loginBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> Logging in…';
    hide($('loginMsg'));
    try {
      await signIn($('username').value, $('password').value);
      $('password').value = '';
      // onAdminChange() takes it from here.
    } catch (err) {
      show($('loginMsg'), 'err', friendlyError(err));
    } finally {
      btn.disabled = false;
      btn.textContent = 'Log in';
    }
  }

  function displayName(user) {
    const email = user.email || '';
    const suffix = '@' + usernameDomain.toLowerCase();
    return email.toLowerCase().endsWith(suffix) ? email.slice(0, -suffix.length) : email;
  }

  async function enterApp(user) {
    showStartMessage('<span class="spin"></span> Loading tyre list…');
    try {
      await loadData();
      const name = displayName(user);
      $('connectedTo').textContent = name;
      $('connStatus').textContent = `Logged in as ${name}`;
      showScreen('app');
    } catch (err) {
      console.error(err);
      showStartMessage(`${C.escapeHtml(friendlyError(err))}<br><br><button type="button" class="small" onclick="location.reload()">Try again</button>`);
    }
  }

  async function loadData() {
    const raw = await loadCatalog({ fresh: true });
    saved = C.normalizeData(raw || { settings: { currency: '' }, tyres: [] });
    saved.tyres = C.sortTyres(saved.tyres);
    work = clone(saved);
    hide($('globalMsg'));
    if (!raw) flash($('globalMsg'), 'warn', 'The tyre list is empty. Add your tyres and click Save & publish.', 10000);
    renderAll();
  }

  async function logout() {
    if (isDirty() && !confirm('You have unsaved changes. Log out and lose them?')) return;
    work = clone(saved); // so the unload warning doesn't fire
    await logOut();
  }

  /* ---------- Change tracking ---------- */
  function changes() {
    const before = new Map(saved.tyres.map(t => [t.id, t]));
    const after = new Map(work.tyres.map(t => [t.id, t]));
    let added = 0, edited = 0, prices = 0, deleted = 0;
    for (const t of work.tyres) {
      const o = before.get(t.id);
      if (!o) { added++; continue; }
      if (o.brand !== t.brand || o.size !== t.size || o.category !== t.category) edited++;
      else if (pricesSig(o) !== pricesSig(t)) prices++;
    }
    for (const t of saved.tyres) if (!after.has(t.id)) deleted++;
    const settings = JSON.stringify(saved.settings) !== JSON.stringify(work.settings) ? 1 : 0;
    return { added, edited, prices, deleted, settings, total: added + edited + prices + deleted + settings };
  }

  function isDirty() { return !!(saved && work && changes().total); }

  function changeSummary(c) {
    const parts = [];
    if (c.added) parts.push(`${c.added} added`);
    if (c.prices) parts.push(`${c.prices} price${c.prices === 1 ? '' : 's'} changed`);
    if (c.edited) parts.push(`${c.edited} edited`);
    if (c.deleted) parts.push(`${c.deleted} deleted`);
    if (c.settings) parts.push('settings changed');
    return parts.join(', ');
  }

  function updateSaveBar() {
    const c = changes();
    $('saveBar').classList.toggle('hidden', !c.total);
    $('saveText').textContent = `Unsaved: ${changeSummary(c)}`;
    $('pdfDirty').classList.toggle('hidden', !c.total);
  }

  async function save() {
    const c = changes();
    if (!c.total) return;
    const btn = $('saveBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> Saving…';
    try {
      const payload = {
        settings: work.settings,
        updated: new Date().toISOString(),
        tyres: C.sortTyres(work.tyres)
      };
      await saveCatalog(payload, saved.updated);
      saved = clone(C.normalizeData(payload));
      work = clone(saved);
      renderAll();
      flash($('globalMsg'), 'ok', 'Saved. The public website now shows the new prices.', 10000);
    } catch (e) {
      show($('globalMsg'), 'err', friendlyError(e));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save & publish';
    }
  }

  function discard() {
    if (!confirm('Discard all unsaved changes?')) return;
    work = clone(saved);
    renderAll();
  }

  /* ---------- Rendering ---------- */
  function renderAll() {
    renderLists();
    renderTable();
    renderBulk();
    renderPdfPicker();
    $('currency').value = work.settings.currency || '';
    renderLogo();
    updateSaveBar();
  }

  // The standard categories plus any custom ones already in the list.
  function categoryChoices() {
    return [...new Set([...C.CATEGORY_ORDER, ...C.uniqueCategories(work.tyres)])];
  }

  function moreText(t) {
    return (t.more || []).map(m => m.amount + (m.label ? ' ' + m.label : '')).join(' / ');
  }

  function renderLists() {
    const brands = C.uniqueBrands(work.tyres);
    const sizes = C.uniqueSizes(work.tyres);
    $('brandList').innerHTML = brands.map(b => `<option value="${C.escapeHtml(b)}">`).join('');
    $('sizeList').innerHTML = sizes.map(s => `<option value="${C.escapeHtml(s)}">`).join('');

    const cats = categoryChoices();
    const keepCat = $('addCategory').value || C.DEFAULT_CATEGORY;
    $('addCategory').innerHTML = cats.map(c => `<option value="${C.escapeHtml(c)}">${C.escapeHtml(c)}</option>`).join('');
    $('addCategory').value = cats.includes(keepCat) ? keepCat : C.DEFAULT_CATEGORY;
    $('editCategory').innerHTML = $('addCategory').innerHTML;

    const cur = $('adminBrand').value;
    $('adminBrand').innerHTML = '<option value="">All brands</option>' +
      brands.map(b => `<option value="${C.escapeHtml(b)}">${C.escapeHtml(b)}</option>`).join('');
    if (brands.includes(cur)) $('adminBrand').value = cur;
  }

  function renderTable() {
    const q = $('adminSearch').value.trim().toLowerCase();
    const brand = $('adminBrand').value.toLowerCase();
    const list = work.tyres.filter(t =>
      (!brand || t.brand.toLowerCase() === brand) &&
      (!q || `${t.brand} ${t.category} ${t.size}`.toLowerCase().includes(q)));
    const before = new Map(saved.tyres.map(t => [t.id, t]));
    $('adminCount').textContent = `${list.length} of ${work.tyres.length} tyres shown`;

    if (!list.length) {
      $('adminRows').innerHTML = `<tr><td colspan="3" class="empty">${work.tyres.length ? 'No tyres match your search.' : 'No tyres yet. Tap "Add one tyre" above, or use Bulk add.'}</td></tr>`;
      return;
    }

    $('adminRows').innerHTML = C.groupByBrand(list).map(g =>
      `<tr class="group"><td colspan="3">${C.escapeHtml(g.brand)}<span class="count">${g.tyres.length} size${g.tyres.length === 1 ? '' : 's'}</span></td></tr>` +
      C.groupByCategory(g.tyres).map(cg => `<tr class="subgroup"><td colspan="3">${C.escapeHtml(cg.category)}</td></tr>` +
        C.groupByRim(cg.category, cg.tyres).map(rg =>
          (rg.rim !== null ? `<tr class="rimgroup"><td colspan="3">${C.escapeHtml(String(rg.rim))} inch</td></tr>` : '') +
          rg.tyres.map(row).join('')
        ).join('')
      ).join('')
    ).join('');

    function row(t) {
      const o = before.get(t.id);
      const isNew = !o;
      const changed = isNew || o.brand !== t.brand || o.size !== t.size || o.category !== t.category || pricesSig(o) !== pricesSig(t);
      const was = o && o.price !== t.price ? ` title="Was ${C.escapeHtml(C.hasPrice(o) ? C.formatNumber(o.price) : C.NO_PRICE_TEXT)}"` : '';
      // A size with two or more prices gets one box for each, so none of them is hidden.
      const extra = (t.more || []).map((m, n) => `<input class="price-input" type="text" data-more="${n}" value="${C.escapeHtml(m.amount + (m.label ? ' ' + m.label : ''))}" aria-label="Price ${n + 2} for ${C.escapeHtml(t.brand)} ${C.escapeHtml(t.size)}">`).join('');
      return `<tr data-id="${C.escapeHtml(t.id)}" class="tyre ${changed ? 'changed' : ''} ${isNew ? 'is-new' : ''}">
        <td class="size">${C.escapeHtml(t.size)}</td>
        <td class="num"><input class="price-input" type="text" inputmode="text" value="${C.escapeHtml(priceFieldText(t))}" placeholder="Add price" aria-label="Price for ${C.escapeHtml(t.brand)} ${C.escapeHtml(t.size)}"${was}>${extra}</td>
        <td class="actions"><button type="button" class="small" data-act="edit" aria-label="Edit ${C.escapeHtml(t.brand)} ${C.escapeHtml(t.size)}">Edit</button></td>
      </tr>`;
    }
  }

  /* ---------- Tyre actions ---------- */
  function findDuplicate(brand, size, exceptId, category) {
    const k = key(brand, size, category);
    return work.tyres.find(t => t.id !== exceptId && key(t.brand, t.size, t.category) === k);
  }

  // Reuse the existing spelling of a brand so "michelin" joins "Michelin".
  function canonicalBrand(brand) {
    const b = C.cleanText(brand);
    const existing = work.tyres.find(t => t.brand.toLowerCase() === b.toLowerCase());
    return existing ? existing.brand : b;
  }

  function parsePrice(v) {
    const n = Math.round(parseFloat(v) * 100) / 100;
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  // First-price boxes accept a number with optional text after it, e.g. "3400" or "3400 TT".
  // Returns { blank: true } for an empty box, { amount, label }, or null if it can't be read.
  function parsePriceField(v) {
    const text = C.cleanText(v);
    if (!text) return { blank: true };
    const list = parsePriceList(text);
    return list && list.length === 1 ? list[0] : null;
  }
  const priceFieldText = t => C.hasPrice(t) ? `${t.price}${t.priceLabel ? ' ' + t.priceLabel : ''}` : '';
  const PRICE_HELP = 'Price: type a number, optionally followed by text (for example 3400 or 3400 TT). Leave it empty for "Ask for price".';

  function addTyre(e) {
    e.preventDefault();
    const brand = canonicalBrand($('addBrand').value);
    const size = C.cleanText($('addSize').value);
    const pf = parsePriceField($('addPrice').value);
    if (!brand || !size || !pf || pf.blank) return flash($('addMsg'), 'err', 'Please enter a brand, a size and a price. ' + PRICE_HELP);
    const category = $('addCategory').value || C.DEFAULT_CATEGORY;
    if (findDuplicate(brand, size, undefined, category)) return flash($('addMsg'), 'err', `${brand} ${size} is already in the list under ${category}. Change its price in the Price list section.`);
    const tyre = { id: C.makeId(), brand, category, size, price: pf.amount };
    if (pf.label) tyre.priceLabel = pf.label;
    work.tyres.push(tyre);
    work.tyres = C.sortTyres(work.tyres);
    $('addSize').value = '';
    $('addPrice').value = '';
    $('addSize').focus();
    renderAll();
    flash($('addMsg'), 'ok', `Added ${brand} ${size}. Click Save & publish when you're done.`);
  }

  function onTableChange(e) {
    if (!e.target.classList.contains('price-input')) return;
    const id = e.target.closest('tr').dataset.id;
    const t = work.tyres.find(x => x.id === id);
    const pf = parsePriceField(e.target.value);
    if (!pf) { e.target.value = e.target.defaultValue; flash($('globalMsg'), 'err', PRICE_HELP); return; }
    // Work on the whole list of prices: an emptied box removes that price and the next one moves up.
    const prices = C.hasPrice(t) ? C.allPrices(t) : [{ amount: null, label: '' }];
    const n = e.target.dataset.more === undefined ? 0 : Number(e.target.dataset.more) + 1;
    if (pf.blank) prices.splice(n, 1); else prices[n] = pf;
    const [first, ...more] = prices;
    t.price = first ? first.amount : null;
    if (first && first.label) t.priceLabel = first.label; else delete t.priceLabel;
    if (more.length) t.more = more.map(m => ({ amount: m.amount, label: m.label || '' })); else delete t.more;
    renderTable();
    renderBulk();
    updateSaveBar();
  }

  function onTableClick(e) {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.closest('tr').dataset.id;
    const t = work.tyres.find(x => x.id === id);
    editingId = id;
    $('editBrand').value = t.brand;
    $('editSize').value = t.size;
    $('editPrice').value = priceFieldText(t);
    $('editCategory').value = t.category;
    $('editMore').value = moreText(t);
    hide($('editMsg'));
    $('editDialog').showModal();
  }

  function deleteEditing() {
    const t = work.tyres.find(x => x.id === editingId);
    if (!confirm(`Delete ${t.brand} ${t.size}?`)) return;
    work.tyres = work.tyres.filter(x => x.id !== editingId);
    $('editDialog').close();
    renderAll();
  }

  function onEditSubmit(e) {
    const t = work.tyres.find(x => x.id === editingId);
    const brand = C.cleanText($('editBrand').value);
    const size = C.cleanText($('editSize').value);
    const pf = parsePriceField($('editPrice').value);
    if (!brand || !size || !pf) { e.preventDefault(); return show($('editMsg'), 'err', 'Please enter a brand, a size and a valid price. ' + PRICE_HELP); }
    const priceBlank = !!pf.blank;
    const category = $('editCategory').value || C.DEFAULT_CATEGORY;
    const moreRaw = C.cleanText($('editMore').value);
    const more = moreRaw && !priceBlank ? parsePriceList(moreRaw) : [];
    if (!more) { e.preventDefault(); return show($('editMsg'), 'err', 'Other prices: use numbers separated by "/", for example 10800 / 3600 TT.'); }
    if (findDuplicate(brand, size, editingId, category)) { e.preventDefault(); return show($('editMsg'), 'err', `${brand} ${size} is already in the list under ${category}.`); }
    t.brand = brand.toLowerCase() === t.brand.toLowerCase() ? brand : canonicalBrand(brand);
    t.size = size;
    t.price = priceBlank ? null : pf.amount;
    if (priceBlank || !pf.label) delete t.priceLabel; else t.priceLabel = pf.label;
    t.category = category;
    if (more.length) t.more = more; else delete t.more;
    work.tyres = C.sortTyres(work.tyres);
    renderAll();
  }

  /* ---------- Bulk price change ---------- */
  function bulkTargets() {
    const b = $('bulkBrand').value.toLowerCase();
    return work.tyres.filter(t => !b || t.brand.toLowerCase() === b);
  }

  function renderBulk() {
    const cur = $('bulkBrand').value;
    const brands = C.uniqueBrands(work.tyres);
    $('bulkBrand').innerHTML = '<option value="">All brands</option>' +
      brands.map(b => `<option value="${C.escapeHtml(b)}">${C.escapeHtml(b)}</option>`).join('');
    if (brands.includes(cur)) $('bulkBrand').value = cur;
    const n = bulkTargets().length;
    $('bulkInfo').textContent = `This will change ${n} price${n === 1 ? '' : 's'}.`;
  }

  function applyBulk(e) {
    e.preventDefault();
    const v = parseFloat($('bulkValue').value);
    if (!Number.isFinite(v) || v < 0) return flash($('bulkMsg'), 'err', 'Enter a valid value.');
    const op = $('bulkOp').value;
    const step = Number($('bulkRound').value);
    const targets = bulkTargets();
    if (!targets.length) return;
    for (const t of targets) {
      const adjust = p => {
      if (op === 'pct-up') p = p * (1 + v / 100);
      if (op === 'pct-down') p = p * (1 - v / 100);
      if (op === 'amt-up') p = p + v;
      if (op === 'amt-down') p = p - v;
      p = step ? Math.round(p / step) * step : Math.round(p * 100) / 100;
      return Math.max(0, p);
      };
      if (!C.hasPrice(t)) continue; // tyres with no price yet stay as they are
      t.price = adjust(t.price);
      if (t.more) t.more = t.more.map(m => ({ ...m, amount: adjust(m.amount) }));
    }
    renderAll();
    const label = $('bulkBrand').value || 'all brands';
    flash($('bulkMsg'), 'ok', `Updated ${targets.length} prices for ${label}. Check them in Price list, then click Save & publish.`, 10000);
  }

  /* ---------- PDF ---------- */
  function pdfSelection() {
    return work.tyres.filter(t =>
      !pdfExcludedBrands.has(t.brand.toLowerCase()) &&
      !pdfExcludedSizes.has(t.size.toUpperCase()));
  }

  function renderPdfPicker() {
    const brands = C.uniqueBrands(work.tyres);
    $('pdfBrands').innerHTML = brands.map(b => {
      const n = work.tyres.filter(t => t.brand === b).length;
      return `<label class="check"><input type="checkbox" data-brand="${C.escapeHtml(b.toLowerCase())}" ${pdfExcludedBrands.has(b.toLowerCase()) ? '' : 'checked'}> ${C.escapeHtml(b)} <span style="color:var(--muted)">(${n})</span></label>`;
    }).join('') || '<span class="hint">No brands yet.</span>';
    renderPdfSizes();
  }

  function visiblePdfSizes() {
    const inBrands = work.tyres.filter(t => !pdfExcludedBrands.has(t.brand.toLowerCase()));
    const q = $('pdfSizeFilter').value.trim().toUpperCase();
    return C.uniqueSizes(inBrands).filter(s => !q || s.toUpperCase().includes(q));
  }

  function renderPdfSizes() {
    const sizes = visiblePdfSizes();
    $('pdfSizes').innerHTML = sizes.map(s =>
      `<label class="check"><input type="checkbox" data-size="${C.escapeHtml(s.toUpperCase())}" ${pdfExcludedSizes.has(s.toUpperCase()) ? '' : 'checked'}> ${C.escapeHtml(s)}</label>`
    ).join('') || '<span class="hint">No sizes for the selected brands.</span>';
    renderPdfSummary();
  }

  function renderPdfSummary() {
    const sel = pdfSelection();
    const brands = C.uniqueBrands(sel).length;
    $('pdfSummary').textContent = sel.length
      ? `${sel.length} tyre${sel.length === 1 ? '' : 's'} from ${brands} brand${brands === 1 ? '' : 's'} will be included.`
      : 'Nothing selected. Choose at least one brand and size.';
    $('pdfGenerate').disabled = !sel.length;
  }

  function generatePdf() {
    const sel = pdfSelection();
    if (!sel.length) return;
    try {
      const result = TyrePdf.build(sel, work.settings.currency, work.settings.logo);
      const file = new File([result.blob], result.fileName, { type: 'application/pdf' });
      lastPdf = { ...result, file };
      $('pdfName').textContent = result.fileName;
      $('pdfInfo').textContent = `${result.tyreCount} tyres · ${result.brandCount} brand${result.brandCount === 1 ? '' : 's'}`;
      const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      $('pdfShare').classList.toggle('hidden', !canShare);
      $('pdfShareHint').textContent = canShare
        ? 'Tap Share to send it on WhatsApp or any other app.'
        : 'To send it on WhatsApp from a computer, download it and attach it in WhatsApp Web or WhatsApp Desktop. On a phone, a Share button appears here.';
      $('pdfDialog').showModal();
    } catch (e) {
      alert('Could not create the PDF: ' + e.message);
    }
  }

  function downloadPdf() {
    if (!lastPdf) return;
    const url = URL.createObjectURL(lastPdf.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = lastPdf.fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function previewPdf() {
    if (!lastPdf) return;
    const url = URL.createObjectURL(lastPdf.blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  }

  async function sharePdf() {
    if (!lastPdf) return;
    try {
      await navigator.share({ files: [lastPdf.file], title: 'Tyre Price List' });
    } catch (e) {
      if (e.name !== 'AbortError') {
        alert('Sharing did not work on this device. The PDF will be downloaded instead.');
        downloadPdf();
      }
    }
  }

  /* ---------- Tabs ---------- */
  function selectTab(name) {
    document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('hidden', p.dataset.panel !== name));
    window.scrollTo(0, 0);
  }

  /* ---------- Wire up ---------- */
  $('loginForm').addEventListener('submit', login);
  $('logoutBtn').addEventListener('click', logout);
  $('reloadBtn').addEventListener('click', async () => {
    if (isDirty() && !confirm('Reloading will throw away your unsaved changes. Continue?')) return;
    try { await loadData(); flash($('globalMsg'), 'ok', 'Loaded the latest tyre list.'); }
    catch (e) { show($('globalMsg'), 'err', friendlyError(e)); }
  });

  document.querySelector('.tabs').addEventListener('click', e => {
    const t = e.target.closest('.tab');
    if (t) selectTab(t.dataset.tab);
  });

  $('addForm').addEventListener('submit', addTyre);
  $('adminSearch').addEventListener('input', renderTable);
  $('adminBrand').addEventListener('change', renderTable);
  $('adminRows').addEventListener('change', onTableChange);
  $('adminRows').addEventListener('click', onTableClick);
  $('editForm').addEventListener('submit', onEditSubmit);
  $('editCancel').addEventListener('click', () => $('editDialog').close());
  $('editDelete').addEventListener('click', deleteEditing);

  $('bulkForm').addEventListener('submit', applyBulk);
  $('bulkBrand').addEventListener('change', renderBulk);

  $('pdfBrands').addEventListener('change', e => {
    const b = e.target.dataset.brand;
    if (!b) return;
    e.target.checked ? pdfExcludedBrands.delete(b) : pdfExcludedBrands.add(b);
    renderPdfSizes();
  });
  $('pdfSizes').addEventListener('change', e => {
    const s = e.target.dataset.size;
    if (!s) return;
    e.target.checked ? pdfExcludedSizes.delete(s) : pdfExcludedSizes.add(s);
    renderPdfSummary();
  });
  $('pdfBrandsAll').addEventListener('click', () => { pdfExcludedBrands.clear(); renderPdfPicker(); });
  $('pdfBrandsNone').addEventListener('click', () => { C.uniqueBrands(work.tyres).forEach(b => pdfExcludedBrands.add(b.toLowerCase())); renderPdfPicker(); });
  $('pdfSizesAll').addEventListener('click', () => { visiblePdfSizes().forEach(s => pdfExcludedSizes.delete(s.toUpperCase())); renderPdfSizes(); });
  $('pdfSizesNone').addEventListener('click', () => { visiblePdfSizes().forEach(s => pdfExcludedSizes.add(s.toUpperCase())); renderPdfSizes(); });
  $('pdfSizeFilter').addEventListener('input', renderPdfSizes);
  $('pdfGenerate').addEventListener('click', generatePdf);
  $('pdfDownload').addEventListener('click', downloadPdf);
  $('pdfPreview').addEventListener('click', previewPdf);
  $('pdfShare').addEventListener('click', sharePdf);
  $('pdfClose').addEventListener('click', () => $('pdfDialog').close());

  $('settingsForm').addEventListener('submit', e => {
    e.preventDefault();
    work.settings.currency = C.cleanText($('currency').value);
    renderAll();
  });


  /* ---------- Bulk add tyres ---------- */
  let baRows = [];   // parsed lines from the last preview

  // "11500/10800" or "3400 / 3600TT" → [{amount, label}]. Returns null if it can't be read.
  function parsePriceList(str) {
    const out = [];
    for (const tok of String(str).split('/')) {
      const m = tok.trim().replace(/(\d),(?=\d{3}\b)/g, '$1')
        .match(/^(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*([A-Za-z][A-Za-z .\-]{0,12})?$/i);
      if (!m) return null;
      out.push({ amount: Math.round(parseFloat(m[1]) * 100) / 100, label: C.cleanText(m[2] || '').toUpperCase() });
    }
    return out.length ? out : null;
  }

  const titleCase = t => t.toLowerCase().replace(/\b\p{L}/gu, c => c.toUpperCase());
  const cleanHeading = line => C.cleanText(line.replace(/[^\p{L}\p{N}.&\/: -]/gu, ' '));

  function categoryFromHeading(h) {
    const lc = h.toLowerCase();
    if (/^car\b/.test(lc)) return 'Car Tyres';
    if (/^(lt|light truck)\b/.test(lc)) return 'LT Tyres';
    if (/^tractor/.test(lc)) return 'Tractor Tyres';
    if (/^(activa|scooty|scooter|bike|motorcycle|two ?wheeler|2 ?wheeler)/.test(lc)) return 'Scooty Tyres';
    if (/^truck\b/.test(lc)) return 'Truck Tyres';
    // Any other heading becomes its own category, e.g. "Jeep 4x4" → "Jeep 4x4 Tyres".
    const name = titleCase(h);
    return /tyre/i.test(name) ? name : `${name} Tyres`;
  }

  function brandFromHeading(h) {
    let b = h.replace(/^brand\s*[:\-]?\s*/i, '').replace(/\b(tyres?|prices?|rates?|list)\b/gi, ' ');
    b = C.cleanText(b);
    if (b && b === b.toUpperCase()) b = titleCase(b);
    return b;
  }

  const isBrandHeading = h => /\b(prices?|rates?|list)\b/i.test(h) || /^brand\s*[:\-]/i.test(h);

  // The size is kept exactly as written in your list ("235 65 17", "145 R 12", "12 4 28", "90 100 10"),
  // only with extra spaces tidied. A size needs at least two numbers.
  function cleanSize(left) {
    const size = C.cleanText(left);
    return (size.match(/\d+(?:\.\d+)?/g) || []).length >= 2 ? size : null;
  }

  // Old simple format: "Brand, Size, Price" (comma, tab, | or ;)
  function parseCsvLine(line) {
    let parts = null;
    for (const sep of ['\t', '|', ';', ',']) {
      if (line.includes(sep)) { parts = line.split(sep).map(C.cleanText).filter(Boolean); break; }
    }
    if (parts && parts.length > 3 && line.includes(',') && !/[\t|;]/.test(line)) {
      parts = [parts[0], parts[1], parts.slice(2).join('')]; // price written like "5,200"
    }
    if (!parts || parts.length !== 3) return null;
    const prices = parsePriceList(parts[2]);
    return prices ? { brand: parts[0], size: parts[1], prices } : { error: `"${parts[2]}" is not a valid price` };
  }

  function parseBulkText(text) {
    const rows = [];
    const seen = new Map();       // key → first line in this paste
    const brandNames = new Map(); // lower-case brand → spelling to use
    const claimed = new Set();    // priceless entries already filled in by an earlier line of this paste
    const queue = [];             // parsed lines in order; checked against the list once the whole paste is read
    let brand = canonicalBrand($('baBrand').value);
    let category = C.DEFAULT_CATEGORY;
    // "Name read from the list = Name to use", one per line (e.g. headings say "PERFECT TYRE PRICE" but the brand is "Perfect Tyre").
    const fixes = new Map();
    $('baBrandFix').value.split(/\r?\n/).forEach(l => {
      const i = l.indexOf('=');
      if (i > 0 && C.cleanText(l.slice(i + 1))) fixes.set(C.cleanText(l.slice(0, i)).toLowerCase(), C.cleanText(l.slice(i + 1)));
    });
    const useBrand = b => {
      const lc = b.toLowerCase();
      if (!brandNames.has(lc)) brandNames.set(lc, canonicalBrand(fixes.get(lc) || b));
      return brandNames.get(lc);
    };
    if (brand) brand = useBrand(brand);

    text.split(/\r?\n/).forEach((raw, i) => {
      const line = raw.trim();
      if (!line) return;
      const row = { line: i + 1, raw: line };
      const bad = note => queue.push({ invalid: { ...row, status: 'invalid', note } });
      const ready = r => queue.push({ row: r });

      if (!line.includes('=')) {
        if (queue.length === 0 && /brand/i.test(line) && /price/i.test(line) && /[,\t|;]/.test(line)) return; // CSV header row
        const csv = parseCsvLine(line);
        if (csv) {
          if (csv.error) return bad(csv.error);
          return ready({ ...row, brand: useBrand(csv.brand), category, size: C.cleanText(csv.size), prices: csv.prices });
        }
        const h = cleanHeading(line);
        if (!h) return;
        if (isBrandHeading(h)) {
          const b = brandFromHeading(h);
          if (!b) return bad('Could not read the brand name');
          brand = useBrand(b);
          category = C.DEFAULT_CATEGORY;
        } else {
          category = categoryFromHeading(h);
        }
        return;
      }

      // Tyre line:  "235 65 17 = 11500/10800"
      const eq = line.indexOf('=');
      const left = line.slice(0, eq).trim();
      const right = line.slice(eq + 1).trim();
      if (!brand) return bad('No brand yet. Add a brand heading (for example "APOLLO TYRE PRICE") above it, or fill in the Brand box.');
      let size = cleanSize(left);
      if (!size) return bad(`Could not read the tyre size "${left}"`);
      const prices = right ? parsePriceList(right) : [];
      if (!prices) return bad(`Could not read the price "${right}"`);
      if (category === 'Scooty Tyres' && prices.length && /^[RF]$/.test(prices[0].label)) {
        size += ' ' + prices[0].label;   // "90 100 10 R" (rear) / "90 100 10 F" (front), as in your list
        prices[0].label = '';
      }
      ready({ ...row, brand, category, size, prices });
    });

    // Scooty sizes repeated with no price and no R/F (e.g. two "90 90 12 =" lines) are both kept, and
    // numbered so they can be told apart until you confirm which is Rear and which is Front.
    const blanks = new Map();
    queue.forEach(q => {
      const r = q.row;
      if (r && r.category === 'Scooty Tyres' && !r.prices.length && !/ [RF]$/.test(r.size)) {
        const k = key(r.brand, r.size, r.category);
        blanks.set(k, [...(blanks.get(k) || []), r]);
      }
    });
    blanks.forEach(list => {
      if (list.length < 2) return;
      list.forEach((r, i) => { r.size = `${r.size} (confirm ${i + 1})`; r.toConfirm = true; });
    });
    queue.forEach(q => q.invalid ? rows.push(q.invalid) : addRow(q.row));

    function addRow(row) {
      const k = key(row.brand, row.size, row.category);
      const hasPrice = row.prices.length > 0;
      const suffix = / [RF]$/;
      let existing = findDuplicate(row.brand, row.size, undefined, row.category);
      // A tyre first added as "90/90-12" (or "90 90 12 (confirm 1)") with no price can later be
      // filled in as "90 90 12 R" or "90 90 12 F".
      if (!existing && hasPrice && row.category === 'Scooty Tyres' && suffix.test(row.size)) {
        const base = row.size.replace(suffix, '').toUpperCase();
        const plain = work.tyres.find(t => !C.hasPrice(t) && !claimed.has(t.id) &&
          t.brand.toLowerCase() === row.brand.toLowerCase() && t.category === row.category &&
          (t.size.toUpperCase() === base || t.size.toUpperCase().startsWith(base + ' (CONFIRM')));
        if (plain) { existing = plain; row.rename = true; claimed.add(plain.id); }
      }
      if (seen.has(k)) {
        row.status = 'dup-paste';
        row.note = `Repeated in your list (line ${seen.get(k)}), ignored`;
      }
      else if (existing) {
        seen.set(k, row.line);
        row.existingId = existing.id;
        const incoming = JSON.stringify([hasPrice ? row.prices[0].amount : null, hasPrice ? row.prices[0].label : '', row.prices.slice(1)]);
        if (!C.hasPrice(existing) && hasPrice) {
          row.status = 'fill';
          row.note = row.rename ? `Price added to the existing "${existing.size}" entry (it becomes ${row.size})` : 'Price added to the existing entry (was "Ask for price")';
        }
        else if (!hasPrice) { row.status = C.hasPrice(existing) ? 'exists' : 'same'; row.note = C.hasPrice(existing) ? `Already in the list at ${C.formatPrices(existing, '')}, blank price ignored` : 'Already in the list without a price'; }
        else if (incoming === pricesSig(existing)) { row.status = 'same'; row.note = 'Already in the list with these prices'; }
        else if ($('baDupMode').value === 'update') { row.status = 'update'; row.note = `Prices change from ${C.formatPrices(existing, '')}`; }
        else { row.status = 'exists'; row.note = `Already in the list at ${C.formatPrices(existing, '')}, skipped`; }
      } else { seen.set(k, row.line); row.status = 'new'; row.note = hasPrice ? 'New tyre' : row.toConfirm ? 'New tyre, no price yet. The list doesn\'t say if it is Rear or Front, so it is marked "(confirm 1)" or "(confirm 2)" until you tell me which is which' : 'New tyre, no price yet (shows "Ask for price")'; }
      rows.push(row);
    }
    return rows;
  }

  const rowPrices = r => C.formatPrices({ price: r.prices.length ? r.prices[0].amount : null, priceLabel: r.prices.length ? r.prices[0].label : '', more: r.prices.slice(1) }, '');

  function renderBulkAddPreview() {
    baRows = parseBulkText($('baText').value);
    if (!baRows.length) {
      $('baPreviewCard').classList.add('hidden');
      return flash($('baMsg'), 'err', 'Paste some tyres first.');
    }
    hide($('baMsg'));
    const n = s => baRows.filter(r => r.status === s).length;
    const parts = [`${n('new')} new`];
    const askNew = baRows.filter(r => r.status === 'new' && !r.prices.length).length;
    if (askNew) parts[0] += ` (${askNew} without a price → "Ask for price")`;
    if (n('fill')) parts.push(`${n('fill')} price${n('fill') === 1 ? '' : 's'} added to existing tyres`);
    if (n('update')) parts.push(`${n('update')} price update${n('update') === 1 ? '' : 's'}`);
    if (n('exists') + n('same')) parts.push(`${n('exists') + n('same')} already in the list (skipped)`);
    if (n('dup-paste')) parts.push(`${n('dup-paste')} repeated in your paste (ignored)`);
    if (n('invalid')) parts.push(`${n('invalid')} line${n('invalid') === 1 ? '' : 's'} with problems`);
    const toAdd = baRows.filter(r => ['new', 'update', 'fill'].includes(r.status));
    const perCat = C.uniqueCategories(toAdd.map(r => ({ category: r.category })))
      .map(c => `${c}: ${toAdd.filter(r => r.category === c).length}`);
    $('baSummary').innerHTML = C.escapeHtml(parts.join(' · ')) +
      (perCat.length ? `<br><span class="hint">By category: ${C.escapeHtml(perCat.join(' · '))}</span>` : '');
    const colors = { new: 'var(--ok)', update: 'var(--warn)', fill: 'var(--ok)', exists: 'var(--warn)', same: '#6b7385', 'dup-paste': '#6b7385', invalid: 'var(--danger)' };
    $('baRows').innerHTML = baRows.map(r => r.status === 'invalid'
      ? `<tr class="bad"><td>${r.line}</td><td colspan="4"><code>${C.escapeHtml(r.raw)}</code></td><td style="color:${colors.invalid}">${C.escapeHtml(r.note)}</td></tr>`
      : `<tr><td>${r.line}</td><td>${C.escapeHtml(r.brand)}</td><td>${C.escapeHtml(r.category)}</td><td>${C.escapeHtml(r.size)}</td><td class="num">${C.escapeHtml(rowPrices(r))}</td><td style="color:${colors[r.status]}">${C.escapeHtml(r.note)}</td></tr>`
    ).join('');
    const count = toAdd.length;
    $('baConfirmBtn').textContent = count ? `Add ${count} tyre${count === 1 ? '' : 's'} to list` : 'Nothing to add';
    $('baConfirmBtn').disabled = !count;
    $('baPreviewCard').classList.remove('hidden');
  }

  function confirmBulkAdd() {
    // Re-check against the current list in case it changed since the preview.
    baRows = parseBulkText($('baText').value);
    let added = 0, updated = 0;
    for (const r of baRows) {
      const more = r.prices.slice(1);
      const price = r.prices.length ? r.prices[0].amount : null;
      if (r.status === 'new') {
        const t = { id: C.makeId(), brand: r.brand, category: r.category, size: r.size, price };
        if (price !== null && r.prices[0].label) t.priceLabel = r.prices[0].label;
        if (more.length) t.more = more;
        work.tyres.push(t); added++;
      } else if (r.status === 'update' || r.status === 'fill') {
        const t = work.tyres.find(x => x.id === r.existingId);
        t.price = price;
        if (price !== null && r.prices[0].label) t.priceLabel = r.prices[0].label; else delete t.priceLabel;
        if (r.rename) t.size = r.size;
        if (more.length) t.more = more; else delete t.more;
        updated++;
      }
    }
    if (!added && !updated) return;
    const skipped = baRows.length - added - updated;
    work.tyres = C.sortTyres(work.tyres);
    $('baText').value = '';
    baRows = [];
    $('baPreviewCard').classList.add('hidden');
    renderAll();
    const bits = [];
    if (added) bits.push(`${added} tyre${added === 1 ? '' : 's'} added`);
    if (updated) bits.push(`${updated} price${updated === 1 ? '' : 's'} updated`);
    if (skipped) bits.push(`${skipped} line${skipped === 1 ? '' : 's'} skipped`);
    flash($('baMsg'), 'ok', `${bits.join(', ')}. Click Save & publish to put them on the website.`, 15000);
  }

  $('baPreviewBtn').addEventListener('click', renderBulkAddPreview);
  $('baConfirmBtn').addEventListener('click', confirmBulkAdd);
  $('baDupMode').addEventListener('change', () => { if (!$('baPreviewCard').classList.contains('hidden')) renderBulkAddPreview(); });
  $('baBrandFix').addEventListener('input', () => { if (!$('baPreviewCard').classList.contains('hidden')) renderBulkAddPreview(); });
  $('baClearBtn').addEventListener('click', () => {
    $('baText').value = '';
    baRows = [];
    $('baPreviewCard').classList.add('hidden');
    hide($('baMsg'));
  });

  /* ---------- Shop logo ---------- */
  function renderLogo() {
    const logo = work.settings.logo || '';
    $('logoPreview').src = logo;
    $('shopLogo').src = logo || 'img/logo.png';
    $('logoPreview').classList.toggle('hidden', !logo);
    $('logoEmpty').classList.toggle('hidden', !!logo);
    $('logoRemove').classList.toggle('hidden', !logo);
  }

  // Shrinks the PNG so it stays small inside the database (transparency is kept).
  function shrinkPng(img) {
    for (const max of [500, 360, 240]) {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const url = c.toDataURL('image/png');
      if (url.length <= 300000) return url;
    }
    return null;
  }

  $('logoFile').addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.type !== 'image/png') { flash($('logoMsg'), 'err', 'Please choose a PNG file.', 6000); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const url = shrinkPng(img);
        if (!url) { flash($('logoMsg'), 'err', 'This logo is too detailed. Please use a simpler or smaller PNG.', 8000); return; }
        work.settings.logo = url;
        renderAll();
        flash($('logoMsg'), 'ok', 'Logo added. Click Save & publish to keep it.', 6000);
      };
      img.onerror = () => flash($('logoMsg'), 'err', 'That file could not be read as an image.', 6000);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  $('logoRemove').addEventListener('click', () => {
    work.settings.logo = '';
    renderAll();
  });

  $('saveBtn').addEventListener('click', save);
  $('discardBtn').addEventListener('click', discard);

  window.addEventListener('beforeunload', e => {
    if (isDirty()) { e.preventDefault(); e.returnValue = ''; }
  });

  if (!isConfigured) {
    showStartMessage('Firebase is not set up yet. Fill in <code>js/firebase-config.js</code> as described in README.md.');
  } else {
    onAdminChange(user => {
      if (user) {
        enterApp(user);
      } else {
        saved = null;
        work = null;
        $('connStatus').textContent = 'Not logged in';
        showScreen('login');
        $('username').focus();
      }
    });
  }
})();
