// Supabase Edge Function: generate-order-document
// Generates official branded BesideShop Invoice or Receipt PDFs using pdf-lib,
// embeds the official BesideShop logo PNG, caches them privately on Cloudinary
// (authenticated raw delivery), records cloudinary_public_id in Postgres, and
// returns a short-lived (5-minute) signed download URL.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { PDFDocument, PDFFont, PDFImage, PDFPage, StandardFonts, rgb } from 'npm:pdf-lib@1.17.1';
import {
  buildCloudinaryPrivateDownloadUrl,
  createSignedUploadPayload,
} from '../_shared/cloudinary.ts';
import { buildCorsHeaders } from '../_shared/cors.ts';

const BRAND_LOGO_PNG_URL =
  'https://res.cloudinary.com/dgdglgyjj/image/upload/f_png,h_120,q_auto/v1796422910/besideshop-a-bag-light_gspet9.png';

interface GenerateDocBody {
  kind?: 'invoice' | 'receipt';
  recordId?: string;
  asAttachment?: boolean;
  forceRegenerate?: boolean;
}

interface SnapshotLine {
  label?: string;
  line_type?: string;
  amount_minor?: number;
  currency?: string;
  pricing_kind?: string;
  notes?: string;
  quantity?: number;
  unit?: string;
}

const LINE_TYPE_LABELS: Record<string, string> = {
  product: 'Product',
  service_fee: 'Service fee',
  freight: 'Freight',
  duty_clearing: 'Duty & clearing',
  delivery: 'Local delivery',
  other: 'Other',
};

const SHIPPING_LABELS: Record<string, string> = {
  air: 'Air freight',
  sea: 'Sea freight',
  courier: 'Express courier',
  local: 'Local delivery',
};

// Keep PDF text strictly WinAnsi-safe for pdf-lib StandardFonts
function safePdfText(input: string | null | undefined, maxLen = 220): string {
  const cleaned = String(input ?? '')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u20A6/g, 'NGN ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 3)}...` : cleaned;
}

function formatMoneyAscii(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  const formatted = major.toLocaleString('en-US', {
    minimumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${currency.toUpperCase()} ${formatted}`;
}

function formatDateAscii(iso: string | null | undefined): string {
  if (!iso) return 'Not set';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return safePdfText(iso, 40);
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const day = String(d.getUTCDate()).padStart(2, '0');
  const mon = months[d.getUTCMonth()];
  const yr = d.getUTCFullYear();
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day} ${mon} ${yr}, ${hh}:${mm} UTC`;
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number, maxLines = 2): string[] {
  const clean = safePdfText(text, 300);
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  let truncated = false;

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else if (lines.length < maxLines - 1) {
      if (current) lines.push(current);
      current = word;
    } else {
      truncated = true;
      break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length > 0 && (truncated || font.widthOfTextAtSize(lines[lines.length - 1], fontSize) > maxWidth)) {
    let last = lines[lines.length - 1];
    const suffix = '...';
    while (last.length > 3 && font.widthOfTextAtSize(`${last}${suffix}`, fontSize) > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last}${suffix}`;
  }
  return lines;
}

function drawRightAlignedText(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color: ReturnType<typeof rgb>
) {
  const safe = safePdfText(text, 120);
  const width = font.widthOfTextAtSize(safe, size);
  page.drawText(safe, {
    x: rightX - width,
    y,
    size,
    font,
    color,
  });
}

async function fetchBrandLogoPng(): Promise<Uint8Array | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(BRAND_LOGO_PNG_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const buf = await resp.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function buildOfficialPdf(opts: {
  kind: 'invoice' | 'receipt';
  docNumber: string;
  statusLabel: string;
  issuedAt: string;
  dueAt?: string | null;
  orderReference: string;
  orderTotalMinor: number;
  deliveryCity: string;
  deliveryAddress?: string | null;
  shippingMode: string;
  customerName: string;
  customerEmail: string;
  organizationName?: string | null;
  currency: string;
  totalMinor: number;
  subtotalMinor?: number;
  vatRateBps?: number;
  vatAmountMinor?: number;
  vatCategoryCode?: string;
  invoiceTypeCode?: string;
  supplyDate?: string | null;
  supplierLegalName?: string | null;
  supplierTaxId?: string | null;
  supplierCacNumber?: string | null;
  supplierAddress?: string | null;
  buyerTaxId?: string | null;
  buyerAddress?: string | null;
  nrsIrn?: string | null;
  nrsCsid?: string | null;
  nrsClearanceStatus?: string | null;
  requestQuantity?: number | null;
  requestUnit?: string | null;
  lines: SnapshotLine[];
  bankName?: string | null;
  accountName?: string | null;
  accountNumber?: string | null;
  paymentReference?: string | null;
  transferReference?: string | null;
  confirmedAt?: string | null;
  reviewNotes?: string | null;
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`BesideShop ${opts.kind === 'invoice' ? 'Invoice' : 'Receipt'} ${opts.docNumber}`);
  pdfDoc.setAuthor('BesideShop, a product of the BesideBanq group');
  pdfDoc.setCreator('BesideShop Server Document Engine');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);
  const fontMonoBold = await pdfDoc.embedFont(StandardFonts.CourierBold);

  // Embed official BesideShop logo PNG with graceful vector fallback
  let logoImage: PDFImage | null = null;
  const logoBytes = await fetchBrandLogoPng();
  if (logoBytes) {
    try {
      logoImage = await pdfDoc.embedPng(logoBytes);
    } catch {
      logoImage = null;
    }
  }

  // BesideShop Brand Palette
  const navy = rgb(42 / 255, 35 / 255, 140 / 255); // #2A238C
  const indigo = rgb(81 / 255, 73 / 255, 208 / 255); // #5149D0
  const cyan = rgb(49 / 255, 255 / 255, 255 / 255); // #31FFFF (dark surfaces only)
  const darkFooter = rgb(20 / 255, 20 / 255, 24 / 255); // #141418
  const ink = rgb(28 / 255, 28 / 255, 28 / 255); // #1C1C1C
  const muted = rgb(82 / 255, 82 / 255, 102 / 255); // #525266
  const footerMuted = rgb(180 / 255, 180 / 255, 198 / 255); // #B4B4C6
  const border = rgb(226 / 255, 226 / 255, 236 / 255); // #E2E2EC
  const softBg = rgb(246 / 255, 246 / 255, 250 / 255); // #F6F6FA
  const tintBg = rgb(236 / 255, 235 / 255, 249 / 255); // #ECEBF9
  const white = rgb(1, 1, 1);

  // Semantic Status Colours (distinct from brand colours)
  const emeraldBg = rgb(209 / 255, 250 / 255, 229 / 255);
  const emeraldBorder = rgb(16 / 255, 185 / 255, 129 / 255);
  const emeraldText = rgb(6 / 255, 95 / 255, 70 / 255);
  const amberBg = rgb(254 / 255, 243 / 255, 199 / 255);
  const amberText = rgb(146 / 255, 64 / 255, 14 / 255);
  const neutralBg = rgb(236 / 255, 236 / 255, 242 / 255);

  const pageWidth = 595.28; // A4 portrait
  const pageHeight = 841.89;
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  const rightEdge = pageWidth - margin;

  const drawChrome = (page: PDFPage, isContinuation: boolean) => {
    // 1. Signature 3-segment top accent bar (#2A238C -> #5149D0 -> #31FFFF)
    const barY = pageHeight - 6;
    page.drawRectangle({ x: 0, y: barY, width: pageWidth * 0.48, height: 6, color: navy });
    page.drawRectangle({
      x: pageWidth * 0.48,
      y: barY,
      width: pageWidth * 0.34,
      height: 6,
      color: indigo,
    });
    page.drawRectangle({
      x: pageWidth * 0.82,
      y: barY,
      width: pageWidth * 0.18,
      height: 6,
      color: cyan,
    });

    // 2. White branded header with official logo PNG
    const logoTopY = pageHeight - 24;
    if (logoImage) {
      const targetH = 28;
      const aspect = logoImage.width / logoImage.height;
      const targetW = targetH * aspect;
      page.drawImage(logoImage, {
        x: margin,
        y: logoTopY - targetH,
        width: targetW,
        height: targetH,
      });
    } else {
      // Crisp geometric brand fallback
      page.drawRectangle({
        x: margin,
        y: logoTopY - 24,
        width: 22,
        height: 22,
        color: navy,
      });
      page.drawText('Beside', {
        x: margin + 28,
        y: logoTopY - 20,
        size: 18,
        font: fontBold,
        color: ink,
      });
      const besideW = fontBold.widthOfTextAtSize('Beside', 18);
      page.drawText('Shop', {
        x: margin + 28 + besideW,
        y: logoTopY - 20,
        size: 18,
        font: fontBold,
        color: indigo,
      });
    }

    const supplierHeaderLine = [
      opts.supplierLegalName || 'BesideShop',
      opts.supplierTaxId ? `NRS Tax ID: ${opts.supplierTaxId}` : null,
      opts.supplierCacNumber ? `CAC: ${opts.supplierCacNumber}` : null,
    ]
      .filter(Boolean)
      .join(' | ');
    page.drawText(
      safePdfText(
        supplierHeaderLine || 'Managed international sourcing for Nigeria | besideshop.org',
        95
      ),
      {
        x: margin,
        y: logoTopY - 42,
        size: 8.2,
        font: fontRegular,
        color: muted,
      }
    );

    // Right side: Document type, number, status pill
    // Strictly title as OFFICIAL TAX INVOICE only when VAT is actively enabled (vatRateBps > 0)
    const isTaxInvoice = opts.kind === 'invoice' && (opts.vatRateBps ?? 0) > 0;
    const titleLabel =
      opts.kind === 'invoice'
        ? isContinuation
          ? isTaxInvoice
            ? 'OFFICIAL TAX INVOICE (CONT.)'
            : 'OFFICIAL INVOICE (CONT.)'
          : isTaxInvoice
          ? 'OFFICIAL TAX INVOICE'
          : 'OFFICIAL INVOICE'
        : isContinuation
        ? 'OFFICIAL RECEIPT (CONT.)'
        : 'OFFICIAL RECEIPT';

    drawRightAlignedText(page, titleLabel, rightEdge, logoTopY - 12, fontBold, 13, navy);
    drawRightAlignedText(page, opts.docNumber, rightEdge, logoTopY - 28, fontMonoBold, 10.5, ink);

    const upperStatus = opts.statusLabel.toUpperCase();
    const isPositive = upperStatus === 'PAID' || upperStatus === 'CONFIRMED';
    const isWarn = upperStatus === 'ISSUED';
    const pillBg = isPositive ? emeraldBg : isWarn ? amberBg : neutralBg;
    const pillFg = isPositive ? emeraldText : isWarn ? amberText : muted;
    const pillTextW = fontBold.widthOfTextAtSize(upperStatus, 7.5);
    const pillW = pillTextW + 16;
    page.drawRectangle({
      x: rightEdge - pillW,
      y: logoTopY - 47,
      width: pillW,
      height: 15,
      color: pillBg,
    });
    page.drawText(upperStatus, {
      x: rightEdge - pillW + 8,
      y: logoTopY - 42.5,
      size: 7.5,
      font: fontBold,
      color: pillFg,
    });

    // Header bottom divider
    page.drawLine({
      start: { x: margin, y: pageHeight - 86 },
      end: { x: rightEdge, y: pageHeight - 86 },
      thickness: 1,
      color: border,
    });

    // 3. Dark #141418 Footer Band matching website & emails
    page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: 56, color: darkFooter });
    page.drawRectangle({ x: 0, y: 56, width: pageWidth, height: 2, color: indigo });

    page.drawText('BesideShop, a product of the BesideBanq group.', {
      x: margin,
      y: 34,
      size: 9,
      font: fontBold,
      color: white,
    });
    page.drawText(
      'Lines marked Estimate (freight and Nigerian tariff-code clearing) are confirmed with partners before dispatch.',
      {
        x: margin,
        y: 18,
        size: 7.5,
        font: fontRegular,
        color: footerMuted,
      }
    );
    drawRightAlignedText(page, 'sales@besideshop.org', rightEdge, 34, fontBold, 8.5, cyan);
    drawRightAlignedText(page, 'besideshop.org', rightEdge, 18, fontRegular, 8, footerMuted);
  };

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  drawChrome(page, false);
  let y = pageHeight - 104;

  // Two-column metadata section
  const cardGap = 14;
  const leftCardW = contentWidth * 0.54;
  const rightCardW = contentWidth - leftCardW - cardGap;
  const cardH = 106;
  const cardBottomY = y - cardH;

  // Left Card: Billed To
  page.drawRectangle({
    x: margin,
    y: cardBottomY,
    width: leftCardW,
    height: cardH,
    color: softBg,
    borderColor: border,
    borderWidth: 1,
  });
  page.drawRectangle({ x: margin, y: cardBottomY, width: 3.5, height: cardH, color: indigo });

  page.drawText('BILLED TO (BUYER)', {
    x: margin + 14,
    y: y - 15,
    size: 7.5,
    font: fontBold,
    color: indigo,
  });
  page.drawText(safePdfText(opts.organizationName || opts.customerName, 44), {
    x: margin + 14,
    y: y - 30,
    size: 10.6,
    font: fontBold,
    color: ink,
  });
  page.drawText(safePdfText(opts.customerEmail, 48), {
    x: margin + 14,
    y: y - 43,
    size: 8.2,
    font: fontRegular,
    color: muted,
  });

  let nextLeftY = y - 55;
  if (opts.buyerTaxId) {
    page.drawText(safePdfText(`Buyer Tax ID: ${opts.buyerTaxId}`, 44), {
      x: margin + 14,
      y: nextLeftY,
      size: 8.1,
      font: fontMonoBold,
      color: ink,
    });
    nextLeftY -= 12;
  }

  const deliveryText = `Address: ${
    opts.buyerAddress ||
    `${opts.deliveryCity}${opts.deliveryAddress ? `, ${opts.deliveryAddress}` : ''}`
  }`;
  const deliveryLines = wrapText(deliveryText, fontRegular, 8.1, leftCardW - 24, 2);
  deliveryLines.forEach((line, idx) => {
    page.drawText(line, {
      x: margin + 14,
      y: nextLeftY - idx * 10.5,
      size: 8.1,
      font: fontRegular,
      color: muted,
    });
  });
  if (opts.supplierAddress) {
    page.drawText(safePdfText(`Supplier Office: ${opts.supplierAddress}`, 52), {
      x: margin + 14,
      y: cardBottomY + 7,
      size: 7.3,
      font: fontRegular,
      color: muted,
    });
  }

  // Right Card: Order & Document Details
  const rightCardX = margin + leftCardW + cardGap;
  const rightCardEdge = rightCardX + rightCardW - 12;
  page.drawRectangle({
    x: rightCardX,
    y: cardBottomY,
    width: rightCardW,
    height: cardH,
    color: softBg,
    borderColor: border,
    borderWidth: 1,
  });

  const metaRows: Array<{ k: string; v: string; mono?: boolean }> = [
    { k: 'Order Ref', v: opts.orderReference, mono: true },
    {
      k: 'Shipping',
      v: SHIPPING_LABELS[opts.shippingMode] || opts.shippingMode.toUpperCase(),
    },
    { k: 'Issued', v: formatDateAscii(opts.issuedAt) },
    opts.kind === 'invoice'
      ? {
          k: 'Supply / Due',
          v: `${opts.supplyDate || opts.issuedAt.slice(0, 10)} | Type ${opts.invoiceTypeCode || '380'}`,
          mono: true,
        }
      : { k: 'Transfer Ref', v: opts.transferReference || 'Verified bank transfer', mono: true },
  ];

  metaRows.forEach((row, idx) => {
    const rowY = y - 18 - idx * 19;
    page.drawText(row.k, {
      x: rightCardX + 12,
      y: rowY,
      size: 7.8,
      font: fontBold,
      color: muted,
    });
    drawRightAlignedText(
      page,
      safePdfText(row.v, 30),
      rightCardEdge,
      rowY,
      row.mono ? fontMonoBold : fontRegular,
      8.2,
      ink
    );
  });

  y = cardBottomY - 24;

  // Table Section Heading
  page.drawText(
    opts.kind === 'invoice' ? 'ITEMISED QUOTATION BREAKDOWN' : 'ACCEPTED ORDER BREAKDOWN',
    {
      x: margin,
      y,
      size: 9.5,
      font: fontBold,
      color: navy,
    }
  );
  y -= 14;

  const qtyColRightX = margin + 300;
  const unitPriceColRightX = margin + 402;
  const amountColRightX = rightEdge - 10;

  const drawTableHeader = (targetPage: PDFPage, topY: number): number => {
    targetPage.drawRectangle({
      x: margin,
      y: topY - 22,
      width: contentWidth,
      height: 22,
      color: navy,
    });
    targetPage.drawText('DESCRIPTION', {
      x: margin + 10,
      y: topY - 14.5,
      size: 8,
      font: fontBold,
      color: white,
    });
    drawRightAlignedText(targetPage, 'QTY', qtyColRightX, topY - 14.5, fontBold, 8, white);
    drawRightAlignedText(targetPage, 'UNIT PRICE', unitPriceColRightX, topY - 14.5, fontBold, 8, white);
    drawRightAlignedText(targetPage, 'AMOUNT', amountColRightX, topY - 14.5, fontBold, 8, white);
    return topY - 22;
  };

  y = drawTableHeader(page, y);

  const productLineCount = opts.lines.filter((l) => l.line_type === 'product').length;

  // Itemised Rows: DESCRIPTION | QTY | UNIT PRICE | AMOUNT (with subtle inline Estimate note only when estimated)
  for (let i = 0; i < opts.lines.length; i++) {
    const line = opts.lines[i];
    const isEstimate = line.pricing_kind === 'estimate';
    const typeLabel = LINE_TYPE_LABELS[line.line_type || ''] || '';
    const subParts: string[] = [];
    if (isEstimate) {
      subParts.push(typeLabel ? `${typeLabel} (Estimate)` : 'Estimate');
    }
    if (line.notes) {
      subParts.push(line.notes);
    }
    const combinedNote = subParts.join(' - ');

    const titleLines = wrapText(line.label || 'Item', fontBold, 8.8, 224, 2);
    const noteLines = combinedNote ? wrapText(combinedNote, fontRegular, 7.5, 224, 2) : [];
    const rowH = Math.max(26, 10 + titleLines.length * 11 + noteLines.length * 9.5 + 6);

    if (y - rowH < 96) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      drawChrome(page, true);
      y = drawTableHeader(page, pageHeight - 104);
    }

    const rowBottom = y - rowH;
    if (i % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: rowBottom,
        width: contentWidth,
        height: rowH,
        color: softBg,
      });
    }

    let textY = y - 13;
    for (const tl of titleLines) {
      page.drawText(tl, { x: margin + 10, y: textY, size: 8.8, font: fontBold, color: ink });
      textY -= 11;
    }
    for (const nl of noteLines) {
      page.drawText(nl, {
        x: margin + 10,
        y: textY,
        size: 7.5,
        font: fontRegular,
        color: isEstimate ? amberText : muted,
      });
      textY -= 9.5;
    }

    const lineAmountMinor = line.amount_minor ?? 0;
    const lineCurrency = line.currency || opts.currency;
    let qtyNum = 1;
    let qtyDisplay = '1';

    if (typeof line.quantity === 'number' && line.quantity > 0) {
      qtyNum = line.quantity;
      qtyDisplay = line.unit
        ? `${line.quantity.toLocaleString('en-US')} ${line.unit}`
        : line.quantity.toLocaleString('en-US');
    } else if (
      line.line_type === 'product' &&
      productLineCount === 1 &&
      opts.requestQuantity &&
      opts.requestQuantity > 0
    ) {
      qtyNum = opts.requestQuantity;
      qtyDisplay = opts.requestUnit
        ? `${opts.requestQuantity.toLocaleString('en-US')} ${opts.requestUnit}`
        : opts.requestQuantity.toLocaleString('en-US');
    }

    const unitPriceMinor = qtyNum > 0 ? Math.round(lineAmountMinor / qtyNum) : lineAmountMinor;

    drawRightAlignedText(page, qtyDisplay, qtyColRightX, y - 14, fontRegular, 8.2, ink);
    drawRightAlignedText(
      page,
      formatMoneyAscii(unitPriceMinor, lineCurrency),
      unitPriceColRightX,
      y - 14,
      fontMono,
      8.2,
      muted
    );
    drawRightAlignedText(
      page,
      formatMoneyAscii(lineAmountMinor, lineCurrency),
      amountColRightX,
      y - 14,
      fontMonoBold,
      8.8,
      ink
    );

    page.drawLine({
      start: { x: margin, y: rowBottom },
      end: { x: rightEdge, y: rowBottom },
      thickness: 0.6,
      color: border,
    });

    y = rowBottom;
  }

  // Ensure enough room for tax summary + total + bank/verification card above footer
  if (y < 275) {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
    drawChrome(page, true);
    y = pageHeight - 110;
  }

  y -= 14;

  // Executive Total Summary Box (right-aligned navy card with cyan left accent)
  const totalBoxW = 258;
  const totalBoxX = rightEdge - totalBoxW;

  if (opts.kind === 'invoice') {
    const netSubtotal = opts.subtotalMinor ?? opts.totalMinor;
    const vatBps = opts.vatRateBps ?? 0;
    const vatAmt = opts.vatAmountMinor ?? 0;

    // Show Net Taxable Subtotal & Nigeria VAT lines ONLY when VAT is enabled (> 0%)
    if (vatBps > 0) {
      const vatPctLabel = `${(vatBps / 100).toFixed(vatBps % 100 === 0 ? 0 : 2)}%`;

      page.drawText('Net Taxable Subtotal:', {
        x: totalBoxX + 12,
        y: y - 4,
        size: 8.4,
        font: fontRegular,
        color: muted,
      });
      drawRightAlignedText(
        page,
        formatMoneyAscii(netSubtotal, opts.currency),
        rightEdge - 12,
        y - 4,
        fontMonoBold,
        8.6,
        ink
      );
      y -= 15;

      page.drawText(`Nigeria VAT (${vatPctLabel} | Cat ${opts.vatCategoryCode || 'S'}):`, {
        x: totalBoxX + 12,
        y: y - 4,
        size: 8.4,
        font: fontRegular,
        color: muted,
      });
      drawRightAlignedText(
        page,
        formatMoneyAscii(vatAmt, opts.currency),
        rightEdge - 12,
        y - 4,
        fontMonoBold,
        8.6,
        ink
      );
      y -= 16;
    }

    if (opts.nrsIrn) {
      page.drawText(`NRS IRN: ${safePdfText(opts.nrsIrn, 38)}`, {
        x: margin,
        y: y + 12,
        size: 8,
        font: fontMonoBold,
        color: emeraldText,
      });
      if (opts.nrsCsid) {
        page.drawText(`NRS CSID: ${safePdfText(opts.nrsCsid, 42)}`, {
          x: margin,
          y: y - 1,
          size: 7.4,
          font: fontMono,
          color: muted,
        });
      }
    }
  }

  const showOrderTotalAbove =
    opts.kind === 'receipt' && opts.orderTotalMinor > 0 && opts.orderTotalMinor !== opts.totalMinor;

  if (showOrderTotalAbove) {
    page.drawText('Order Total:', {
      x: totalBoxX + 12,
      y: y - 4,
      size: 8.5,
      font: fontRegular,
      color: muted,
    });
    drawRightAlignedText(
      page,
      formatMoneyAscii(opts.orderTotalMinor, opts.currency),
      rightEdge - 12,
      y - 4,
      fontMonoBold,
      9,
      ink
    );
    y -= 16;
  }

  const totalBoxH = 40;
  page.drawRectangle({
    x: totalBoxX,
    y: y - totalBoxH,
    width: totalBoxW,
    height: totalBoxH,
    color: navy,
  });
  page.drawRectangle({
    x: totalBoxX,
    y: y - totalBoxH,
    width: 4,
    height: totalBoxH,
    color: cyan,
  });

  page.drawText(
    opts.kind === 'invoice' ? 'TOTAL DUE' : 'CONFIRMED PAID',
    {
      x: totalBoxX + 14,
      y: y - 16,
      size: 8,
      font: fontBold,
      color: cyan,
    }
  );
  drawRightAlignedText(
    page,
    formatMoneyAscii(opts.totalMinor, opts.currency),
    rightEdge - 14,
    y - 28,
    fontBold,
    13,
    white
  );

  y -= totalBoxH + 22;

  // Bottom Official Card: Bank Transfer Instructions (Invoice) or Verification Seal (Receipt)
  if (opts.kind === 'invoice') {
    const bankBoxH = 104;
    const bankBottom = y - bankBoxH;
    page.drawRectangle({
      x: margin,
      y: bankBottom,
      width: contentWidth,
      height: bankBoxH,
      color: tintBg,
      borderColor: indigo,
      borderWidth: 1,
    });
    page.drawRectangle({ x: margin, y: bankBottom, width: 4, height: bankBoxH, color: navy });

    page.drawText('OFFICIAL BANK TRANSFER INSTRUCTIONS', {
      x: margin + 16,
      y: y - 18,
      size: 9,
      font: fontBold,
      color: navy,
    });

    const col1X = margin + 16;
    const col2X = margin + contentWidth * 0.52;

    page.drawText('Bank Name', { x: col1X, y: y - 36, size: 7.5, font: fontBold, color: muted });
    page.drawText(safePdfText(opts.bankName || 'See portal', 44), {
      x: col1X,
      y: y - 49,
      size: 10,
      font: fontBold,
      color: ink,
    });

    page.drawText('Account Name', { x: col2X, y: y - 36, size: 7.5, font: fontBold, color: muted });
    page.drawText(safePdfText(opts.accountName || 'See portal', 42), {
      x: col2X,
      y: y - 49,
      size: 10,
      font: fontBold,
      color: ink,
    });

    page.drawText('Account Number', {
      x: col1X,
      y: y - 68,
      size: 7.5,
      font: fontBold,
      color: muted,
    });
    page.drawText(safePdfText(opts.accountNumber || 'See portal', 30), {
      x: col1X,
      y: y - 82,
      size: 11.5,
      font: fontMonoBold,
      color: navy,
    });

    page.drawText('Required Transfer Narration / Reference', {
      x: col2X,
      y: y - 68,
      size: 7.5,
      font: fontBold,
      color: muted,
    });
    page.drawText(safePdfText(opts.paymentReference || opts.orderReference, 32), {
      x: col2X,
      y: y - 82,
      size: 10.5,
      font: fontMonoBold,
      color: indigo,
    });

    page.drawText(
      'After transfer, upload your receipt in your BesideShop portal. Purchasing begins only after Finance confirms cleared funds.',
      {
        x: col1X,
        y: bankBottom + 7,
        size: 7.6,
        font: fontRegular,
        color: muted,
      }
    );
  } else {
    const recBoxH = 82;
    const recBottom = y - recBoxH;
    page.drawRectangle({
      x: margin,
      y: recBottom,
      width: contentWidth,
      height: recBoxH,
      color: emeraldBg,
      borderColor: emeraldBorder,
      borderWidth: 1,
    });
    page.drawRectangle({ x: margin, y: recBottom, width: 4, height: recBoxH, color: emeraldText });

    page.drawText('PAYMENT VERIFIED BY BESIDESHOP FINANCE', {
      x: margin + 16,
      y: y - 19,
      size: 9,
      font: fontBold,
      color: emeraldText,
    });
    page.drawText(
      `Cleared funds of ${formatMoneyAscii(opts.totalMinor, opts.currency)} were matched on the corporate settlement statement.`,
      {
        x: margin + 16,
        y: y - 37,
        size: 9.2,
        font: fontRegular,
        color: ink,
      }
    );
    page.drawText(
      `Verified: ${formatDateAscii(opts.confirmedAt || opts.issuedAt)}  |  Transfer Ref: ${safePdfText(
        opts.transferReference || opts.orderReference,
        40
      )}`,
      {
        x: margin + 16,
        y: y - 53,
        size: 8.3,
        font: fontMono,
        color: emeraldText,
      }
    );
    if (opts.reviewNotes) {
      page.drawText(`Finance Note: ${safePdfText(opts.reviewNotes, 95)}`, {
        x: margin + 16,
        y: y - 68,
        size: 8,
        font: fontRegular,
        color: muted,
      });
    }
  }

  return pdfDoc.save();
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req.headers.get('origin'), Deno.env.get('ALLOWED_ORIGINS'));

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Missing bearer token' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME') ?? '';
    const apiKey = Deno.env.get('CLOUDINARY_API_KEY') ?? '';
    const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET') ?? '';

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey || !cloudName || !apiKey || !apiSecret) {
      return new Response(JSON.stringify({ error: 'Document service is not configured' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    if (authErr || !authData.user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = (await req.json()) as GenerateDocBody;
    if ((body.kind !== 'invoice' && body.kind !== 'receipt') || !body.recordId) {
      return new Response(JSON.stringify({ error: 'Invalid document request' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const table = body.kind === 'invoice' ? 'invoices' : 'receipts';
    const purpose = body.kind === 'invoice' ? 'invoice_pdf' : 'receipt_pdf';

    // Step 1: Verify RLS access under caller's JWT (customer A can never access customer B's document)
    const { data: docRow, error: docErr } = await userClient
      .from(table)
      .select('*')
      .eq('id', body.recordId)
      .maybeSingle();

    if (docErr || !docRow) {
      return new Response(JSON.stringify({ error: 'Document not found or not accessible' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    let allowRegenerate = false;
    if (body.forceRegenerate) {
      const { data: staffRow } = await userClient
        .from('staff')
        .select('role, is_active')
        .eq('user_id', authData.user.id)
        .eq('is_active', true)
        .maybeSingle();
      allowRegenerate = Boolean(
        staffRow && ['owner', 'admin', 'finance'].includes(staffRow.role)
      );
    }

    let publicId: string | null = allowRegenerate ? null : docRow.cloudinary_public_id ?? null;

    // Step 2: Generate & upload branded PDF privately to Cloudinary if not cached yet
    if (!publicId) {
      const adminClient = createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false },
      });

      const { data: orderRow, error: orderErr } = await adminClient
        .from('orders')
        .select('*')
        .eq('id', docRow.order_id)
        .single();

      if (orderErr || !orderRow) {
        return new Response(JSON.stringify({ error: 'Order record not found for document' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const [
        { data: profileRow },
        { data: orgRow },
        { data: paymentRow },
        { data: taxProfile },
        { data: reqItems },
      ] = await Promise.all([
        adminClient.from('profiles').select('full_name, email').eq('id', orderRow.user_id).maybeSingle(),
        orderRow.organization_id
          ? adminClient
              .from('organizations')
              .select('legal_name, tin, billing_address')
              .eq('id', orderRow.organization_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        body.kind === 'receipt'
          ? adminClient
              .from('payments')
              .select('transfer_reference, reviewed_at, review_notes')
              .eq('id', docRow.payment_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        adminClient
          .from('company_tax_profiles')
          .select('*')
          .eq('is_active', true)
          .limit(1)
          .maybeSingle(),
        adminClient
          .from('request_items')
          .select('quantity, unit')
          .eq('request_id', orderRow.request_id)
          .order('created_at', { ascending: true })
          .limit(1),
      ]);

      const primaryReqItem = Array.isArray(reqItems) ? reqItems[0] : null;

      const docNumber =
        body.kind === 'invoice' ? String(docRow.invoice_number) : String(docRow.receipt_number);

      const pdfBytes = await buildOfficialPdf({
        kind: body.kind,
        docNumber,
        statusLabel: body.kind === 'invoice' ? String(docRow.status).toUpperCase() : 'CONFIRMED',
        issuedAt: body.kind === 'invoice' ? docRow.created_at : docRow.issued_at || docRow.created_at,
        dueAt: body.kind === 'invoice' ? docRow.due_at : null,
        orderReference: orderRow.reference,
        orderTotalMinor: orderRow.snapshot_total_minor,
        deliveryCity: orderRow.delivery_city,
        deliveryAddress: orderRow.delivery_address,
        shippingMode: orderRow.shipping_mode,
        customerName: profileRow?.full_name?.trim() || profileRow?.email || 'BesideShop Customer',
        customerEmail: profileRow?.email || '',
        organizationName:
          (body.kind === 'invoice' ? docRow.buyer_legal_name : null) || orgRow?.legal_name || null,
        currency: docRow.currency,
        totalMinor: body.kind === 'invoice' ? docRow.total_minor : docRow.amount_minor,
        subtotalMinor: body.kind === 'invoice' ? docRow.subtotal_minor ?? docRow.total_minor : undefined,
        vatRateBps: body.kind === 'invoice' ? docRow.vat_rate_bps ?? 0 : undefined,
        vatAmountMinor: body.kind === 'invoice' ? docRow.vat_amount_minor ?? 0 : undefined,
        vatCategoryCode: body.kind === 'invoice' ? docRow.vat_category_code ?? 'E' : undefined,
        invoiceTypeCode: body.kind === 'invoice' ? docRow.invoice_type_code ?? '380' : undefined,
        supplyDate: body.kind === 'invoice' ? docRow.supply_date ?? null : null,
        supplierLegalName:
          (body.kind === 'invoice' ? docRow.supplier_legal_name : null) ||
          taxProfile?.legal_name ||
          'BesideShop (BesideBanq Group)',
        supplierTaxId:
          (body.kind === 'invoice' ? docRow.supplier_tax_id : null) || taxProfile?.nrs_tax_id || null,
        supplierCacNumber:
          (body.kind === 'invoice' ? docRow.supplier_cac_number : null) ||
          taxProfile?.cac_rc_number ||
          null,
        supplierAddress:
          (body.kind === 'invoice' ? docRow.supplier_address : null) ||
          taxProfile?.registered_address ||
          null,
        buyerTaxId: (body.kind === 'invoice' ? docRow.buyer_tax_id : null) || orgRow?.tin || null,
        buyerAddress:
          (body.kind === 'invoice' ? docRow.buyer_address : null) || orgRow?.billing_address || null,
        nrsIrn: body.kind === 'invoice' ? docRow.nrs_irn ?? null : null,
        nrsCsid: body.kind === 'invoice' ? docRow.nrs_csid ?? null : null,
        nrsClearanceStatus: body.kind === 'invoice' ? docRow.nrs_clearance_status ?? 'ready' : null,
        requestQuantity: primaryReqItem?.quantity ?? null,
        requestUnit: primaryReqItem?.unit ?? null,
        lines: Array.isArray(orderRow.snapshot_lines) ? (orderRow.snapshot_lines as SnapshotLine[]) : [],
        bankName: body.kind === 'invoice' ? docRow.bank_name : null,
        accountName: body.kind === 'invoice' ? docRow.account_name : null,
        accountNumber: body.kind === 'invoice' ? docRow.account_number : null,
        paymentReference: body.kind === 'invoice' ? docRow.payment_reference : null,
        transferReference: paymentRow?.transfer_reference ?? null,
        confirmedAt: paymentRow?.reviewed_at ?? null,
        reviewNotes: paymentRow?.review_notes ?? null,
      });

      const filename = `${docNumber.replace(/[^a-zA-Z0-9_-]/g, '')}.pdf`;
      const signedUpload = await createSignedUploadPayload({
        cloudName,
        apiKey,
        apiSecret,
        purpose,
        recordId: orderRow.id,
        filename,
        mimeType: 'application/pdf',
        byteSize: pdfBytes.byteLength,
      });

      const formData = new FormData();
      formData.append('file', new Blob([pdfBytes], { type: 'application/pdf' }), filename);
      formData.append('api_key', signedUpload.apiKey);
      formData.append('timestamp', String(signedUpload.timestamp));
      formData.append('signature', signedUpload.signature);
      formData.append('folder', signedUpload.folder);
      formData.append('public_id', signedUpload.publicId);
      formData.append('type', signedUpload.type);
      formData.append('allowed_formats', signedUpload.allowedFormats);

      const uploadResp = await fetch(signedUpload.uploadUrl, {
        method: 'POST',
        body: formData,
      });

      if (!uploadResp.ok) {
        const errText = await uploadResp.text().catch(() => '');
        return new Response(
          JSON.stringify({
            error: `Unable to store official PDF (${uploadResp.status})${errText ? `: ${errText.slice(0, 140)}` : ''}`,
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const uploadedJson = (await uploadResp.json()) as { public_id?: string };
      if (!uploadedJson.public_id) {
        return new Response(JSON.stringify({ error: 'PDF upload returned no asset ID' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      publicId = uploadedJson.public_id;

      await adminClient
        .from(table)
        .update({
          storage_provider: 'cloudinary',
          cloudinary_public_id: publicId,
          cloudinary_resource_type: 'raw',
          cloudinary_delivery_type: 'authenticated',
        })
        .eq('id', docRow.id);
    }

    // Step 3: Return short-lived (5-minute) signed private download URL
    const signedDownload = await buildCloudinaryPrivateDownloadUrl({
      cloudName,
      apiKey,
      apiSecret,
      publicId,
      resourceType: 'raw',
      attachment: Boolean(body.asAttachment),
      ttlSeconds: 300,
    });

    return new Response(JSON.stringify(signedDownload), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate official PDF';
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
