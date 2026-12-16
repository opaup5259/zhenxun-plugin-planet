import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { aiQa } from '../lib/siteApi.js';
registerHelpModule({
    id: 'community',
    title: '星谷社区',
    icon: '🌌',
    priority: 40,
    items: [{ title: '知识问答助手', desc: '调用星光小站星谷互助问答助手回答', commands: ['智能问答 <你的问题>'] }],
});
export class Ask extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Ask', dsc: '星光小站星谷互助问答助手', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'ask', 70),
            rule: [
                { reg: `${rulePrefix}\\s*智能问答\\s+(.+)$`, fnc: 'ask' },
            ],
        });
    }
    async ask() {
        const raw = this.parseMsgPrefix();
        const m = /^智能问答\s+(.+)$/.exec(raw);
        const q = (m?.[1] || '').trim();
        if (!q)
            return true;
        await this.reply('正在向星谷互助问答助手提问…');
        try {
            const ans = await aiQa(q);
            await this.reply('【星光小站 · 星谷互助问答】\n' + (ans || '助手暂无回答。'));
        }
        catch (e) {
            await this.reply(`问答失败：${e?.message || e}`);
        }
        return true;
    }
}
//# sourceMappingURL=ask.js.map