import QRCode from 'qrcode';
import type { CoupleRecord, Municipality } from '../types';

export interface CouplePassCardParams {
  couple: CoupleRecord;
  municipality?: Municipality | null;
  intakeUrl: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Generates a high-resolution PNG Couple Pass Card (1080×1380) containing the
 * Couple Access Code, scannable QR code back to the couple's intake portal,
 * Groom & Bride names, Municipality, and office reminder so couples can save it
 * directly to their phone gallery.
 */
export async function generateCouplePassCardDataUrl(
  params: CouplePassCardParams
): Promise<string> {
  const { couple, municipality, intakeUrl } = params;
  const W = 1080;
  const H = 1380;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is not available on this device.');
  }

  const isSandbox = Boolean(couple.isSandbox);
  const muniName = municipality?.name ? `Municipality of ${municipality.name}` : 'Province of Iloilo';
  const officeAddress =
    municipality?.applicantGuide?.officeAddress ||
    municipality?.hallAddress ||
    `Municipal Population / PMOC Office, ${municipality?.name || 'Iloilo'}`;
  const officeContact = municipality?.contactNumber?.trim() || '';

  // Soft outer canvas background
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, W, H);

  // Main white card with subtle border
  const cardX = 52;
  const cardY = 48;
  const cardW = W - 104;
  const cardH = H - 96;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = isSandbox ? '#f59e0b' : '#cbd5e1';
  ctx.stroke();

  // Clip inside card for clean top header band
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.clip();

  // Header band
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 230);
  if (isSandbox) {
    headerGrad.addColorStop(0, '#b45309');
    headerGrad.addColorStop(1, '#d97706');
  } else {
    headerGrad.addColorStop(0, '#0f294a');
    headerGrad.addColorStop(1, '#0f766e');
  }
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, cardY, cardW, 232);

  // Hablon accent stripe beneath header
  const stripeColors = ['#0ea5e9', '#14b8a6', '#f59e0b', '#e11d48'];
  const segW = cardW / stripeColors.length;
  stripeColors.forEach((col, idx) => {
    ctx.fillStyle = col;
    ctx.fillRect(cardX + idx * segW, cardY + 232, segW + 1, 10);
  });

  // Header text
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 22px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ILOILO UNIFIED PMOC ONLINE DATABASE · i-UPOD', W / 2, cardY + 68);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(isSandbox ? 'SANDBOX COUPLE PASS' : 'OFFICIAL PMOC COUPLE PASS', W / 2, cardY + 132);

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '600 26px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText(`${muniName}, Iloilo`, W / 2, cardY + 186);

  // Sandbox ribbon if training mode
  let cursorY = cardY + 286;
  if (isSandbox) {
    drawRoundedRect(ctx, cardX + 48, cursorY - 22, cardW - 96, 56, 14);
    ctx.fillStyle = '#fef3c7';
    ctx.fill();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#92400e';
    ctx.font = '700 22px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText('TRAINING / SANDBOX MODE — NOT FOR OFFICIAL MARRIAGE LICENSE', W / 2, cursorY + 14);
    cursorY += 72;
  }

  // Couple Access Code Box
  const codeBoxX = cardX + 76;
  const codeBoxW = cardW - 152;
  const codeBoxH = 148;
  drawRoundedRect(ctx, codeBoxX, cursorY, codeBoxW, codeBoxH, 22);
  ctx.fillStyle = isSandbox ? '#fffbeb' : '#f0fdfa';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = isSandbox ? '#f59e0b' : '#5eead4';
  ctx.stroke();

  ctx.fillStyle = isSandbox ? '#b45309' : '#0f766e';
  ctx.font = '700 22px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('COUPLE ACCESS CODE (SHOW AT PMOC OFFICE)', W / 2, cursorY + 46);

  ctx.fillStyle = '#0f172a';
  ctx.font = '800 58px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillText(couple.registrationNo || 'PENDING', W / 2, cursorY + 116);

  cursorY += codeBoxH + 34;

  // QR Code container
  const qrSize = 340;
  const qrDataUrl = await QRCode.toDataURL(intakeUrl, {
    width: qrSize,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0f172a', light: '#ffffff' },
  });
  const qrImg = await loadImage(qrDataUrl);

  const qrBoxSize = qrSize + 28;
  const qrBoxX = (W - qrBoxSize) / 2;
  drawRoundedRect(ctx, qrBoxX, cursorY, qrBoxSize, qrBoxSize, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();
  ctx.drawImage(qrImg, qrBoxX + 14, cursorY + 14, qrSize, qrSize);

  cursorY += qrBoxSize + 28;
  ctx.fillStyle = '#475569';
  ctx.font = '600 21px system-ui, -apple-system, Segoe UI, sans-serif';
  ctx.fillText('Scan QR to reopen Part 1, check status, or enter Part 2 at the office', W / 2, cursorY);

  cursorY += 38;

  // Couple Details Box
  const detailX = cardX + 56;
  const detailW = cardW - 112;
  const detailH = 224;
  drawRoundedRect(ctx, detailX, cursorY, detailW, detailH, 22);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  const groomDisplay = couple.intake.groomName || couple.groomLabel || 'Groom';
  const brideDisplay = couple.intake.brideName || couple.brideLabel || 'Bride';
  const weddingDisplay = couple.targetWeddingDate || 'Not specified';

  ctx.textAlign = 'left';
  const labelX = detailX + 34;
  const valueX = detailX + 250;

  const rows: Array<[string, string]> = [
    ['GROOM', groomDisplay],
    ['BRIDE', brideDisplay],
    ['WEDDING DATE', weddingDisplay],
    ['STATUS', couple.status || 'Pending Partner Input'],
  ];

  rows.forEach(([label, val], idx) => {
    const rowY = cursorY + 50 + idx * 48;
    ctx.fillStyle = '#64748b';
    ctx.font = '700 20px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(label, labelX, rowY);

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 24px system-ui, -apple-system, Segoe UI, sans-serif';
    const maxValW = detailW - 280;
    let display = val;
    while (ctx.measureText(display).width > maxValW && display.length > 4) {
      display = `${display.slice(0, -2)}…`;
    }
    ctx.fillText(display, valueX, rowY);
  });

  cursorY += detailH + 34;

  // Office footer note
  ctx.textAlign = 'center';
  ctx.fillStyle = '#334155';
  ctx.font = '600 21px system-ui, -apple-system, Segoe UI, sans-serif';
  const addressLines = wrapText(ctx, `Office: ${officeAddress}`, cardW - 120).slice(0, 2);
  addressLines.forEach((line, i) => {
    ctx.fillText(line, W / 2, cursorY + i * 30);
  });
  if (officeContact) {
    ctx.fillStyle = '#0f766e';
    ctx.font = '700 21px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(`Contact: ${officeContact}`, W / 2, cursorY + addressLines.length * 30 + 6);
  }

  ctx.restore();
  return canvas.toDataURL('image/png');
}

export async function downloadCouplePassCardPng(params: CouplePassCardParams): Promise<void> {
  const dataUrl = await generateCouplePassCardDataUrl(params);
  const safeCode = (params.couple.registrationNo || 'COUPLE-PASS')
    .replace(/[^A-Za-z0-9_-]/g, '-')
    .toUpperCase();
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `i-UPOD-Pass-${safeCode}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
