import settings from '../lib/settings.js';
export function buildAliasMap() {
    const raw = settings.getConfig('alias') || {};
    const map = new Map();
    for (const [canonical, aliases] of Object.entries(raw)) {
        map.set(canonical.toLowerCase(), canonical);
        if (Array.isArray(aliases)) {
            for (const a of aliases) {
                if (typeof a === 'string' && a.trim()) {
                    map.set(a.trim().toLowerCase(), canonical);
                }
            }
        }
    }
    return map;
}
export function resolveAlias(query) {
    const q = (query || '').trim();
    if (!q)
        return '';
    const map = buildAliasMap();
    return map.get(q.toLowerCase()) || q;
}
function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0)
        return n;
    if (n === 0)
        return m;
    const dp = Array.from({ length: n + 1 }, (_, i) => i);
    for (let i = 1; i <= m; i++) {
        let prev = dp[0];
        dp[0] = i;
        for (let j = 1; j <= n; j++) {
            const tmp = dp[j];
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
            prev = tmp;
        }
    }
    return dp[n];
}
export function fuzzySearch(items, rawQuery, limit = 10) {
    const q = (rawQuery || '').trim().toLowerCase();
    const canonical = resolveAlias(rawQuery).toLowerCase();
    if (!q)
        return { exact: [], fuzzy: items.slice(0, limit), topSuggestions: [] };
    const exact = [];
    const scored = [];
    for (const item of items) {
        const nameLower = item.name.toLowerCase();
        if (nameLower === q || nameLower === canonical) {
            exact.push(item);
            continue;
        }
        let bestScore = -1;
        if (nameLower.startsWith(q) || nameLower.startsWith(canonical))
            bestScore = 90;
        else if (nameLower.includes(q) || nameLower.includes(canonical))
            bestScore = 75;
        else if (q.length >= 2) {
            const dist = Math.min(levenshtein(q, nameLower), levenshtein(canonical, nameLower));
            const maxLen = Math.max(q.length, nameLower.length, 1);
            const sim = Math.round((1 - dist / maxLen) * 100);
            if (dist <= 1 && sim >= 60 && nameLower[0] === (q[0] || ''))
                bestScore = 50;
        }
        if (bestScore > 0)
            scored.push({ item, score: bestScore });
    }
    scored.sort((a, b) => b.score - a.score);
    const fuzzy = scored.slice(0, limit).map(x => x.item);
    const topSuggestions = [];
    for (const x of [...exact, ...fuzzy]) {
        if (!topSuggestions.includes(x))
            topSuggestions.push(x);
        if (topSuggestions.length >= 3)
            break;
    }
    return { exact, fuzzy, topSuggestions };
}
export function fuzzyFilter(items, rawQuery, getName, limit = 30) {
    const q = (rawQuery || '').trim();
    if (!q)
        return [];
    const mapped = items.map((it) => ({ name: String(getName(it) ?? ''), aliases: [], __it: it }));
    const r = fuzzySearch(mapped, q, limit);
    const out = [];
    const seen = new Set();
    const src = r.exact.length ? r.exact : r.fuzzy;
    for (const x of src) {
        if (!seen.has(x.__it)) {
            seen.add(x.__it);
            out.push(x.__it);
        }
    }
    return out;
}
//# sourceMappingURL=fuzzy.js.map