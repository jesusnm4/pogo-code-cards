import { encodeQR, renderQRSvg } from './qrcode.js';
import {
  PAPER_SIZES,
  GRID_PRESETS,
  computeSheetGeometry,
  parseCodesInput,
  paginateSheets,
} from './layout.js';
import { rasterizeFrontCardJpeg, buildCardsPdfBytes } from './pdf.js';

const SAMPLE_CODES = [
  'K7Q9M2P4X8W3R',
  'N4T8V6H2J9L5C',
  'R9W3B7F5M2Q8K',
  'P6D4G8Z3X7N2V',
  'H2L9C5T7R4M8W',
  'V8J3Q6K9B2F7P',
  'M5X7N4D8G2Z9T',
  'C3R8W5H9L6V2J',
  'Q7K2B8F4P9X6M',
  'T9N5D3G7Z8C4R',
  'W4H7L2V8J6Q3K',
  'B6F9P3X5M8N2D',
  'G8Z4C7R2W9H5L',
  'J5Q8K3B7F2P6X',
  'D7G3Z9C5R8W4H',
  'L6V9J4Q2K7B5F',
  'X3M6N9D4G8Z2C',
  'F4P7X2M5N8D6G',
];

/**
 * Built-in illustrated vector postcard ("Queen Anne Ave Meetup") for instant first-run preview.
 */
function createSamplePostcardDataUrl() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 510">
    <rect width="800" height="510" fill="#9bd9f8"/>
    <g fill="#d6f0fd">
      <ellipse cx="120" cy="145" rx="95" ry="42"/>
      <ellipse cx="185" cy="155" rx="70" ry="34"/>
      <ellipse cx="670" cy="130" rx="110" ry="46"/>
      <ellipse cx="595" cy="145" rx="75" ry="34"/>
      <ellipse cx="420" cy="365" rx="150" ry="48"/>
      <ellipse cx="705" cy="385" rx="120" ry="44"/>
      <ellipse cx="95" cy="395" rx="115" ry="40"/>
    </g>
    <!-- Wooden post -->
    <g transform="rotate(-14 390 340)">
      <rect x="366" y="210" width="48" height="340" fill="#8b5a3c" stroke="#1e1e1e" stroke-width="6"/>
      <rect x="374" y="215" width="12" height="330" fill="#a26d4c"/>
    </g>
    <!-- Upper angled street blade -->
    <g transform="rotate(-48 330 165)">
      <rect x="200" y="150" width="230" height="26" rx="4" fill="#5e6b68" stroke="#1e1e1e" stroke-width="6"/>
    </g>
    <!-- Mounting bracket -->
    <g transform="rotate(-16 378 242)">
      <rect x="334" y="224" width="88" height="28" rx="4" fill="#214d43" stroke="#1e1e1e" stroke-width="5"/>
      <circle cx="355" cy="238" r="5" fill="#d9e2df"/>
      <circle cx="401" cy="238" r="5" fill="#d9e2df"/>
    </g>
    <!-- Main street sign blade -->
    <g transform="rotate(-18 400 285)">
      <rect x="155" y="242" width="490" height="84" rx="10" fill="#174c43" stroke="#181a1b" stroke-width="7"/>
      <rect x="166" y="252" width="468" height="64" rx="6" fill="none" stroke="#8ec7bc" stroke-width="3"/>
      <text x="400" y="295" text-anchor="middle" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="38" letter-spacing="2">QUEEN ANNE AVE</text>
    </g>
    <!-- Balloon sticker emblem top-right -->
    <g transform="translate(530, 56)">
      <line x1="36" y1="48" x2="48" y2="88" stroke="#2a2d30" stroke-width="2.5"/>
      <line x1="56" y1="42" x2="52" y2="88" stroke="#2a2d30" stroke-width="2.5"/>
      <line x1="76" y1="50" x2="56" y2="88" stroke="#2a2d30" stroke-width="2.5"/>
      <circle cx="34" cy="36" r="16" fill="#2d9cdb" stroke="#1e1e1e" stroke-width="3"/>
      <circle cx="56" cy="26" r="17" fill="#eb5757" stroke="#1e1e1e" stroke-width="3"/>
      <circle cx="77" cy="38" r="16" fill="#f2c94c" stroke="#1e1e1e" stroke-width="3"/>
      <circle cx="46" cy="48" r="14" fill="#27ae60" stroke="#1e1e1e" stroke-width="3"/>
      <rect x="28" y="84" width="48" height="22" rx="11" fill="#f2c94c" stroke="#1e1e1e" stroke-width="3"/>
      <text x="52" y="99" text-anchor="middle" fill="#181a1b" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="11">MEETUP</text>
    </g>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const state = {
  activeView: 'builder',     // 'builder' | 'verify' | 'guide'
  proofTab: 'back',          // 'back' | 'front' | 'xray'
  currentSheetIndex: 0,      // 0-based sheet page index
  selectedSlotIndex: 0,      // 0-based card index within current sheet

  paperId: 'letter',
  gridId: '3x6-spaced',
  pageOrder: 'duplex',       // 'duplex' | 'single-front'
  cutGuideMode: 'crop-marks',// 'crop-marks' | 'scissor-lines' | 'none'

  imageSrc: createSamplePostcardDataUrl(),
  imageName: 'Sample postcard (queen-anne-meetup.svg)',
  isSampleImage: true,
  imageElement: null,
  imageFit: 'cover',         // 'cover' | 'contain'
  imageZoom: 1,

  rawCodes: SAMPLE_CODES.join('\n'),
  isSampleCodes: true,

  backText: 'Scan this QR code to redeem automatically, or enter code:',
  showPrintedCode: true,
  fillAllFronts: false,

  backNudgeXMm: 0,
  backNudgeYMm: 0,
  verifyFilter: '',
};

// DOM references
const dom = {};

function cacheDom() {
  const ids = [
    'sidebar', 'menuToggle', 'sidebarClose',
    'crumbSummary', 'btnPrintDirect', 'btnDownloadPdf',
    'view-builder', 'view-verify', 'view-guide',
    'dupNavBadge',
    'builderSubline', 'btnLoadSample', 'btnClearCodes',
    'kpiUnique', 'kpiTotalSub', 'kpiSheets', 'kpiPagesSub',
    'kpiFill', 'kpiFillBar', 'kpiDupCount', 'kpiDupStatus',
    'artThumbFrame', 'artThumbImg', 'artFileName',
    'dropzone', 'fileInputImage', 'btnChooseImage',
    'fitCoverBtn', 'fitContainBtn', 'imageZoomRange', 'imageZoomLabel',
    'codesTextarea', 'fileInputCsv', 'btnImportCsv', 'codesLineSummary', 'btnDedupeInline',
    'selectPaper', 'selectGrid', 'inputBackText',
    'switchShowCode', 'switchFillFronts',
    'selectCutGuides', 'selectPageOrder',
    'tabBack', 'tabFront', 'tabXray',
    'btnPrevSheet', 'btnNextSheet', 'sheetPagerLabel',
    'paperStage',
    'inspectorSlotLabel', 'inspectorUrlText', 'btnCopyCardUrl', 'btnTestCardUrl', 'btnZoomCardQr',
    'verifySearchInput', 'verifyCountSummary', 'btnDedupeVerify', 'verifyTableBody', 'verifyEmptyState', 'verifyTableWrap',
    'specPaper', 'specGrid', 'specCardSize', 'specPages', 'specDuplexFlip',
    'inputNudgeX', 'inputNudgeY', 'btnResetNudge',
    'qrDialog', 'qrDialogCode', 'qrDialogSvgWrap', 'qrDialogLink', 'btnCloseQrDialog',
    'printRoot', 'dynamicPrintStyle', 'toast',
  ];
  for (const id of ids) {
    dom[id] = document.getElementById(id);
  }
}

let toastTimer = null;
function showToast(message) {
  if (!dom.toast) return;
  dom.toast.textContent = message;
  dom.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.classList.remove('visible');
  }, 2600);
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Measure approximate Helvetica line width in SVG points (matches pdf.js)
function measureApproxWidth(str, fontSize) {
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

function wrapSvgLines(text, maxWidthPt, fontSize, maxLines = 4) {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines = [];
  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (measureApproxWidth(candidate, fontSize) <= maxWidthPt) {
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

function buildCropMarksSvg(slots, geom) {
  if (!slots.length) return '';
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
  const gap = 5;
  const len = 11;
  const w = geom.paper.widthPt;
  const h = geom.paper.heightPt;

  let d = '';
  for (const x of xEdges) {
    const y1 = Math.max(2, minY - gap);
    const y2 = Math.max(2, minY - gap - len);
    const y3 = Math.min(h - 2, maxY + gap);
    const y4 = Math.min(h - 2, maxY + gap + len);
    d += `M${x} ${y1}V${y2}M${x} ${y3}V${y4}`;
  }
  for (const y of yEdges) {
    const x1 = Math.max(2, minX - gap);
    const x2 = Math.max(2, minX - gap - len);
    const x3 = Math.min(w - 2, maxX + gap);
    const x4 = Math.min(w - 2, maxX + gap + len);
    d += `M${x1} ${y}H${x2}M${x3} ${y}H${x4}`;
  }
  return `<path d="${d}" stroke="#848b94" stroke-width="0.5" fill="none"/>`;
}

function buildQrPathInBoxSvg(url, qrX, qrY, qrBox) {
  const qr = encodeQR(url);
  const quiet = 4;
  const total = qr.size + quiet * 2;
  const mod = qrBox / total;
  let d = '';

  for (let r = 0; r < qr.size; r++) {
    const row = qr.modules[r];
    let c = 0;
    const y = (qrY + (r + quiet) * mod).toFixed(2);
    const h = mod.toFixed(2);
    while (c < qr.size) {
      if (row[c] === 1) {
        let end = c + 1;
        while (end < qr.size && row[end] === 1) end++;
        const x = (qrX + (c + quiet) * mod).toFixed(2);
        const w = ((end - c) * mod).toFixed(2);
        d += `M${x} ${y}h${w}v${h}h-${w}z`;
        c = end;
      } else {
        c++;
      }
    }
  }
  return `<rect x="${qrX.toFixed(2)}" y="${qrY.toFixed(2)}" width="${qrBox.toFixed(2)}" height="${qrBox.toFixed(2)}" fill="#ffffff"/><path d="${d}" fill="#0a0a0a" shape-rendering="crispEdges"/>`;
}

function buildFrontCardImageSvg(slot, slotUid, opacity = 1) {
  const { xPt, yPt, widthPt, heightPt } = slot;
  if (!state.imageSrc) {
    return `<rect x="${xPt}" y="${yPt}" width="${widthPt}" height="${heightPt}" fill="#f2f4f6" opacity="${opacity}"/>`;
  }

  const preserve = state.imageFit === 'contain' ? 'xMidYMid meet' : 'xMidYMid slice';
  const zoom = Math.max(1, Math.min(2.2, Number(state.imageZoom) || 1));
  const zw = widthPt * zoom;
  const zh = heightPt * zoom;
  const zx = xPt - (zw - widthPt) / 2;
  const zy = yPt - (zh - heightPt) / 2;

  return `
    <g opacity="${opacity}">
      <clipPath id="${slotUid}">
        <rect x="${xPt.toFixed(2)}" y="${yPt.toFixed(2)}" width="${widthPt.toFixed(2)}" height="${heightPt.toFixed(2)}"/>
      </clipPath>
      <g clip-path="url(#${slotUid})">
        <rect x="${xPt.toFixed(2)}" y="${yPt.toFixed(2)}" width="${widthPt.toFixed(2)}" height="${heightPt.toFixed(2)}" fill="#ffffff"/>
        <image href="${escapeXml(state.imageSrc)}" x="${zx.toFixed(2)}" y="${zy.toFixed(2)}" width="${zw.toFixed(2)}" height="${zh.toFixed(2)}" preserveAspectRatio="${preserve}"/>
      </g>
    </g>
  `;
}

/**
 * Render an entire Front, Back, or Duplex X-Ray sheet as a physical-point SVG.
 */
function renderSheetSvg(geom, sheetItems, mode, idPrefix = 'proof', interactive = false) {
  const w = geom.paper.widthPt;
  const h = geom.paper.heightPt;
  const parts = [];

  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(2)} ${h.toFixed(2)}" role="img" aria-label="${mode === 'front' ? 'Front card sheet preview' : 'Back QR code sheet preview'}">`
  );
  parts.push(`<rect width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#ffffff"/>`);

  const activeCount = sheetItems.length;
  const frontCount = state.fillAllFronts ? geom.cardsPerSheet : (activeCount || geom.cardsPerSheet);

  if (mode === 'front') {
    if (state.cutGuideMode === 'crop-marks') {
      parts.push(buildCropMarksSvg(geom.frontSlots, geom));
    }
    for (let i = 0; i < frontCount; i++) {
      const slot = geom.frontSlots[i];
      parts.push(buildFrontCardImageSvg(slot, `${idPrefix}-fc-${i}`, 1));
    }
    // Faint placeholder outlines for unused slots on partial sheets when viewing interactive proof
    if (interactive && frontCount < geom.cardsPerSheet) {
      for (let i = frontCount; i < geom.cardsPerSheet; i++) {
        const s = geom.frontSlots[i];
        parts.push(
          `<rect x="${s.xPt.toFixed(2)}" y="${s.yPt.toFixed(2)}" width="${s.widthPt.toFixed(2)}" height="${s.heightPt.toFixed(2)}" fill="none" stroke="#e5e8eb" stroke-width="0.6" stroke-dasharray="3 3"/>`
        );
      }
    }
  } else {
    // 'back' or 'xray'
    if (mode === 'xray') {
      // In long-edge duplex flip, Front slot i sits directly behind Back slot i!
      for (let i = 0; i < frontCount; i++) {
        const mirroredFrontOnBack = {
          xPt: w - geom.frontSlots[i].xPt - geom.frontSlots[i].widthPt,
          yPt: geom.frontSlots[i].yPt,
          widthPt: geom.frontSlots[i].widthPt,
          heightPt: geom.frontSlots[i].heightPt,
        };
        parts.push(buildFrontCardImageSvg(mirroredFrontOnBack, `${idPrefix}-xr-${i}`, 0.22));
      }
    }

    if (state.cutGuideMode === 'crop-marks') {
      parts.push(buildCropMarksSvg(geom.backSlots, geom));
    } else if (state.cutGuideMode === 'scissor-lines') {
      for (let i = 0; i < activeCount; i++) {
        const s = geom.backSlots[i];
        parts.push(
          `<rect x="${s.xPt.toFixed(2)}" y="${s.yPt.toFixed(2)}" width="${s.widthPt.toFixed(2)}" height="${s.heightPt.toFixed(2)}" fill="none" stroke="#c2c7ce" stroke-width="0.45" stroke-dasharray="3 3"/>`
        );
      }
    }

    for (let i = 0; i < activeCount; i++) {
      const item = sheetItems[i];
      const slot = geom.backSlots[i];
      const { xPt: cx, yPt: cy, widthPt: cw, heightPt: ch } = slot;

      const isSelected = interactive && i === state.selectedSlotIndex;
      if (interactive) {
        parts.push(
          `<g class="proof-card-hit" data-slot="${i}" data-selected="${isSelected}" tabindex="0" role="button" aria-label="Card ${i + 1}: passcode ${escapeXml(item.code)}">`
        );
      } else {
        parts.push('<g>');
      }

      if (mode === 'xray') {
        parts.push(
          `<rect x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" width="${cw.toFixed(2)}" height="${ch.toFixed(2)}" fill="none" stroke="#1b6c80" stroke-width="0.75"/>`
        );
      }

      const padX = Math.max(9, cw * 0.055);
      const topSafe = 9;
      const botSafe = 9;
      const innerH = ch - topSafe - botSafe;

      const qrBox = Math.min(innerH, cw * 0.37);
      const qrX = cx + cw - padX - qrBox;
      const qrY = cy + topSafe + (innerH - qrBox) / 2;

      parts.push(buildQrPathInBoxSvg(item.url, qrX, qrY, qrBox));

      // Left column text + code badge
      const leftX = cx + padX;
      const leftW = Math.max(40, qrX - leftX - 7);
      const isLargeCard = cw >= 220;

      const copyFontSize = isLargeCard ? 8.4 : 7.0;
      const copyLineHeight = copyFontSize * 1.3;
      const lines = wrapSvgLines(state.backText, leftW - 4, copyFontSize, 4);

      const maxCodeFont = isLargeCard ? 9.6 : 8.0;
      const fittedCodeFont = Math.max(
        5.6,
        Math.min(maxCodeFont, (leftW - 10) / (Math.max(1, item.code.length) * 0.6))
      );
      const codeBoxH = state.showPrintedCode ? fittedCodeFont + 7.5 : 0;
      const gapCopyToCode = state.showPrintedCode && lines.length > 0 ? 5.5 : 0;
      const totalBlockH = lines.length * copyLineHeight + gapCopyToCode + codeBoxH;

      let cursorTopY = cy + topSafe + (innerH - totalBlockH) / 2;
      const centerLeftX = leftX + leftW / 2;

      if (lines.length > 0) {
        for (let l = 0; l < lines.length; l++) {
          const baselineY = cursorTopY + l * copyLineHeight + copyFontSize * 0.84;
          parts.push(
            `<text x="${centerLeftX.toFixed(2)}" y="${baselineY.toFixed(2)}" text-anchor="middle" fill="#141619" font-family="IBM Plex Sans, Helvetica, Arial, sans-serif" font-size="${copyFontSize.toFixed(2)}">${escapeXml(lines[l])}</text>`
          );
        }
        cursorTopY += lines.length * copyLineHeight + gapCopyToCode;
      }

      if (state.showPrintedCode) {
        const codeStrW = item.code.length * 0.6 * fittedCodeFont;
        const pillW = Math.min(leftW, Math.max(codeStrW + 10, leftW * 0.82));
        const pillX = leftX + (leftW - pillW) / 2;
        const codeBaseY = cursorTopY + (codeBoxH + fittedCodeFont * 0.68) / 2;

        parts.push(
          `<rect x="${pillX.toFixed(2)}" y="${cursorTopY.toFixed(2)}" width="${pillW.toFixed(2)}" height="${codeBoxH.toFixed(2)}" rx="2" fill="#f3f5f8" stroke="#ccd1d7" stroke-width="0.55"/>`
        );
        parts.push(
          `<text x="${centerLeftX.toFixed(2)}" y="${codeBaseY.toFixed(2)}" text-anchor="middle" fill="#0d0f12" font-family="IBM Plex Mono, Courier New, monospace" font-weight="600" font-size="${fittedCodeFont.toFixed(2)}">${escapeXml(item.code)}</text>`
        );
      }

      if (interactive) {
        parts.push(
          `<rect class="hit-outline" x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" width="${cw.toFixed(2)}" height="${ch.toFixed(2)}" rx="2"/>`
        );
      }

      parts.push('</g>');
    }

    if (interactive && activeCount < geom.cardsPerSheet) {
      for (let i = activeCount; i < geom.cardsPerSheet; i++) {
        const s = geom.backSlots[i];
        parts.push(
          `<rect x="${s.xPt.toFixed(2)}" y="${s.yPt.toFixed(2)}" width="${s.widthPt.toFixed(2)}" height="${s.heightPt.toFixed(2)}" fill="none" stroke="#e5e8eb" stroke-width="0.6" stroke-dasharray="3 3"/>`
        );
      }
    }
  }

  parts.push('</svg>');
  return parts.join('');
}

/**
 * Compute derived state & synchronize the entire UI.
 */
function renderApp() {
  const parsed = parseCodesInput(state.rawCodes);
  const geom = computeSheetGeometry({
    paperId: state.paperId,
    gridId: state.gridId,
    backNudgeXMm: state.backNudgeXMm,
    backNudgeYMm: state.backNudgeYMm,
  });
  const sheets = paginateSheets(parsed.entries, geom.cardsPerSheet);

  if (state.currentSheetIndex >= sheets.length) {
    state.currentSheetIndex = Math.max(0, sheets.length - 1);
  }
  const currentSheet = sheets[state.currentSheetIndex];
  if (state.selectedSlotIndex >= currentSheet.items.length) {
    state.selectedSlotIndex = 0;
  }

  const sheetCount = parsed.totalCount === 0 ? 0 : sheets.length;
  const pdfPageCount =
    parsed.totalCount === 0
      ? 0
      : state.pageOrder === 'single-front'
      ? 1 + sheets.length
      : sheets.length * 2;

  // Topbar context breadcrumb
  dom.crumbSummary.innerHTML = `<strong>${escapeXml(geom.paper.shortLabel)}</strong> · ${geom.cardsPerSheet} cards/sheet (${escapeXml(geom.grid.shortLabel)})`;

  // Sidebar duplicate badge
  if (parsed.duplicateCount > 0) {
    dom.dupNavBadge.hidden = false;
    dom.dupNavBadge.textContent = `${parsed.duplicateCount} dup`;
  } else {
    dom.dupNavBadge.hidden = true;
  }

  // Export button disabled state when 0 codes
  const noCodes = parsed.totalCount === 0;
  dom.btnDownloadPdf.disabled = noCodes;
  dom.btnPrintDirect.disabled = noCodes;

  // Dynamic finding subline under h1
  if (noCodes) {
    dom.builderSubline.textContent =
      'Paste one passcode per line to generate print-ready Front and Back sheets with pre-filled Web Store QR links.';
  } else if (parsed.duplicateCount > 0) {
    dom.builderSubline.textContent = `${parsed.duplicateCount} duplicate ${parsed.duplicateCount === 1 ? 'passcode' : 'passcodes'} detected across ${parsed.totalCount} lines — deduplicate before printing single-use promo codes.`;
  } else {
    const sampleNote = state.isSampleCodes ? ' (sample batch loaded)' : '';
    dom.builderSubline.textContent = `${parsed.uniqueCount} unique ${parsed.uniqueCount === 1 ? 'passcode' : 'passcodes'}${sampleNote} across ${sheetCount} duplex ${sheetCount === 1 ? 'sheet' : 'sheets'} (${pdfPageCount} PDF pages). Click any card on the proof to test its pre-filled redemption URL.`;
  }

  // KPIs
  dom.kpiUnique.textContent = parsed.uniqueCount.toLocaleString();
  dom.kpiTotalSub.textContent =
    parsed.totalCount === parsed.uniqueCount
      ? `${parsed.totalCount} lines parsed`
      : `from ${parsed.totalCount} lines entered`;

  dom.kpiSheets.textContent = sheetCount.toLocaleString();
  dom.kpiPagesSub.textContent =
    pdfPageCount === 0
      ? '0 PDF pages'
      : `${pdfPageCount} PDF pages (${state.pageOrder === 'duplex' ? 'Front + Back' : '1 Front + Backs'})`;

  const lastSheetCount = noCodes ? 0 : sheets[sheets.length - 1].items.length;
  dom.kpiFill.innerHTML = `${lastSheetCount} <small>/ ${geom.cardsPerSheet}</small>`;
  const fillPct = Math.round((lastSheetCount / geom.cardsPerSheet) * 100);
  dom.kpiFillBar.style.width = `${fillPct}%`;

  dom.kpiDupCount.textContent = parsed.duplicateCount.toLocaleString();
  if (noCodes) {
    dom.kpiDupStatus.innerHTML = '<span class="pill">Waiting for codes</span>';
  } else if (parsed.duplicateCount > 0) {
    dom.kpiDupStatus.innerHTML = `<span class="pill neg">${parsed.duplicateCount} duplicate${parsed.duplicateCount === 1 ? '' : 's'}</span> <button type="button" class="text-action" id="kpiDedupeBtn">Remove</button>`;
    const btn = document.getElementById('kpiDedupeBtn');
    if (btn) btn.addEventListener('click', deduplicateCodes);
  } else {
    dom.kpiDupStatus.innerHTML = '<span class="pill pos">All unique</span>';
  }

  // Artwork controls
  dom.artThumbFrame.dataset.fit = state.imageFit;
  dom.artThumbImg.src = state.imageSrc;
  dom.artThumbImg.style.transform = `scale(${state.imageZoom})`;
  dom.artFileName.textContent = state.imageName;
  dom.fitCoverBtn.setAttribute('aria-pressed', String(state.imageFit === 'cover'));
  dom.fitContainBtn.setAttribute('aria-pressed', String(state.imageFit === 'contain'));
  dom.imageZoomLabel.textContent = `${Math.round(state.imageZoom * 100)}%`;

  // Codes footer
  dom.codesLineSummary.textContent = noCodes
    ? 'No passcodes entered yet.'
    : `${parsed.totalCount} ${parsed.totalCount === 1 ? 'card' : 'cards'} · ${sheetCount} ${sheetCount === 1 ? 'sheet' : 'sheets'} (${geom.cardsPerSheet} per sheet)`;
  dom.btnDedupeInline.hidden = parsed.duplicateCount === 0;

  // Sheet pager
  dom.sheetPagerLabel.textContent = noCodes
    ? 'Sheet 1 of 1 (empty)'
    : `Sheet ${state.currentSheetIndex + 1} of ${sheets.length}`;
  dom.btnPrevSheet.disabled = state.currentSheetIndex <= 0;
  dom.btnNextSheet.disabled = state.currentSheetIndex >= sheets.length - 1;

  // Proof tabs
  dom.tabBack.setAttribute('aria-selected', String(state.proofTab === 'back'));
  dom.tabFront.setAttribute('aria-selected', String(state.proofTab === 'front'));
  dom.tabXray.setAttribute('aria-selected', String(state.proofTab === 'xray'));

  // Render live SVG sheet proof
  dom.paperStage.innerHTML = renderSheetSvg(geom, currentSheet.items, state.proofTab, 'proof', true);

  // Bind click/keyboard selection on proof cards
  const cardHits = dom.paperStage.querySelectorAll('.proof-card-hit');
  cardHits.forEach((node) => {
    const idx = Number(node.getAttribute('data-slot'));
    node.addEventListener('click', () => {
      state.selectedSlotIndex = idx;
      renderApp();
    });
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        state.selectedSlotIndex = idx;
        renderApp();
      }
    });
  });

  // Card Inspector bar below proof
  const selectedItem = currentSheet.items[state.selectedSlotIndex];
  if (selectedItem) {
    const backSlot = geom.backSlots[state.selectedSlotIndex];
    const frontSlot = geom.frontSlots[state.selectedSlotIndex];
    dom.inspectorSlotLabel.textContent = `Selected card · Sheet ${state.currentSheetIndex + 1}, Row ${backSlot.row + 1} (Front Col ${frontSlot.col + 1} → Back Col ${backSlot.col + 1})`;
    dom.inspectorUrlText.textContent = selectedItem.url;
    dom.btnCopyCardUrl.disabled = false;
    dom.btnTestCardUrl.href = selectedItem.url;
    dom.btnTestCardUrl.removeAttribute('aria-disabled');
    dom.btnZoomCardQr.disabled = false;
  } else {
    dom.inspectorSlotLabel.textContent = 'No card selected';
    dom.inspectorUrlText.textContent = 'https://store.pokemongo.com/offer-redemption?passcode=...';
    dom.btnCopyCardUrl.disabled = true;
    dom.btnTestCardUrl.href = '#';
    dom.btnTestCardUrl.setAttribute('aria-disabled', 'true');
    dom.btnZoomCardQr.disabled = true;
  }

  // Render Code Verification Table
  renderVerificationTable(parsed, geom);

  // Render Print Shop Guide Specs
  dom.specPaper.textContent = geom.paper.label;
  dom.specGrid.textContent = `${geom.cardsPerSheet} cards per sheet (${geom.cols} cols × ${geom.rows} rows)`;
  dom.specCardSize.textContent = `${geom.cardWidthIn.toFixed(2)} × ${geom.cardHeightIn.toFixed(2)} in (${geom.cardWidthMm.toFixed(1)} × ${geom.cardHeightMm.toFixed(1)} mm)`;
  dom.specPages.textContent = noCodes
    ? '0 pages'
    : `${pdfPageCount} PDF pages (${sheetCount} physical cardstock ${sheetCount === 1 ? 'sheet' : 'sheets'})`;
  dom.specDuplexFlip.textContent = 'Print on both sides · Flip on Long Edge (100% Actual Size)';
}

function renderVerificationTable(parsed, geom) {
  const query = state.verifyFilter.trim().toLowerCase();
  const filtered = parsed.entries.filter((entry, idx) => {
    if (!query) return true;
    const sheetNum = Math.floor(idx / geom.cardsPerSheet) + 1;
    return (
      entry.code.toLowerCase().includes(query) ||
      `sheet ${sheetNum}`.includes(query) ||
      (entry.isDuplicate && 'duplicate'.includes(query))
    );
  });

  dom.verifyCountSummary.textContent = `${filtered.length} of ${parsed.totalCount} ${parsed.totalCount === 1 ? 'card' : 'cards'} shown`;
  dom.btnDedupeVerify.hidden = parsed.duplicateCount === 0;

  if (filtered.length === 0) {
    dom.verifyTableWrap.hidden = true;
    dom.verifyEmptyState.hidden = false;
    dom.verifyEmptyState.textContent =
      parsed.totalCount === 0
        ? 'No passcodes entered yet. Paste codes in the Sheet builder view.'
        : 'No passcodes match your search filter.';
    return;
  }

  dom.verifyTableWrap.hidden = false;
  dom.verifyEmptyState.hidden = true;

  const rowsHtml = filtered
    .map((entry) => {
      const globalIdx = parsed.entries.indexOf(entry);
      const sheetNum = Math.floor(globalIdx / geom.cardsPerSheet) + 1;
      const slotIdx = globalIdx % geom.cardsPerSheet;
      const frontSlot = geom.frontSlots[slotIdx];
      const backSlot = geom.backSlots[slotIdx];

      const statusPill = entry.isDuplicate
        ? '<span class="pill neg">Duplicate</span>'
        : '<span class="pill pos">Unique</span>';

      return `
        <tr>
          <td class="num">${globalIdx + 1}</td>
          <td><code class="mono">${escapeXml(entry.code)}</code></td>
          <td class="num">Sheet ${sheetNum} · R${frontSlot.row + 1} (F:C${frontSlot.col + 1} / B:C${backSlot.col + 1})</td>
          <td>${statusPill}</td>
          <td class="n">
            <button type="button" class="text-action qr-preview-trigger" data-code="${escapeXml(entry.code)}" data-url="${escapeXml(entry.url)}">Scan QR</button>
            &nbsp;·&nbsp;
            <a href="${escapeXml(entry.url)}" target="_blank" rel="noopener noreferrer" class="text-action">Open store</a>
          </td>
        </tr>
      `;
    })
    .join('');

  dom.verifyTableBody.innerHTML = rowsHtml;

  dom.verifyTableBody.querySelectorAll('.qr-preview-trigger').forEach((btn) => {
    btn.addEventListener('click', () => {
      openQrModal(btn.getAttribute('data-code'), btn.getAttribute('data-url'));
    });
  });
}

function openQrModal(code, url) {
  dom.qrDialogCode.textContent = code;
  dom.qrDialogSvgWrap.innerHTML = renderQRSvg(url, 2);
  dom.qrDialogLink.href = url;
  if (typeof dom.qrDialog.showModal === 'function') {
    dom.qrDialog.showModal();
  }
}

function deduplicateCodes() {
  const parsed = parseCodesInput(state.rawCodes);
  const uniqueCodes = [];
  const seen = new Set();
  for (const item of parsed.entries) {
    if (!seen.has(item.code)) {
      seen.add(item.code);
      uniqueCodes.push(item.code);
    }
  }
  const removed = parsed.totalCount - uniqueCodes.length;
  state.rawCodes = uniqueCodes.join('\n');
  dom.codesTextarea.value = state.rawCodes;
  renderApp();
  if (removed > 0) {
    showToast(`Removed ${removed} duplicate ${removed === 1 ? 'passcode' : 'passcodes'}.`);
  }
}

async function handleImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Please choose a valid PNG, JPG, WebP, or SVG image.');
    return;
  }
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const dataUrl = String(reader.result);
      const imgEl = await loadImageElement(dataUrl);
      state.imageSrc = dataUrl;
      state.imageElement = imgEl;
      state.imageName = file.name;
      state.isSampleImage = false;
      renderApp();
      showToast(`Loaded front artwork: ${file.name}`);
    } catch {
      showToast('Could not decode that image file.');
    }
  };
  reader.readAsDataURL(file);
}

function handleCodesFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || '');
    const parsed = parseCodesInput(text);
    if (parsed.totalCount === 0) {
      showToast('No passcodes found in that file.');
      return;
    }
    state.rawCodes = parsed.entries.map((e) => e.code).join('\n');
    state.isSampleCodes = false;
    state.currentSheetIndex = 0;
    dom.codesTextarea.value = state.rawCodes;
    renderApp();
    showToast(`Imported ${parsed.totalCount} passcodes from ${file.name}`);
  };
  reader.readAsText(file);
}

async function handleDownloadPdf() {
  const parsed = parseCodesInput(state.rawCodes);
  if (parsed.totalCount === 0) {
    showToast('Enter at least one passcode before exporting PDF.');
    return;
  }

  const originalLabel = dom.btnDownloadPdf.innerHTML;
  dom.btnDownloadPdf.disabled = true;
  dom.btnDownloadPdf.textContent = 'Building PDF…';

  try {
    const geom = computeSheetGeometry({
      paperId: state.paperId,
      gridId: state.gridId,
      backNudgeXMm: state.backNudgeXMm,
      backNudgeYMm: state.backNudgeYMm,
    });

    if (!state.imageElement && state.imageSrc) {
      state.imageElement = await loadImageElement(state.imageSrc);
    }

    const frontJpeg = state.imageElement
      ? await rasterizeFrontCardJpeg(state.imageElement, geom, state.imageFit, state.imageZoom)
      : null;

    const pdfBytes = buildCardsPdfBytes({
      entries: parsed.entries,
      geometry: geom,
      frontJpeg,
      options: {
        pageOrder: state.pageOrder,
        fillAllFronts: state.fillAllFronts,
        backText: state.backText,
        showPrintedCode: state.showPrintedCode,
        cutGuideMode: state.cutGuideMode,
      },
    });

    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pogo-code-cards-${state.paperId}-${parsed.entries.length}codes.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);

    showToast(`Downloaded print-ready PDF (${parsed.entries.length} cards).`);
  } catch (err) {
    console.error(err);
    showToast('Failed to build PDF. Try another front image or browser.');
  } finally {
    dom.btnDownloadPdf.disabled = false;
    dom.btnDownloadPdf.innerHTML = originalLabel;
  }
}

function handleDirectPrint() {
  const parsed = parseCodesInput(state.rawCodes);
  if (parsed.totalCount === 0) {
    showToast('Enter at least one passcode before printing.');
    return;
  }

  const geom = computeSheetGeometry({
    paperId: state.paperId,
    gridId: state.gridId,
    backNudgeXMm: state.backNudgeXMm,
    backNudgeYMm: state.backNudgeYMm,
  });
  const sheets = paginateSheets(parsed.entries, geom.cardsPerSheet);

  const pageCssSize = geom.paper.id === 'a4' ? '210mm 297mm' : '8.5in 11in';
  const pageW = geom.paper.id === 'a4' ? '210mm' : '8.5in';
  const pageH = geom.paper.id === 'a4' ? '297mm' : '11in';

  dom.dynamicPrintStyle.textContent = `
    @media print {
      @page { size: ${pageCssSize}; margin: 0; }
      .print-sheet-page { width: ${pageW}; height: ${pageH}; }
    }
  `;

  const pagesHtml = [];
  if (state.pageOrder === 'single-front') {
    const dummyFull = new Array(geom.cardsPerSheet).fill(parsed.entries[0]);
    pagesHtml.push(
      `<div class="print-sheet-page">${renderSheetSvg(geom, dummyFull, 'front', 'pr-f0', false)}</div>`
    );
    sheets.forEach((sheet, idx) => {
      pagesHtml.push(
        `<div class="print-sheet-page">${renderSheetSvg(geom, sheet.items, 'back', `pr-b${idx}`, false)}</div>`
      );
    });
  } else {
    sheets.forEach((sheet, idx) => {
      pagesHtml.push(
        `<div class="print-sheet-page">${renderSheetSvg(geom, sheet.items, 'front', `pr-f${idx}`, false)}</div>`
      );
      pagesHtml.push(
        `<div class="print-sheet-page">${renderSheetSvg(geom, sheet.items, 'back', `pr-b${idx}`, false)}</div>`
      );
    });
  }

  dom.printRoot.innerHTML = pagesHtml.join('');
  window.print();
}

function switchView(viewId) {
  state.activeView = viewId;
  document.querySelectorAll('.nav-btn[data-view]').forEach((btn) => {
    if (btn.getAttribute('data-view') === viewId) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
  ['builder', 'verify', 'guide'].forEach((id) => {
    dom[`view-${id}`].hidden = id !== viewId;
  });
  dom.sidebar.classList.remove('open');
}

function bindEvents() {
  // Navigation
  document.querySelectorAll('.nav-btn[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.getAttribute('data-view')));
  });

  dom.menuToggle.addEventListener('click', () => dom.sidebar.classList.add('open'));
  dom.sidebarClose.addEventListener('click', () => dom.sidebar.classList.remove('open'));

  // Export & print
  dom.btnDownloadPdf.addEventListener('click', handleDownloadPdf);
  dom.btnPrintDirect.addEventListener('click', handleDirectPrint);

  // Sample & clear buttons
  dom.btnLoadSample.addEventListener('click', async () => {
    state.rawCodes = SAMPLE_CODES.join('\n');
    state.isSampleCodes = true;
    state.currentSheetIndex = 0;
    dom.codesTextarea.value = state.rawCodes;
    if (state.isSampleImage) {
      state.imageSrc = createSamplePostcardDataUrl();
      state.imageElement = await loadImageElement(state.imageSrc);
    }
    renderApp();
    showToast('Loaded 18 sample passcodes.');
  });

  dom.btnClearCodes.addEventListener('click', () => {
    state.rawCodes = '';
    state.isSampleCodes = false;
    state.currentSheetIndex = 0;
    dom.codesTextarea.value = '';
    dom.codesTextarea.focus();
    renderApp();
  });

  // Image upload & drag-drop
  dom.btnChooseImage.addEventListener('click', () => dom.fileInputImage.click());
  dom.fileInputImage.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      handleImageFile(e.target.files[0]);
      e.target.value = '';
    }
  });

  ['dragenter', 'dragover'].forEach((evtName) => {
    dom.dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dom.dropzone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evtName) => {
    dom.dropzone.addEventListener(evtName, (e) => {
      e.preventDefault();
      dom.dropzone.classList.remove('dragover');
    });
  });
  dom.dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleImageFile(file);
  });

  dom.fitCoverBtn.addEventListener('click', () => {
    state.imageFit = 'cover';
    renderApp();
  });
  dom.fitContainBtn.addEventListener('click', () => {
    state.imageFit = 'contain';
    renderApp();
  });
  dom.imageZoomRange.addEventListener('input', (e) => {
    state.imageZoom = Number(e.target.value) / 100;
    renderApp();
  });

  // Passcodes input & CSV import
  dom.codesTextarea.value = state.rawCodes;
  dom.codesTextarea.addEventListener('input', (e) => {
    state.rawCodes = e.target.value;
    state.isSampleCodes = false;
    renderApp();
  });

  dom.btnImportCsv.addEventListener('click', () => dom.fileInputCsv.click());
  dom.fileInputCsv.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      handleCodesFile(e.target.files[0]);
      e.target.value = '';
    }
  });

  dom.btnDedupeInline.addEventListener('click', deduplicateCodes);
  dom.btnDedupeVerify.addEventListener('click', deduplicateCodes);

  // Paper & Back Card options
  dom.selectPaper.addEventListener('change', (e) => {
    state.paperId = e.target.value;
    renderApp();
  });
  dom.selectGrid.addEventListener('change', (e) => {
    state.gridId = e.target.value;
    state.currentSheetIndex = 0;
    renderApp();
  });
  dom.inputBackText.value = state.backText;
  dom.inputBackText.addEventListener('input', (e) => {
    state.backText = e.target.value;
    renderApp();
  });

  dom.switchShowCode.addEventListener('change', (e) => {
    state.showPrintedCode = e.target.checked;
    renderApp();
  });
  dom.switchFillFronts.addEventListener('change', (e) => {
    state.fillAllFronts = e.target.checked;
    renderApp();
  });
  dom.selectCutGuides.addEventListener('change', (e) => {
    state.cutGuideMode = e.target.value;
    renderApp();
  });
  dom.selectPageOrder.addEventListener('change', (e) => {
    state.pageOrder = e.target.value;
    renderApp();
  });

  // Proof tabs & pager
  dom.tabBack.addEventListener('click', () => {
    state.proofTab = 'back';
    renderApp();
  });
  dom.tabFront.addEventListener('click', () => {
    state.proofTab = 'front';
    renderApp();
  });
  dom.tabXray.addEventListener('click', () => {
    state.proofTab = 'xray';
    renderApp();
  });

  dom.btnPrevSheet.addEventListener('click', () => {
    if (state.currentSheetIndex > 0) {
      state.currentSheetIndex--;
      state.selectedSlotIndex = 0;
      renderApp();
    }
  });
  dom.btnNextSheet.addEventListener('click', () => {
    state.currentSheetIndex++;
    state.selectedSlotIndex = 0;
    renderApp();
  });

  // Inspector actions
  dom.btnCopyCardUrl.addEventListener('click', async () => {
    const url = dom.inspectorUrlText.textContent;
    if (!url || dom.btnCopyCardUrl.disabled) return;
    try {
      await navigator.clipboard.writeText(url);
      showToast('Copied pre-filled redemption URL.');
    } catch {
      showToast('Copy failed — select URL text manually.');
    }
  });

  dom.btnZoomCardQr.addEventListener('click', () => {
    const parsed = parseCodesInput(state.rawCodes);
    const geom = computeSheetGeometry({ paperId: state.paperId, gridId: state.gridId });
    const sheets = paginateSheets(parsed.entries, geom.cardsPerSheet);
    const item = sheets[state.currentSheetIndex]?.items[state.selectedSlotIndex];
    if (item) openQrModal(item.code, item.url);
  });

  // Verification filter
  dom.verifySearchInput.addEventListener('input', (e) => {
    state.verifyFilter = e.target.value;
    renderApp();
  });

  // Calibration nudge
  dom.inputNudgeX.addEventListener('input', (e) => {
    state.backNudgeXMm = Math.max(-8, Math.min(8, Number(e.target.value) || 0));
    renderApp();
  });
  dom.inputNudgeY.addEventListener('input', (e) => {
    state.backNudgeYMm = Math.max(-8, Math.min(8, Number(e.target.value) || 0));
    renderApp();
  });
  dom.btnResetNudge.addEventListener('click', () => {
    state.backNudgeXMm = 0;
    state.backNudgeYMm = 0;
    dom.inputNudgeX.value = '0';
    dom.inputNudgeY.value = '0';
    renderApp();
    showToast('Reset duplex offset to 0 mm.');
  });

  // QR Dialog close
  dom.btnCloseQrDialog.addEventListener('click', () => dom.qrDialog.close());
  dom.qrDialog.addEventListener('click', (e) => {
    if (e.target === dom.qrDialog) dom.qrDialog.close();
  });
}

async function init() {
  cacheDom();
  bindEvents();
  try {
    state.imageElement = await loadImageElement(state.imageSrc);
  } catch {
    state.imageElement = null;
  }
  renderApp();
}

init();
