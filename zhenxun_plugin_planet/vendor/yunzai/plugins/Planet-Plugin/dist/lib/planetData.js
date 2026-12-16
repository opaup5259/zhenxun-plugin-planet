import fs from 'fs';
import path from 'path';
import { resourcesPath } from './path.js';
const DIR = path.join(resourcesPath, 'data-full');
const IMG_DIR = path.join(resourcesPath, 'img');
const cache = new Map();
export function loadData(name, fallback = null) {
    if (cache.has(name))
        return cache.get(name);
    try {
        const p = path.join(DIR, name + '.json');
        if (!fs.existsSync(p))
            return fallback;
        const val = JSON.parse(fs.readFileSync(p, 'utf8'));
        cache.set(name, val);
        return val;
    }
    catch (err) {
        if (typeof logger !== 'undefined')
            logger.warn(`[Planet-Plugin] 读取数据 ${name} 失败`, err);
        return fallback;
    }
}
let imgManifest = null;
function manifest() {
    if (imgManifest)
        return imgManifest;
    try {
        const p = path.join(resourcesPath, 'img-manifest.json');
        imgManifest = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
    }
    catch {
        imgManifest = {};
    }
    return imgManifest;
}
const IMG_NAME_ALIAS = { '梦幻百香满溢杯': '梦幻百香溢满杯', '阳光波波蛋糕': '阳光菠菠蛋糕' };
export function getImg(name) {
    const file = manifest()[name] || manifest()[IMG_NAME_ALIAS[name]];
    if (!file)
        return null;
    const abs = path.join(IMG_DIR, file);
    if (!fs.existsSync(abs))
        return null;
    return 'file://' + abs.replace(/\\/g, '/');
}
let gametaMap = null;
function gametaCatalog() {
    if (gametaMap)
        return gametaMap;
    try {
        const p = path.join(resourcesPath, 'data', 'gameta-items.json');
        gametaMap = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
    }
    catch {
        gametaMap = {};
    }
    return gametaMap;
}
export function gametaImg(name) {
    const id = gametaCatalog()[name];
    return id ? `https://gameta.gg/petit-planet/_ipx/q_80&fit_inside&s_128x128/planets/i/${id}.webp` : null;
}
export function imgFile(f) {
    if (!f)
        return null;
    const p = path.join(IMG_DIR, f);
    return fs.existsSync(p) ? 'file://' + p.replace(/\\/g, '/') : null;
}
export function logoImg() {
    const f = path.join(resourcesPath, 'common/images/starlight-logo.png');
    return fs.existsSync(f) ? 'file://' + f.replace(/\\/g, '/') : null;
}
export function resolveImg(name) {
    if (!name)
        return null;
    const raw = String(name).trim();
    const cands = new Set([
        raw,
        raw.replace(/[（(].*?[)）]/g, '').trim(),
        raw.replace(/[【\[].*?[】\]]/g, '').trim(),
        raw.replace(/\s*[x×]\s*\d+\s*$/i, '').trim(),
        raw.replace(/\s+/g, ''),
    ]);
    for (const c of cands) {
        if (c) {
            const d = getImg(c);
            if (d)
                return d;
        }
    }
    const keys = Object.keys(manifest());
    for (const c of cands) {
        if (!c || c.length < 2)
            continue;
        let k = keys.find((x) => x === c) || keys.find((x) => x.includes(c)) || keys.find((x) => c.includes(x) && x.length >= 2);
        if (k) {
            const d = getImg(k);
            if (d)
                return d;
        }
    }
    return null;
}
export const getRecipes = () => loadData('recipes')?.items || [];
export const getFlowers = () => loadData('flowers') || { flowers: [], crossbreed: [] };
export const getCrops = () => loadData('crops') || { crops: [] };
export const getNeighbors = () => loadData('neighbors')?.items || [];
export const getCreatures = () => loadData('creatures')?.items || [];
export const getCatalog = () => loadData('catalog') || { items: [], categories: [] };
export const getIngredients = () => loadData('ingredients')?.items || [];
export const getLuciaTree = () => loadData('lucia-tree')?.levels || [];
export const getCardPool = () => loadData('cardpool')?.pools || {};
export const getExchangeCodes = () => loadData('exchange-codes')?.raw || [];
export const getGuides = () => loadData('ref_guides')?.guides || [];
export const getSeasons = () => loadData('ref_seasons')?.seasons || [];
export const getStarsea = () => loadData('ref_starsea') || { maps: [] };
export const getIslandMaps = () => loadData('island-maps')?.regions || [];
//# sourceMappingURL=planetData.js.map