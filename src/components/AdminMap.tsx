import { useEffect, useRef, useState } from 'preact/hooks';
import {
  AC_ROOMS,
  AREAS,
  AUDI_BRACKET,
  BLOCKED,
  DOTTED_LINES,
  DOTTED_PATHS,
  FIXED_RECTS,
  GATES,
  LABELS,
  PARKING,
  PROJECTORS,
  SITE_OUTLINE,
  SLOTS,
  TREE_POS,
  UMBRELLA,
  VIEWBOX,
  WALL_SEGMENTS,
  WC_STALLS,
  WHITE_ROOM,
  ZONES,
} from '../lib/map';
import type { StallRecord } from '../lib/types';
import { formatINR } from '../lib/pricing';
import { AcBadge, AcMarker } from './AcMarker';

const STATE_FILL: Record<string, string> = {
  available: 'var(--stall-free)',
  reserved: 'var(--stall-reserved)',
  bought: 'var(--stall-sold)',
};

/** Tables recorded under the name "sold out" (reserved or paid) are drawn blue. */
const SOLD_OUT_NAME = /sold\s*out/i;

function isMarkedSoldOut(row: StallRecord | undefined): boolean {
  return !!row && SOLD_OUT_NAME.test(row.owner_name ?? '');
}

const ZONE_CLASS: Record<string, string> = {
  students: 'zone--students',
  hallway: 'zone--hallway',
  games: 'zone--games',
};

const MIN_K = 1;
const MAX_K = 6;

interface Props {
  rows: StallRecord[];
}

const SIZE_TEXT: Record<string, string> = { small: 'Small', medium: 'Medium', large: 'Big' };

const STATE_TEXT: Record<string, string> = {
  available: 'Available',
  reserved: 'Reserved (payment pending)',
  bought: 'Sold out / paid',
};

export default function AdminMap({ rows }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number } | null>(null);
  const moved = useRef(false);
  const candidate = useRef<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const detailId = pinned ?? hovered;
  const detail = detailId === null ? null : rows.find((row) => row.table_id === detailId) ?? null;

  const byId = new Map(rows.map((row) => [row.table_id, row]));

  function sizeOfFrame() {
    const el = frame.current;
    return {
      width: el?.clientWidth ?? 0,
      height: el?.clientHeight ?? 0,
    };
  }

  function clampCamera(next: { x: number; y: number; k: number }) {
    const { width, height } = sizeOfFrame();
    const k = Math.min(MAX_K, Math.max(MIN_K, next.k));
    const contentWidth = width * k;
    const contentHeight = width * (VIEWBOX.height / VIEWBOX.width) * k;
    const minX = Math.min(0, width - contentWidth);
    const minY = Math.min(0, height - contentHeight);
    return {
      k,
      x: Math.min(0, Math.max(minX, next.x)),
      y: Math.min(0, Math.max(minY, next.y)),
    };
  }

  function zoomAt(factor: number, clientX: number, clientY: number) {
    const el = frame.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = clientX - rect.left;
    const cy = clientY - rect.top;
    setCamera((current) => {
      const k = Math.min(MAX_K, Math.max(MIN_K, current.k * factor));
      const ratio = k / current.k;
      return clampCamera({
        k,
        x: current.x * ratio + cx * (1 - ratio),
        y: current.y * ratio + cy * (1 - ratio),
      });
    });
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.button !== 0) return;
    const { x, y } = event;
    drag.current = { x, y, startX: camera.x, startY: camera.y, moved: false };
    moved.current = false;
    (event.currentTarget as HTMLDivElement | null)?.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x, y });
    if (pointers.current.size === 2) {
      const pts = Array.from(pointers.current.values());
      const dx = pts[0].x - pts[1].x;
      const dy = pts[0].y - pts[1].y;
      pinch.current = { distance: Math.hypot(dx, dy) };
    }
  }

  function handlePointerMove(event: PointerEvent) {
    const { x, y } = event;
    pointers.current.set(event.pointerId, { x, y });
    if (drag.current) {
      drag.current.moved = true;
      const dx = x - drag.current.x;
      if (Math.abs(dx) + Math.abs(y - drag.current.y) > 3) moved.current = true;
      const dy = y - drag.current.y;
      if (pointers.current.size === 2 && pinch.current) {
        const pts = Array.from(pointers.current.values());
        const dx2 = pts[0].x - pts[1].x;
        const dy2 = pts[0].y - pts[1].y;
        const distance = Math.hypot(dx2, dy2);
        zoomAt(distance / pinch.current.distance, drag.current.x + dx / 2, drag.current.y + dy / 2);
        pinch.current.distance = distance;
      } else {
        setCamera((c) => clampCamera({ ...c, x: c.x + dx, y: c.y + dy }));
      }
    }
  }

  function handlePointerUp(event: PointerEvent) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (drag.current) {
      const tapped = !moved.current ? candidate.current : null;
      if (tapped !== null) {
        setPinned((current) => (current === tapped ? null : tapped));
      }
      candidate.current = null;
      (event.currentTarget as HTMLDivElement | null)?.releasePointerCapture?.(event.pointerId);
      drag.current = null;
    }
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    const { deltaY, clientX, clientY } = event;
    const factor = deltaY > 0 ? 0.88 : 1.14;
    zoomAt(factor, clientX, clientY);
  }

  function fitToScreen() {
    const { width, height } = sizeOfFrame();
    if (!width || !height) return;
    const scaleX = width / VIEWBOX.width;
    const scaleY = height / VIEWBOX.height;
    const k = Math.min(scaleX, scaleY) * 0.96;
    const contentWidth = VIEWBOX.width * k;
    const contentHeight = VIEWBOX.height * k;
    setCamera({
      k,
      x: (width - contentWidth) / 2,
      y: (height - contentHeight) / 2,
    });
  }

  useEffect(() => {
    fitToScreen();
    window.addEventListener('resize', fitToScreen);
    return () => window.removeEventListener('resize', fitToScreen);
  }, []);

  return (
    <div class="admin-map-shell">
      <div
        class="admin-map-frame"
        ref={frame}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={onWheel}
      >
        <div
          class="admin-map-stage"
          style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.k})` }}
        >
          <svg
            viewBox={`0 0 ${VIEWBOX.width} ${VIEWBOX.height}`}
            role="img"
            aria-label="Map of the Haat of the Peepal grounds with table numbers"
          >
            {/* Base grounds & Parking */}
            <polygon points={SITE_OUTLINE} class="site-ground" />
            <polygon points={PARKING} class="lot" />

            {/* Zone fills */}
            <polygon points={ZONES.students} class="zone zone--ground zone--students" />
            <polygon points={ZONES.hallway} class="zone zone--ground zone--hallway" />
            <polygon points={ZONES.games} class="zone zone--ground zone--games" />

            {/* Clickable bookable areas */}
            {AREAS.map((area) => {
              const isBookable = area.bookable !== false;
              return (
                <polygon
                  key={area.code}
                  points={area.polygon}
                  class={`zone zone--hit ${ZONE_CLASS[area.kind]} ${!isBookable ? 'zone--nonbookable' : ''}`}
                  role="img"
                  aria-label={`${area.code}, ${area.name}${!isBookable ? ' (Reserved)' : ''}`}
                />
              );
            })}

            {/* Non-bookable blush rooms */}
            {BLOCKED.map((room, idx) => (
              <g key={`blocked-${idx}`}>
                <rect x={room.x} y={room.y} width={room.w} height={room.h} class="blocked-room" />
                {room.label && (
                  <text
                    x={room.x + room.w / 2}
                    y={room.y + room.h / 2 + 8}
                    text-anchor="middle"
                    class="room-label"
                  >
                    {room.label}
                  </text>
                )}
              </g>
            ))}

            {/* White enclosed room above WC */}
            <polygon points={WHITE_ROOM} class="white-room" />

            {/* WC stalls */}
            {WC_STALLS.map((wc, idx) => (
              <rect key={`wc-${idx}`} x={wc.x} y={wc.y} width={wc.w} height={wc.h} class="wc-stall" />
            ))}

            {/* Non-bookable rectangles in Our Stalls & P1 */}
            {FIXED_RECTS.map((rect, idx) => {
              const cx = rect.x + rect.w / 2;
              const cy = rect.y + rect.h / 2;
              return (
                <rect
                  key={`fixed-${idx}`}
                  x={rect.x}
                  y={rect.y}
                  width={rect.w}
                  height={rect.h}
                  class="fixed-stall"
                  transform={rect.angle ? `rotate(${rect.angle} ${cx} ${cy})` : undefined}
                />
              );
            })}

            {/* Internal walls */}
            {WALL_SEGMENTS.map(([x1, y1, x2, y2], idx) => (
              <line key={`wall-${idx}`} x1={x1} y1={y1} x2={x2} y2={y2} class="plan-wall" />
            ))}

            {/* Dotted dividers & zones */}
            {DOTTED_LINES.map(([x1, y1, x2, y2], idx) => (
              <line key={`dotline-${idx}`} x1={x1} y1={y1} x2={x2} y2={y2} class="plan-dotted" />
            ))}
            {DOTTED_PATHS.map((d, idx) => (
              <path key={`dotpath-${idx}`} d={d} class="plan-dotted" />
            ))}
            <circle cx={UMBRELLA.cx} cy={UMBRELLA.cy} r={UMBRELLA.r} class="plan-dotted" />

            {/* Auditorium left bracket & label */}
            <path d={AUDI_BRACKET.path} class="audi-bracket" />
            <text
              x={AUDI_BRACKET.x}
              y={AUDI_BRACKET.y}
              text-anchor="middle"
              transform={`rotate(${AUDI_BRACKET.angle} ${AUDI_BRACKET.x} ${AUDI_BRACKET.y})`}
              class="map-label map-label--small"
            >
              Auditorium
            </text>

            {/* Tree icon in Our Stalls */}
            <g transform={`translate(${TREE_POS.x}, ${TREE_POS.y})`} class="plan-icon" aria-hidden="true">
              <line x1="0" y1="6" x2="0" y2="20" stroke="var(--olive)" stroke-width="2.2" stroke-linecap="round" />
              <line x1="0" y1="12" x2="-5" y2="8" stroke="var(--olive)" stroke-width="1.6" stroke-linecap="round" />
              <line x1="0" y1="11" x2="5" y2="7" stroke="var(--olive)" stroke-width="1.6" stroke-linecap="round" />
              <circle cx="0" cy="-2" r="10" fill="none" stroke="var(--olive)" stroke-width="1.8" />
              <circle cx="-7" cy="2" r="7" fill="none" stroke="var(--olive)" stroke-width="1.8" />
              <circle cx="7" cy="2" r="7" fill="none" stroke="var(--olive)" stroke-width="1.8" />
            </g>

            {/* Camera / projector icons in AV room & Stage */}
            {PROJECTORS.map((box, idx) => {
              const cx = box.x + box.w / 2;
              const cy = box.y + box.h / 2;
              return (
                <g key={`proj-${idx}`} class="plan-icon" aria-hidden="true">
                  <rect x={box.x} y={box.y} width={box.w} height={box.h} class="fixed-stall" />
                  <rect
                    x={cx - 7}
                    y={cy - 5}
                    width="10"
                    height="10"
                    rx="1.5"
                    fill="none"
                    stroke="var(--olive)"
                    stroke-width="1.6"
                  />
                  <polygon
                    points={`${cx + 3},${cy - 2} ${cx + 9},${cy - 5} ${cx + 9},${cy + 5} ${cx + 3},${cy + 2}`}
                    fill="none"
                    stroke="var(--olive)"
                    stroke-width="1.5"
                    stroke-linejoin="round"
                  />
                </g>
              );
            })}

            {/* Bookable tables (3 slots per drawn rectangle) */}
            {SLOTS.map((slot) => {
              const row = byId.get(slot.tableId);
              const state = row?.state ?? 'available';
              const fill = isMarkedSoldOut(row) ? 'var(--admin-soldout)' : STATE_FILL[state];
              const cx = slot.x + slot.w / 2;
              const cy = slot.y + slot.h / 2;
              const groupTransform =
                slot.angle && slot.cx !== undefined && slot.cy !== undefined
                  ? `rotate(${slot.angle} ${slot.cx} ${slot.cy})`
                  : undefined;

              return (
                <g
                  key={slot.tableId}
                  transform={groupTransform}
                  class={`stall${detailId === slot.tableId ? ' stall--detail' : ''}`}
                  onMouseEnter={() => setHovered(slot.tableId)}
                  onMouseLeave={() => setHovered(null)}
                  onPointerDown={() => {
                    candidate.current = slot.tableId;
                  }}
                >
                  <rect
                    x={slot.x}
                    y={slot.y}
                    width={slot.w}
                    height={slot.h}
                    rx={1.5}
                    fill={fill}
                    stroke={detailId === slot.tableId ? 'var(--ink)' : 'none'}
                    stroke-width={detailId === slot.tableId ? 2.5 : 0}
                  />
                  <text
                    x={cx}
                    y={cy}
                    dominant-baseline="central"
                    text-anchor="middle"
                    class="stall-number"
                  >
                    #{slot.tableId}
                  </text>
                </g>
              );
            })}

            {/* Outer site border drawn crisp on top */}
            <polygon points={SITE_OUTLINE} class="site-edge" />

            {/* Gate badges */}
            {GATES.map((gate, idx) => (
              <g key={`gate-${idx}`} transform={`rotate(${gate.angle} ${gate.x} ${gate.y})`}>
                <rect x={gate.x - 42} y={gate.y - 14} width="84" height="28" rx="6" class="gate" />
                <text x={gate.x} y={gate.y + 5} class="gate-label">
                  GATE
                </text>
              </g>
            ))}

            {/* Area labels */}
            {AREAS.map((area) => {
              const text = area.label.text ?? area.code;
              const wide = text.length > 3;
              return (
                <g class={`area-label ${wide ? 'area-label--wide' : ''}`} key={`label-${area.code}`}>
                  {text && (
                    <text x={area.label.x} y={area.label.y} text-anchor={area.label.anchor ?? 'start'}>
                      {text}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Air-conditioned rooms */}
            {AC_ROOMS.map((room) => (
              <AcMarker key={`ac-${room.code}`} x={room.x} y={room.y} />
            ))}
          </svg>
        </div>

        {/* Table details: hover previews, click pins */}
        <aside
            class={`admin-details${detail ? '' : ' admin-details--empty'}`}
            onPointerDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
          >
            {detail ? (
              <>
                <header class="admin-details-head">
                  <div>
                    <strong>Table #{detail.table_id}</strong>
                    <span class="admin-details-area">{detail.location || '—'}</span>
                  </div>
                  <div class="admin-details-actions">
                    <span class={`admin-state admin-state--${detail.state}`}>
                      {STATE_TEXT[detail.state] ?? detail.state}
                    </span>
                    {pinned !== null && (
                      <button type="button" class="admin-close" onClick={() => setPinned(null)} aria-label="Close table details">
                        ×
                      </button>
                    )}
                  </div>
                </header>

                <dl class="admin-details-list">
                  <dt>Size</dt>
                  <dd>{detail.size ? SIZE_TEXT[detail.size] : '—'}</dd>
                  <dt>Price</dt>
                  <dd>{detail.price ? formatINR(detail.price) : 'not paid'}</dd>
                  <dt>Owner</dt>
                  <dd>{detail.owner_name || '—'}</dd>
                  <dt>Email</dt>
                  <dd>{detail.owner_email || '—'}</dd>
                  <dt>Contact</dt>
                  <dd>{detail.owner_contact_no || '—'}</dd>
                  <dt>Selling</dt>
                  <dd>{detail.owner_selling_what || '—'}</dd>
                  <dt>Emailed</dt>
                  <dd>{detail.has_owner_been_emailed ? 'Yes' : 'No'}</dd>
                </dl>

                <p class="admin-details-hint">Click the table again to unpin.</p>
              </>
            ) : (
              <p class="admin-details-empty">Hover or click a table to see its owner, size, product and payment.</p>
            )}
        </aside>
      </div>

      <div class="admin-legend">
        <div class="legend-row">
          <span class="legend-swatch legend-free" />
          <span>Available</span>
          <span class="legend-swatch legend-reserved" />
          <span>Reserved</span>
          <span class="legend-swatch legend-sold" />
          <span>Sold</span>
        </div>
        <div class="legend-row">
          <span class="legend-swatch legend-blocked" />
          <span>Blocked / Fixed</span>
          <span class="legend-item">
            <AcBadge />
            Has A/C
          </span>
        </div>
      </div>
    </div>
  );
}