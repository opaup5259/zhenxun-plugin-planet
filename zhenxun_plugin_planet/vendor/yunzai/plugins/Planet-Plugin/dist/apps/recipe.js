import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getRecipes, getImg, resolveImg, getIngredients } from '../lib/planetData.js';
const WARN = '数据来源于星布谷地三测，具体请以公测正式内容为准。';
registerHelpModule({
    id: 'codex',
    title: '星谷图鉴',
    icon: '📘',
    priority: 20,
    items: [{ title: '菜谱图鉴', desc: '菜谱详情与食材反查（含通用分类，如番茄可做各类蔬菜菜）；菜谱列表查看全部菜谱', commands: ['菜谱 <菜名>', '菜谱 <食材名>', '菜谱列表'] }],
});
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
const rGradeName = (q) => (q === 'S' ? '金色' : q === 'A' ? '紫色' : q === 'B' ? '白色' : q === 'C' ? '白色' : (q || '-'));
let _tax = null;
function taxonomy() {
    if (_tax)
        return _tax;
    const items = getIngredients();
    const names = new Set(items.map((i) => i.name));
    const parent = {};
    const add = (c, p) => { (parent[c] = parent[c] || new Set()).add(p); };
    const STRUCT = {
        红色蔬菜: '蔬菜类', 绿色蔬菜: '蔬菜类', 黄色蔬菜: '蔬菜类',
        竹笋: '蔬菜类', 蘑菇: '蔬菜类', 胡萝卜: '蔬菜类', 茄子: '蔬菜类',
        红色水果: '水果类', 黄色水果: '水果类', 绿色水果: '水果类',
        牛油果: '水果类', 李子: '水果类', 蓝莓: '水果类',
        淡水鱼: '鱼类', 海鱼: '鱼类',
        虾类: '海鲜', 龙虾: '海鲜', 蟹类: '海鲜', 贝类: '海鲜', 海胆: '海鲜',
        鱼类: '荤菜', 海鲜: '荤菜', 肉: '荤菜', 蛋: '荤菜', 奶: '荤菜',
        水果类: '素食', 鲜花: '素食', 谷物类: '素食', 蔬菜类: '素食',
    };
    for (const [c, p] of Object.entries(STRUCT))
        add(c, p);
    for (const it of items) {
        if (!it.note)
            continue;
        const mem = String(it.note).split(/[、,，\/]/).map((s) => s.trim()).filter((s) => names.has(s));
        for (const m of mem)
            add(m, it.name);
    }
    _tax = { names, parent };
    return _tax;
}
function ingredientScope(q) {
    const { names, parent } = taxonomy();
    let key = names.has(q) ? q : (names.has(q + '类') ? q + '类' : q);
    const S = new Set([key, q]);
    let stack = [key];
    const seen = new Set([key]);
    while (stack.length) {
        const n = stack.pop();
        for (const p of (parent[n] || []))
            if (!seen.has(p)) {
                seen.add(p);
                S.add(p);
                stack.push(p);
            }
    }
    for (const n of names) {
        let st = [n];
        const seen2 = new Set([n]);
        let desc = false;
        while (st.length) {
            const x = st.pop();
            for (const p of (parent[x] || [])) {
                if (p === key)
                    desc = true;
                if (!seen2.has(p)) {
                    seen2.add(p);
                    st.push(p);
                }
            }
        }
        if (desc)
            S.add(n);
    }
    return S;
}
export class Recipe extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Recipe', dsc: '菜谱详情与食材反查', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'recipe', 56),
            rule: [
                { reg: `${rulePrefix}\\s*菜谱\\s+(.+)$`, fnc: 'query' },
                { reg: `${rulePrefix}\\s*菜谱$`, fnc: 'hint' },
            ],
        });
    }
    async hint() {
        const all = getRecipes();
        await this.reply(`共收录 ${all.length} 道菜谱。用法：\np菜谱 <菜名> 查看详情\np菜谱 <食材名> 反查可用该食材做的菜（含蔬菜/水果类通用）\n或发送「p菜谱列表」查看全部。`);
        return true;
    }
    async query() {
        const raw = this.parseMsgPrefix();
        const m = /^菜谱\s+(.+)$/.exec(raw);
        const q = (m?.[1] || '').trim();
        if (!q)
            return this.hint();
        const all = getRecipes();
        const byName = all.find((r) => r.name === q);
        if (byName) {
            const rows = [
                { label: '分类', value: byName.category || '-' },
                { label: '烹饪', value: byName.cooker || '-' },
                { label: '体力', value: byName.stamina ?? '-' },
                { label: '品质', value: rGradeName(byName.quality), grade: byName.quality },
                ...(byName.buff ? [{ label: '效果', value: `${byName.buff.name}${byName.buff.tier || ''}` }] : []),
                ...(byName.cuisine ? [{ label: '风味', value: byName.cuisine }] : []),
            ];
            const ing = (byName.ingredients || []).map((i) => ({ name: (i.names || []).join('/'), meta: rGradeName(i.quality), img: getImg((i.names || [])[0]), color: gradeColor(i.quality, 'SAB') }));
            const fb = [`【菜谱 · ${byName.name}】`, ...rows.map((r) => `${r.label}：${r.value}`), byName.description ? '\n' + byName.description : '', ing.length ? '\n食材：' + ing.map((x) => x.name).join('、') : ''].join('\n');
            return this.replyRender('detail/index.html', {
                enTitle: 'RECIPE', title: byName.name, subtitle: `${byName.category || ''} · ${byName.cooker || ''}`,
                sourceLabel: '合并数据源 · 本机图鉴', img: getImg(byName.name), rows, desc: byName.description || '', titleColor: gradeColor(byName.quality, 'SAB'),
                groups: ing.length ? [{ label: '所需食材', count: ing.length, items: ing }] : [],
            }, fb);
        }
        const S = ingredientScope(q);
        const hits = all.filter((r) => {
            if ((r.ingredients || []).some((i) => (i.names || []).some((n) => S.has(n))))
                return true;
            return `${r.name}`.includes(q);
        });
        if (!hits.length) {
            await this.reply(`菜谱未找到「${q}」（按菜名或食材均无匹配）。`);
            return true;
        }
        const rows = hits.map((r) => ({ name: r.name, meta: `${r.category || ''} · 体力${r.stamina ?? '-'}`, img: getImg(r.name) || resolveImg(r.name), color: gradeColor(r.quality, 'SAB') }));
        return this.replyPaged(`含「${q}」的菜谱（含通用分类）`, rows, { cols: 4, banner: { kind: 'warn', text: WARN }, enTitle: 'RECIPE SEARCH' });
    }
}
//# sourceMappingURL=recipe.js.map