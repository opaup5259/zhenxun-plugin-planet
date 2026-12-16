import _ from 'lodash';
import { fuzzyFilter } from '../utils/fuzzy.js';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getCatalog, getCreatures, getFlowers, getRecipes, getCrops, getImg } from '../lib/planetData.js';
registerHelpModule({
    id: 'codex',
    title: '星谷图鉴',
    icon: '📘',
    priority: 20,
    items: [{ title: '图鉴详情', desc: '查看任一图鉴条目的详细资料图（物品/生物/花卉/菜谱/作物）', commands: ['图鉴 <名称>'] }],
});
function findEntry(q) {
    const ql = q.toLowerCase();
    const hit = (arr, nameKey = 'name') => {
        const ex = arr.find((i) => (i[nameKey] || '').toLowerCase() === ql) || arr.find((i) => (i[nameKey] || '').includes(q));
        if (ex)
            return ex;
        return fuzzyFilter(arr, q, (i) => i[nameKey] || '')[0];
    };
    const cat = hit(getCatalog().items);
    if (cat)
        return { kind: 'catalog', item: cat };
    const cre = hit(getCreatures());
    if (cre)
        return { kind: 'creature', item: cre };
    const fl = hit(getFlowers().flowers);
    if (fl)
        return { kind: 'flower', item: fl };
    const rec = hit(getRecipes());
    if (rec)
        return { kind: 'recipe', item: rec };
    for (const k of getCrops().crops) {
        const v = hit(k.varieties || []);
        if (v)
            return { kind: 'crop', item: v, cropKind: k.kind };
    }
    return null;
}
function gradeColor(q, mode = 'SABC') {
    if (q == null || q === '')
        return '#fff7e6';
    const s = String(q).trim();
    const GOLD = '#ffd24a', PURPLE = '#c8a6ff', BLUE = '#5ea0ff', WHITE = '#ffffff', RAINBOW = '#ff8adf';
    if (s === 'S' || s === '金色' || s === '金')
        return GOLD;
    if (s === 'A' || s === '紫色' || s === '紫')
        return PURPLE;
    if (s === 'B' || s === '蓝色' || s === '蓝')
        return mode === 'SABC' ? BLUE : WHITE;
    if (s === 'C' || s === '白色' || s === '白')
        return WHITE;
    if (s === '幻彩')
        return RAINBOW;
    return '#fff7e6';
}
const gradeName = (q) => (q === 'S' ? '金色' : q === 'A' ? '紫色' : q === 'B' ? '蓝色' : q === 'C' ? '白色' : (q || '-'));
export class Codex extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Codex', dsc: '星谷图鉴详情', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'codex', 55),
            rule: [{ reg: `${rulePrefix}\\s*(?:图鉴|物品|生物|服装)\\s+(.+)$`, fnc: 'detail' }],
        });
    }
    async detail() {
        const raw = this.parseMsgPrefix();
        const m = /^(?:图鉴|物品|生物|服装)\s+(.+)$/.exec(raw);
        const q = (m?.[1] || '').trim();
        if (!q)
            return true;
        const found = findEntry(q);
        if (!found) {
            await this.reply(`图鉴未找到「${q}」。可发送对应列表指令（如 p海洋生物列表）浏览。`);
            return true;
        }
        const { kind, item } = found;
        let rows = [];
        let desc = item.description || item.desc || '';
        let subtitle = '';
        if (kind === 'catalog') {
            subtitle = `${item.category} · ${item.subcategory || ''}`;
            rows = [{ label: '分类', value: item.category }, { label: '子类', value: item.subcategory || '-' }, { label: '品质', value: gradeName(item.quality) }];
            const facts = item.details?.facts || [];
            facts.slice(0, 8).forEach((f) => { if (!['原始品质'].includes(f.label))
                rows.push({ label: f.label, value: f.value }); });
        }
        else if (kind === 'creature') {
            subtitle = `${item.subcategory} · ${gradeName(item.quality)}`;
            rows = [{ label: '地区', value: item.region || '-' }, { label: '出没地', value: item.habitat || '-' }, { label: '季节', value: item.season || '-' }, { label: '时间', value: item.time || '-' }, { label: '天气', value: item.weather || '-' }, { label: '品质', value: gradeName(item.quality) }];
        }
        else if (kind === 'flower') {
            subtitle = `${item.family} · ${gradeName(item.grade)}`;
            rows = [{ label: '花种', value: item.family }, { label: '颜色', value: (item.colors || []).join('、') }, { label: '品质', value: gradeName(item.grade) }, { label: '产地', value: item.area || '-' }];
        }
        else if (kind === 'recipe') {
            subtitle = `${item.category} · ${item.cooker || ''}`;
            rows = [{ label: '分类', value: item.category }, { label: '烹饪', value: item.cooker || '-' }, { label: '体力', value: item.stamina ?? '-' }, ...(item.buff ? [{ label: '效果', value: `${item.buff.name}${item.buff.tier || ''}` }] : [])];
        }
        else if (kind === 'crop') {
            subtitle = `${found.cropKind} · ${item.variant || ''}`;
            rows = [{ label: '作物', value: found.cropKind }, { label: '品种', value: item.variant || '-' }, { label: '品质', value: gradeName(item.quality) }];
        }
        const fallback = [`【${item.name}】`, subtitle, ...rows.map((r) => `${r.label}：${r.value}`), desc ? '\n' + desc : ''].join('\n');
        return this.replyRender('detail/index.html', {
            enTitle: 'CODEX', title: item.name, subtitle, sourceLabel: '合并数据源 · 本机图鉴', titleColor: gradeColor(item.quality || item.grade, (kind === 'creature' || kind === 'recipe') ? 'SAB' : 'SABC'),
            img: getImg(item.name), rows, desc,
        }, fallback);
    }
}
//# sourceMappingURL=codex.js.map