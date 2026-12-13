/**
 * Git Graph DAG lane layout and per-row SVG rail renderer.
 *
 * Computes compact, non-overlapping branch/merge swimlanes from a topological
 * commit list (newest/children first) and emits crisp per-row SVG slices that
 * stay seamlessly aligned even when a commit row expands to show its files.
 */
import type { GraphVersion } from '../git';

export const WORKING_TREE_OID = '__working_tree__';

/** Everforest-harmonized branch lane colors. */
export const GRAPH_COLORS = [
  'var(--mj-accent, #7fbbb3)',
  'var(--mj-success, #a7c080)',
  'var(--mj-override, #d699b6)',
  '#e69875',
  'var(--mj-warn, #dbbc7f)',
  '#83c092',
];

export interface GraphSegment {
  fromCol: number;
  toCol: number;
  color: number;
}

export interface GraphLane {
  col: number;
  color: number;
}

export interface GitGraphRow {
  oid: string;
  commit: GraphVersion | null;
  col: number;
  color: number;
  isHead: boolean;
  isMerge: boolean;
  isWorkingTree: boolean;
  topSegments: GraphSegment[];
  bottomSegments: GraphSegment[];
  /** Active lanes exiting the bottom of this row (for expanded row gutters). */
  continuationLanes: GraphLane[];
}

export interface GitGraphLayout {
  rows: GitGraphRow[];
  laneCount: number;
}

interface ActiveSlot {
  oid: string;
  color: number;
}

const firstFreeSlot = (slots: Array<ActiveSlot | null>): number => {
  const idx = slots.indexOf(null);
  return idx >= 0 ? idx : slots.length;
};

const trimTrailingNulls = (slots: Array<ActiveSlot | null>) => {
  while (slots.length > 0 && slots[slots.length - 1] === null) slots.pop();
};

/** Compute commit columns, branch/merge rails, and lane colors for a git DAG. */
export function computeGitGraph(
  commits: readonly GraphVersion[],
  opts: { headOid: string | null; hasWorkingChanges?: boolean } = { headOid: null },
): GitGraphLayout {
  const nodes: Array<{ oid: string; parents: string[]; commit: GraphVersion | null; isWorkingTree: boolean }> = [];
  if (opts.hasWorkingChanges && opts.headOid) {
    nodes.push({ oid: WORKING_TREE_OID, parents: [opts.headOid], commit: null, isWorkingTree: true });
  }
  for (const c of commits) {
    nodes.push({ oid: c.oid, parents: c.parents, commit: c, isWorkingTree: false });
  }

  const active: Array<ActiveSlot | null> = [];
  let nextColor = 0;
  let maxLane = 0;
  const rows: GitGraphRow[] = [];

  for (const node of nodes) {
    // 1. Find all incoming lanes expecting this commit.
    const matchingCols: number[] = [];
    for (let k = 0; k < active.length; k++) {
      if (active[k]?.oid === node.oid) matchingCols.push(k);
    }

    let col: number;
    let color: number;
    if (matchingCols.length > 0) {
      col = matchingCols[0];
      color = active[col]!.color;
    } else {
      col = firstFreeSlot(active);
      color = nextColor++;
      active[col] = { oid: node.oid, color };
    }

    // 2. Build top-half segments (entering from the row above).
    const topSegments: GraphSegment[] = [];
    for (let k = 0; k < active.length; k++) {
      const slot = active[k];
      if (!slot) continue;
      if (slot.oid === node.oid) {
        // Only draw incoming segments if this lane existed before this row.
        if (matchingCols.includes(k)) {
          topSegments.push({ fromCol: k, toCol: col, color: slot.color });
        }
      } else {
        topSegments.push({ fromCol: k, toCol: k, color: slot.color });
      }
    }

    // 3. Clear every slot that pointed to this commit, then route its parents.
    for (const k of matchingCols) active[k] = null;
    if (!matchingCols.length) active[col] = null;

    const bottomSegments: GraphSegment[] = [];
    // Pass-through lanes for other branches.
    for (let k = 0; k < active.length; k++) {
      const slot = active[k];
      if (slot) bottomSegments.push({ fromCol: k, toCol: k, color: slot.color });
    }

    // Route parents: first parent prefers staying in `col`, extra parents branch out.
    node.parents.forEach((parentOid, pIdx) => {
      const existing = active.findIndex((s) => s?.oid === parentOid);
      if (existing >= 0) {
        const edgeColor = pIdx === 0 ? color : active[existing]!.color;
        bottomSegments.push({ fromCol: col, toCol: existing, color: edgeColor });
        return;
      }
      if (pIdx === 0 && active[col] == null) {
        active[col] = { oid: parentOid, color };
        bottomSegments.push({ fromCol: col, toCol: col, color });
      } else {
        const targetCol = firstFreeSlot(active);
        const branchColor = pIdx === 0 ? color : nextColor++;
        active[targetCol] = { oid: parentOid, color: branchColor };
        bottomSegments.push({ fromCol: col, toCol: targetCol, color: branchColor });
      }
    });

    trimTrailingNulls(active);

    const continuationLanes: GraphLane[] = [];
    for (let k = 0; k < active.length; k++) {
      const slot = active[k];
      if (slot) continuationLanes.push({ col: k, color: slot.color });
    }

    maxLane = Math.max(maxLane, col, ...topSegments.map((s) => Math.max(s.fromCol, s.toCol)), ...bottomSegments.map((s) => Math.max(s.fromCol, s.toCol)));

    rows.push({
      oid: node.oid,
      commit: node.commit,
      col,
      color,
      isHead: !node.isWorkingTree && node.oid === opts.headOid,
      isMerge: node.parents.length > 1,
      isWorkingTree: node.isWorkingTree,
      topSegments,
      bottomSegments,
      continuationLanes,
    });
  }

  return { rows, laneCount: Math.max(1, maxLane + 1) };
}

const LANE_W = 13;
const PAD_X = 8;
const NODE_Y = 15;
const SVG_H = 38;

const laneX = (col: number) => PAD_X + col * LANE_W;
const colorOf = (idx: number) => GRAPH_COLORS[idx % GRAPH_COLORS.length];

export function graphWidthFor(laneCount: number): number {
  return PAD_X * 2 + Math.max(0, laneCount - 1) * LANE_W + 4;
}

const segmentPath = (x1: number, y1: number, x2: number, y2: number): string => {
  if (x1 === x2) return `M${x1} ${y1} L${x2} ${y2}`;
  const midY = (y1 + y2) / 2;
  return `M${x1} ${y1} C${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
};

/** Render the per-row SVG rail + commit node (aligned cleanly to `NODE_Y`). */
export function renderGraphCellHtml(row: GitGraphRow, laneCount: number): string {
  const w = graphWidthFor(laneCount);
  const cx = laneX(row.col);
  const strokeColor = colorOf(row.color);

  const lines: string[] = [];
  // Top half: 0 → NODE_Y
  for (const s of row.topSegments) {
    lines.push(
      `<path d="${segmentPath(laneX(s.fromCol), 0, laneX(s.toCol), NODE_Y)}" fill="none" stroke="${colorOf(s.color)}" stroke-width="1.6" stroke-linecap="round"/>`,
    );
  }
  // Bottom half: NODE_Y → SVG_H
  for (const s of row.bottomSegments) {
    const dashed = row.isWorkingTree && s.fromCol === row.col ? ' stroke-dasharray="2.5 2"' : '';
    lines.push(
      `<path d="${segmentPath(laneX(s.fromCol), NODE_Y, laneX(s.toCol), SVG_H)}" fill="none" stroke="${colorOf(s.color)}" stroke-width="1.6" stroke-linecap="round"${dashed}/>`,
    );
  }
  // Stretch vertical continuation lines below SVG_H via a companion gutter when tall rows wrap.
  let node = '';
  if (row.isWorkingTree) {
    node = `<circle cx="${cx}" cy="${NODE_Y}" r="4.2" fill="var(--mj-bg)" stroke="${strokeColor}" stroke-width="1.6" stroke-dasharray="2.4 1.6"/>`;
  } else if (row.isHead) {
    node =
      `<circle cx="${cx}" cy="${NODE_Y}" r="5.8" fill="none" stroke="${strokeColor}" stroke-width="1.2" opacity="0.45"/>` +
      `<circle cx="${cx}" cy="${NODE_Y}" r="3.8" fill="${strokeColor}" stroke="var(--mj-bg)" stroke-width="1.5"/>`;
  } else if (row.isMerge) {
    node = `<circle cx="${cx}" cy="${NODE_Y}" r="4" fill="var(--mj-bg)" stroke="${strokeColor}" stroke-width="2"/>`;
  } else {
    node = `<circle cx="${cx}" cy="${NODE_Y}" r="3.6" fill="${strokeColor}" stroke="var(--mj-bg)" stroke-width="1.5"/>`;
  }

  return (
    `<svg class="mjws-graph-svg" width="${w}" height="${SVG_H}" viewBox="0 0 ${w} ${SVG_H}" aria-hidden="true">` +
    lines.join('') +
    node +
    `</svg>`
  );
}

/** Vertical continuation SVG rails that stretch down behind multi-line rows or expanded commit drawers. */
export function renderContinuationRailHtml(row: GitGraphRow, laneCount: number): string {
  const w = graphWidthFor(laneCount);
  if (!row.continuationLanes.length) {
    return `<svg class="mjws-graph-cont" width="${w}" height="100%" viewBox="0 0 ${w} 10" preserveAspectRatio="none" aria-hidden="true"></svg>`;
  }
  const lines = row.continuationLanes
    .map((l) => {
      const x = laneX(l.col);
      const dashed = row.isWorkingTree && l.col === row.col ? ' stroke-dasharray="2.5 2"' : '';
      return `<line x1="${x}" y1="0" x2="${x}" y2="10" stroke="${colorOf(l.color)}" stroke-width="1.6" vector-effect="non-scaling-stroke"${dashed}/>`;
    })
    .join('');
  return `<svg class="mjws-graph-cont" width="${w}" height="100%" viewBox="0 0 ${w} 10" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>`;
}
