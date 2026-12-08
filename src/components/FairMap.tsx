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
  TREE_POS,
  UMBRELLA,
  VIEWBOX,
  WALL_SEGMENTS,
  WC_STALLS,
  WHITE_ROOM,
  ZONES,
} from '../lib/map';
import type { SlotView } from '../lib/layout';
import { formatINR } from '../lib/pricing';
import type { TableSize } from '../lib/types';
import { AcMarker } from './AcMarker';

interface Props {
  views: SlotView[];
  size: TableSize | null;
  selectedTableId: number | null;
  selectedArea: string | null;
  ready: boolean;
  onSelect: (view: SlotView) => void;
  onSelectArea: (code: string) => void;
  onBlocked: () => void;
}

const STATE_FILL: Record<string, string> = {
  available: 'var(--stall-free)',
  reserved: 'var(--stall-reserved)',
  bought: 'var(--stall-sold)',
};

const ZONE_CLASS: Record<string, string> = {
  students: 'zone--students',
  hallway: 'zone--hallway',
  games: 'zone--games',
};

const MIN_K = 1;
const MAX_K = 6;

export default function FairMap({
  views,
  size,
  selectedTableId,
  selectedArea,
  ready,
  onSelect,
  onSelectArea,
  onBlocked,
}: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef<{ x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number } | null>(null);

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
        x: cx - (cx - current.x) * ratio,
        y: cy - (cy - current.y) * ratio,
      });
    });
  }

  function zoomBy(factor: number) {
    const el = frame.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    zoomAt(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomAt(Math.exp(-event.deltaY * 0.0016), event.clientX, event.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  function onPointerDown(event: PointerEvent) {
    const el = event.currentTarget as HTMLElement;
    el.dataset.dragged = 'false';
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y) };
      drag.current = null;
      return;
    }
    drag.current = {
      x: camera.x,
      y: camera.y,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
  }

  function onPointerMove(event: PointerEvent) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current.distance > 0) {
        zoomAt(distance / pinch.current.distance, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      pinch.current = { distance };
      return;
    }

    const current = drag.current;
    if (!current) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.moved && Math.hypot(dx, dy) > 4) {
      current.moved = true;
      const el = event.currentTarget as HTMLElement;
      if (!el.hasPointerCapture(event.pointerId)) {
        el.setPointerCapture(event.pointerId);
      }
    }
    if (current.moved) {
      setCamera(clampCamera({ k: camera.k, x: current.x + dx, y: current.y + dy }));
    }
  }

  function onPointerUp(event: PointerEvent) {
    const el = event.currentTarget as HTMLElement;
    if (el.hasPointerCapture(event.pointerId)) {
      el.releasePointerCapture(event.pointerId);
    }
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const wasDragging = drag.current?.moved ?? false;
    drag.current = null;
    el.dataset.dragged = wasDragging ? 'true' : 'false';
  }

  function handleAreaClick(code: string) {
    if ((frame.current?.dataset.dragged ?? 'false') === 'true') return;
    onSelectArea(code);
  }

  function handleTableClick(event: Event, view: SlotView) {
    event.stopPropagation();
    if ((frame.current?.dataset.dragged ?? 'false') === 'true') return;
    if (!ready) {
      onBlocked();
      return;
    }
    onSelect(view);
  }

  function areaPrice(code: string): number | null {
    const options = views.filter((view) => view.slot.area === code && view.state === 'available');
    if (!options.length) return null;
    return Math.min(...options.map((view) => view.price));
  }

  return (
    <div class="map-shell">
      <div
        class="map-frame"
        ref={frame}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          class="map-stage"
          style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.k})` }}
        >
          <svg
            viewBox={`0 0 ${VIEWBOX.width} ${VIEWBOX.height}`}
            role="img"
            aria-label="Map of the Haat of the Peepal grounds"
          >
            {/* Base grounds & Parking */}
            <polygon points={SITE_OUTLINE} class="site-ground" />
            <polygon points={PARKING} class="lot" />

            {/* Zone fills matching pricing_plan.png in site palette */}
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
                  class={`zone zone--hit ${ZONE_CLASS[area.kind]} ${selectedArea === area.code ? 'zone--active' : ''} ${!isBookable ? 'zone--nonbookable' : ''}`}
                  role={isBookable ? 'button' : 'img'}
                  tabIndex={isBookable ? 0 : -1}
                  aria-label={`${area.code}, ${area.name}${!isBookable ? ' (Reserved)' : ''}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (isBookable) handleAreaClick(area.code);
                  }}
                  onKeyDown={(event) => {
                    if ((event.key === 'Enter' || event.key === ' ') && isBookable) {
                      event.preventDefault();
                      handleAreaClick(area.code);
                    }
                  }}
                />
              );
            })}

            {/* Non-bookable blush rooms (10, 11, 12, etc.) */}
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
            {views.map((view) => {
              const { slot } = view;
              const selected = view.tableId === selectedTableId;
              const showPrice = Boolean(size) && view.state === 'available';
              const cx = slot.x + slot.w / 2;
              const cy = slot.y + slot.h / 2;
              const verticalLabel = slot.h > slot.w * 1.25;
              const groupTransform =
                slot.angle && slot.cx !== undefined && slot.cy !== undefined
                  ? `rotate(${slot.angle} ${slot.cx} ${slot.cy})`
                  : undefined;

              return (
                <g
                  key={view.tableId}
                  transform={groupTransform}
                  class={`stall ${selected ? 'is-selected' : ''}`}
                  onClick={(event) => handleTableClick(event, view)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      handleTableClick(event, view);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`Table ${view.tableId} in ${slot.area}, ${view.state}, ${formatINR(view.price)}`}
                >
                  <rect
                    x={slot.x}
                    y={slot.y}
                    width={slot.w}
                    height={slot.h}
                    rx={1.5}
                    fill={STATE_FILL[view.state]}
                  />
                  {showPrice && (
                    <text
                      x={cx}
                      y={cy}
                      dominant-baseline="central"
                      transform={verticalLabel ? `rotate(-90 ${cx} ${cy})` : undefined}
                      class="stall-price"
                    >
                      {view.price}
                    </text>
                  )}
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

            {/* Bookable area typed labels + area prices */}
            {AREAS.map((area) => {
              const from = areaPrice(area.code);
              const text = area.label.text ?? area.code;
              const wide = text.length > 3;
              return (
                <g class={`area-label ${wide ? 'area-label--wide' : ''}`} key={`label-${area.code}`}>
                  {text && (
                    <text x={area.label.x} y={area.label.y} text-anchor={area.label.anchor ?? 'start'}>
                      {text}
                    </text>
                  )}
                  {size && from !== null && (
                    <text
                      x={area.label.x}
                      y={area.label.y + (text ? 14 : 0)}
                      text-anchor={area.label.anchor ?? 'start'}
                      class="area-price"
                    >
                      {formatINR(from)}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Non-bookable typed labels */}
            {LABELS.map((item, idx) => (
              <text
                key={`lbl-${idx}`}
                x={item.x}
                y={item.y}
                text-anchor={item.anchor ?? 'start'}
                transform={item.angle ? `rotate(${item.angle} ${item.x} ${item.y})` : undefined}
                class={`map-label ${item.variant ? `map-label--${item.variant}` : ''}`}
              >
                {item.text}
              </text>
            ))}

            {/* Air-conditioned rooms */}
            {AC_ROOMS.map((room) => (
              <AcMarker key={`ac-${room.code}`} x={room.x} y={room.y} />
            ))}
          </svg>
        </div>

        <div class="map-controls">
          <button type="button" onClick={() => zoomBy(1.35)} aria-label="Zoom in">
            +
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.35)} aria-label="Zoom out">
            −
          </button>
          <button
            type="button"
            class="map-reset"
            onClick={() => setCamera({ x: 0, y: 0, k: 1 })}
            aria-label="Reset zoom"
          >
            Reset
          </button>
        </div>

        <p class="map-hint">Drag to move · scroll or pinch to zoom · tap any table or zone</p>
      </div>
    </div>
  );
}
