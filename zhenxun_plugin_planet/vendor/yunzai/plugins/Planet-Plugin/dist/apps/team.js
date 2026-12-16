import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getTeamPosts, joinTeam, publishTeam } from '../lib/siteApi.js';
import { logoImg } from '../lib/planetData.js';
const GAMES = ['啊咪啦牌', '飞行棋', '街市转盘'];
registerHelpModule({
    id: 'community',
    title: '星谷社区',
    icon: '🌌',
    priority: 40,
    items: [
        { title: '联机组队', desc: '查看/加入/发布星光小站联机组队', commands: ['组队', '组队 加入 <编号>', '组队 发布 <啊咪啦牌/飞行棋/街市转盘> <名称> <人数> <月/日 时:分>'] },
    ],
});
export class Team extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Team', dsc: '星光小站联机组队', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'team', 70),
            rule: [
                { reg: `${rulePrefix}\\s*组队\\s*加入\\s*(\\S+)$`, fnc: 'join' },
                { reg: `${rulePrefix}\\s*组队\\s*发布\\s+(\\S+)\\s+(\\S+)\\s+(\\d+)\\s+(.+)$`, fnc: 'publish' },
                { reg: `${rulePrefix}\\s*组队$`, fnc: 'list' },
            ],
        });
        this.lastList = [];
    }
    fmtBj(iso) {
        if (!iso)
            return '';
        const d = new Date(iso);
        if (isNaN(d.getTime()))
            return '';
        const bj = new Date(d.getTime() + 8 * 3600 * 1000);
        const p = (n) => String(n).padStart(2, '0');
        return `${bj.getUTCMonth() + 1}/${bj.getUTCDate()} ${p(bj.getUTCHours())}:${p(bj.getUTCMinutes())}`;
    }
    parseTime(s) {
        const m = /(?:(\d{2,4})[\/-])?(\d{1,2})[\/-](\d{1,2})\s+(\d{1,2}):(\d{2})/.exec(String(s));
        if (!m)
            return null;
        const nowMs = Date.now();
        const nowBj = new Date(nowMs + 8 * 3600 * 1000);
        const yNow = nowBj.getUTCFullYear();
        const explicitY = m[1] ? (m[1].length === 2 ? 2000 + Number(m[1]) : Number(m[1])) : null;
        const mk = (y) => Date.UTC(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]) - 8, Number(m[5]));
        let y = explicitY || yNow;
        let ts = mk(y);
        if (!explicitY && ts < nowMs - 60000) {
            y = yNow + 1;
            ts = mk(y);
        }
        return new Date(ts);
    }
    async list() {
        let items;
        try {
            items = await getTeamPosts();
        }
        catch (e) {
            await this.reply(`读取组队失败：${e?.message || e}`);
            return true;
        }
        this.lastList = items;
        if (!items.length) {
            await this.reply('暂无联机组队。可发送「p组队 发布 <类型> <名称> <人数> <月/日 时:分>」发起。');
            return true;
        }
        const rows = items.map((t, i) => {
            const mates = (t.members || []).filter(m => !m.isHost).map(m => m.displayName || m.nickname);
            const lines = [
                `发起人：${t.authorName || '-'}`,
                `UID：${t.authorUid || '-'}`,
                `星空码：${t.starCode || '-'}`,
                `队员：${mates.length ? mates.join('、') : '暂无'}`,
                `人数：${t.memberCount || 1}/${t.maxPlayers || '-'}`,
                t.startAt ? `开始：${this.fmtBj(t.startAt)}` : '',
            ].filter(Boolean);
            return { name: `#${i + 1} ${t.title}（${t.game || ''}）`, img: logoImg(), lines };
        });
        const fb = ['【联机组队】', ...items.map((t, i) => {
                const mates = (t.members || []).filter(m => !m.isHost).map(m => m.displayName || m.nickname);
                return `#${i + 1} ${t.title}（${t.game || ''}）｜发起人 ${t.authorName || '-'}｜UID ${t.authorUid || '-'}｜星空码 ${t.starCode || '-'}｜队员 ${mates.length ? mates.join('、') : '暂无'}`;
            })].join('\n');
        return this.replyRender('datalist/index.html', { enTitle: 'TEAM UP', title: '联机组队', subtitle: `共 ${items.length} 支`, sourceLabel: '星光小站', banner: { kind: 'brand' }, cols: 2, groups: [{ items: rows }], foot: 'p组队 加入 <编号> 加入' }, fb);
    }
    async join() {
        const raw = this.parseMsgPrefix();
        const m = /^组队\s*加入\s*(\S+)$/.exec(raw);
        const no = Number(m?.[1]);
        if (!no)
            return true;
        const bind = await this.requireBind({ requireStarCode: false });
        if (!bind)
            return true;
        if (!this.lastList.length) {
            try {
                this.lastList = await getTeamPosts();
            }
            catch { }
        }
        const post = this.lastList[no - 1];
        if (!post) {
            await this.reply(`未找到编号 #${no}，请先 p组队 查看列表。`);
            return true;
        }
        try {
            await joinTeam(post.id, bind);
            await this.reply(`已加入 #${no}「${post.title}」。`);
        }
        catch (e) {
            await this.reply(`加入失败：${e?.message || e}`);
        }
        return true;
    }
    async publish() {
        const raw = this.parseMsgPrefix();
        const m = /^组队\s*发布\s+(\S+)\s+(\S+)\s+(\d+)\s+(.+)$/.exec(raw);
        if (!m)
            return true;
        const game = m[1];
        const title = m[2];
        const maxPlayers = Number(m[3]);
        const tstr = m[4];
        if (!GAMES.includes(game)) {
            await this.reply(`联机类型需为：${GAMES.join(' / ')}`);
            return true;
        }
        const at = this.parseTime(tstr);
        if (!at) {
            await this.reply('时间格式：月/日 时:分，例 12/4 20:00');
            return true;
        }
        if (at.getTime() < Date.now() - 60000) {
            await this.reply('开始时间不能早于现在。');
            return true;
        }
        const bind = await this.requireBind();
        if (!bind)
            return true;
        try {
            const r = await publishTeam(bind, { title, game, maxPlayers, startAt: at.toISOString() });
            await this.reply(`联机组队已发布：${title}｜${game}｜${maxPlayers}人｜${at.toLocaleString()}\n（发布身份：${bind.gameName || bind.nickname} ｜ UID ${bind.uid} ｜ 星空码 ${bind.starCode}）`);
        }
        catch (e) {
            await this.reply(`发布失败：${e?.message || e}`);
        }
        return true;
    }
}
//# sourceMappingURL=team.js.map