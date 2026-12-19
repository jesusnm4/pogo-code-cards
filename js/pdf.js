/**
 * Zero-dependency Vector PDF 1.4 Generator for Double-Sided Promo Card Sheets.
 * Embeds the front card artwork once as a 350-DPI /DCTDecode XObject and draws all
 * QR codes, typography, reward motifs, and trim marks as crisp vector PDF primitives.
 */

import { encodeQR } from './qrcode.js';
import { computeSheetGeometry, paginateSheets } from './layout.js';

const asciiEncoder = new TextEncoder();

class PdfByteBuilder {
  constructor() {
    this.chunks = [];
    this.byteLength = 0;
  }

  writeAscii(str) {
    const bytes = asciiEncoder.encode(str);
    this.chunks.push(bytes);
    this.byteLength += bytes.length;
  }

  writeBytes(uint8) {
    this.chunks.push(uint8);
    this.byteLength += uint8.byteLength;
  }

  toUint8Array() {
    const out = new Uint8Array(this.byteLength);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }
}

// Basic CP1252 / WinAnsi mapping for accented Latin characters (Pokémon, Código, etc.)
const UNICODE_TO_WINANSI = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84],
  [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02c6, 0x88],
  [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c],
  [0x017d, 0x8e], [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93],
  [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b],
  [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);

function pdfEscapeString(text) {
  let out = '(';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    let byte = 0x3f; // '?'
    if (code >= 0x20 && code <= 0x7e) {
      byte = code;
    } else if (code >= 0xa0 && code <= 0xff) {
      byte = code;
    } else if (UNICODE_TO_WINANSI.has(code)) {
      byte = UNICODE_TO_WINANSI.get(code);
    }

    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) {
      out += '\\' + String.fromCharCode(byte);
    } else if (byte < 0x20 || byte > 0x7e) {
      out += '\\' + byte.toString(8).padStart(3, '0');
    } else {
      out += String.fromCharCode(byte);
    }
  }
  out += ')';
  return out;
}

// Approximate Helvetica glyph widths (per 1000 units) for accurate word-wrapping & centering
function measureHelvetica(str, fontSize) {
  let units = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if ('ijlI1.,:;|! '.includes(ch)) units += 278;
    else if ('ftJr()-'.includes(ch)) units += 333;
    else if ('sckvxyz?'.includes(ch)) units += 500;
    else if ('mwMW@%'.includes(ch)) units += 833;
    else if (ch >= 'A' && ch <= 'Z') units += 680;
    else units += 556;
  }
  return (units / 1000) * fontSize;
}

function wrapTextLines(text, maxWidthPt, fontSize, maxLines = 5) {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (measureHelvetica(candidate, fontSize) <= maxWidthPt) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

const fmt = (n) => Number(n).toFixed(3).replace(/\.?0+$/, '');

/**
 * Draw outer margin guillotine crop marks around the card grid
 */
function drawOuterCropMarksPdf(ops, slots, geom) {
  if (!slots.length) return;
  const pageH = geom.paper.heightPt;
  const xEdges = new Set();
  const yEdges = new Set();

  for (const s of slots) {
    xEdges.add(Number(s.xPt.toFixed(2)));
    xEdges.add(Number((s.xPt + s.widthPt).toFixed(2)));
    yEdges.add(Number(s.yPt.toFixed(2)));
    yEdges.add(Number((s.yPt + s.heightPt).toFixed(2)));
  }

  const minX = Math.min(...xEdges);
  const maxX = Math.max(...xEdges);
  const minY = Math.min(...yEdges);
  const maxY = Math.max(...yEdges);

  const markGap = 5;
  const markLen = 11;

  ops.push('q');
  ops.push('0.52 0.55 0.59 RG');
  ops.push('0.45 w');

  for (const x of xEdges) {
    // Top ticks
    const topStart = pageH - Math.max(2, minY - markGap);
    const topEnd = pageH - Math.max(2, minY - markGap - markLen);
    ops.push(`${fmt(x)} ${fmt(topStart)} m ${fmt(x)} ${fmt(topEnd)} l S`);

    // Bottom ticks
    const botStart = pageH - Math.min(pageH - 2, maxY + markGap);
    const botEnd = pageH - Math.min(pageH - 2, maxY + markGap + markLen);
    ops.push(`${fmt(x)} ${fmt(botStart)} m ${fmt(x)} ${fmt(botEnd)} l S`);
  }

  for (const y of yEdges) {
    const pdfY = pageH - y;
    // Left ticks
    const leftStart = Math.max(2, minX - markGap);
    const leftEnd = Math.max(2, minX - markGap - markLen);
    ops.push(`${fmt(leftStart)} ${fmt(pdfY)} m ${fmt(leftEnd)} ${fmt(pdfY)} l S`);

    // Right ticks
    const rightStart = Math.min(geom.paper.widthPt - 2, maxX + markGap);
    const rightEnd = Math.min(geom.paper.widthPt - 2, maxX + markGap + markLen);
    ops.push(`${fmt(rightStart)} ${fmt(pdfY)} m ${fmt(rightEnd)} ${fmt(pdfY)} l S`);
  }

  ops.push('Q');
}

function drawBackScissorGridPdf(ops, slots, activeCount, geom) {
  const pageH = geom.paper.heightPt;
  ops.push('q');
  ops.push('0.76 0.79 0.82 RG');
  ops.push('0.4 w');
  ops.push('[3 3] 0 d');
  for (let i = 0; i < activeCount; i++) {
    const s = slots[i];
    const pdfY = pageH - s.yPt - s.heightPt;
    ops.push(`${fmt(s.xPt)} ${fmt(pdfY)} ${fmt(s.widthPt)} ${fmt(s.heightPt)} re S`);
  }
  ops.push('Q');
}

function buildFrontPageStream(geom, activeCount, fillAllFronts, cutGuideMode, hasImage) {
  const ops = [];
  const pageH = geom.paper.heightPt;
  const count = fillAllFronts ? geom.cardsPerSheet : activeCount;

  if (cutGuideMode === 'crop-marks') {
    drawOuterCropMarksPdf(ops, geom.frontSlots, geom);
  }

  for (let i = 0; i < count; i++) {
    const slot = geom.frontSlots[i];
    const pdfY = pageH - slot.yPt - slot.heightPt;
    if (hasImage) {
      ops.push('q');
      ops.push(`${fmt(slot.widthPt)} 0 0 ${fmt(slot.heightPt)} ${fmt(slot.xPt)} ${fmt(pdfY)} cm`);
      ops.push('/ImFront Do');
      ops.push('Q');
    } else {
      ops.push('q');
      ops.push('0.95 0.96 0.97 rg');
      ops.push(`${fmt(slot.xPt)} ${fmt(pdfY)} ${fmt(slot.widthPt)} ${fmt(slot.heightPt)} re f`);
      ops.push('Q');
    }
  }

  return ops.join('\n');
}

function buildBackPageStream(geom, items, options) {
  const {
    backText = 'Scan this QR code to redeem automatically, or enter code:',
    showPrintedCode = true,
    cutGuideMode = 'crop-marks',
  } = options;

  const ops = [];
  const pageH = geom.paper.heightPt;

  if (cutGuideMode === 'crop-marks') {
    drawOuterCropMarksPdf(ops, geom.backSlots, geom);
  } else if (cutGuideMode === 'scissor-lines') {
    drawBackScissorGridPdf(ops, geom.backSlots, items.length, geom);
  }

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const slot = geom.backSlots[i];
    const { xPt: cx, yPt: cy, widthPt: cw, heightPt: ch } = slot;

    const padX = Math.max(9, cw * 0.055);
    const topSafe = 9;
    const botSafe = 9;
    const innerH = ch - topSafe - botSafe;

    // QR box on the right
    const qrBox = Math.min(innerH, cw * 0.37);
    const qrX = cx + cw - padX - qrBox;
    const qrY = cy + topSafe + (innerH - qrBox) / 2;

    const qr = encodeQR(item.url);
    const quietModules = 4;
    const totalModules = qr.size + quietModules * 2;
    const modPt = qrBox / totalModules;

    // White quiet zone under QR
    ops.push('q');
    ops.push('1 1 1 rg');
    ops.push(`${fmt(qrX)} ${fmt(pageH - qrY - qrBox)} ${fmt(qrBox)} ${fmt(qrBox)} re f`);
    ops.push('0.04 0.04 0.05 rg');

    // Merge horizontal dark runs per QR row
    for (let r = 0; r < qr.size; r++) {
      const rowArr = qr.modules[r];
      let c = 0;
      const modTopY = qrY + (r + quietModules) * modPt;
      const pdfModY = pageH - modTopY - modPt;
      while (c < qr.size) {
        if (rowArr[c] === 1) {
          let end = c + 1;
          while (end < qr.size && rowArr[end] === 1) end++;
          const rx = qrX + (c + quietModules) * modPt;
          const rw = (end - c) * modPt;
          ops.push(`${fmt(rx)} ${fmt(pdfModY)} ${fmt(rw)} ${fmt(modPt)} re f`);
          c = end;
        } else {
          c++;
        }
      }
    }
    ops.push('Q');

    // Left column: Instruction text + Printed code badge
    const leftX = cx + padX;
    const leftW = Math.max(40, qrX - leftX - 7);
    const isLargeCard = cw >= 220;

    const copyFontSize = isLargeCard ? 8.4 : 7.0;
    const copyLineHeight = copyFontSize * 1.3;
    const lines = wrapTextLines(backText, leftW - 4, copyFontSize, 4);

    const codeText = item.code;
    // Courier-Bold has fixed 600/1000 width per character
    const maxCodeFont = isLargeCard ? 9.6 : 8.0;
    const fittedCodeFont = Math.max(
      5.6,
      Math.min(maxCodeFont, (leftW - 10) / (Math.max(1, codeText.length) * 0.6))
    );
    const codeBoxH = showPrintedCode ? fittedCodeFont + 7.5 : 0;
    const gapCopyToCode = showPrintedCode && lines.length > 0 ? 5.5 : 0;

    const totalTextBlockH = lines.length * copyLineHeight + gapCopyToCode + codeBoxH;
    let cursorTopY = cy + topSafe + (innerH - totalTextBlockH) / 2;

    // Draw wrapped instruction lines centered in left column
    if (lines.length > 0) {
      ops.push('q');
      ops.push('0.08 0.09 0.10 rg');
      for (let l = 0; l < lines.length; l++) {
        const lineStr = lines[l];
        const lineW = measureHelvetica(lineStr, copyFontSize);
        const tx = leftX + Math.max(0, (leftW - lineW) / 2);
        const baselinePdfY = pageH - (cursorTopY + l * copyLineHeight + copyFontSize * 0.82);
        ops.push(`BT /F1 ${fmt(copyFontSize)} Tf ${fmt(tx)} ${fmt(baselinePdfY)} Td ${pdfEscapeString(lineStr)} Tj ET`);
      }
      ops.push('Q');
      cursorTopY += lines.length * copyLineHeight + gapCopyToCode;
    }

    // Draw monospace passcode box
    if (showPrintedCode) {
      const codeStrW = codeText.length * 0.6 * fittedCodeFont;
      const pillW = Math.min(leftW, Math.max(codeStrW + 10, leftW * 0.82));
      const pillX = leftX + (leftW - pillW) / 2;
      const pillPdfY = pageH - cursorTopY - codeBoxH;

      ops.push('q');
      ops.push('0.955 0.963 0.972 rg');
      ops.push('0.80 0.82 0.85 RG');
      ops.push('0.55 w');
      ops.push(`${fmt(pillX)} ${fmt(pillPdfY)} ${fmt(pillW)} ${fmt(codeBoxH)} re B`);

      const codeTx = leftX + Math.max(0, (leftW - codeStrW) / 2);
      const codeBaselineY = pillPdfY + (codeBoxH - fittedCodeFont * 0.56) / 2;
      ops.push('0.05 0.06 0.07 rg');
      ops.push(`BT /F2 ${fmt(fittedCodeFont)} Tf ${fmt(codeTx)} ${fmt(codeBaselineY)} Td ${pdfEscapeString(codeText)} Tj ET`);
      ops.push('Q');
    }
  }

  return ops.join('\n');
}

/**
 * Render an uploaded HTMLImageElement (or SVG image) onto an exact card-proportioned
 * 350-DPI JPEG Uint8Array so it embeds cleanly via PDF /DCTDecode once per document.
 */
export async function rasterizeFrontCardJpeg(imageElement, geom, fitMode = 'cover', zoom = 1) {
  if (!imageElement) return null;

  const dpi = 350;
  const pixelW = Math.max(300, Math.round(geom.cardWidthIn * dpi));
  const pixelH = Math.max(200, Math.round(geom.cardHeightIn * dpi));

  const canvas = document.createElement('canvas');
  canvas.width = pixelW;
  canvas.height = pixelH;
  const ctx = canvas.getContext('2d');

  // Solid white paper backing (prevents transparent PNGs turning black in JPEG)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pixelW, pixelH);

  const srcW = imageElement.naturalWidth || imageElement.width || pixelW;
  const srcH = imageElement.naturalHeight || imageElement.height || pixelH;

  const scaleBase =
    fitMode === 'contain'
      ? Math.min(pixelW / srcW, pixelH / srcH)
      : Math.max(pixelW / srcW, pixelH / srcH);

  const finalScale = scaleBase * Math.max(0.5, Math.min(2.5, Number(zoom) || 1));
  const drawW = srcW * finalScale;
  const drawH = srcH * finalScale;
  const dx = (pixelW - drawW) / 2;
  const dy = (pixelH - drawH) / 2;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imageElement, dx, dy, drawW, drawH);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
  const arrayBuf = await blob.arrayBuffer();
  return {
    bytes: new Uint8Array(arrayBuf),
    width: pixelW,
    height: pixelH,
  };
}

/**
 * Assemble the complete multi-page duplex PDF 1.4 binary Uint8Array.
 */
export function buildCardsPdfBytes({
  entries,
  geometry,
  frontJpeg, // { bytes: Uint8Array, width: number, height: number } | null
  options = {},
}) {
  const {
    pageOrder = 'duplex', // 'duplex' (Front 1, Back 1, Front 2, Back 2...) | 'single-front' (Front once, then Back 1..N)
    fillAllFronts = false,
    backText = 'Scan this QR code to redeem automatically, or enter code:',
    showPrintedCode = true,
    cutGuideMode = 'crop-marks',
  } = options;

  const sheets = paginateSheets(entries, geometry.cardsPerSheet);
  const objects = []; // index 0 unused; PDF object IDs are 1-based
  const allocId = () => {
    objects.push(null);
    return objects.length;
  };

  const catalogId = allocId();
  const pagesId = allocId();
  const fontSansId = allocId();
  const fontMonoId = allocId();
  const frontImgId = frontJpeg ? allocId() : null;

  objects[fontSansId - 1] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[fontMonoId - 1] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>';

  if (frontJpeg && frontImgId) {
    objects[frontImgId - 1] = {
      dict: `<< /Type /XObject /Subtype /Image /Width ${frontJpeg.width} /Height ${frontJpeg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${frontJpeg.bytes.byteLength} >>`,
      streamBytes: frontJpeg.bytes,
    };
  }

  const pageIds = [];
  const addPageWithStream = (contentStr) => {
    const streamBytes = asciiEncoder.encode(contentStr);
    const contentId = allocId();
    objects[contentId - 1] = {
      dict: `<< /Length ${streamBytes.byteLength} >>`,
      streamBytes,
    };

    const pageId = allocId();
    const xObjPart = frontImgId ? `/XObject << /ImFront ${frontImgId} 0 R >>` : '';
    objects[pageId - 1] =
      `<< /Type /Page /Parent ${pagesId} 0 R ` +
      `/MediaBox [0 0 ${fmt(geometry.paper.widthPt)} ${fmt(geometry.paper.heightPt)}] ` +
      `/Resources << /Font << /F1 ${fontSansId} 0 R /F2 ${fontMonoId} 0 R >> ${xObjPart} >> ` +
      `/Contents ${contentId} 0 R >>`;
    pageIds.push(pageId);
  };

  if (pageOrder === 'single-front') {
    const frontStream = buildFrontPageStream(
      geometry,
      geometry.cardsPerSheet,
      true,
      cutGuideMode,
      Boolean(frontImgId)
    );
    addPageWithStream(frontStream);
    for (const sheet of sheets) {
      const backStream = buildBackPageStream(geometry, sheet.items, {
        backText,
        showPrintedCode,
        cutGuideMode,
      });
      addPageWithStream(backStream);
    }
  } else {
    // Interleaved duplex pairs: Page 1 = Front Sheet 1, Page 2 = Back Sheet 1, ...
    for (const sheet of sheets) {
      const activeCount = sheet.items.length || geometry.cardsPerSheet;
      const frontStream = buildFrontPageStream(
        geometry,
        activeCount,
        fillAllFronts,
        cutGuideMode,
        Boolean(frontImgId)
      );
      addPageWithStream(frontStream);

      const backStream = buildBackPageStream(geometry, sheet.items, {
        backText,
        showPrintedCode,
        cutGuideMode,
      });
      addPageWithStream(backStream);
    }
  }

  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;

  // Serialize binary PDF 1.4
  const builder = new PdfByteBuilder();
  builder.writeAscii('%PDF-1.4\n');
  builder.writeBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // binary comment marker

  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    const objId = i + 1;
    offsets.push(builder.byteLength);
    const body = objects[i];
    builder.writeAscii(`${objId} 0 obj\n`);
    if (typeof body === 'string') {
      builder.writeAscii(`${body}\n`);
    } else {
      builder.writeAscii(`${body.dict}\nstream\n`);
      builder.writeBytes(body.streamBytes);
      builder.writeAscii('\nendstream\n');
    }
    builder.writeAscii('endobj\n');
  }

  const xrefOffset = builder.byteLength;
  builder.writeAscii(`xref\n0 ${objects.length + 1}\n`);
  builder.writeAscii('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    builder.writeAscii(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  builder.writeAscii(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return builder.toUint8Array();
}
