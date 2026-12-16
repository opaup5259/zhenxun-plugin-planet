import { getImg } from './planetData.js';
const R = 44;
const ROW = 128;
const COL = 232;
const PAD_X = 30;
const PAD_TOP = 34;
const LABEL_H = 42;
const GROUP_GAP = 0;
const gradeCol = (g) => ({ C: 0, B: 1, A: 2, S: 3 }[g] ?? 0);
const gradeRank = (g) => ({ S: 0, A: 1, B: 2, C: 3 }[g] ?? 4);
export function buildFamilyChart(family, flowers, cross, highlightName) {
    const flowerOf = new Map(flowers.filter((f) => f.family === family).map((f) => [f.name, f]));
    if (!flowerOf.size)
        return null;
    const list = [...flowerOf.values()].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || String(a.name).localeCompare(String(b.name), 'zh'));
    const rs = (cross || []).filter((c) => c.family === family)
        .map((c, i) => ({ id: i + 1, parent1: (c.parents || [])[0], parent2: (c.parents || [])[1], result: c.result, sort: i, grade: c.grade }))
        .filter((r) => r.result && (r.parent1 || r.parent2));
    if (!rs.length)
        return null;
    const byResult = new Map(rs.map((r) => [r.result, r]));
    const parentNames = new Set(rs.flatMap((r) => [r.parent1, r.parent2]).filter(Boolean));
    const nodes = [];
    const edges = [];
    let seq = 0;
    const addNode = (name, col, kind) => {
        const f = flowerOf.get(name) || { name, grade: null };
        const n = { key: `${col}::${name}::${(seq += 1)}`, name, col, row: 0, kind, grade: f.grade, img: getImg(name) };
        nodes.push(n);
        return n;
    };
    const expanded = new Map();
    let cyclic = false;
    const buildSourced = (name) => {
        const f = flowerOf.get(name);
        const r = byResult.get(name);
        if (!r)
            return addNode(name, gradeCol(f?.grade ?? 'C'), 'base');
        if (expanded.has(name)) {
            cyclic = true;
            return addNode(name, gradeCol(f.grade), 'stub');
        }
        const node = addNode(name, gradeCol(f.grade), 'expanded');
        expanded.set(name, node);
        const a = buildParent(r.parent1, node.col);
        const b = buildParent(r.parent2, node.col);
        node.parents = [a, b];
        node.recipe = r;
        return node;
    };
    const buildParent = (name, childCol) => {
        if (!name)
            return null;
        const f = flowerOf.get(name);
        if (!byResult.has(name))
            return addNode(name, childCol - 1, 'base');
        if (expanded.has(name))
            return addNode(name, gradeCol(f.grade), 'stub');
        return buildSourced(name);
    };
    let rootNodes;
    if (highlightName && flowerOf.has(highlightName)) {
        rootNodes = [buildSourced(highlightName)].filter(Boolean);
    }
    else {
        const roots = list
            .filter((f) => !parentNames.has(f.name))
            .sort((a, b) => gradeRank(a.grade) - gradeRank(b.grade) || ((byResult.get(a.name)?.sort ?? 0) - (byResult.get(b.name)?.sort ?? 0)));
        rootNodes = roots.map((r) => buildSourced(r.name)).filter(Boolean);
    }
    let cursor = 0;
    const nextLeaf = () => { const row = cursor; cursor += 1; return row; };
    const layoutBelow = (node) => {
        if (!node.parents) {
            node.row = nextLeaf();
            return;
        }
        const [a, b] = node.parents;
        if (!a) {
            node.row = nextLeaf();
            return;
        }
        layoutBelow(a);
        if (b && b.kind === 'stub' && b.name === a.name) {
            b.row = a.row + 1;
            cursor = Math.max(cursor, b.row + 1);
        }
        else if (b) {
            layoutBelow(b);
        }
        node.row = (a.row + (b ? b.row : a.row)) / 2;
    };
    for (const root of rootNodes) {
        layoutBelow(root);
        cursor += GROUP_GAP;
    }
    for (const n of nodes) {
        if (!n.parents)
            continue;
        for (const p of n.parents)
            if (p)
                edges.push({ from: p, to: n, recipe: n.recipe });
    }
    const minRow = Math.min(...nodes.map((n) => n.row));
    for (const n of nodes) {
        n.row -= minRow;
        n.x = PAD_X + R + n.col * COL;
        n.y = PAD_TOP + R + n.row * ROW;
    }
    const railIdx = new Map();
    for (const e of edges) {
        const key = 'r' + e.recipe.id;
        if (!railIdx.has(key))
            railIdx.set(key, railIdx.size % 4);
        const idx = railIdx.get(key);
        const rail = e.to.x - R - 34 - 12 * idx;
        e.d = `M ${e.from.x + R} ${e.from.y} H ${rail} V ${e.to.y} H ${e.to.x - R}`;
    }
    const maxX = Math.max(...nodes.map((n) => n.x));
    const maxY = Math.max(...nodes.map((n) => n.y));
    const width = maxX + R + PAD_X;
    const height = maxY + R + LABEL_H + PAD_TOP;
    const outNodes = nodes.map((n) => ({
        name: n.name, img: n.img, x: n.x, y: n.y, grade: n.grade,
        hl: highlightName && n.name === highlightName ? 1 : 0,
    }));
    return { family, width, height, nodes: outNodes, edges: edges.map((e) => ({ d: e.d })), cyclic };
}
export function buildAllCharts(flowers, cross) {
    const families = [...new Set(flowers.map((f) => f.family).filter(Boolean))];
    return families.map((fam) => buildFamilyChart(fam, flowers, cross)).filter(Boolean);
}
//# sourceMappingURL=flowerChart.js.map