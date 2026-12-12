/* Builds the customer price-list PDF in the browser (no server needed). */
const TyrePdf = (() => {
  const C = TyreCommon;

  // PDF standard fonts only cover Western characters, so swap symbols they can't print.
  const SYMBOLS = { '₹': 'Rs. ', '₦': 'NGN ', '₱': 'PHP ', '₩': 'KRW ', '₺': 'TRY ', '₫': 'VND ', '₴': 'UAH ', '₽': 'RUB ', '৳': 'Tk ', '₨': 'Rs. ' };
  function pdfText(s) {
    return String(s).replace(/[₹₦₱₩₺₫₴₽৳₨]\s*/g, m => SYMBOLS[m[0]]).trim();
  }

  // Shop details printed in the header of every page.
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
    ctx.fillStyle = '#2f3a50';
    ctx.textBaseline = 'middle';
    lines.forEach((l, i) => ctx.fillText(l, 2, 3 + lineH * i + lineH / 2));
    return { url: canvas.toDataURL('image/png'), w: canvas.width / PX_PER_MM, h: canvas.height / PX_PER_MM, lineMm: lineH / PX_PER_MM };
  }

  function fileNameFor(date) {
    const pad = n => String(n).padStart(2, '0');
    return `Tyre-Price-List-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.pdf`;
  }

  function build(tyres, currency, logo) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const autoTable = window.autoTable || ((d, o) => d.autoTable(o));

    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const M = 15; // side margin
    const BOTTOM = 18;
    const now = new Date();

    // ----- Header layout: logo on the left; name, address, phone beside it -----
    let logoBox = null;
    if (logo) {
      try {
        const p = doc.getImageProperties(logo);
        let h = 24, w = h * p.width / p.height;
        if (w > 40) { w = 40; h = w * p.height / p.width; }
        logoBox = { w, h };
      } catch (e) { logoBox = null; }
    }
    const textX = logoBox ? M + logoBox.w + 5 : M;
    const addr = addressImage(SHOP.address, pageW - M - textX);
    const addrY = 18.5;
    const phoneY = addrY + addr.h + 3.5;
    const dividerY = Math.max(35, phoneY + 4);
    const TOP = dividerY + 14; // space for header on every page

    const NAVY = [31, 42, 68];
    const ACCENT = [217, 72, 15];
    const LINE = [222, 226, 232];

    doc.setProperties({ title: 'Tyre Price List', subject: 'Tyre Price List' });

    const groups = C.groupByBrand(tyres);
    let y = TOP;

    groups.forEach(group => {
      // Don't leave a brand heading stranded at the bottom of a page.
      const minNeeded = 9 + 8 + 7 + 8 * Math.min(3, group.tyres.length);
      if (y + minNeeded > pageH - BOTTOM) {
        doc.addPage();
        y = TOP;
      }

      autoTable(doc, {
        startY: y,
        margin: { top: TOP, left: M, right: M, bottom: BOTTOM },
        theme: 'grid',
        showHead: 'everyPage',
        head: [
          [{ content: pdfText(group.brand), colSpan: 2, styles: { fillColor: NAVY, textColor: 255, fontSize: 11.5, fontStyle: 'bold', halign: 'left', cellPadding: { top: 3, bottom: 3, left: 4, right: 4 } } }],
          [
            { content: 'Tyre Size', styles: { halign: 'left' } },
            { content: 'Price', styles: { halign: 'right' } }
          ]
        ],
        body: C.groupByCategory(group.tyres).flatMap(cg => [
          [{ content: pdfText(cg.category), colSpan: 2, styles: { fillColor: [255, 241, 232], textColor: ACCENT, fontStyle: 'bold', fontSize: 9.5, cellPadding: { top: 1.8, bottom: 1.8, left: 4, right: 4 } } }],
          ...C.groupByRim(cg.category, cg.tyres).flatMap(rg => [
            ...(rg.rim !== null ? [[{ content: `${rg.rim} inch`, colSpan: 2, styles: { fillColor: [244, 246, 250], textColor: [90, 100, 120], fontStyle: 'bold', fontSize: 8.5, cellPadding: { top: 1.4, bottom: 1.4, left: 4, right: 4 } } }]] : []),
            ...rg.tyres.map(t => [
              pdfText(t.size),
              C.hasPrice(t)
                ? pdfText(C.formatPrices(t, currency))
                : { content: C.NO_PRICE_TEXT, styles: { fontStyle: 'italic', textColor: [140, 148, 160] } }
            ])
          ])
        ]),
        styles: { font: 'helvetica', fontSize: 10.5, textColor: [29, 36, 51], lineColor: LINE, lineWidth: 0.2, cellPadding: { top: 2.6, bottom: 2.6, left: 4, right: 4 } },
        headStyles: { fillColor: [238, 241, 246], textColor: [90, 100, 120], fontStyle: 'bold', fontSize: 9 },
        alternateRowStyles: { fillColor: [248, 249, 251] },
        columnStyles: { 1: { halign: 'right', fontStyle: 'bold', cellWidth: 50 } },
        willDrawCell: data => {
          if (data.section === 'head' && data.row.index === 0 && data.pageNumber > 1) {
            data.cell.text = [`${pdfText(group.brand)} (continued)`];
          }
        }
      });
      y = doc.lastAutoTable.finalY + 8;
    });

    // Header and footer on every page.
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      if (logoBox) doc.addImage(logo, 'PNG', M, 8 + (24 - logoBox.h) / 2, logoBox.w, logoBox.h, 'shoplogo');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(...NAVY);
      doc.text(SHOP.name, textX, 15.5);
      doc.addImage(addr.url, 'PNG', textX, addrY, addr.w, addr.h, 'shopaddr');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(...NAVY);
      doc.text('Phone: ' + SHOP.phone, textX, phoneY);
      doc.setDrawColor(...ACCENT);
      doc.setLineWidth(0.8);
      doc.line(M, dividerY, pageW - M, dividerY);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(...NAVY);
      doc.text('Tyre Price List', M, dividerY + 8);

      doc.setFontSize(8.5);
      doc.setTextColor(140, 148, 160);
      doc.text(`Page ${i} of ${pages}`, pageW / 2, pageH - 9, { align: 'center' });
    }

    const fileName = fileNameFor(now);
    const blob = doc.output('blob');
    return { blob, fileName, brandCount: groups.length, tyreCount: tyres.length };
  }

  return { build };
})();
