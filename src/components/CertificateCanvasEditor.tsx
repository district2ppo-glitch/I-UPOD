import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CertificateCanvasBlock,
  CertificateLayoutTemplate,
  CertificateSignatorySnapshot,
  IssuedCertificate,
  Municipality,
} from '../types';
import {
  clampBlockGeometry,
  getLockedQrFooterMetrics,
  getLogicalCanvasPx,
  getMunicipalityLogoBySlot,
  getPaperDimensionsMm,
  interpolateCertificateText,
  PAPER_SIZE_SPECS,
  ResolvedCoupleCertificateData,
} from '../utils/certificateLayout';
import { formatVerificationDate } from '../utils/certificateVerification';
import { isSafeImageUrl } from '../utils/pmocUtils';
import { IupodOfficialLogo } from './IupodOfficialLogo';
import {
  Grid3X3,
  Magnet,
  Maximize2,
  Move,
  QrCode,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface CertificateCanvasEditorProps {
  layout: CertificateLayoutTemplate;
  municipality: Municipality;
  logoUrls?: [string | undefined, string | undefined, string | undefined];
  coupleData: ResolvedCoupleCertificateData;
  signatories: CertificateSignatorySnapshot[];
  issuedCert: IssuedCertificate | null;
  footerQrDataUrl: string;
  isSandboxCert: boolean;
  readOnly: boolean;
  selectedBlockId: string | null;
  onSelectBlock: (blockId: string | null) => void;
  onUpdateBlock: (
    blockId: string,
    patch: Partial<CertificateCanvasBlock>,
    commitHistory?: boolean
  ) => void;
  onRequestEditBlockText?: (blockId: string) => void;
  compactThumbnail?: boolean;
  fixedStageWidth?: number;
}

type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const HANDLE_STYLES: Record<ResizeHandle, { className: string; cursor: string }> = {
  nw: { className: '-top-1.5 -left-1.5', cursor: 'nwse-resize' },
  n: { className: '-top-1.5 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  ne: { className: '-top-1.5 -right-1.5', cursor: 'nesw-resize' },
  e: { className: 'top-1/2 -right-1.5 -translate-y-1/2', cursor: 'ew-resize' },
  se: { className: '-bottom-1.5 -right-1.5', cursor: 'nwse-resize' },
  s: { className: '-bottom-1.5 left-1/2 -translate-x-1/2', cursor: 'ns-resize' },
  sw: { className: '-bottom-1.5 -left-1.5', cursor: 'nesw-resize' },
  w: { className: 'top-1/2 -left-1.5 -translate-y-1/2', cursor: 'ew-resize' },
};

const FONT_FAMILY_CSS: Record<string, string> = {
  serif: "'Playfair Display', Georgia, serif",
  sans: "'DM Sans', system-ui, -apple-system, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
};

const FONT_WEIGHT_CSS: Record<string, number> = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
};

const CertificateCanvasEditorInner: React.FC<CertificateCanvasEditorProps> = ({
  layout,
  municipality,
  logoUrls,
  coupleData,
  signatories,
  issuedCert,
  footerQrDataUrl,
  isSandboxCert,
  readOnly,
  selectedBlockId,
  onSelectBlock,
  onUpdateBlock,
  onRequestEditBlockText,
  compactThumbnail = false,
  fixedStageWidth,
}) => {
  const resolveLogoUrl = (slot: 1 | 2 | 3 = 1): string | undefined => {
    if (logoUrls) return logoUrls[slot - 1];
    return getMunicipalityLogoBySlot(municipality, slot);
  };
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const [stageWidth, setStageWidth] = useState<number>(() =>
    typeof fixedStageWidth === 'number' && fixedStageWidth > 80
      ? fixedStageWidth
      : compactThumbnail
      ? 310
      : 760
  );
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit');
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ vCenter: boolean; hCenter: boolean }>({
    vCenter: false,
    hCenter: false,
  });

  const { widthMm, heightMm } = useMemo(
    () => getPaperDimensionsMm(layout.paperSize, layout.orientation),
    [layout.paperSize, layout.orientation]
  );

  const { widthPx, heightPx } = useMemo(
    () => getLogicalCanvasPx(layout.paperSize, layout.orientation),
    [layout.paperSize, layout.orientation]
  );

  // Track available preview container width for crisp Fit-to-Screen scaling.
  // Uses rAF + scrollbar-safe hysteresis (>18px after initial measurement) so an
  // appearing/disappearing 15px OS scrollbar can NEVER trigger an infinite resize-shake loop.
  useEffect(() => {
    if (typeof fixedStageWidth === 'number' && fixedStageWidth > 80) return;
    const el = stageContainerRef.current;
    if (!el) return;
    const pad = compactThumbnail ? 8 : 28;
    let rafId: number | null = null;
    let hasMeasuredOnce = false;

    const measure = () => {
      rafId = null;
      const w = el.clientWidth;
      if (w > 80) {
        const nextW = Math.round(w - pad);
        setStageWidth((prev) => {
          if (!hasMeasuredOnce) {
            hasMeasuredOnce = true;
            return nextW;
          }
          return Math.abs(prev - nextW) > 18 ? nextW : prev;
        });
      }
    };

    measure();
    const ro = new ResizeObserver(() => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(measure);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [compactThumbnail, fixedStageWidth]);

  const effectiveStageWidth =
    typeof fixedStageWidth === 'number' && fixedStageWidth > 80 ? fixedStageWidth : stageWidth;

  const fitScale = useMemo(() => {
    const raw = effectiveStageWidth / widthPx;
    return Math.max(compactThumbnail ? 0.12 : 0.28, Math.min(1.15, raw));
  }, [effectiveStageWidth, widthPx, compactThumbnail]);

  const activeScale = compactThumbnail ? fitScale : zoomMode === 'fit' ? fitScale : zoomMode;

  const visibleBlocks = useMemo(
    () => layout.blocks.filter((b) => b.visible && b.kind !== 'qr_footer'),
    [layout.blocks]
  );

  const lockedFooterMetrics = useMemo(
    () => getLockedQrFooterMetrics(layout.paperSize, layout.orientation, layout.showBorder),
    [layout.paperSize, layout.orientation, layout.showBorder]
  );

  // Cancel inline text edit if selection changes or readOnly flips
  useEffect(() => {
    if (readOnly || inlineEditingId !== selectedBlockId) {
      setInlineEditingId(null);
    }
  }, [readOnly, selectedBlockId, inlineEditingId]);

  // Keyboard arrow nudging for selected block
  useEffect(() => {
    if (readOnly || !selectedBlockId || inlineEditingId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const block = layout.blocks.find((b) => b.id === selectedBlockId);
      if (!block || block.kind === 'qr_footer') return;

      const step = e.shiftKey ? 2 : 0.5;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;

      e.preventDefault();
      const clamped = clampBlockGeometry({
        ...block,
        x: block.x + dx,
        y: block.y + dy,
      });
      onUpdateBlock(block.id, { x: clamped.x, y: clamped.y }, true);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [readOnly, selectedBlockId, inlineEditingId, layout.blocks, onUpdateBlock]);

  // Pointer drag handler for moving a box (locked blocks like qr_footer cannot be moved)
  const startDragBlock = (e: React.PointerEvent, block: CertificateCanvasBlock) => {
    if (readOnly || block.kind === 'qr_footer' || inlineEditingId === block.id) return;
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelectBlock(block.id);

    const sheetEl = sheetRef.current;
    if (!sheetEl) return;
    const rect = sheetEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = block.x;
    const origY = block.y;
    let latestPatch: Partial<CertificateCanvasBlock> | null = null;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const deltaXPct = ((ev.clientX - startClientX) / rect.width) * 100;
      const deltaYPct = ((ev.clientY - startClientY) / rect.height) * 100;
      if (!moved && Math.abs(deltaXPct) < 0.2 && Math.abs(deltaYPct) < 0.2) return;
      moved = true;

      let nextX = origX + deltaXPct;
      let nextY = origY + deltaYPct;
      let snappedV = false;
      let snappedH = false;

      if (snapEnabled) {
        const centerX = nextX + block.width / 2;
        const centerY = nextY + block.height / 2;
        if (Math.abs(centerX - 50) <= 1.2) {
          nextX = 50 - block.width / 2;
          snappedV = true;
        }
        if (Math.abs(centerY - 50) <= 1.2) {
          nextY = 50 - block.height / 2;
          snappedH = true;
        }
      }

      setSnapGuides({ vCenter: snappedV, hCenter: snappedH });

      const clamped = clampBlockGeometry({
        ...block,
        x: nextX,
        y: nextY,
      });
      latestPatch = { x: clamped.x, y: clamped.y };
      onUpdateBlock(block.id, latestPatch, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setSnapGuides({ vCenter: false, hCenter: false });
      if (moved && latestPatch) {
        onUpdateBlock(block.id, latestPatch, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Pointer resize handler for any of the 8 edge/corner handles
  const startResizeBlock = (
    e: React.PointerEvent,
    block: CertificateCanvasBlock,
    handle: ResizeHandle
  ) => {
    if (readOnly || block.kind === 'qr_footer') return;
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectBlock(block.id);

    const sheetEl = sheetRef.current;
    if (!sheetEl) return;
    const rect = sheetEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const orig = { x: block.x, y: block.y, width: block.width, height: block.height };
    let latestPatch: Partial<CertificateCanvasBlock> | null = null;

    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - startClientX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startClientY) / rect.height) * 100;

      let { x, y, width, height } = orig;

      if (handle.includes('e')) {
        width = Math.max(8, Math.min(100 - orig.x, orig.width + dxPct));
      }
      if (handle.includes('w')) {
        const maxLeft = orig.x + orig.width - 8;
        const nextX = Math.max(0, Math.min(maxLeft, orig.x + dxPct));
        width = orig.width + (orig.x - nextX);
        x = nextX;
      }
      if (handle.includes('s')) {
        height = Math.max(4, Math.min(100 - orig.y, orig.height + dyPct));
      }
      if (handle.includes('n')) {
        const maxTop = orig.y + orig.height - 4;
        const nextY = Math.max(0, Math.min(maxTop, orig.y + dyPct));
        height = orig.height + (orig.y - nextY);
        y = nextY;
      }

      const clamped = clampBlockGeometry({
        ...block,
        x,
        y,
        width,
        height,
      });
      latestPatch = {
        x: clamped.x,
        y: clamped.y,
        width: clamped.width,
        height: clamped.height,
      };
      onUpdateBlock(block.id, latestPatch, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (latestPatch) {
        onUpdateBlock(block.id, latestPatch, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const borderClasses = !layout.showBorder
    ? ''
    : layout.borderStyle === 'classic_double'
    ? 'border-[6px] border-double'
    : layout.borderStyle === 'heritage_gold'
    ? 'border-[8px] border-double'
    : layout.borderStyle === 'civic_navy'
    ? 'border-[5px]'
    : 'border-[2px]';

  const borderColor =
    layout.borderStyle === 'heritage_gold' ? '#b45309' : layout.accentColor || '#0f294a';

  const paperSpec = PAPER_SIZE_SPECS[layout.paperSize] || PAPER_SIZE_SPECS.a4;

  const renderBlockInterior = (block: CertificateCanvasBlock) => {
    const fontFamily = FONT_FAMILY_CSS[block.fontFamily || 'sans'];
    const fontWeight = FONT_WEIGHT_CSS[block.fontWeight || 'normal'];
    const fontSize = `${block.fontSizePt || 11}pt`;
    const alignClass =
      block.align === 'left'
        ? 'text-left'
        : block.align === 'right'
        ? 'text-right'
        : 'text-center';

    if (block.kind === 'seal') {
      const slot: 1 | 2 | 3 = block.logoSlot === 2 || block.logoSlot === 3 ? block.logoSlot : 1;
      const logoSrc = resolveLogoUrl(slot);
      const hasMunicipalLogo = Boolean(logoSrc && isSafeImageUrl(logoSrc));
      const blockOpacity =
        typeof block.opacity === 'number' ? Math.max(0.05, Math.min(1, block.opacity)) : 1;
      return (
        <div
          className={`w-full h-full flex items-center ${
            block.align === 'left'
              ? 'justify-start'
              : block.align === 'right'
              ? 'justify-end'
              : 'justify-center'
          }`}
        >
          {hasMunicipalLogo ? (
            <img
              src={logoSrc}
              alt={`${municipality.name} Logo ${slot}`}
              referrerPolicy="no-referrer"
              loading={compactThumbnail ? 'lazy' : undefined}
              decoding="async"
              className="max-w-full max-h-full object-contain select-none pointer-events-none"
              style={{ opacity: blockOpacity }}
            />
          ) : !readOnly ? (
            <div className="cert-editor-chrome w-full h-full max-w-[92px] max-h-[92px] rounded-full border border-dashed border-slate-300 bg-slate-50/70 flex items-center justify-center text-center px-2">
              <span className="text-[8.5pt] font-medium text-slate-400 leading-tight">
                {slot === 1 ? 'Logo 1 (Seal)' : `Logo ${slot}`}
              </span>
            </div>
          ) : null}
        </div>
      );
    }

    if (block.kind === 'parties') {
      const basePt = block.fontSizePt || 15.5;
      const metaPt = Math.max(7.5, Math.round(basePt * 0.56 * 10) / 10);
      const showMeta = block.showAgeAndAddress !== false;

      const groomMetaParts: string[] = [];
      if (coupleData.groomAge !== null) groomMetaParts.push(`${coupleData.groomAge} yrs old`);
      if (coupleData.groomAddress) groomMetaParts.push(coupleData.groomAddress);

      const brideMetaParts: string[] = [];
      if (coupleData.brideAge !== null) brideMetaParts.push(`${coupleData.brideAge} yrs old`);
      if (coupleData.brideAddress) brideMetaParts.push(coupleData.brideAddress);

      return (
        <div
          className={`w-full h-full flex flex-col justify-center px-3 ${alignClass} ${
            block.showDividerLines !== false ? 'border-y border-slate-300/90' : ''
          }`}
          style={{ color: block.color || '#0f172a' }}
        >
          <div
            style={{
              fontFamily: FONT_FAMILY_CSS.sans,
              fontSize: `${Math.max(7.5, metaPt * 0.92)}pt`,
              color: '#64748b',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              marginBottom: '3px',
            }}
          >
            Contracting Parties
          </div>

          <div
            style={{
              fontFamily,
              fontSize: `${basePt}pt`,
              fontWeight,
              fontStyle: block.italic ? 'italic' : 'normal',
              textTransform: block.uppercase ? 'uppercase' : 'none',
              lineHeight: 1.18,
            }}
          >
            {coupleData.groomName}
          </div>
          {showMeta && (
            <div
              style={{
                fontFamily: FONT_FAMILY_CSS.sans,
                fontSize: `${metaPt}pt`,
                color: '#475569',
                lineHeight: 1.25,
                marginTop: '1px',
              }}
            >
              {groomMetaParts.length > 0
                ? groomMetaParts.join(' · ')
                : 'Age & residential address auto-filled from intake'}
            </div>
          )}

          <div
            style={{
              fontFamily: FONT_FAMILY_CSS.serif,
              fontStyle: 'italic',
              fontSize: `${Math.max(8, basePt * 0.62)}pt`,
              color: '#64748b',
              margin: '2px 0',
            }}
          >
            and
          </div>

          <div
            style={{
              fontFamily,
              fontSize: `${basePt}pt`,
              fontWeight,
              fontStyle: block.italic ? 'italic' : 'normal',
              textTransform: block.uppercase ? 'uppercase' : 'none',
              lineHeight: 1.18,
            }}
          >
            {coupleData.brideName}
          </div>
          {showMeta && (
            <div
              style={{
                fontFamily: FONT_FAMILY_CSS.sans,
                fontSize: `${metaPt}pt`,
                color: '#475569',
                lineHeight: 1.25,
                marginTop: '1px',
              }}
            >
              {brideMetaParts.length > 0
                ? brideMetaParts.join(' · ')
                : 'Age & residential address auto-filled from intake'}
            </div>
          )}
        </div>
      );
    }

    if (block.kind === 'counselors') {
      const basePt = block.fontSizePt || 9.5;
      const subPt = Math.max(6.5, Math.round(basePt * 0.8 * 10) / 10);
      const cols =
        signatories.length <= 1
          ? 1
          : signatories.length === 2
          ? 2
          : signatories.length === 3
          ? 3
          : signatories.length === 4
          ? 4
          : 3;

      if (signatories.length === 0) {
        return (
          <div className="w-full h-full flex items-center justify-center border border-dashed border-amber-400 bg-amber-50/50 rounded px-3 text-center">
            <span
              style={{
                fontFamily: FONT_FAMILY_CSS.sans,
                fontSize: '9pt',
                color: '#92400e',
              }}
            >
              Select accredited counselor(s) in the Counselors tab
            </span>
          </div>
        );
      }

      return (
        <div
          className="w-full h-full grid items-end gap-x-5 gap-y-2 px-2"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            color: block.color || '#0f172a',
          }}
        >
          {signatories.map((sig, idx) => (
            <div
              key={`${sig.counselorId || sig.name}-${idx}`}
              className="text-center flex flex-col justify-end min-w-0"
            >
              <div
                className="border-b border-slate-500 pb-0.5 truncate"
                style={{
                  fontFamily,
                  fontSize: `${basePt}pt`,
                  fontWeight,
                  textTransform: block.uppercase ? 'uppercase' : 'none',
                  lineHeight: 1.2,
                }}
              >
                {sig.name || 'Counselor Name'}
              </div>
              <div
                className="truncate mt-0.5"
                style={{
                  fontFamily: FONT_FAMILY_CSS.sans,
                  fontSize: `${subPt}pt`,
                  color: '#475569',
                  lineHeight: 1.2,
                }}
              >
                {sig.title || 'Accredited PMOC Counselor'}
              </div>
              {block.showAccreditation !== false && sig.accreditationNumber && (
                <div
                  className="truncate"
                  style={{
                    fontFamily: FONT_FAMILY_CSS.mono,
                    fontSize: `${Math.max(6.2, subPt * 0.9)}pt`,
                    color: '#64748b',
                    lineHeight: 1.2,
                  }}
                >
                  Accred. No. {sig.accreditationNumber}
                </div>
              )}
            </div>
          ))}
        </div>
      );
    }

    if (block.kind === 'qr_footer') {
      const basePt = block.fontSizePt || 8;
      return (
        <div className="w-full h-full border-t border-slate-200 pt-1.5 px-2 flex items-center justify-between gap-3">
          <div className="flex flex-col items-start gap-0.5 min-w-0">
            <IupodOfficialLogo variant="full" className="h-6 w-auto shrink-0" />
            <span
              style={{
                fontFamily: FONT_FAMILY_CSS.sans,
                fontSize: `${Math.max(6.5, basePt * 0.92)}pt`,
                color: isSandboxCert ? '#be123c' : '#64748b',
                fontWeight: isSandboxCert ? 700 : 400,
              }}
            >
              {isSandboxCert
                ? 'SANDBOX TRAINING DOCUMENT · NOT VALID FOR MARRIAGE LICENSE'
                : 'Official Electronic PMOC Certificate · Province of Iloilo'}
            </span>
          </div>

          {layout.showVerificationCode ? (
            <div className="flex items-center gap-2.5 shrink-0">
              <div
                className="text-right"
                style={{
                  fontFamily: FONT_FAMILY_CSS.mono,
                  fontSize: `${basePt}pt`,
                  color: '#475569',
                  lineHeight: 1.28,
                }}
              >
                <div>
                  <span style={{ color: '#94a3b8' }}>Control No: </span>
                  <strong style={{ color: isSandboxCert ? '#be123c' : '#0f172a' }}>
                    {coupleData.controlNumber}
                  </strong>
                </div>
                <div>
                  <span style={{ color: '#94a3b8' }}>Verify Hash: </span>
                  <strong style={{ color: '#0f172a' }}>
                    {issuedCert?.verificationHash ||
                      (isSandboxCert ? 'SBX-PREVIEW' : 'UPOD-PREVIEW')}
                  </strong>
                </div>
                <div>
                  <span style={{ color: '#94a3b8' }}>Issued: </span>
                  <span>
                    {issuedCert ? formatVerificationDate(issuedCert.issuedAt) : coupleData.issuedDate}
                  </span>
                  {' · '}
                  <span style={{ color: '#94a3b8' }}>Valid: </span>
                  <span>{coupleData.validUntil}</span>
                </div>
              </div>

              <div className="p-0.5 bg-white border border-slate-300 rounded shrink-0">
                {footerQrDataUrl ? (
                  <img
                    src={footerQrDataUrl}
                    alt={`Verify ${coupleData.controlNumber}`}
                    className="w-[54px] h-[54px] block select-none pointer-events-none"
                  />
                ) : (
                  <div className="w-[54px] h-[54px] flex items-center justify-center text-[8px] text-slate-400">
                    QR
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      );
    }

    // Default: Editable Text Box (supports live inline editing on double-click + {{merge_tokens}})
    const renderedText = interpolateCertificateText(block.content, coupleData.tokenMap);
    const isEditingHere = !readOnly && inlineEditingId === block.id;

    if (isEditingHere) {
      return (
        <textarea
          autoFocus
          value={block.content || ''}
          onChange={(e) => onUpdateBlock(block.id, { content: e.target.value }, false)}
          onBlur={() => {
            onUpdateBlock(block.id, { content: block.content || '' }, true);
            setInlineEditingId(null);
          }}
          onPointerDown={(e) => e.stopPropagation()}
          className={`w-full h-full resize-none bg-white/95 outline-none ring-2 ring-sky-500 rounded p-1 ${alignClass}`}
          style={{
            fontFamily,
            fontSize,
            fontWeight,
            fontStyle: block.italic ? 'italic' : 'normal',
            textTransform: block.uppercase ? 'uppercase' : 'none',
            color: block.color || '#0f172a',
            lineHeight: block.lineHeight || 1.35,
          }}
        />
      );
    }

    return (
      <div
        className={`w-full h-full flex flex-col justify-center overflow-hidden px-1 whitespace-pre-wrap break-words ${alignClass}`}
        style={{
          fontFamily,
          fontSize,
          fontWeight,
          fontStyle: block.italic ? 'italic' : 'normal',
          textTransform: block.uppercase ? 'uppercase' : 'none',
          color: block.color || '#0f172a',
          lineHeight: block.lineHeight || 1.35,
        }}
      >
        {renderedText || (
          <span className="text-slate-400 italic text-[10pt]">
            Double-click to type text...
          </span>
        )}
      </div>
    );
  };

  const scaledWidth = Math.round(widthPx * activeScale);
  const scaledHeight = Math.round(heightPx * activeScale);

  return (
    <div className={compactThumbnail ? '' : 'space-y-2.5'}>
      {/* Dynamic @page rule so browser print output matches exact chosen paper size & orientation */}
      {!compactThumbnail && (
        <style>{`
          @media print {
            @page {
              size: ${widthMm}mm ${heightMm}mm;
              margin: 0;
            }
            :root {
              --cert-print-w: ${widthMm}mm;
              --cert-print-h: ${heightMm}mm;
            }
          }
        `}</style>
      )}

      {/* Compact Canvas Stage Toolbar */}
      {!compactThumbnail && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <span className="font-semibold text-slate-900">
              {paperSpec.shortLabel} · {layout.orientation === 'landscape' ? 'Landscape' : 'Portrait'}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-500">
              {widthMm} × {heightMm} mm
            </span>
            {!readOnly && (
              <>
                <span aria-hidden="true" className="hidden sm:inline text-slate-300">
                  ·
                </span>
                <span className="hidden sm:inline text-[11px] text-slate-500">
                  Drag boxes to move · Pull corners to resize · Double-click text to edit
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!readOnly && (
              <>
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  className={`px-2 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                    showGrid
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                  title="Toggle alignment grid"
                >
                  <Grid3X3 className="w-3.5 h-3.5" />
                  <span>Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSnapEnabled((s) => !s)}
                  className={`px-2 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                    snapEnabled
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                  title="Snap boxes to horizontal & vertical center"
                >
                  <Magnet className="w-3.5 h-3.5" />
                  <span>Snap</span>
                </button>
              </>
            )}

            <div className="flex items-center border border-slate-200 rounded-md overflow-hidden bg-slate-50">
              <button
                type="button"
                onClick={() =>
                  setZoomMode((z) => {
                    const current = z === 'fit' ? fitScale : z;
                    return Math.max(0.35, Math.round((current - 0.1) * 100) / 100);
                  })
                }
                className="px-1.5 py-1 hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoomMode('fit')}
                className={`px-2 py-1 text-[11px] font-mono-tabular font-semibold cursor-pointer ${
                  zoomMode === 'fit'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-200/70'
                }`}
                title="Fit to screen"
              >
                {zoomMode === 'fit' ? 'Fit' : `${Math.round(activeScale * 100)}%`}
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoomMode((z) => {
                    const current = z === 'fit' ? fitScale : z;
                    return Math.min(1.25, Math.round((current + 0.1) * 100) / 100);
                  })
                }
                className="px-1.5 py-1 hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoomMode !== 'fit' && (
                <button
                  type="button"
                  onClick={() => setZoomMode('fit')}
                  className="px-1.5 py-1 border-l border-slate-200 hover:bg-slate-200/70 text-slate-700 cursor-pointer"
                  title="Reset zoom to Fit"
                >
                  <Maximize2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Drafted Desk Stage holding the scaled paper sheet */}
      <div
        ref={stageContainerRef}
        onPointerDown={() => {
          if (!readOnly && !compactThumbnail) onSelectBlock(null);
        }}
        className={
          compactThumbnail
            ? 'w-full overflow-hidden rounded-lg bg-slate-100/80 p-1 flex justify-center items-center pointer-events-none'
            : 'w-full overflow-x-auto overflow-y-hidden rounded-xl border border-slate-200 bg-slate-100/90 p-3.5 flex justify-center items-start min-h-[420px]'
        }
      >
        <div
          className={
            compactThumbnail
              ? 'relative shrink-0'
              : 'certificate-print-stage relative shrink-0'
          }
          style={{
            width: `${scaledWidth}px`,
            height: `${scaledHeight}px`,
          }}
        >
          <div
            ref={sheetRef}
            className={
              compactThumbnail
                ? 'bg-white shadow-xs relative overflow-hidden select-none'
                : 'certificate-print-area bg-white shadow-md relative overflow-hidden select-none'
            }
            style={{
              width: `${widthPx}px`,
              height: `${heightPx}px`,
              transform: `scale(${activeScale})`,
              transformOrigin: 'top left',
            }}
          >
            {/* Optional Custom Uploaded Background Image */}
            {layout.backgroundImageUrl && isSafeImageUrl(layout.backgroundImageUrl) && (
              <img
                src={layout.backgroundImageUrl}
                alt="Certificate Background"
                referrerPolicy="no-referrer"
                loading={compactThumbnail ? 'lazy' : undefined}
                decoding="async"
                className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover z-0"
                style={{ opacity: layout.backgroundOpacity ?? 1 }}
              />
            )}

            {/* Optional Decorative Border Inset Frame */}
            {layout.showBorder && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-[14px] z-[1] ${borderClasses}`}
                style={{ borderColor }}
              />
            )}

            {/* Optional Center Translucent Background Logo (picks Logo 1, 2, or 3 with custom opacity & size) */}
            {(() => {
              if (!layout.showLogoWatermark) return null;
              const wmSlot: 1 | 2 | 3 =
                layout.watermarkLogoSlot === 2 || layout.watermarkLogoSlot === 3
                  ? layout.watermarkLogoSlot
                  : 1;
              const wmSrc = resolveLogoUrl(wmSlot);
              if (!wmSrc || !isSafeImageUrl(wmSrc)) return null;
              const wmOpacity =
                typeof layout.watermarkOpacity === 'number'
                  ? Math.max(0.04, Math.min(0.5, layout.watermarkOpacity))
                  : 0.08;
              const wmScale =
                typeof layout.watermarkScale === 'number'
                  ? Math.max(20, Math.min(75, layout.watermarkScale))
                  : 38;
              return (
                <img
                  src={wmSrc}
                  alt=""
                  referrerPolicy="no-referrer"
                  loading={compactThumbnail ? 'lazy' : undefined}
                  decoding="async"
                  className="pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 object-contain z-[2]"
                  style={{
                    width: `${wmScale}%`,
                    maxHeight: `${Math.min(82, wmScale + 20)}%`,
                    opacity: wmOpacity,
                  }}
                />
              );
            })()}

            {/* Editor Alignment Grid (never prints) */}
            {showGrid && !readOnly && (
              <div
                aria-hidden="true"
                className="cert-editor-chrome pointer-events-none absolute inset-0 z-[3]"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(2,132,199,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(2,132,199,0.12) 1px, transparent 1px)',
                  backgroundSize: '5% 5%',
                }}
              />
            )}

            {/* Dynamic Center Snap Guidelines (never prints) */}
            {!readOnly && snapGuides.vCenter && (
              <div
                aria-hidden="true"
                className="cert-editor-chrome pointer-events-none absolute top-0 bottom-0 left-1/2 w-[1.5px] bg-sky-500 z-[40]"
              />
            )}
            {!readOnly && snapGuides.hCenter && (
              <div
                aria-hidden="true"
                className="cert-editor-chrome pointer-events-none absolute left-0 right-0 top-1/2 h-[1.5px] bg-sky-500 z-[40]"
              />
            )}

            {/* Positioned Interactive Blocks (excludes permanently locked qr_footer) */}
            {visibleBlocks.map((block) => {
                const isSelected = !readOnly && selectedBlockId === block.id;
                const layerZ = block.isBackgroundLayer ? 'z-[2]' : 'z-10';
                return (
                  <div
                    key={block.id}
                    onPointerDown={(e) => startDragBlock(e, block)}
                    onDoubleClick={(e) => {
                      if (readOnly) return;
                      e.stopPropagation();
                      onSelectBlock(block.id);
                      if (block.kind === 'text') {
                        setInlineEditingId(block.id);
                        onRequestEditBlockText?.(block.id);
                      }
                    }}
                    className={`absolute ${layerZ} transition-shadow ${
                      !readOnly
                        ? isSelected
                          ? 'ring-2 ring-sky-600 bg-sky-50/15 cursor-move z-20'
                          : 'hover:ring-1 hover:ring-sky-400/80 hover:ring-dashed cursor-move'
                        : ''
                    }`}
                    style={{
                      left: `${block.x}%`,
                      top: `${block.y}%`,
                      width: `${block.width}%`,
                      height: `${block.height}%`,
                    }}
                  >
                    {/* Non-print floating label chip when selected */}
                    {isSelected && (
                      <div className="cert-editor-chrome pointer-events-none absolute -top-6 left-0 flex items-center gap-1 px-2 py-0.5 rounded bg-sky-700 text-white text-[10px] font-semibold whitespace-nowrap shadow-sm z-30">
                        <Move className="w-2.5 h-2.5" />
                        <span>{block.label}</span>
                        <span className="font-mono-tabular opacity-80">
                          ({Math.round(block.x)}%, {Math.round(block.y)}% · {Math.round(block.width)}×
                          {Math.round(block.height)}%)
                        </span>
                      </div>
                    )}

                    {/* Block Content */}
                    {renderBlockInterior(block)}

                    {/* 8-Point Resize Handles (never print) */}
                    {isSelected &&
                      (Object.keys(HANDLE_STYLES) as ResizeHandle[]).map((handle) => (
                        <div
                          key={handle}
                          onPointerDown={(e) => startResizeBlock(e, block, handle)}
                          className={`cert-editor-chrome absolute w-3 h-3 rounded-sm bg-white border-2 border-sky-600 shadow-xs z-30 ${HANDLE_STYLES[handle].className}`}
                          style={{ cursor: HANDLE_STYLES[handle].cursor }}
                          title="Drag to resize"
                        />
                      ))}
                  </div>
                );
              })}

            {/* Permanently Locked i-UPOD Verification Footer (QR + Control No. + Hash + Valid Until)
                Auto-adjusts to paper size & orientation; cannot be moved, hidden, or deleted */}
            {(() => {
              const fm = lockedFooterMetrics;
              return (
                <div
                  className="pointer-events-none select-none absolute z-[15] border-t border-slate-200 pt-1.5 flex items-center justify-between gap-3"
                  style={{
                    left: `${fm.sideInsetPx}px`,
                    right: `${fm.sideInsetPx}px`,
                    bottom: `${fm.bottomPx}px`,
                  }}
                >
                  <div className="flex flex-col items-start gap-0.5 min-w-0">
                    <IupodOfficialLogo
                      variant="full"
                      className="w-auto shrink-0"
                      style={{ height: `${fm.logoHeightPx}px` }}
                    />
                    <span
                      className="truncate max-w-full"
                      style={{
                        fontFamily: FONT_FAMILY_CSS.sans,
                        fontSize: `${fm.captionPt}pt`,
                        color: isSandboxCert ? '#be123c' : '#64748b',
                        fontWeight: isSandboxCert ? 700 : 400,
                      }}
                    >
                      {isSandboxCert
                        ? 'SANDBOX TRAINING DOCUMENT · NOT VALID FOR MARRIAGE LICENSE'
                        : 'Official Electronic PMOC Certificate · Province of Iloilo'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div
                      className="text-right"
                      style={{
                        fontFamily: FONT_FAMILY_CSS.mono,
                        fontSize: `${fm.fontSizePt}pt`,
                        color: '#475569',
                        lineHeight: 1.28,
                      }}
                    >
                      <div>
                        <span style={{ color: '#94a3b8' }}>Control No: </span>
                        <strong style={{ color: isSandboxCert ? '#be123c' : '#0f172a' }}>
                          {coupleData.controlNumber}
                        </strong>
                      </div>
                      <div>
                        <span style={{ color: '#94a3b8' }}>Verify Hash: </span>
                        <strong style={{ color: '#0f172a' }}>
                          {issuedCert?.verificationHash ||
                            (isSandboxCert ? 'SBX-PREVIEW' : 'UPOD-PREVIEW')}
                        </strong>
                      </div>
                      <div>
                        <span style={{ color: '#94a3b8' }}>Issued: </span>
                        <span>
                          {issuedCert
                            ? formatVerificationDate(issuedCert.issuedAt)
                            : coupleData.issuedDate}
                        </span>
                        {' · '}
                        <span style={{ color: '#94a3b8' }}>Valid Until: </span>
                        <strong style={{ color: isSandboxCert ? '#be123c' : '#0f172a' }}>
                          {coupleData.validUntil}
                        </strong>
                      </div>
                    </div>

                    <div className="p-0.5 bg-white border border-slate-300 rounded shrink-0">
                      {footerQrDataUrl ? (
                        <img
                          src={footerQrDataUrl}
                          alt={`Verify ${coupleData.controlNumber}`}
                          style={{ width: `${fm.qrPx}px`, height: `${fm.qrPx}px` }}
                          className="block select-none pointer-events-none"
                        />
                      ) : compactThumbnail ? (
                        <div
                          style={{ width: `${fm.qrPx}px`, height: `${fm.qrPx}px` }}
                          className="flex items-center justify-center text-slate-700"
                        >
                          <QrCode style={{ width: `${Math.round(fm.qrPx * 0.85)}px`, height: `${Math.round(fm.qrPx * 0.85)}px` }} />
                        </div>
                      ) : (
                        <div
                          style={{ width: `${fm.qrPx}px`, height: `${fm.qrPx}px` }}
                          className="flex items-center justify-center text-[8px] text-slate-400"
                        >
                          QR
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Mandatory Sandbox Print Watermark & Banner (Always Prints, Cannot Be Hidden) */}
            {isSandboxCert && (
              <>
                <div className="absolute top-0 inset-x-0 z-50 bg-rose-600 text-white text-[10pt] font-extrabold uppercase tracking-[0.16em] py-1 text-center">
                  SANDBOX / TRAINING ONLY — NOT VALID FOR MARRIAGE LICENSE
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 z-40 flex items-center justify-center overflow-hidden"
                >
                  <div
                    className="border-4 border-rose-600/65 bg-white/75 px-8 py-3.5 rounded-xl text-center shadow-sm"
                    style={{ transform: 'rotate(-24deg)' }}
                  >
                    <p
                      className="font-black tracking-[0.16em] text-rose-700/80 uppercase"
                      style={{ fontSize: '24pt' }}
                    >
                      SANDBOX ONLY
                    </p>
                    <p
                      className="font-extrabold tracking-[0.14em] text-rose-700/85 uppercase mt-0.5"
                      style={{ fontSize: '11pt' }}
                    >
                      NOT VALID FOR MARRIAGE LICENSE
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const CertificateCanvasEditor = React.memo(CertificateCanvasEditorInner);
