import _ from 'lodash';
import { fuzzyFilter } from '../utils/fuzzy.js';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getFlowers, getImg } from '../lib/planetData.js';
import { buildFamilyChart } from '../lib/flowerChart.js';
registerHelpModule({
    id: 'codex',
    title: '星谷图鉴',
    icon: '🌸',
    priority: 22,
    items: [{ title: '花卉图鉴', desc: '花卉详情与整族杂交路线；花卉列表查看全部花种的杂交全流程图', commands: ['花卉 <花卉名>', '花卉列表'] }],
});
const fGradeName = (q) => (q === 'S' ? '金色' : q === 'A' ? '紫色' : q === 'B' ? '蓝色' : q === 'C' ? '白色' : (q || '-'));
export class Flower extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Flower', dsc: '花卉详情与杂交路线', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'flower', 62),
            rule: [{ reg: `${rulePrefix}\\s*花卉\\s+(\\S+)$`, fnc: 'flowerDetail' }],
        });
    }
    async flowerDetail() {
        const raw = this.parseMsgPrefix();
        const m = /^花卉\s+(\S+)$/.exec(raw);
        const q = (m?.[1] || '').trim();
        if (!q)
            return true;
        const data = getFlowers();
        const flowers = data.flowers || [];
        const cross = data.crossbreed || [];
        let hit = flowers.find((f) => f.name === q) || flowers.find((f) => f.name.includes(q)) || fuzzyFilter(flowers, q, (f) => f.name)[0];
        if (!hit) {
            await this.reply(`未找到花卉「${q}」。可发送「p花卉列表」查看全部花卉。`);
            return true;
        }
        const chart = buildFamilyChart(hit.family, flowers, cross, hit.name);
        if (!chart) {
            await this.reply('暂无可用的杂交路线数据。');
            return true;
        }
        const fb = [`【花卉 · ${hit.name}】`, `花种：${hit.family || '-'}｜颜色：${(hit.colors || []).join('、') || '-'}｜品质：${fGradeName(hit.grade)}`, `产地：${hit.area || '-'}`].join('\n');
        const attrs = [
            { label: '花种', value: hit.family || '-' },
            { label: '颜色', value: (hit.colors || []).join('、') || '-' },
            { label: '品质', value: fGradeName(hit.grade), grade: hit.grade },
            { label: '产地', value: hit.area || '-' },
        ];
        return this.replyRender('flowerchart/index.html', {
            enTitle: 'FLOWER', title: `花卉 · ${hit.name}`, subtitle: `${hit.family || ''} · 杂交全流程`,
            hero: { img: getImg(hit.name), name: hit.name, sub: `${hit.family || ''}${hit.grade ? ' · ' + fGradeName(hit.grade) : ''}`, attrs },
            charts: [chart],
        }, fb);
    }
}
//# sourceMappingURL=flower.js.map