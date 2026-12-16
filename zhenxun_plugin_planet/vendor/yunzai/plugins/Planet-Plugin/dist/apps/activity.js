import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getActivities } from '../lib/siteApi.js';
import { fuzzyFilter } from '../utils/fuzzy.js';
import { logoImg } from '../lib/planetData.js';
registerHelpModule({
    id: 'community',
    title: '星谷社区',
    icon: '🌌',
    priority: 40,
    items: [{ title: '社区活动', desc: '查看星光小站社区活动列表与详情', commands: ['社区活动', '社区活动 <编号>'] }],
});
function isEnded(a) {
    if (!a)
        return false;
    if (a.phase === 'ended')
        return true;
    if (a.endAt) {
        const t = Date.parse(a.endAt);
        if (!isNaN(t) && t < Date.now())
            return true;
    }
    return false;
}
const DISCLAIMER = '免责声明：社区活动由主办方自行组织，本插件仅转达公开信息，不参与报名与奖励发放。请勿向任何人转账、代充、提供账号密码或验证码；奖励以主办方公告为准，谨防冒充主办方的诈骗。';
export class Activity extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Activity', dsc: '星光小站社区活动', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'activity', 71),
            rule: [
                { reg: `${rulePrefix}\\s*社区活动\\s+(\\d+)$`, fnc: 'detail' },
                { reg: `${rulePrefix}\\s*社区活动\\s+(.+)$`, fnc: 'search' },
                { reg: `${rulePrefix}\\s*社区活动$`, fnc: 'list' },
            ],
        });
        this.last = [];
    }
    async list() {
        try {
            this.last = (await getActivities()).filter((a) => !isEnded(a));
        }
        catch (e) {
            await this.reply(`读取社区活动失败：${e?.message || e}`);
            return true;
        }
        if (!this.last.length) {
            await this.reply('当前暂无进行中的社区活动。');
            return true;
        }
        const rows = this.last.map((a, i) => ({ name: `#${i + 1} ${a.title}`, meta: `${a.startTime || ''}${a.endTime ? ' ~ ' + a.endTime : ''}${a.reward ? ' ｜ 奖励 ' + String(a.reward).replace(/\n/g, '/').slice(0, 24) : ''}`, img: logoImg() }));
        const fb = ['【社区活动】', ...this.last.map((a, i) => `#${i + 1} ${a.title}｜${a.startTime || ''}${a.endTime ? '~' + a.endTime : ''}`)].join('\n');
        return this.replyRender('datalist/index.html', { enTitle: 'EVENTS', title: '社区活动', subtitle: `共 ${this.last.length} 个`, sourceLabel: '星光小站', banner: { kind: 'brand' }, cols: 3, groups: [{ items: rows }], warnText: DISCLAIMER, foot: 'p社区活动 <编号> 查看详情' }, fb);
    }
    async search() {
        const raw = this.parseMsgPrefix();
        const m = /^社区活动\s+(.+)$/.exec(raw);
        const q = (m?.[1] || '').trim();
        if (!q)
            return true;
        let acts = [];
        try {
            acts = (await getActivities()).filter((a) => !isEnded(a));
        }
        catch (e) {
            await this.reply(`读取社区活动失败：${e?.message || e}`);
            return true;
        }
        if (!acts.length) {
            await this.reply('当前暂无进行中的社区活动。');
            return true;
        }
        const hits = fuzzyFilter(acts, q, (a) => a.title);
        if (!hits.length) {
            await this.reply(`未找到与「${q}」相关的社区活动。`);
            return true;
        }
        const rows = hits.map((a) => ({ name: a.title, meta: `${a.startTime || ''}${a.reward ? ' ｜ 奖励 ' + String(a.reward).replace(/\n/g, '/') : ''}`, img: logoImg() }));
        return this.replyPaged(`社区活动 · ${q}`, rows, { cols: 3, banner: { kind: 'brand' }, enTitle: 'EVENTS', warnText: DISCLAIMER });
    }
    async detail() {
        const raw = this.parseMsgPrefix();
        const m = /^社区活动\s+(\d+)$/.exec(raw);
        const no = Number(m?.[1]);
        if (!no)
            return true;
        if (!this.last.length) {
            try {
                this.last = (await getActivities()).filter((x) => !isEnded(x));
            }
            catch { }
        }
        if (!this.last.length) {
            await this.reply('当前暂无进行中的社区活动。');
            return true;
        }
        const a = this.last[no - 1];
        if (!a) {
            await this.reply(`未找到活动 #${no}，请先 p社区活动 查看列表。`);
            return true;
        }
        const entries = [];
        if (a.imageUrl) {
            try {
                const seg = globalThis.segment;
                if (seg && seg.image)
                    entries.push({ nick: '活动宣传图', image: seg.image(a.imageUrl) });
            }
            catch { }
        }
        entries.push({ nick: '活动', text: `${a.title}\n活动编号 #${no}${a.organizer ? '\n主办方：' + a.organizer : ''}` }, { nick: '时间', text: `报名：${a.signupTime || '-'}\n开始：${a.startTime || '-'}\n结束：${a.endTime || '-'}` }, { nick: '参与方式', text: a.link || '见主办方公告' }, { nick: '活动奖励', text: String(a.reward || '-').replace(/\n/g, ' / ') }, { nick: '活动详情', text: a.detail || '-' }, { nick: '免责声明', text: DISCLAIMER });
        return this.replyTextForward(`社区活动 · ${a.title}`, entries, undefined, false);
    }
}
//# sourceMappingURL=activity.js.map