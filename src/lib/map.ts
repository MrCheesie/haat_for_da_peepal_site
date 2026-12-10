import type { TableSize } from './types';
import { priceFor } from './pricing';

/**
 * Vector map traced directly from `pricing_plan.png` (1305 × 940), shifted up
 * by SHIFT_Y so there is no wasted top margin.
 *
 * Zones & pricing adders:
 *   - Zone 1 (Yellow · Gate / GAME / Café / G2): +₹100
 *   - Zone 2 (Green · AV Hallway): +₹50
 *   - Zone 3 (Blue · Auditorium wing P2 & P3): +₹150
 *
 * Every drawn bookable rectangle is divided into 3 table slots. Any available
 * slot can be booked as small (₹500), medium (₹800), or big (₹900) + zone adder.
 */

const SHIFT_Y = 70;

export const VIEWBOX = { width: 1305, height: 730 };

type Point = [number, number];

function shift(points: Point[]): string {
  return points.map(([x, y]) => `${x},${y - SHIFT_Y}`).join(' ');
}

function shiftPath(d: string): string {
  // Helper used only when defining paths directly in shifted coords.
  return d;
}

export function sy(y: number): number {
  return y - SHIFT_Y;
}

/** A drawn rectangle in the plan. Each bookable block holds 3 tables. */
export interface Block {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Optional clockwise rotation (degrees) around block center. */
  angle?: number;
}

export interface Area {
  code: string;
  name: string;
  blurb: string;
  kind: 'students' | 'hallway' | 'games';
  /** ₹ added on top of the chosen size's base price. */
  adder: number;
  polygon: string;
  label: { x: number; y: number; text: string; anchor?: 'start' | 'middle' | 'end' };
  blocks: Block[];
  note?: string;
  /** Whether tables in this area can be booked. Default true. */
  bookable?: boolean;
}

export const AREAS: Area[] = [
  {
    code: 'P3',
    name: 'Auditorium wing · P3',
    blurb: 'Upper auditorium wing, closest to the Our Stalls corner.',
    kind: 'students',
    adder: 150,
    polygon: shift([
      [98, 268],
      [270, 268],
      [273, 397],
      [102, 397],
    ]),
    label: { x: 186, y: sy(352), text: 'P3', anchor: 'middle' },
    blocks: [
      { x: 128, y: 292, w: 36, h: 44 },
      { x: 215, y: 291, w: 32, h: 43 },
      { x: 165, y: 364, w: 51, h: 25 },
    ],
  },
  {
    code: 'P2',
    name: 'Auditorium wing · P2',
    blurb: 'Middle section of the auditorium wing.',
    kind: 'students',
    adder: 150,
    polygon: shift([
      [102, 397],
      [273, 397],
      [280, 550],
      [110, 550],
    ]),
    label: { x: 194, y: sy(482), text: 'P2', anchor: 'middle' },
    blocks: [
      { x: 118, y: 426, w: 25, h: 34 },
      { x: 120, y: 470, w: 22, h: 32 },
      { x: 122, y: 512, w: 20, h: 30 },
      { x: 248, y: 420, w: 23, h: 46 },
      { x: 250, y: 477, w: 25, h: 61 },
    ],
    bookable: false,
  },
  {
    code: 'H1',
    name: 'AV hallway',
    blurb: 'Hallway & courtyard outside the AV room — right in the middle of the fair.',
    kind: 'hallway',
    adder: 50,
    polygon: shift([
      [485, 496],
      [725, 492],
      [846, 488],
      [846, 650],
      [1012, 650],
      [1012, 728],
      [292, 756],
      [292, 670],
      [429, 670],
      [429, 663],
      [502, 663],
      [502, 561],
      [429, 561],
      [429, 526],
      [485, 526],
    ]),
    label: { x: 718, y: sy(652), text: 'HALLWAY', anchor: 'middle' },
    blocks: [
      // Below AV doorway & right of doorway
      { x: 519, y: 504, w: 52, h: 24 },
      { x: 663, y: 500, w: 60, h: 20 },
      { x: 795, y: 496, w: 43, h: 17 },
      { x: 607, y: 538, w: 28, h: 20 },
      // Inside dotted box
      { x: 520, y: 593, w: 24, h: 49 },
      { x: 575, y: 590, w: 24, h: 49 },
      // Middle row (4 rectangles)
      { x: 632, y: 578, w: 38, h: 31 },
      { x: 684, y: 578, w: 39, h: 32 },
      { x: 735, y: 577, w: 42, h: 31 },
      { x: 789, y: 575, w: 41, h: 32 },
      // Bottom row (4 rectangles)
      { x: 656, y: 696, w: 41, h: 32 },
      { x: 712, y: 693, w: 42, h: 30 },
      { x: 770, y: 689, w: 38, h: 32 },
      { x: 823, y: 686, w: 47, h: 31 },
    ],
  },
  {
    code: 'G2',
    name: 'Gate & café side · G2',
    blurb: 'Main gate entry, GAME corner, Café cluster and G2.',
    kind: 'games',
    adder: 100,
    polygon: shift([
      [553, 132],
      [945, 158],
      [1212, 312],
      [1198, 410],
      [1074, 405],
      [1074, 520],
      [846, 515],
      [846, 329],
      [722, 329],
      [722, 246],
      [530, 246],
      [530, 181],
      [553, 181],
    ]),
    label: { x: 1044, y: sy(466), text: 'G2', anchor: 'middle' },
    blocks: [
      // Top-left & gate arc area
      { x: 595, y: 211, w: 39, h: 23 },
      { x: 645, y: 212, w: 36, h: 23 },
      { x: 704, y: 246, w: 27, h: 48 },
      { x: 767, y: 291, w: 34, h: 25 },
      { x: 856, y: 294, w: 27, h: 47 },
      // Inside dotted gate arc & beside it
      { x: 788, y: 172, w: 66, h: 46 },
      { x: 890, y: 191, w: 23, h: 40 },
      // GAME rectangle
      { x: 888, y: 364, w: 22, h: 65 },
      // Café tilted cluster (5 rectangles)
      { x: 1024, y: 266, w: 38, h: 29, angle: 28 },
      { x: 1074, y: 276, w: 34, h: 27, angle: 28 },
      { x: 1000, y: 312, w: 38, h: 29, angle: 28 },
      { x: 1049, y: 320, w: 36, h: 28, angle: 28 },
      { x: 974, y: 378, w: 28, h: 38, angle: 24 },
      // Inside dotted G2 box
      { x: 1025, y: 413, w: 42, h: 25 },
      { x: 1019, y: 485, w: 48, h: 28 },
      // Below GAME / left of G2
      { x: 858, y: 474, w: 24, h: 40 },
      { x: 958, y: 469, w: 33, h: 49 },
    ],
  },
];

/** Full colored zone polygons matching `pricing_plan.png` exactly. */
export const ZONES = {
  students: shift([
    [190, 106],
    [322, 123],
    [322, 267],
    [270, 267],
    [292, 756],
    [115, 766],
    [98, 270],
    [52, 270],
    [15, 314],
  ]),
  hallway: shift([
    [485, 352],
    [725, 352],
    [725, 488],
    [846, 488],
    [846, 650],
    [1012, 650],
    [1012, 728],
    [292, 756],
    [292, 670],
    [429, 670],
    [429, 663],
    [502, 663],
    [502, 561],
    [429, 561],
    [429, 526],
    [485, 526],
  ]),
  games: shift([
    [553, 132],
    [945, 158],
    [1212, 312],
    [1198, 410],
    [1074, 405],
    [1074, 520],
    [846, 515],
    [846, 329],
    [722, 329],
    [722, 246],
    [530, 246],
    [530, 181],
    [553, 181],
  ]),
};

/** Non-bookable blush rooms matching the red blocks in `pricing_plan.png`. */
export const BLOCKED: Array<{ x: number; y: number; w: number; h: number; label?: string }> = [
  { x: 322, y: sy(123), w: 231, h: 58 },
  { x: 274, y: sy(267), w: 140, h: 118 },
  { x: 280, y: sy(391), w: 142, h: 135, label: '12' },
  { x: 286, y: sy(531), w: 139, h: 139, label: '11' },
  { x: 417, y: sy(266), w: 93, h: 231 },
  { x: 455, y: sy(378), w: 30, h: 118 },
  { x: 429, y: sy(561), w: 72, h: 102 },
  { x: 512, y: sy(246), w: 209, h: 103 },
  { x: 729, y: sy(329), w: 117, h: 156, label: '10' },
];

/** Outer perimeter of the main fairgrounds + parking on the right. */
export const SITE_OUTLINE = shift([
  [190, 106],
  [945, 158],
  [1212, 312],
  [1178, 722],
  [115, 768],
  [15, 314],
]);

export const PARKING = shift([
  [1212, 312],
  [1305, 332],
  [1305, 716],
  [1178, 722],
]);

/** White enclosed room between G2 and Parking. */
export const WHITE_ROOM = shift([
  [1074, 405],
  [1198, 412],
  [1188, 522],
  [1074, 514],
]);

/** Non-bookable rectangles inside Our Stalls (top-left blue) & P1. */
export const FIXED_RECTS: Array<{ x: number; y: number; w: number; h: number; angle?: number }> = [
  // Our Stalls (3)
  { x: 133, y: sy(175), w: 36, h: 26, angle: -42 },
  { x: 102, y: sy(214), w: 38, h: 27, angle: -42 },
  { x: 243, y: sy(230), w: 43, h: 25 },
  // P1 (2 thin)
  { x: 124, y: sy(562), w: 9, h: 70 },
  { x: 243, y: sy(573), w: 10, h: 48 },
];

/** Solid structural walls inside the plan (excluding outer site edge & blocked rooms). */
export const WALL_SEGMENTS: Array<[number, number, number, number]> = [
  // Blue / Auditorium inner wall
  [98, sy(270), 115, sy(766)],
  // Our Stalls / P3 wall with doorway gap
  [98, sy(270), 165, sy(270)],
  [215, sy(270), 270, sy(270)],
  // Blue / Red right wall
  [270, sy(267), 292, sy(756)],
  // AV room walls + doorway opening at bottom
  [485, sy(352), 725, sy(352)],
  [485, sy(352), 485, sy(500)],
  [725, sy(352), 725, sy(492)],
  [485, sy(500), 595, sy(500)],
  [595, sy(500), 595, sy(490)],
  [648, sy(492), 725, sy(492)],
  [648, sy(492), 648, sy(482)],
  // Café divider tick between the 4 tilted stalls
  [1055, sy(292), 1039, sy(328)],
  // Small tick below top-left yellow rects
  [750, sy(350), 762, sy(350)],
];

/** Dotted dividers & zones matching `pricing_plan.png`. */
export const DOTTED_LINES: Array<[number, number, number, number]> = [
  // P3 / P2
  [102, sy(397), 273, sy(397)],
  // P2 / P1
  [107, sy(550), 280, sy(550)],
  // P1 / Stage
  [111, sy(652), 287, sy(652)],
];

export const DOTTED_PATHS: string[] = [
  // Curved arc under top GATE
  `M 708,${sy(158)} Q 765,${sy(238)} 888,${sy(248)}`,
  // Dotted L-frame next to GAME
  `M 848,${sy(362)} L 882,${sy(362)} L 882,${sy(446)} L 848,${sy(446)}`,
  // Dotted box around G2
  `M 1072,${sy(406)} L 1002,${sy(406)} L 1002,${sy(514)} L 1072,${sy(514)}`,
  // Dotted box in Green around the 2 vertical stalls
  `M 498,${sy(570)} L 616,${sy(570)} L 616,${sy(660)} L 498,${sy(660)} Z`,
];

export const WC_STALLS = [
  { x: 1012, y: sy(596), w: 66, h: 132 },
  { x: 1078, y: sy(594), w: 66, h: 131 },
  { x: 1144, y: sy(592), w: 38, h: 130 },
];

export const UMBRELLA = { cx: 922, cy: sy(695), r: 38 };

export const GATES = [
  { x: 985, y: sy(180), angle: 30 },
  { x: 1188, y: sy(560), angle: 95 },
];

export const PROJECTORS = [
  { x: 499, y: sy(373), w: 24, h: 36 }, // AV room
  { x: 197, y: sy(710), w: 48, h: 32 }, // Stage
];

export const TREE_POS = { x: 280, y: sy(142) };

export const AUDI_BRACKET = {
  path: `M 94,${sy(396)} L 76,${sy(396)} L 86,${sy(685)} L 106,${sy(685)}`,
  x: 64,
  y: sy(542),
  angle: -86,
};

/** Typed labels replacing every handwritten label in `pricing_plan.png`. */
export const LABELS: Array<{
  text: string;
  x: number;
  y: number;
  angle?: number;
  anchor?: 'start' | 'middle' | 'end';
  variant?: 'zone' | 'room' | 'small' | 'caption' | 'wc' | 'parking';
}> = [
  { text: 'Our Stalls', x: 228, y: sy(188), anchor: 'middle', variant: 'small' },
  { text: 'P1', x: 196, y: sy(602), anchor: 'middle', variant: 'zone' },
  { text: 'Stage', x: 204, y: sy(690), anchor: 'middle', variant: 'small' },
  { text: 'AV', x: 560, y: sy(435), anchor: 'middle', variant: 'zone' },
  { text: 'Café', x: 1126, y: sy(384), anchor: 'middle', variant: 'small' },
  { text: 'GAME', x: 868, y: sy(404), angle: 90, anchor: 'middle', variant: 'caption' },
  { text: 'Umbrella', x: 922, y: sy(690), anchor: 'middle', variant: 'caption' },
  { text: 'Area', x: 922, y: sy(704), anchor: 'middle', variant: 'caption' },
  { text: 'WC', x: 1045, y: sy(652), anchor: 'middle', variant: 'wc' },
  { text: 'WC', x: 1111, y: sy(650), anchor: 'middle', variant: 'wc' },
  { text: 'WC', x: 1163, y: sy(648), angle: 90, anchor: 'middle', variant: 'wc' },
  { text: 'Parking', x: 1250, y: sy(520), angle: 88, anchor: 'middle', variant: 'parking' },
];

/** Rooms with air conditioning: shown as a snowflake badge on the map. */
export const AC_ROOMS: Array<{ /** Which room or area it sits in. */ code: string; x: number; y: number }> = [
  { code: 'P3', x: 212, y: sy(352) },
  { code: 'P2', x: 222, y: sy(482) },
  { code: 'P1', x: 224, y: sy(602) },
  { code: '10', x: 824, y: sy(348) },
  { code: '11', x: 404, y: sy(548) },
  { code: '12', x: 400, y: sy(410) },
  { code: 'AV', x: 640, y: sy(380) },
];

export interface Slot {
  /** Stable numeric id, also the `table_id` used in NocoDB. */
  tableId: number;
  id: string;
  area: string;
  adder: number;
  /** Position in the SVG coordinate space (y already shifted). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Optional rotation around (cx, cy) for tilted Café rectangles. */
  angle?: number;
  cx?: number;
  cy?: number;
}

/** Three tables per drawn rectangle. */
const PER_BLOCK = 3;
const INNER_GAP = 2;

function buildSlots(): Slot[] {
  const slots: Slot[] = [];
  AREAS.forEach((area, areaIndex) => {
    if (area.bookable === false) return;
    let index = 0;
    for (const block of area.blocks) {
      const horizontal = block.w >= block.h;
      const bx = block.x;
      const by = sy(block.y);
      const cx = bx + block.w / 2;
      const cy = by + block.h / 2;

      for (let i = 0; i < PER_BLOCK; i++) {
        index += 1;
        const w = horizontal ? (block.w - INNER_GAP * (PER_BLOCK - 1)) / PER_BLOCK : block.w;
        const h = horizontal ? block.h : (block.h - INNER_GAP * (PER_BLOCK - 1)) / PER_BLOCK;
        const x = horizontal ? bx + i * (w + INNER_GAP) : bx;
        const y = horizontal ? by : by + i * (h + INNER_GAP);

        slots.push({
          tableId: areaIndex * 100 + index,
          id: `${area.code}-${index}`,
          area: area.code,
          adder: area.adder,
          x,
          y,
          w,
          h,
          angle: block.angle,
          cx: block.angle ? cx : undefined,
          cy: block.angle ? cy : undefined,
        });
      }
    }
    if (index !== area.blocks.length * PER_BLOCK) {
      throw new Error(`Area ${area.code} produced ${index} tables`);
    }
  });
  return slots;
}

export const SLOTS: Slot[] = buildSlots();

export const SLOTS_BY_AREA: Record<string, Slot[]> = SLOTS.reduce(
  (acc, slot) => {
    (acc[slot.area] ??= []).push(slot);
    return acc;
  },
  {} as Record<string, Slot[]>,
);

export const AREA_BY_CODE: Record<string, Area> = Object.fromEntries(
  AREAS.map((area) => [area.code, area]),
);

export function slotsForArea(areaCode: string): Slot[] {
  return SLOTS_BY_AREA[areaCode] ?? [];
}

/** Full price list for info panels. */
export function priceRange(
  adder: number,
  sizes: TableSize[],
  areaCode?: string,
): { size: TableSize; price: number }[] {
  return sizes.map((size) => ({ size, price: priceFor(size, adder, areaCode) }));
}

export { SHIFT_Y };
