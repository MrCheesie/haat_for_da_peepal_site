/** Snowflake badge used to mark air-conditioned rooms on the map and in the legend. */

const SPOKE_ANGLES = [30, 90, 150];
const SPOKE_RADIUS = 4.8;

export function AcGlyph() {
  return (
    <g class="ac-glyph" aria-hidden="true">
      <rect x={-7} y={-7} width={14} height={14} rx={3.5} class="ac-chip" />
      {SPOKE_ANGLES.map((angle) => {
        const rad = (angle * Math.PI) / 180;
        const dx = Math.cos(rad) * SPOKE_RADIUS;
        const dy = Math.sin(rad) * SPOKE_RADIUS;
        return <line key={angle} x1={-dx} y1={-dy} x2={dx} y2={dy} class="ac-flake" />;
      })}
    </g>
  );
}

/** Marker placed inside an area of the SVG map. */
export function AcMarker({ x, y }: { x: number; y: number }) {
  return (
    <g class="ac-marker" transform={`translate(${x} ${y})`}>
      <title>Has A/C</title>
      <AcGlyph />
    </g>
  );
}

/** Standalone badge for the HTML legend under the map. */
export function AcBadge() {
  return (
    <svg class="ac-badge" viewBox="-9 -9 18 18" width="18" height="18" aria-hidden="true">
      <AcGlyph />
    </svg>
  );
}
