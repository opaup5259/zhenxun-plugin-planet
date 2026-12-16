import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getPlanetShares } from '../lib/siteApi.js';
import { logoImg } from '../lib/planetData.js';
const PETITMAKER = 'https://petitmaker.com.cn/';
registerHelpModule({
    id: 'community',
    title: '星谷社区',
    icon: '🌌',
    priority: 40,
    items: [{ title: '谷地工坊', desc: '查看星光小站星球分享·谷地工坊内容', commands: ['谷地工坊'] }],
});
export class PlanetShare extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]PlanetShare', dsc: '星光小站谷地工坊', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'planet', 70),
            rule: [{ reg: `${rulePrefix}\\s*谷地工坊$`, fnc: 'list' }],
        });
    }
    async list() {
        let items;
        try {
            items = await getPlanetShares();
        }
        catch (e) {
            await this.reply(`读取谷地工坊失败：${e?.message || e}`);
            return true;
        }
        if (!items.length) {
            await this.reply(`谷地工坊暂无内容。\n工坊工具：${PETITMAKER}`);
            return true;
        }
        const rows = items.map(p => ({ name: p.title || '星球分享', meta: p.author || '', img: logoImg() }));
        const fb = [`【谷地工坊】共 ${items.length} 条`, ...items.map((p, i) => `${i + 1}. ${p.title || '星球分享'}（${p.author || ''}）`), `工坊工具：${PETITMAKER}`].join('\n');
        return this.replyRender('datalist/index.html', { enTitle: 'WORKSHOP', title: '谷地工坊', subtitle: `共 ${items.length} 条`, sourceLabel: `星光小站 · ${PETITMAKER}`, banner: { kind: 'brand' }, cols: 3, groups: [{ items: rows }], foot: `工坊工具：${PETITMAKER}` }, fb);
    }
}
//# sourceMappingURL=planet.js.map