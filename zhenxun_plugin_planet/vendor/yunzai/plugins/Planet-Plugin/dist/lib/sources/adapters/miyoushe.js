import MysHygApi from '../../mysapi.js';
import { HYG_BBS_FORUM_MARKET, HYG_BBS_FORUM_OFFICIAL, HYG_BBS_GIDS } from '../../mysapi/api.js';
import { BackoffTracker } from '../../../utils/http.js';
const MOCK_NEWS = [
    {
        id: 'mys-mock-1',
        title: '【官方公告】《星布谷地》12 月 4 日全平台公测定档前瞻汇总（Mock 预留数据）',
        summary: '米游社官方暂未开放机器人直连 API，本条为预留适配器输出的模拟资讯：公测新增露卡树成长引导、星空街市联机上限 12 人，兑换码有效期至 2027-01-03。',
        url: 'https://www.miyoushe.com/planet/',
        kind: 'official',
        origin: '米游社 planet 版区（预留Mock）',
        publishedAt: '2026-11-29T12:00:00+08:00',
        extractedCodes: ['PETIT1204', 'STARPLANET2026'],
        isMock: true,
    },
    {
        id: 'mys-mock-2',
        title: '【连接测试回顾】友邻礼物偏好与星海旅行省电技巧整理（Mock 预留数据）',
        summary: '米游社社区热门攻略摘要：前期切勿出售木材、树胶与基础矿石；云果升心可缩短作物生长时间 15%，适合种菜流玩家优先培养。',
        url: 'https://www.miyoushe.com/planet/article/78277365',
        kind: 'guide',
        origin: '米游社 planet 版区（预留Mock）',
        publishedAt: '2026-11-28T18:30:00+08:00',
        isMock: true,
    },
    {
        id: 'mys-mock-3',
        title: '【热帖速递】蔬菜股市早晚轮次与跨星球高价囤货观察（Mock 预留数据）',
        summary: '玩家实测 08:00 与 20:00 行情刷新节点波动规律，建议在 19:50 前核对本轮溢价作物并及时跨星出手。',
        url: 'https://www.miyoushe.com/planet/',
        kind: 'hot',
        origin: '米游社 planet 版区（预留Mock）',
        publishedAt: '2026-11-27T20:10:00+08:00',
        isMock: true,
    },
];
const MOCK_CODES = [];
class DefaultMockMiyousheClient {
    async fetchNews(limit = 5, options = {}) {
        const kind = options.kind || 'all';
        const filtered = kind === 'all' ? MOCK_NEWS : MOCK_NEWS.filter(n => n.kind === kind);
        return (filtered.length ? filtered : MOCK_NEWS).slice(0, limit);
    }
    async fetchCodes() {
        return MOCK_CODES;
    }
    async fetchGachaRecords(uid) {
        return {
            uid,
            available: false,
            reserved: true,
            isMock: true,
            totalPulls: 42,
            sinceLastS: 12,
            pityLimit: 70,
            distribution: {
                典藏家具: 2,
                精致部件: 11,
                日常摆件: 29,
            },
            note: '米游社/官方抽卡导出接口暂未开放，当前为 F19 预留数据结构 Mock 演示。',
        };
    }
    async fetchAccountNote(uid) {
        return {
            uid,
            available: false,
            reserved: true,
            isMock: true,
            staminaCurrent: 125,
            staminaMax: 160,
            recoverAt: '约 2 小时 55 分钟后回满',
            dailyCommissionsDone: 3,
            dailyCommissionsMax: 4,
            note: '米游社星布谷地战绩/便签官方 API 暂未开放，当前为 F20 预留接口 Mock 演示。',
        };
    }
}
function cleanPostSummary(raw, maxLen = 140) {
    const text = String(raw ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!text)
        return '点击原文链接查看详细内容';
    return text.length > maxLen ? `${text.slice(0, maxLen)}…` : text;
}
function parseTimestampIso(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0)
        return new Date().toISOString();
    const ms = num > 1e12 ? num : num * 1000;
    return new Date(ms).toISOString();
}
function classifyPostKind(title, isOfficial, fallbackKind) {
    if (isOfficial)
        return 'official';
    if (/攻略|指南|汇总|教学|图鉴|教程/.test(title))
        return 'guide';
    return fallbackKind;
}
export class HygMiyousheClient {
    api;
    forumId;
    marketForumId;
    gids;
    enableReservedEndpoints;
    fallback = new DefaultMockMiyousheClient();
    constructor(options = {}) {
        this.api = new MysHygApi(options.uid || '0', options.cookie || '', options);
        this.forumId = options.forumId ?? HYG_BBS_FORUM_OFFICIAL;
        this.marketForumId = options.marketForumId ?? HYG_BBS_FORUM_MARKET;
        this.gids = options.gids ?? HYG_BBS_GIDS;
        this.enableReservedEndpoints = Boolean(options.enableReservedEndpoints);
    }
    getMysApi() {
        return this.api;
    }
    mapForumPost(item, idx, originLabel, defaultKind) {
        const post = item?.post || item;
        const postId = String(post?.post_id || idx);
        const title = String(post?.subject || '米游社动态').trim();
        const isOfficial = Boolean(item?.is_official ||
            item?.user?.certification?.type === 1 ||
            Number(post?.f_forum_id) === HYG_BBS_FORUM_OFFICIAL);
        const cover = String(post?.cover || (Array.isArray(post?.images) && post.images[0]) || '').trim();
        const stat = item?.stat || {};
        return {
            id: `mys-hyg-${postId}`,
            title,
            summary: cleanPostSummary(post?.content || post?.describe),
            url: `https://www.miyoushe.com/planet/article/${postId}`,
            kind: classifyPostKind(title, isOfficial, defaultKind),
            origin: originLabel,
            publishedAt: parseTimestampIso(post?.created_at),
            ...(cover ? { cover } : {}),
            ...(item?.user?.nickname ? { author: String(item.user.nickname) } : {}),
            ...(typeof stat.view_num === 'number' ? { viewCount: stat.view_num } : {}),
            ...(typeof stat.like_num === 'number' ? { likeCount: stat.like_num } : {}),
            ...(typeof stat.reply_num === 'number' ? { replyCount: stat.reply_num } : {}),
            isMock: false,
        };
    }
    async fetchForumPosts(forumId, opts) {
        const res = await this.api.getData('bbsForumPosts', {
            query: {
                forum_id: forumId,
                gids: this.gids,
                is_good: Boolean(opts.isGood),
                is_hot: Boolean(opts.isHot),
                page_size: opts.pageSize ?? 10,
                sort_type: 1,
            },
        });
        const list = Array.isArray(res?.data?.list) ? res.data.list : [];
        return list.map((item, idx) => this.mapForumPost(item, idx, opts.originLabel, opts.defaultKind));
    }
    async fetchHomeOfficial() {
        const res = await this.api.getData('bbsHomeNew', {
            query: {
                gids: this.gids,
                parts: '1,3,4',
                device: 'OnePlus IN2025',
                cpu: 'placeholder',
                version: '3',
            },
        });
        const officialList = Array.isArray(res?.data?.official?.data) ? res.data.official.data : [];
        return officialList.map((item, idx) => {
            const postId = String(item?.post_id || idx);
            const cover = String(item?.image_url || item?.image?.url || '').trim();
            return {
                id: `mys-hyg-${postId}`,
                title: String(item?.title || '星布谷地官方公告').trim(),
                summary: item?.label ? `米游社星布谷地官方${item.label}，点击原文查看完整内容` : '点击原文链接查看详细内容',
                url: `https://www.miyoushe.com/planet/article/${postId}`,
                kind: 'official',
                origin: '米游社官方版区',
                publishedAt: parseTimestampIso(item?.date),
                ...(cover ? { cover } : {}),
                ...(item?.label ? { label: String(item.label) } : {}),
                ...(item?.is_top ? { isTop: true } : {}),
                author: '星布谷地',
                isMock: false,
            };
        });
    }
    async fetchNews(limit = 10, options = {}) {
        if (!this.forumId && !this.gids) {
            return this.fallback.fetchNews(limit);
        }
        const kind = options.kind || 'all';
        if (kind === 'hot' || kind === 'guide') {
            const items = await this.fetchForumPosts(this.marketForumId, {
                isHot: kind === 'hot',
                isGood: kind === 'guide',
                pageSize: limit,
                originLabel: '米游社星空街市',
                defaultKind: kind,
            });
            return items.slice(0, limit);
        }
        const tasks = [
            this.fetchForumPosts(this.forumId, {
                pageSize: limit,
                originLabel: '米游社官方版区',
                defaultKind: 'official',
            }),
            this.fetchHomeOfficial(),
        ];
        if (kind === 'all' && this.marketForumId) {
            tasks.push(this.fetchForumPosts(this.marketForumId, {
                isHot: true,
                pageSize: Math.max(4, Math.ceil(limit / 2)),
                originLabel: '米游社星空街市',
                defaultKind: 'hot',
            }));
        }
        const settled = await Promise.allSettled(tasks);
        const forumOfficial = settled[0].status === 'fulfilled' ? settled[0].value : [];
        const homeOfficial = settled[1].status === 'fulfilled' ? settled[1].value : [];
        const marketHot = settled[2]?.status === 'fulfilled' ? settled[2].value : [];
        if (settled.every(r => r.status === 'rejected')) {
            throw settled[0].reason;
        }
        const merged = new Map();
        for (const item of forumOfficial) {
            merged.set(item.id, item);
        }
        for (const item of homeOfficial) {
            const existing = merged.get(item.id);
            if (existing) {
                merged.set(item.id, {
                    ...existing,
                    label: item.label || existing.label,
                    isTop: item.isTop || existing.isTop,
                    cover: existing.cover || item.cover,
                });
            }
            else {
                merged.set(item.id, item);
            }
        }
        for (const item of marketHot) {
            if (!merged.has(item.id)) {
                merged.set(item.id, item);
            }
        }
        return Array.from(merged.values())
            .sort((a, b) => {
            if (Boolean(a.isTop) !== Boolean(b.isTop))
                return a.isTop ? -1 : 1;
            if (kind === 'all' && a.kind !== b.kind) {
                if (a.kind === 'official')
                    return -1;
                if (b.kind === 'official')
                    return 1;
            }
            return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
        })
            .slice(0, limit);
    }
    async fetchCodes() {
        return this.fallback.fetchCodes();
    }
    async fetchGachaRecords(uid) {
        if (!this.enableReservedEndpoints) {
            return this.fallback.fetchGachaRecords(uid);
        }
        const api = uid === this.api.uid ? this.api : new MysHygApi(uid, this.api.cookie, { server: this.api.server, gameBiz: this.api.gameBiz });
        const res = await api.getData('hygGachaRecord', { gachaType: 1, endId: 0 });
        const list = Array.isArray(res?.data?.list) ? res.data.list : [];
        return {
            uid,
            available: false,
            reserved: true,
            isMock: false,
            totalPulls: list.length,
            sinceLastS: 0,
            pityLimit: 70,
            distribution: {},
            note: '已通过 hyg_cn 预留接口拉取原始响应（数据结构待按星布谷地正式接口适配）。',
        };
    }
    async fetchAccountNote(uid) {
        if (!this.enableReservedEndpoints) {
            return this.fallback.fetchAccountNote(uid);
        }
        const api = uid === this.api.uid ? this.api : new MysHygApi(uid, this.api.cookie, { server: this.api.server, gameBiz: this.api.gameBiz });
        const res = await api.getData('hygNote');
        const d = res?.data || {};
        return {
            uid,
            available: false,
            reserved: true,
            isMock: false,
            staminaCurrent: Number(d.current_stamina ?? d.stamina ?? 0),
            staminaMax: Number(d.max_stamina ?? 160),
            dailyCommissionsDone: Number(d.daily_done ?? 0),
            dailyCommissionsMax: Number(d.daily_max ?? 4),
            note: '已通过 hyg_cn 预留便签接口拉取原始响应（字段映射待按星布谷地正式接口适配）。',
        };
    }
}
export function createHygMiyousheClient(options = {}) {
    return new HygMiyousheClient(options);
}
export class MiyousheAdapter {
    id = 'miyoushe';
    writable = false;
    client = createHygMiyousheClient();
    backoff = new BackoffTracker(30 * 60 * 1000, 4 * 60 * 60 * 1000);
    lastNewsCache = new Map();
    setClient(client) {
        this.client = client;
        this.backoff.reset();
        this.lastNewsCache.clear();
    }
    resetClient() {
        this.client = new DefaultMockMiyousheClient();
        this.backoff.reset();
        this.lastNewsCache.clear();
    }
    async getNews(ctx, options = {}) {
        const isMockClient = this.client instanceof DefaultMockMiyousheClient;
        const cacheKey = options.kind || 'all';
        const cached = this.lastNewsCache.get(cacheKey) || [];
        if (!isMockClient) {
            const gate = this.backoff.canRun();
            if (!gate.allowed && cached.length > 0) {
                return cached;
            }
        }
        try {
            const items = await this.client.fetchNews(options.limit ?? 10, options);
            if (!isMockClient) {
                this.backoff.recordSuccess();
            }
            if (items.length > 0) {
                this.lastNewsCache.set(cacheKey, items);
            }
            return items;
        }
        catch (err) {
            if (!isMockClient) {
                this.backoff.recordFailure();
            }
            if (cached.length > 0) {
                return cached;
            }
            if (ctx.config.reserved) {
                return new DefaultMockMiyousheClient().fetchNews(options.limit ?? 10, options);
            }
            throw err;
        }
    }
    async getCodes() {
        return null;
    }
    async getGachaSummary(uid) {
        return this.client.fetchGachaRecords(uid);
    }
    async getAccountNote(uid) {
        return this.client.fetchAccountNote(uid);
    }
}
export const miyousheAdapter = new MiyousheAdapter();
//# sourceMappingURL=miyoushe.js.map