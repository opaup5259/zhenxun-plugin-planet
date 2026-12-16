import _ from 'lodash';
import { formatShortTime, rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { sourceManager } from '../lib/sources/manager.js';
import { readJson, writeJson } from '../lib/storage.js';
registerHelpModule({
    id: 'community',
    title: '星谷社区',
    icon: '🌌',
    priority: 40,
    items: [
        {
            title: '米游社资讯',
            desc: '查看米游社星布谷地最新官方公告、攻略与热帖，支持群订阅推送',
            commands: ['资讯', '公告', '热帖', '攻略帖', '资讯订阅'],
        },
    ],
});
const pushedNewsIds = new Set();
const NEWS_LIMIT = 3;
const NEWS_STATE_FILE = 'news/subscribe-since.json';
function readNewsSince() { return readJson(NEWS_STATE_FILE, {}); }
function writeNewsSince(state) { writeJson(NEWS_STATE_FILE, state); }
const KIND_META = {
    official: { label: '官方公告', badgeType: 'gold' },
    guide: { label: '精品攻略', badgeType: 'mint' },
    hot: { label: '社区热帖', badgeType: 'blue' },
};
function formatStatCount(n) {
    if (typeof n !== 'number' || !Number.isFinite(n))
        return '';
    return n >= 10000 ? `${(n / 10000).toFixed(1)}w` : String(n);
}
export class News extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]News',
            dsc: '星布谷地米游社公告/攻略/热帖抓取与展示',
            event: 'message',
            priority: _.get(settings.getConfig('priority'), 'news', 70),
            rule: [
                {
                    reg: `${rulePrefix}\\s*资讯订阅$`,
                    fnc: 'toggleNewsSub',
                },
                {
                    reg: `${rulePrefix}\\s*(资讯|(?:官方)?公告|(?:社区)?热帖|攻略帖)$`,
                    fnc: 'queryNews',
                },
            ],
        });
        const subCfg = settings.getConfig('subscribe');
        this.task = [
            {
                name: 'Planet-Plugin米游社资讯检查',
                cron: subCfg?.newsCron || '0 0/30 * * * ?',
                fnc: () => this.pushLatestNews(),
            },
        ];
    }
    resolveQueryOptions() {
        const raw = this.parseMsgPrefix();
        if (/公告/.test(raw)) {
            return {
                kind: 'official',
                title: '星布谷地官方公告',
                subtitle: '来源：米游社星布谷地官方版区 (gids=10, forum=949)',
            };
        }
        if (/热帖/.test(raw)) {
            return {
                kind: 'hot',
                title: '星布谷地社区热帖',
                subtitle: '来源：米游社星空街市热门讨论 (gids=10, forum=950)',
            };
        }
        if (/攻略/.test(raw)) {
            return {
                kind: 'guide',
                title: '星布谷地精品攻略',
                subtitle: '来源：米游社星空街市加精内容 (gids=10, forum=950)',
            };
        }
        return {
            kind: 'all',
            title: '星布谷地公告与社区资讯',
            subtitle: '来源：米游社星布谷地版区 · 支持「p公告」「p热帖」「p攻略帖」分类查看',
        };
    }
    async queryNews() {
        const queryOpts = this.resolveQueryOptions();
        const res = await sourceManager.queryFirst('news', (adapter, ctx) => adapter.getNews?.(ctx, { kind: queryOpts.kind, limit: NEWS_LIMIT }));
        const list = [...new Map((res.data || []).map((n) => [n.id || n.url || n.title, n])).values()].slice(0, NEWS_LIMIT);
        if (!list.length) {
            await this.reply('暂未获取到最新资讯，请稍后再试。');
            return true;
        }
        const isMock = Boolean(res.meta.isMock || list.every(n => n.isMock));
        const fallback = [
            `【${queryOpts.title}】（来源：${res.meta.sourceName}${isMock ? ' · Mock兜底' : ''}）`,
            ...list.map(n => {
                const meta = KIND_META[n.kind] || { label: '资讯', badgeType: 'mint' };
                return `▸ [${meta.label}] ${n.title}\n  摘要：${n.summary}\n  链接：${n.url}（${n.origin} · ${formatShortTime(n.publishedAt)}）`;
            }),
        ].join('\n');
        return this.replyRender('news/index.html', {
            enTitle: 'PLANET NEWS',
            title: queryOpts.title,
            subtitle: queryOpts.subtitle,
            sourceLabel: `${res.meta.sourceName}${isMock ? '（Mock）' : ''}`,
            isMock,
            items: list.map(n => {
                const meta = KIND_META[n.kind] || { label: '资讯', badgeType: 'mint' };
                const stats = [];
                if (typeof n.viewCount === 'number')
                    stats.push(`浏览 ${formatStatCount(n.viewCount)}`);
                if (typeof n.likeCount === 'number')
                    stats.push(`点赞 ${formatStatCount(n.likeCount)}`);
                if (typeof n.replyCount === 'number')
                    stats.push(`评论 ${formatStatCount(n.replyCount)}`);
                return {
                    ...n,
                    badge: n.label || meta.label,
                    badgeType: meta.badgeType,
                    publishedText: formatShortTime(n.publishedAt),
                    statsText: stats.join(' · '),
                };
            }),
            notice: '发送「p资讯订阅」可在本群开启/关闭米游社官方公告定时推送。',
        }, fallback);
    }
    async toggleNewsSub() {
        if (!this.e.isGroup) {
            await this.reply('资讯订阅仅支持在群聊中设置。');
            return true;
        }
        if (!this.isGroupAdminOrMaster()) {
            await this.reply('权限不足：仅群管理员或 Bot 主人可开关资讯推送。');
            return true;
        }
        const gid = String(this.e.group_id);
        const groups = settings.getConfig('subscribe').newsGroups || [];
        if (groups.includes(gid)) {
            settings.removeArrayleConfig('subscribe', 'newsGroups', gid);
            const st = readNewsSince();
            delete st[gid];
            writeNewsSince(st);
            await this.reply('已关闭本群星布谷地资讯定时推送。');
        }
        else {
            settings.addArrayleConfig('subscribe', 'newsGroups', gid);
            const st = readNewsSince();
            st[gid] = new Date().toISOString();
            writeNewsSince(st);
            await this.reply('已开启本群星布谷地资讯定时推送（只推开启后的新资讯）。');
        }
        return true;
    }
    async pushLatestNews() {
        const groups = settings.getConfig('subscribe').newsGroups || [];
        if (!groups.length || typeof Bot === 'undefined')
            return;
        const res = await sourceManager.queryFirst('news', (adapter, ctx) => adapter.getNews?.(ctx, { kind: 'official', limit: 20 }));
        const items = (res.data || []).filter((n) => n && n.publishedAt).sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
        if (!items.length)
            return;
        const state = readNewsSince();
        let changed = false;
        for (const rawGid of groups) {
            const gid = String(rawGid);
            let since = state[gid];
            if (!since) {
                state[gid] = new Date().toISOString();
                changed = true;
                continue;
            }
            const sinceMs = new Date(since).getTime();
            const fresh = items.filter((n) => !pushedNewsIds.has(n.id) && new Date(n.publishedAt).getTime() > sinceMs);
            if (!fresh.length)
                continue;
            const latest = fresh[0];
            pushedNewsIds.add(latest.id);
            const text = [`【星布谷地资讯推送 · ${latest.origin}】`, latest.title, latest.summary, `原文链接：${latest.url}`].join('\n');
            const msg = latest.cover && typeof segment !== 'undefined' ? [segment.image(latest.cover), text] : text;
            try {
                await Bot.pickGroup(Number(rawGid) || rawGid)?.sendMsg(msg);
            }
            catch { }
            state[gid] = latest.publishedAt;
            changed = true;
        }
        if (changed)
            writeNewsSince(state);
    }
}
//# sourceMappingURL=news.js.map