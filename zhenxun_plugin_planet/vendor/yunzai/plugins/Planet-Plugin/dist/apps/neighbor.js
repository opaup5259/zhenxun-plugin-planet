import _ from 'lodash';
import { fuzzyFilter } from '../utils/fuzzy.js';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getNeighbors, getImg, resolveImg } from '../lib/planetData.js';
registerHelpModule({
    id: 'codex',
    title: '星谷图鉴',
    icon: '📘',
    priority: 20,
    items: [{ title: '友邻图鉴', desc: '友邻好感、能力、赠礼偏好；友邻列表查看全部友邻', commands: ['友邻 <名字>', '友邻列表'] }],
});
export class Neighbor extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Neighbor', dsc: '星布谷地友邻档案', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'neighbor', 57),
            rule: [
                { reg: `${rulePrefix}\\s*(?:友邻|好感)\\s+(\\S+)$`, fnc: 'detail' },
                { reg: `${rulePrefix}\\s*(?:友邻|好感)$`, fnc: 'hint' },
            ],
        });
    }
    async hint() {
        await this.reply('用法：p友邻 <名字> 查看友邻详情；或发送「p友邻列表」查看全部友邻。');
        return true;
    }
    async detail() {
        const raw = this.parseMsgPrefix();
        const m = /^(?:友邻|好感)\s+(\S+)$/.exec(raw);
        const q = (m?.[1] || '').trim();
        if (!q)
            return this.hint();
        const all = getNeighbors();
        const n = all.find((x) => x.name === q) || all.find((x) => x.name.includes(q)) || fuzzyFilter(all, q, (x) => x.name)[0];
        if (!n) {
            await this.reply(`未找到友邻「${q}」。可发送「p友邻列表」查看全部。`);
            return true;
        }
        const rows = [
            { label: '出身', value: n.origin || '-' },
            { label: '生日', value: n.birthday || '-' },
            { label: '职业', value: n.job || '-' },
        ];
        const g = n.giftGuide || {};
        const giftItems = [
            { name: '功能', meta: g['功能'] || '-' },
            { name: '喜爱', meta: g['喜爱'] || '-' },
            { name: '好感', meta: g['好感'] || '-' },
            { name: '反感', meta: g['反感'] || '-' },
        ];
        const likeItems = (n.likes || []).slice(0, 8).map((l) => ({ name: l.name, meta: '', img: getImg(l.name) || resolveImg(l.name) }));
        const fb = [
            `【友邻 · ${n.name}】`, `出身：${n.origin || '-'}｜职业：${n.job || '-'}｜生日：${n.birthday || '-'}`,
            `能力：${n.intro_title || '-'}`, '', '送礼攻略：',
            `  功能：${g['功能'] || '-'}`, `  喜爱：${g['喜爱'] || '-'}`, `  好感：${g['好感'] || '-'}`, `  反感：${g['反感'] || '-'}`,
            '', n.intro_text || '',
        ].join('\n');
        return this.replyRender('detail/index.html', {
            enTitle: 'NEIGHBOR', title: n.name, subtitle: `${n.origin || ''} · ${n.job || ''}`,
            sourceLabel: '合并数据源 · 本机图鉴', img: getImg(n.name), rows,
            desc: `${n.intro_title ? '能力：' + n.intro_title + '\n' : ''}${n.intro_text || ''}`,
            groups: [{ label: '送礼攻略', count: 4, items: giftItems }, ...(likeItems.length ? [{ label: '喜爱礼物', count: likeItems.length, items: likeItems }] : [])],
        }, fb);
    }
}
//# sourceMappingURL=neighbor.js.map