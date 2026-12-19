/**
 * Shared physical geometry for browser preview, CSS print, and native vector PDF export.
 * All internal coordinates are in PostScript/PDF points (1 inch = 72 pt, 1 mm = 72 / 25.4 pt).
 */

export const PT_PER_INCH = 72;
export const PT_PER_MM = 72 / 25.4;

export const PAPER_SIZES = {
  letter: {
    id: 'letter',
    label: 'US Letter (8.5 × 11 in)',
    shortLabel: 'US Letter',
    widthPt: 8.5 * PT_PER_INCH,   // 612 pt
    heightPt: 11 * PT_PER_INCH,   // 792 pt
    cssSize: 'letter portrait',
  },
  a4: {
    id: 'a4',
    label: 'A4 (210 × 297 mm)',
    shortLabel: 'A4',
    widthPt: 210 * PT_PER_MM,     // 595.276 pt
    heightPt: 297 * PT_PER_MM,     // 841.890 pt
    cssSize: 'A4 portrait',
  },
};

export const GRID_PRESETS = {
  '3x6-spaced': {
    id: '3x6-spaced',
    label: '18 per sheet · 3 × 6 spaced (Canva style)',
    shortLabel: '3 × 6 spaced',
    cols: 3,
    rows: 6,
    gapPt: 8.4,
    marginXPt: { letter: 30, a4: 26 },
    marginYPt: { letter: 33, a4: 36 },
  },
  '3x6-flush': {
    id: '3x6-flush',
    label: '18 per sheet · 3 × 6 flush (Print shop guillotine)',
    shortLabel: '3 × 6 flush',
    cols: 3,
    rows: 6,
    gapPt: 0,
    marginXPt: { letter: 36, a4: 29.638 },
    marginYPt: { letter: 36, a4: 45.945 },
  },
  '2x5-avery': {
    id: '2x5-avery',
    label: '10 per sheet · 2 × 5 business card (3.5 × 2 in / Avery 8371)',
    shortLabel: '2 × 5 cards',
    cols: 2,
    rows: 5,
    gapPt: 0,
    marginXPt: { letter: 54, a4: 45.638 },
    marginYPt: { letter: 36, a4: 60.945 },
  },
};

export const REDEEM_BASE_URL = 'https://store.pokemongo.com/offer-redemption?passcode=';

/**
 * Clean and normalize pasted lines into promo code entries.
 * Extracts raw passcodes even if a full store.pokemongo.com URL or CSV row was pasted.
 */
export function parseCodesInput(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  const entries = [];
  const seen = new Map();

  for (let idx = 0; idx < lines.length; idx++) {
    let token = lines[idx].trim();
    if (!token) continue;

    // If CSV/TSV line with multiple cells, inspect first non-empty cell or passcode URL cell
    if (token.includes(',') || token.includes('\t')) {
      const cells = token.split(/[,\t]/).map((s) => s.trim().replace(/^["']|["']$/g, ''));
      const urlCell = cells.find((c) => /passcode=/i.test(c));
      if (urlCell) {
        token = urlCell;
      } else {
        token = cells.find((c) => /^[A-Z0-9-]{5,32}$/i.test(c)) || cells[0] || '';
      }
    }

    // Strip wrapping quotes
    token = token.replace(/^["']|["']$/g, '').trim();
    if (!token) continue;

    // Skip obvious CSV header row
    if (entries.length === 0 && /^(code|codes|passcode|promo\s*code|redemption\s*code)$/i.test(token)) {
      continue;
    }

    // Extract ?passcode=VALUE if a full URL was pasted
    const urlMatch = token.match(/[?&]passcode=([^&#\s]+)/i);
    if (urlMatch) {
      try {
        token = decodeURIComponent(urlMatch[1]).trim();
      } catch {
        token = urlMatch[1].trim();
      }
    }

    // Collapse internal whitespace
    token = token.replace(/\s+/g, '').toUpperCase();
    if (!token) continue;

    const prevCount = seen.get(token) || 0;
    seen.set(token, prevCount + 1);

    entries.push({
      code: token,
      lineNumber: idx + 1,
      isDuplicate: prevCount > 0,
      url: `${REDEEM_BASE_URL}${encodeURIComponent(token)}`,
    });
  }

  let duplicateCount = 0;
  for (const item of entries) {
    if (item.isDuplicate) duplicateCount++;
  }

  return {
    entries,
    totalCount: entries.length,
    uniqueCount: seen.size,
    duplicateCount,
  };
}

/**
 * Compute exact card bounding boxes for Front and Back (long-edge duplex mirrored).
 * Coordinates use top-left origin (xPt right, yPt down) for UI/Canvas; PDF converts y -> pageHeight - y - h.
 */
export function computeSheetGeometry({
  paperId = 'letter',
  gridId = '3x6-spaced',
  backNudgeXMm = 0,
  backNudgeYMm = 0,
}) {
  const paper = PAPER_SIZES[paperId] || PAPER_SIZES.letter;
  const grid = GRID_PRESETS[gridId] || GRID_PRESETS['3x6-spaced'];

  const marginX = grid.marginXPt[paper.id];
  const marginY = grid.marginYPt[paper.id];
  const gap = grid.gapPt;
  const cols = grid.cols;
  const rows = grid.rows;
  const cardsPerSheet = cols * rows;

  const cardWidthPt = (paper.widthPt - 2 * marginX - (cols - 1) * gap) / cols;
  const cardHeightPt = (paper.heightPt - 2 * marginY - (rows - 1) * gap) / rows;

  const nudgeXPt = (Number(backNudgeXMm) || 0) * PT_PER_MM;
  const nudgeYPt = (Number(backNudgeYMm) || 0) * PT_PER_MM;

  const frontSlots = [];
  const backSlots = [];

  for (let i = 0; i < cardsPerSheet; i++) {
    const row = Math.floor(i / cols);
    const frontCol = i % cols;
    const backCol = cols - 1 - frontCol; // Long-edge flip horizontal mirror

    frontSlots.push({
      slotIndex: i,
      row,
      col: frontCol,
      xPt: marginX + frontCol * (cardWidthPt + gap),
      yPt: marginY + row * (cardHeightPt + gap),
      widthPt: cardWidthPt,
      heightPt: cardHeightPt,
    });

    backSlots.push({
      slotIndex: i,
      row,
      col: backCol,
      xPt: marginX + backCol * (cardWidthPt + gap) + nudgeXPt,
      yPt: marginY + row * (cardHeightPt + gap) + nudgeYPt,
      widthPt: cardWidthPt,
      heightPt: cardHeightPt,
    });
  }

  return {
    paper,
    grid,
    cols,
    rows,
    cardsPerSheet,
    marginXPt: marginX,
    marginYPt: marginY,
    gapPt: gap,
    cardWidthPt,
    cardHeightPt,
    cardWidthIn: cardWidthPt / PT_PER_INCH,
    cardHeightIn: cardHeightPt / PT_PER_INCH,
    cardWidthMm: cardWidthPt / PT_PER_MM,
    cardHeightMm: cardHeightPt / PT_PER_MM,
    nudgeXPt,
    nudgeYPt,
    frontSlots,
    backSlots,
  };
}

/**
 * Chunk code entries into sheets of cardsPerSheet.
 */
export function paginateSheets(entries, cardsPerSheet) {
  if (!entries || entries.length === 0) {
    return [{ sheetNumber: 1, items: [] }];
  }
  const sheets = [];
  for (let i = 0; i < entries.length; i += cardsPerSheet) {
    sheets.push({
      sheetNumber: sheets.length + 1,
      items: entries.slice(i, i + cardsPerSheet),
    });
  }
  return sheets;
}
