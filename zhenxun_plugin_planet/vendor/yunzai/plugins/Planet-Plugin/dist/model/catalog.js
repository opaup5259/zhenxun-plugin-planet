import { sourceManager } from '../lib/sources/manager.js';
import { fuzzySearch, resolveAlias } from '../utils/fuzzy.js';
const COOKERS = ['煮锅', '榨汁机', '烤箱'];
export const RECIPE_EFFECTS = ['钓鱼之力', '快速翻土', '大力敲伐', '大力播洒', '轻盈潜行'];
export async function getAllRecipes() {
    return sourceManager.queryMerged('recipes', adapter => adapter.getRecipes?.({}), r => r.name);
}
export async function searchRecipes(query) {
    const res = await getAllRecipes();
    const all = res.data || [];
    const raw = (query || '').trim();
    if (!raw) {
        return { mode: 'all', matches: all.slice(0, 8), suggestions: [], meta: res.meta };
    }
    if (raw.startsWith('食材 ') || raw.startsWith('食材:')) {
        const ing = resolveAlias(raw.replace(/^食材[\s:]+/, '')).toLowerCase();
        const matches = all.filter(r => r.slots.some(s => (s.anyOf || [s.type]).some(x => x.toLowerCase().includes(ing))));
        return {
            mode: 'ingredient',
            matches,
            suggestions: matches.length ? [] : all.slice(0, 3),
            meta: res.meta,
        };
    }
    if (raw.startsWith('效果 ') || raw.startsWith('效果:') || RECIPE_EFFECTS.some(e => raw.includes(e))) {
        let effRaw = raw.replace(/^效果[\s:]+/, '').trim();
        if (/^[1-9]\d*$/.test(effRaw)) {
            const idx = Number(effRaw) - 1;
            if (RECIPE_EFFECTS[idx]) {
                effRaw = RECIPE_EFFECTS[idx];
            }
        }
        const eff = effRaw.toLowerCase();
        const matches = all.filter(r => r.effects.some(e => e.name.toLowerCase().includes(eff) || e.desc.toLowerCase().includes(eff)));
        return {
            mode: 'effect',
            matches,
            suggestions: matches.length ? [] : all.slice(0, 3),
            meta: res.meta,
        };
    }
    const matchedCooker = COOKERS.find(c => raw.includes(c));
    if (matchedCooker) {
        const matches = all.filter(r => r.cooker === matchedCooker);
        return {
            mode: 'cooker',
            matches,
            suggestions: [],
            meta: res.meta,
        };
    }
    const { exact, fuzzy, topSuggestions } = fuzzySearch(all, raw, 8);
    const matches = exact.length ? exact : fuzzy;
    if (matches.length > 0) {
        return { mode: 'name', matches, suggestions: [], meta: res.meta };
    }
    const canonical = resolveAlias(raw).toLowerCase();
    const byIng = all.filter(r => r.slots.some(s => (s.anyOf || [s.type]).some(x => x.toLowerCase().includes(canonical))));
    if (byIng.length > 0) {
        return { mode: 'ingredient', matches: byIng, suggestions: [], meta: res.meta };
    }
    return { mode: 'name', matches: [], suggestions: topSuggestions, meta: res.meta };
}
export async function getAllItems() {
    return sourceManager.queryMerged('items', (adapter, ctx) => adapter.getItems?.(ctx), item => `${item.category}:${item.name}`);
}
export const ITEM_CATEGORIES = ['作物', '花卉', '树木', '鱼', '海洋生物', '昆虫', '家具', '礼物', '材料', '料理', '服装'];
export const CREATURE_CATEGORIES = ['鱼', '海洋生物', '昆虫'];
export const CODEX_CATEGORIES = [
    '物品',
    '生物',
    ...ITEM_CATEGORIES,
    '菜谱',
    '友邻',
    '星屿',
    '花朵杂交',
];
function itemToEntry(it) {
    const isCreature = CREATURE_CATEGORIES.includes(it.category);
    return {
        kind: 'item',
        kindLabel: isCreature ? `生物 · ${it.category}` : it.category === '服装' ? '服装' : `物品 · ${it.category}`,
        name: it.name,
        aliases: it.aliases,
        badges: [
            { text: it.category, type: 'blue' },
            { text: it.quality, type: 'gold' },
            ...(it.sizeRange ? [{ text: `尺寸 ${it.sizeRange}`, type: 'mint' }] : []),
        ],
        rows: [
            { label: '获取地点', value: it.obtain.place },
            { label: '时段/天气', value: `${it.obtain.time} / ${it.obtain.weather}` },
            { label: '季节', value: it.obtain.season },
            { label: '用途', value: it.usage.join('；'), full: true },
            { label: '留存建议', value: it.sellPriority, full: true },
        ],
    };
}
function recipeToEntry(r) {
    const slots = r.slots.map(s => `[${s.quality}]${(s.anyOf || [s.type]).join('/')}`).join(' + ');
    const effs = r.effects.map(e => `${e.name}(${e.tier}): ${e.desc}`).join('；');
    return {
        kind: 'recipe',
        kindLabel: '菜谱',
        name: r.name,
        aliases: r.aliases,
        badges: [
            { text: r.category, type: 'gold' },
            { text: `Lv.${r.level}`, type: 'mint' },
            { text: r.cooker, type: 'blue' },
            { text: `体力 +${r.stamina}` },
        ],
        rows: [
            { label: '获取/解锁', value: r.unlock, full: true },
            { label: '食材配方', value: slots, full: true },
            { label: '增益效果', value: effs, full: true },
        ],
    };
}
function neighborToEntry(n) {
    const cd = calcBirthdayCountdown(n.birthday).text;
    return {
        kind: 'neighbor',
        kindLabel: '友邻',
        name: n.name,
        aliases: n.aliases,
        badges: [
            { text: n.job, type: 'blue' },
            { text: `生日 ${n.birthday}`, type: 'gold' },
            { text: cd, type: 'mint' },
        ],
        rows: [
            { label: '解锁方式', value: n.unlock, full: true },
            { label: '友邻增益', value: n.buff, full: true },
            { label: '喜好礼物', value: n.giftLikes.join('、') },
            { label: '不喜礼物', value: n.giftDislikes.join('、') },
            { label: '专属委托', value: `${n.commission.desc}（${n.commission.unlockHeart}心解锁/每日${n.commission.dailyLimit}次）`, full: true },
        ],
    };
}
function islandToEntry(i) {
    return {
        kind: 'island',
        kindLabel: '星屿',
        name: i.name,
        aliases: i.aliases,
        badges: [
            { text: `${i.galaxy}星海`, type: 'blue' },
            { text: `推荐度 ${i.priority}`, type: 'gold' },
            { text: `耗电 ${i.batteryCost}`, type: 'mint' },
        ],
        rows: [
            { label: '解锁条件', value: i.unlock, full: true },
            { label: '特产资源', value: i.specialties.join('、'), full: true },
        ],
    };
}
function crossbreedToEntry(c) {
    const isFlower = c.ruleType === 'flower';
    return {
        kind: 'crossbreed',
        kindLabel: isFlower ? '花朵杂交' : '作物变异',
        name: c.name,
        aliases: c.aliases,
        badges: [
            { text: isFlower ? '花朵杂交' : '作物变异', type: 'mint' },
            { text: c.outputs.join('/'), type: 'gold' },
        ],
        rows: [
            { label: isFlower ? '所需母本' : '适用作物', value: c.inputs.join(' + '), full: true },
            { label: '目标产出', value: c.outputs.join(' / '), full: true },
            { label: '地块布局', value: c.layout },
            { label: '前置条件', value: c.precondition },
            { label: '概率说明', value: c.probNote, full: true },
        ],
    };
}
const ITEM_CAT_ALIAS = {
    鱼类: '鱼',
    海洋: '海洋生物',
    海岸生物: '海洋生物',
    虫: '昆虫',
    虫类: '昆虫',
    菜肴: '料理',
    服饰: '服装',
    衣服: '服装',
};
export async function searchItems(query) {
    const res = await getAllItems();
    const all = res.data || [];
    const raw = (query || '').trim();
    if (!raw) {
        return { isCategory: true, categoryName: '全部图鉴预览', matches: all.slice(0, 12), suggestions: [], meta: res.meta };
    }
    if (raw === '生物') {
        const matches = all.filter(i => CREATURE_CATEGORIES.includes(i.category));
        return { isCategory: true, categoryName: '生物（鱼/海洋生物/昆虫）', matches, suggestions: [], meta: res.meta };
    }
    const normalizedCat = ITEM_CAT_ALIAS[raw] || raw;
    if (ITEM_CATEGORIES.includes(normalizedCat)) {
        const matches = all.filter(i => i.category === normalizedCat);
        return { isCategory: true, categoryName: normalizedCat, matches, suggestions: [], meta: res.meta };
    }
    const parts = raw.split(/\s+/);
    if (parts.length >= 2) {
        const first = ITEM_CAT_ALIAS[parts[0]] || parts[0];
        if (first === '生物' || ITEM_CATEGORIES.includes(first)) {
            const subQuery = parts.slice(1).join(' ');
            const subPool = first === '生物' ? all.filter(i => CREATURE_CATEGORIES.includes(i.category)) : all.filter(i => i.category === first);
            const { exact, fuzzy, topSuggestions } = fuzzySearch(subPool, subQuery, 8);
            const matches = exact.length ? exact : fuzzy;
            return { isCategory: false, matches, suggestions: topSuggestions, meta: res.meta };
        }
    }
    const { exact, fuzzy, topSuggestions } = fuzzySearch(all, raw, 8);
    const matches = exact.length ? exact : fuzzy;
    return {
        isCategory: false,
        matches,
        suggestions: matches.length ? [] : topSuggestions,
        meta: res.meta,
    };
}
export async function searchUnifiedCodex(query) {
    const raw = (query || '').trim();
    if (!raw) {
        const itemsRes = await getAllItems();
        const preview = (itemsRes.data || []).slice(0, 8);
        return {
            isCategory: true,
            categoryName: '星谷图鉴总览',
            entries: preview.map(itemToEntry),
            items: preview,
            suggestions: [],
            meta: itemsRes.meta,
        };
    }
    const domainAliases = {
        菜谱: 'recipe',
        食谱: 'recipe',
        料理图鉴: 'recipe',
        友邻: 'neighbor',
        NPC: 'neighbor',
        npc: 'neighbor',
        星屿: 'island',
        海岛: 'island',
        杂交: 'crossbreed',
        花朵杂交: 'crossbreed',
        花卉杂交: 'crossbreed',
        变异: 'mutation',
        作物变异: 'mutation',
        物品: 'allItems',
    };
    const parts = raw.split(/\s+/);
    const firstToken = parts[0];
    const restQuery = parts.slice(1).join(' ').trim();
    const domainHit = domainAliases[raw] || (parts.length >= 2 ? domainAliases[firstToken] : undefined);
    if (domainHit) {
        if (domainHit === 'recipe') {
            const r = await searchRecipes(restQuery);
            const list = r.matches.slice(0, 8);
            return {
                isCategory: !restQuery,
                categoryName: restQuery ? undefined : '菜谱',
                entries: list.map(recipeToEntry),
                items: [],
                suggestions: r.suggestions.map(s => `${s.name}(菜谱)`),
                meta: r.meta,
            };
        }
        if (domainHit === 'neighbor') {
            const r = await getAllNeighbors();
            const all = r.data || [];
            if (!restQuery) {
                return { isCategory: true, categoryName: '友邻', entries: all.map(neighborToEntry), items: [], suggestions: [], meta: r.meta };
            }
            const { exact, fuzzy, topSuggestions } = fuzzySearch(all, restQuery, 8);
            const list = exact.length ? exact : fuzzy;
            return {
                isCategory: false,
                entries: list.map(neighborToEntry),
                items: [],
                suggestions: topSuggestions.map(s => `${s.name}(友邻)`),
                meta: r.meta,
            };
        }
        if (domainHit === 'island') {
            const r = await getAllIslands();
            const all = r.data || [];
            if (!restQuery) {
                return { isCategory: true, categoryName: '星屿', entries: all.map(islandToEntry), items: [], suggestions: [], meta: r.meta };
            }
            const { exact, fuzzy, topSuggestions } = fuzzySearch(all, restQuery, 8);
            const list = exact.length ? exact : fuzzy;
            return {
                isCategory: false,
                entries: list.map(islandToEntry),
                items: [],
                suggestions: topSuggestions.map(s => `${s.name}(星屿)`),
                meta: r.meta,
            };
        }
        if (domainHit === 'crossbreed' || domainHit === 'mutation') {
            const r = await getAllCrossbreed();
            const targetType = domainHit === 'mutation' ? 'mutation' : 'flower';
            const pool = (r.data || []).filter(c => c.ruleType === targetType);
            if (!restQuery) {
                return {
                    isCategory: true,
                    categoryName: domainHit === 'mutation' ? '作物变异' : '花朵杂交',
                    entries: pool.map(crossbreedToEntry),
                    items: [],
                    suggestions: [],
                    meta: r.meta,
                };
            }
            const qLower = resolveAlias(restQuery).toLowerCase();
            const list = pool.filter(c => `${c.name} ${c.aliases.join(' ')} ${c.inputs.join(' ')} ${c.outputs.join(' ')}`.toLowerCase().includes(qLower));
            return {
                isCategory: false,
                entries: list.map(crossbreedToEntry),
                items: [],
                suggestions: pool.slice(0, 3).map(s => `${s.name}(杂交)`),
                meta: r.meta,
            };
        }
        if (domainHit === 'allItems') {
            const itemRes = await searchItems(restQuery);
            return {
                isCategory: !restQuery,
                categoryName: restQuery ? undefined : '物品',
                entries: itemRes.matches.map(itemToEntry),
                items: itemRes.matches,
                suggestions: itemRes.suggestions.map(s => `${s.name}(${s.category})`),
                meta: itemRes.meta,
            };
        }
    }
    const firstCat = ITEM_CAT_ALIAS[firstToken] || firstToken;
    if (raw === '生物' || ITEM_CATEGORIES.includes(ITEM_CAT_ALIAS[raw] || raw) || (parts.length >= 2 && (firstCat === '生物' || ITEM_CATEGORIES.includes(firstCat)))) {
        const itemRes = await searchItems(raw);
        return {
            isCategory: itemRes.isCategory,
            categoryName: itemRes.categoryName,
            entries: itemRes.matches.map(itemToEntry),
            items: itemRes.matches,
            suggestions: itemRes.suggestions.map(s => `${s.name}(${s.category})`),
            meta: itemRes.meta,
        };
    }
    const [itemsRes, recipesRes, neighborsRes, islandsRes, crossRes] = await Promise.all([
        getAllItems(),
        getAllRecipes(),
        getAllNeighbors(),
        getAllIslands(),
        getAllCrossbreed(),
    ]);
    const exactEntries = [];
    const fuzzyEntries = [];
    const matchedItems = [];
    const itemHit = fuzzySearch(itemsRes.data || [], raw, 6);
    for (const it of itemHit.exact) {
        exactEntries.push(itemToEntry(it));
        matchedItems.push(it);
    }
    for (const it of itemHit.fuzzy) {
        fuzzyEntries.push(itemToEntry(it));
        matchedItems.push(it);
    }
    const recipeHit = fuzzySearch(recipesRes.data || [], raw, 4);
    for (const r of recipeHit.exact)
        exactEntries.push(recipeToEntry(r));
    for (const r of recipeHit.fuzzy)
        fuzzyEntries.push(recipeToEntry(r));
    const neighborHit = fuzzySearch(neighborsRes.data || [], raw, 4);
    for (const n of neighborHit.exact)
        exactEntries.push(neighborToEntry(n));
    for (const n of neighborHit.fuzzy)
        fuzzyEntries.push(neighborToEntry(n));
    const islandHit = fuzzySearch(islandsRes.data || [], raw, 4);
    for (const i of islandHit.exact)
        exactEntries.push(islandToEntry(i));
    for (const i of islandHit.fuzzy)
        fuzzyEntries.push(islandToEntry(i));
    const qLower = resolveAlias(raw).toLowerCase();
    for (const c of crossRes.data || []) {
        const exactOutOrName = c.name.toLowerCase() === qLower ||
            c.aliases.some(a => a.toLowerCase() === qLower) ||
            c.outputs.some(o => o.toLowerCase() === qLower);
        const fuzzyCross = `${c.name} ${c.aliases.join(' ')} ${c.inputs.join(' ')} ${c.outputs.join(' ')}`.toLowerCase().includes(qLower);
        if (exactOutOrName)
            exactEntries.push(crossbreedToEntry(c));
        else if (fuzzyCross)
            fuzzyEntries.push(crossbreedToEntry(c));
    }
    const combined = exactEntries.length ? [...exactEntries, ...fuzzyEntries] : fuzzyEntries;
    const suggestions = [
        ...itemHit.topSuggestions.slice(0, 2).map(s => `${s.name}(${s.category})`),
        ...recipeHit.topSuggestions.slice(0, 1).map(s => `${s.name}(菜谱)`),
        ...neighborHit.topSuggestions.slice(0, 1).map(s => `${s.name}(友邻)`),
    ];
    return {
        isCategory: false,
        entries: combined,
        items: matchedItems,
        suggestions: combined.length ? [] : suggestions,
        meta: itemsRes.meta,
    };
}
export async function getAllNeighbors() {
    return sourceManager.queryFirst('neighbors', (adapter, ctx) => adapter.getNeighbors?.(ctx));
}
export function calcBirthdayCountdown(birthday, now = new Date()) {
    const match = /^(\d{2})-(\d{2})$/.exec((birthday || '').trim());
    if (!match)
        return { daysLeft: null, text: '生日未公开' };
    const m = Number(match[1]);
    const d = Number(match[2]);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let target = new Date(now.getFullYear(), m - 1, d);
    if (target < today) {
        target = new Date(now.getFullYear() + 1, m - 1, d);
    }
    const daysLeft = Math.round((target.getTime() - today.getTime()) / 86400000);
    if (daysLeft === 0)
        return { daysLeft: 0, text: '今天生日!' };
    return { daysLeft, text: `${daysLeft} 天后生日` };
}
export async function getAllIslands() {
    return sourceManager.queryFirst('islands', (adapter, ctx) => adapter.getIslands?.(ctx));
}
export async function planIslandRoute(materials) {
    const res = await getAllIslands();
    const all = res.data || [];
    const resolved = materials.map(m => resolveAlias(m)).filter(Boolean);
    const uniqueMap = new Map();
    const plan = resolved.map(mat => {
        const hit = all.filter(isl => isl.specialties.some(sp => sp.toLowerCase().includes(mat.toLowerCase()) || mat.toLowerCase().includes(sp.toLowerCase())));
        for (const isl of hit)
            uniqueMap.set(isl.id, isl);
        return { material: mat, islands: hit };
    });
    return {
        plan,
        uniqueIslands: [...uniqueMap.values()],
        meta: res.meta,
    };
}
export async function getAllCrossbreed() {
    return sourceManager.queryFirst('crossbreed', (adapter, ctx) => adapter.getCrossbreed?.(ctx));
}
export async function getAllGuides() {
    return sourceManager.queryFirst('guides', (adapter, ctx) => adapter.getGuides?.(ctx));
}
function normalizeRedeemCode(raw, todayStr) {
    const code = String(raw.code || '').trim();
    const validUntilRaw = String(raw.validUntil ?? '').trim();
    const validUntilMatch = /^(\d{4}-\d{2}-\d{2})/.exec(validUntilRaw);
    const validUntil = validUntilMatch ? validUntilMatch[1] : validUntilRaw;
    const isExpired = raw.status === 'expired' || (Boolean(validUntil) && validUntil < todayStr);
    return {
        ...raw,
        id: raw.id || `code-${code.toLowerCase()}`,
        name: String(raw.name || code).trim(),
        aliases: Array.isArray(raw.aliases) ? raw.aliases : [],
        category: raw.category || '兑换码',
        code,
        origin: String(raw.origin || '官方').trim(),
        validUntil,
        reward: String(raw.reward || '未知奖励').trim(),
        status: isExpired ? 'expired' : raw.status === 'pending' ? 'pending' : 'active',
        server: raw.server ? String(raw.server).trim() : undefined,
        note: raw.note ? String(raw.note).trim() : undefined,
        source: raw.source || '未知来源',
        verified: raw.verified ?? 'community',
        updatedAt: raw.updatedAt || todayStr,
    };
}
function mergeRedeemCode(existing, incoming) {
    return {
        ...existing,
        validUntil: existing.validUntil || incoming.validUntil,
        server: existing.server || incoming.server,
        note: existing.note || incoming.note,
        reward: existing.reward && existing.reward !== '未知奖励' ? existing.reward : incoming.reward,
        status: existing.status === 'expired' || incoming.status === 'expired' ? 'expired' : existing.status,
    };
}
export async function getAllCodes() {
    const todayStr = new Date().toISOString().slice(0, 10);
    return sourceManager.queryMerged('codes', async (adapter, ctx) => {
        const list = await adapter.getCodes?.(ctx);
        if (!Array.isArray(list))
            return list;
        return list
            .map(item => normalizeRedeemCode(item, todayStr))
            .filter(item => Boolean(item.code));
    }, c => c.code.trim().toUpperCase(), mergeRedeemCode);
}
//# sourceMappingURL=catalog.js.map