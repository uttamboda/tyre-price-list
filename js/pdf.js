/* Builds the customer price-list PDF in the browser (no server needed). */
const TyrePdf = (() => {
  const C = TyreCommon;

  // PDF standard fonts only cover Western characters, so swap symbols they can't print.
  const SYMBOLS = { '₹': 'Rs. ', '₦': 'NGN ', '₱': 'PHP ', '₩': 'KRW ', '₺': 'TRY ', '₫': 'VND ', '₴': 'UAH ', '₽': 'RUB ', '৳': 'Tk ', '₨': 'Rs. ' };
  function pdfText(s) {
    return String(s).replace(/[₹₦₱₩₺₫₴₽৳₨]\s*/g, m => SYMBOLS[m[0]]).trim();
  }

  // Shop details printed in the header.
  const SHOP = {
    name: 'PERFECT ALIGNMENT & TYRE',
    address: 'ભક્તિનગર સર્કલ, સનાળા બાયપાસ, યામાહા શો-રૂમ ની બાજુમાં, મોરબી - 363641',
    phone: '9499564234'
  };

  // The PDF's built-in fonts can't print Gujarati, so the address is drawn as a
  // picture by the browser (using its Gujarati font) and placed in the header.
  function addressImage(text, maxWidthMm) {
    const PX_PER_MM = 12;
    const fontPx = 3.3 * PX_PER_MM;          // about 9.5 pt
    const lineH = Math.round(fontPx * 1.45);
    const font = `${fontPx}px "Noto Sans Gujarati", "Gujarati Sangam MN", "Shruti", "Nirmala UI", "Arial Unicode MS", sans-serif`;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.font = font;
    const maxPx = maxWidthMm * PX_PER_MM;
    const lines = [];
    let line = '';
    text.split(' ').forEach(word => {
      const test = line ? line + ' ' + word : word;
      if (line && ctx.measureText(test).width > maxPx) { lines.push(line); line = word; }
      else line = test;
    });
    if (line) lines.push(line);
    const widest = Math.max(...lines.map(l => ctx.measureText(l).width));
    canvas.width = Math.ceil(widest) + 4;
    canvas.height = lines.length * lineH + 6;
    ctx.font = font;              // resizing the canvas resets its settings
    ctx.fillStyle = '#33302b';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, 2, 3 + lineH * i + lineH / 2));
    return { url: canvas.toDataURL('image/png'), w: canvas.width / PX_PER_MM, h: canvas.height / PX_PER_MM, lineMm: lineH / PX_PER_MM };
  }

  // The downloaded file always has this name.
  function fileNameFor() {
    return 'PERFECT TYRE PRICE LIST.pdf';
  }

  // Colours taken from the shop logo: black tyre, crimson banner, golden lettering.
  const BLACK = [22, 22, 24];
  const RED = [160, 24, 16];
  const GOLD = [240, 166, 20];
  const LINE = [222, 214, 198];
  const MUTED = [130, 124, 114];

  // These brands always get a column (even with no tyres yet), in this order; other brands follow alphabetically.
  const BRAND_ORDER = ['PERFECT', 'KELLY', 'APOLLO', 'GOOD YEAR', 'YOKOHAMA'];
  // Column name: upper case, without a trailing "Tyre" ("Perfect Tyre" is shown as PERFECT). Stored data is unchanged.
  // Spaces are ignored when matching, so "Goodyear" and "Good Year" in the data both land in the GOOD YEAR column.
  const brandName = b => String(b).trim().toUpperCase().replace(/\s+TYRES?$/, '');
  const brandKey = b => brandName(b).replace(/\s+/g, '');
  // Same size written slightly differently ("145 R 12" / "145R12", or "215 75 15 LT") is one row.
  const sizeKey = size => (String(size).toUpperCase().replace(/\bLT\b/g, ' ').match(/\d+(?:\.\d+)?|[A-Z]+/g) || []).join(' ');
  const MAX_BRANDS_PER_TABLE = 6; // more brands than this are split into further tables so columns stay readable

  // The whole list is one continuous page, A4 wide and as long as the content needs.
  // build() first lays it out on a very long page to measure it, then again at the exact length.
  const PAGE_W = 210, MIN_PAGE_H = 297, MEASURE_H = 4000; // mm

  function build(tyres, currency, logo, height) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: [PAGE_W, height || MEASURE_H] });
    const autoTable = window.autoTable || ((d, o) => d.autoTable(o));

    const pageW = doc.internal.pageSize.getWidth();
    const M = 12; // side margin
    const BOTTOM = 16;
    const CATEGORY_GAP = 9;

    // ----- Header: shop name, address and phone on the left, logo on the right -----
    let logoBox = null;
    if (logo) {
      try {
        const p = doc.getImageProperties(logo);
        let h = 26, w = h * p.width / p.height;
        if (w > 42) { w = 42; h = w * p.height / p.width; }
        logoBox = { w, h };
      } catch (e) { logoBox = null; }
    }
    const textX = M;
    const addr = addressImage(SHOP.address, pageW - 2 * M - (logoBox ? logoBox.w + 6 : 0));
    const nameY = 17;
    const addrY = nameY + 3;
    const phoneY = addrY + addr.h + 3.5;
    const dividerY = Math.max(8 + (logoBox ? logoBox.h : 0) + 3, phoneY + 4);
    const TOP = dividerY + 15; // where the tables start, below the header

    doc.setProperties({ title: 'Tyre Price List', subject: 'Tyre Price List' });

    // ----- Organise the data: category → size → brand -----
    // Brand columns: the fixed brands first (always shown), then any other brands alphabetically.
    const headingOf = new Map(BRAND_ORDER.map(b => [brandKey(b), b]));   // column key → heading
    const fixedKeys = BRAND_ORDER.map(brandKey);
    const extra = [];
    C.uniqueBrands(tyres).forEach(b => {
      if (!headingOf.has(brandKey(b))) { headingOf.set(brandKey(b), brandName(b)); extra.push(brandKey(b)); }
    });
    extra.sort((a, b) => C.collator.compare(headingOf.get(a), headingOf.get(b)));
    const brands = [...fixedKeys, ...extra];                    // column keys, in display order
    const categories = C.uniqueCategories(tyres);
    const brandChunks = [];
    for (let i = 0; i < brands.length; i += MAX_BRANDS_PER_TABLE) brandChunks.push(brands.slice(i, i + MAX_BRANDS_PER_TABLE));

    const priceText = t => {
      if (!C.hasPrice(t)) return { content: C.NO_PRICE_TEXT, styles: { fontStyle: 'italic', fontSize: 8, textColor: MUTED } };
      // Several prices for one size are stacked, one per line, so narrow columns still fit.
      return pdfText(C.allPrices(t).map(p => C.formatPrice(p.amount, currency) + (p.label ? ' ' + p.label : '')).join('\n'));
    };

    const sizeColW = 46;
    const catLabel = c => pdfText(c === 'Scooty Tyres' ? 'Scooter Tyres' : c).toUpperCase();

    // Category heading: centred text in a slightly rounded red bar with a thin gold border.
    function drawCategoryBanner(category, y) {
      const h = 10;
      doc.setFillColor(...RED);
      doc.setDrawColor(...GOLD);
      doc.setLineWidth(0.6);
      doc.roundedRect(M, y, pageW - 2 * M, h, 2.2, 2.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12.5);
      doc.setTextColor(255, 255, 255);
      doc.text(catLabel(category), pageW / 2, y + h / 2 + 1.7, { align: 'center' });
      return y + h + 2;
    }

    let y = TOP;
    brandChunks.forEach(chunk => {
      const brandColW = (pageW - 2 * M - sizeColW) / chunk.length;
      const columnStyles = { 0: { cellWidth: sizeColW, fontStyle: 'bold', halign: 'left' } };
      chunk.forEach((_, i) => { columnStyles[i + 1] = { cellWidth: brandColW, halign: 'center' }; });
      const headCellPad = chunk.length > 5 ? 1.5 : 3;
      // The column heading row. For car tyres the first cell names the inch size, e.g. "12 INCH TYRE SIZE".
      const columnHeadRow = first => [
        { content: first, styles: { halign: 'left' } },
        ...chunk.map(b => ({ content: pdfText(headingOf.get(b)), styles: { halign: 'center' } }))
      ];
      const headStyles = { fillColor: BLACK, textColor: GOLD, fontStyle: 'bold', fontSize: chunk.length > 5 ? 7.5 : 9.5, lineColor: BLACK, cellPadding: headCellPad };
      // Inside the table body the same row is repeated for each further inch size, so it needs the heading look itself.
      const inchHeadRow = rim => columnHeadRow(`${rim} INCH TYRE SIZE`).map(c => ({ content: c.content, styles: { ...headStyles, ...c.styles } }));

      categories.forEach(category => {
        const inCat = tyres.filter(t => t.category === category && chunk.includes(brandKey(t.brand)));
        if (!inCat.length) return;
        const lookup = new Map(inCat.map(t => [`${brandKey(t.brand)}|${sizeKey(t.size)}`, t]));
        // One row per size. The size is shown as written in the price list (taken from the first brand column that has it).
        const sizes = [];
        const seen = new Set();
        inCat.slice().sort((a, b) => C.compareSizes(a.size, b.size) || chunk.indexOf(brandKey(a.brand)) - chunk.indexOf(brandKey(b.brand))).forEach(t => {
          const k = sizeKey(t.size);
          if (!seen.has(k)) { seen.add(k); sizes.push(t.size); }
        });

        const bodyRows = list => list.map(({ size }) => [
          pdfText(size),
          ...chunk.map(b => {
            const t = lookup.get(`${b}|${sizeKey(size)}`);
            return t ? priceText(t) : { content: '-', styles: { textColor: [190, 184, 172] } };
          })
        ]);

        y = drawCategoryBanner(category, y);

        // One table per category. Car tyres repeat the brand names at the start of each inch size.
        const sections = C.groupByRim(category, sizes.map(size => ({ size })));
        autoTable(doc, {
          startY: y,
          margin: { top: M, left: M, right: M, bottom: BOTTOM },
          theme: 'grid',
          head: [columnHeadRow(sections[0].rim === null ? 'TYRE SIZE' : `${sections[0].rim} INCH TYRE SIZE`)],
          body: sections.flatMap((rg, i) => [...(i === 0 ? [] : [inchHeadRow(rg.rim)]), ...bodyRows(rg.tyres)]),
          styles: { font: 'helvetica', fontSize: 10, textColor: BLACK, lineColor: LINE, lineWidth: 0.2, valign: 'middle', cellPadding: { top: 2.2, bottom: 2.2, left: 3, right: 3 } },
          headStyles,
          columnStyles
        });
        y = doc.lastAutoTable.finalY + CATEGORY_GAP;
      });
    });

    if (!height) {
      const needed = Math.ceil(y - CATEGORY_GAP + BOTTOM);
      return build(tyres, currency, logo, Math.max(MIN_PAGE_H, needed)); // never shorter than A4
    }

    // Header
    if (logoBox) doc.addImage(logo, 'PNG', pageW - M - logoBox.w, 8, logoBox.w, logoBox.h, 'shoplogo');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(...BLACK);
    doc.text(SHOP.name, textX, nameY);
    doc.addImage(addr.url, 'PNG', textX, addrY, addr.w, addr.h, 'shopaddr');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...RED);
    doc.text('Phone: ' + SHOP.phone, textX, phoneY);
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(1);
    doc.line(M, dividerY, pageW - M, dividerY);
    doc.setDrawColor(...RED);
    doc.setLineWidth(0.4);
    doc.line(M, dividerY + 1.6, pageW - M, dividerY + 1.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...BLACK);
    doc.text('TYRE PRICE LIST', M, dividerY + 9.5);

    const fileName = fileNameFor();
    const blob = doc.output('blob');
    return { blob, fileName, brandCount: new Set(tyres.map(t => brandKey(t.brand))).size, tyreCount: tyres.length };
  }

  return { build };
})();
