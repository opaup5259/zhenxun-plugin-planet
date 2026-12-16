import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getCreatures, getFlowers, getNeighbors, getRecipes, getCatalog, getImg } from '../lib/planetData.js';
import { buildAllCharts } from '../lib/flowerChart.js';
const WARN = '数据来源于星布谷地三测，具体请以公测正式内容为准。';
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
const WARN_BANNER = { kind: 'warn', text: WARN };
registerHelpModule({
    id: 'codex',
    title: '星谷图鉴',
    icon: '📘',
    priority: 20,
    items: [
        { title: '生物图鉴列表', desc: '按栖息地查看生物图鉴（整图）', commands: ['海洋生物列表', '海岸生物列表', '陆地生物列表'] },
        { title: '家具图鉴列表', desc: '按分类查看全部家具图鉴（超量自动分页合并）', commands: ['家具列表'] },
        { title: '服饰图鉴列表', desc: '查看全部服饰图鉴（超量自动分页合并）', commands: ['服饰列表'] },
    ],
});
export class Lists extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Lists',
            dsc: '星布谷地图鉴列表（生物/花卉/友邻/菜谱/家具/服饰）',
            event: 'message',
            priority: _.get(settings.getConfig('priority'), 'lists', 60),
            rule: [{ reg: `${rulePrefix}\\s*(海洋生物|海岸生物|陆地生物|花卉|友邻|菜谱|家具|服饰)列表$`, fnc: 'listCodex' }],
        });
    }
    async listCodex() {
        const raw = this.parseMsgPrefix();
        const m = /(海洋生物|海岸生物|陆地生物|花卉|友邻|菜谱|家具|服饰)列表$/.exec(raw || '');
        const kind = m?.[1] || '';
        let rows = [];
        let title = `${kind}列表`;
        let cols = 6;
        try {
            if (kind === '海洋生物' || kind === '海岸生物' || kind === '陆地生物') {
                const map = { 海洋生物: '水生生物', 海岸生物: '海岸生物', 陆地生物: '陆地生物' };
                rows = getCreatures().filter(c => c.subcategory === map[kind]).map(c => ({ name: c.name, img: getImg(c.name), meta: c.quality || '', color: gradeColor(c.quality, 'SAB') }));
                title = `${kind}图鉴`;
            }
            else if (kind === '花卉') {
                return this.renderFlowerList();
            }
            else if (kind === '友邻') {
                cols = 4;
                rows = getNeighbors().map(n => ({ name: n.name, img: getImg(n.name), meta: n.job || '' }));
            }
            else if (kind === '菜谱') {
                rows = getRecipes().map(r => ({ name: r.name, img: getImg(r.name), meta: r.category || '', color: gradeColor(r.quality, 'SAB') }));
            }
            else if (kind === '家具') {
                rows = getCatalog().items.filter(i => i.category === '家具').map(i => ({ name: i.name, img: getImg(i.name), meta: i.subcategory || '', color: gradeColor(i.quality, 'SABC') }));
            }
            else if (kind === '服饰') {
                rows = getCatalog().items.filter(i => i.category === '服饰').map(i => ({ name: i.name, img: getImg(i.name), meta: i.subcategory || '', color: gradeColor(i.quality, 'SABC') }));
            }
        }
        catch (e) {
            await this.reply(`读取${kind}数据失败：${e?.message || e}`);
            return true;
        }
        if (!rows.length) {
            await this.reply(`${kind}暂无数据。`);
            return true;
        }
        return this.replyPaged(title, rows, { cols, banner: WARN_BANNER, enTitle: 'PLANET CODEX' });
    }
    async renderFlowerList() {
        const data = getFlowers();
        const charts = buildAllCharts(data.flowers || [], data.crossbreed || []);
        if (!charts.length) {
            await this.reply('暂无花卉杂交数据。');
            return true;
        }
        const fb = ['【花卉杂交全流程】', ...charts.map((c) => `${c.family}：${c.nodes.length} 种`)].join('\n');
        return this.replyRender('flowerchart/index.html', {
            enTitle: 'HYBRID CHART', title: '花卉杂交全流程', subtitle: `${charts.length} 个花种`,
            banner: WARN_BANNER, charts,
        }, fb);
    }
}
//# sourceMappingURL=lists.js.map