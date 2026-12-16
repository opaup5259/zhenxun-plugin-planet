import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getInvites, publishInvite } from '../lib/siteApi.js';
const N = 5;
registerHelpModule({
    id: 'community',
    title: '星谷社区',
    icon: '🌌',
    priority: 40,
    items: [
        { title: '邀请码互助', desc: '随机展示各邀请活动的邀请码（置顶必出），或分享自己的', commands: ['邀请码', '邀请码 <邀请码链接>'] },
    ],
});
export class Invite extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Invite', dsc: '星光小站邀请码互助', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'invite', 70),
            rule: [
                { reg: `${rulePrefix}\\s*邀请码\\s+(\\S+)$`, fnc: 'share' },
                { reg: `${rulePrefix}\\s*邀请码$`, fnc: 'list' },
            ],
        });
    }
    async list() {
        let data;
        try {
            data = await getInvites();
        }
        catch (e) {
            await this.reply(`读取邀请码失败：${e?.message || e}`);
            return true;
        }
        const items = data.items || [];
        if (!items.length) {
            await this.reply('暂无邀请码。');
            return true;
        }
        const labelMap = {};
        for (const a of (data.activities || [])) {
            if (a && a.key)
                labelMap[a.key] = a.label || a.name || a.key;
        }
        const groups = _.groupBy(items, i => i.activity || 'star_gift');
        const rows = [];
        const lines = [];
        const entries = [];
        for (const [act, arr] of Object.entries(groups)) {
            const label = labelMap[act] || act;
            const pinned = arr.filter((i) => i.pinned);
            const others = _.shuffle(arr.filter((i) => !i.pinned)).slice(0, Math.max(0, N - pinned.length));
            const pick = [...pinned, ...others];
            rows.push({ name: label, meta: `${pick.length} 个（置顶${pinned.length}）`, img: null });
            pick.forEach((i) => { lines.push(`[${label}] ${i.code}${i.pinned ? '（置顶）' : ''}  ${i.url || ''}`); entries.push({ nick: label, text: `邀请码：${i.code}${i.pinned ? '（置顶）' : ''}\n活动：${label}\n链接：${i.url || ''}` }); });
        }
        const actTitle = (data.activities || []).map((a) => a.label || a.key).join('、');
        const title = `邀请码互助${actTitle ? '（' + actTitle + '）' : ''}`;
        return this.replyTextForward(title, entries);
    }
    async share() {
        const raw = this.parseMsgPrefix();
        const m = /^邀请码\s+(\S+)$/.exec(raw);
        const s = (m?.[1] || '').trim();
        if (!s)
            return true;
        let code = s;
        let url = s;
        const mc = /(?:shareCode|m_code)=([A-Za-z0-9]+)/.exec(s);
        if (mc) {
            code = mc[1];
            url = s;
        }
        else if (!/^https?:/.test(s)) {
            url = `https://planet.mihoyo.com/?shareCode=${encodeURIComponent(s)}`;
        }
        try {
            await publishInvite(code, 'star_gift', url);
            await this.reply(`邀请码已分享到星光小站：${code}\n${url}`);
        }
        catch (e) {
            await this.reply(`分享失败：${e?.message || e}`);
        }
        return true;
    }
}
//# sourceMappingURL=invite.js.map