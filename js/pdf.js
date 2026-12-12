/* Builds the customer price-list PDF in the browser (no server needed). */
const TyrePdf = (() => {
  const C = TyreCommon;

  // PDF standard fonts only cover Western characters, so swap symbols they can't print.
  const SYMBOLS = { '₹': 'Rs. ', '₦': 'NGN ', '₱': 'PHP ', '₩': 'KRW ', '₺': 'TRY ', '₫': 'VND ', '₴': 'UAH ', '₽': 'RUB ', '৳': 'Tk ', '₨': 'Rs. ' };
  function pdfText(s) {
    return String(s).replace(/[₹₦₱₩₺₫₴₽৳₨]\s*/g, m => SYMBOLS[m[0]]).trim();
  }

  function fileNameFor(date) {
    const pad = n => String(n).padStart(2, '0');
    return `Tyre-Price-List-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.pdf`;
  }

  function build(tyres, currency) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const autoTable = window.autoTable || ((d, o) => d.autoTable(o));

    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const M = 15; // side margin
    const TOP = 32; // space for header on every page
    const BOTTOM = 18;
    const now = new Date();
    const dateText = C.formatDate(now);

    const NAVY = [31, 42, 68];
    const ACCENT = [217, 72, 15];
    const LINE = [222, 226, 232];

    doc.setProperties({ title: 'Tyre Price List', subject: `Tyre Price List – ${dateText}` });

    const groups = C.groupByBrand(tyres);
    let y = TOP;

    groups.forEach(group => {
      // Don't leave a brand heading stranded at the bottom of a page.
      const minNeeded = 9 + 8 + 8 * Math.min(3, group.tyres.length);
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
        body: group.tyres.map(t => [pdfText(t.size), pdfText(C.formatPrice(t.price, currency))]),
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
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(19);
      doc.setTextColor(...NAVY);
      doc.text('Tyre Price List', M, 19);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(90, 100, 120);
      doc.text(dateText, pageW - M, 19, { align: 'right' });
      doc.setDrawColor(...ACCENT);
      doc.setLineWidth(0.8);
      doc.line(M, 23.5, pageW - M, 23.5);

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
