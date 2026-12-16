import { shortId } from '../lib/common.js';
import { isOfficialPlanetUrl, moderateText, validateShareCode } from '../lib/safety.js';
import { sourceManager } from '../lib/sources/manager.js';
import { appendAuditLog, checkCooldown, readJson, touchCooldown, writeJson } from '../lib/storage.js';
import settings from '../lib/settings.js';
import { resolveAlias } from '../utils/fuzzy.js';
import { getAllItems } from './catalog.js';
const SPECIES_SIZE_BOUNDS = {
    草鱼: [20, 120],
    樱鳟: [15, 110],
    三色锦鲤: [20, 120],
    太阳鱼: [8, 55],
    眼斑龙虾: [10, 80],
    螯龙虾: [8, 60],
    豆形拳蟹: [1, 15],
};
export async function queryVegPrices(cropQuery) {
    const res = await sourceManager.queryFirst('vegPrices', (adapter, ctx) => adapter.getVegPrices?.(ctx));
    if (!res.ok || !res.data) {
        return { round: null, meta: res.meta, error: res.error };
    }
    const sortedItems = [...res.data.items].sort((a, b) => b.changePct - a.changePct);
    const round = { ...res.data, items: sortedItems };
    let focusCrop;
    let cropRanking;
    if (cropQuery?.trim()) {
        const canonical = resolveAlias(cropQuery).toLowerCase();
        const matched = sortedItems
            .filter(i => i.crop.toLowerCase() === canonical || i.crop.toLowerCase().includes(canonical))
            .sort((a, b) => b.price - a.price);
        focusCrop = matched[0];
        if (focusCrop) {
            cropRanking = matched.length > 1 ? matched : [...sortedItems].sort((a, b) => b.price - a.price);
        }
    }
    return { round, focusCrop, cropRanking, meta: res.meta };
}
export async function publishTeamPost(params) {
    const text = params.content.trim();
    if (text.length > 100) {
        return { ok: false, message: '发布内容不能超过 100 字' };
    }
    const cdSec = settings.getConfig('config')?.safety?.ugcCooldownSec ?? 15;
    const cd = checkCooldown('team', params.actorQq, params.groupId, cdSec);
    if (!cd.ok) {
        return { ok: false, message: `操作过于频繁，请 ${cd.waitSec} 秒后再试` };
    }
    const mod = moderateText(text);
    if (!mod.allowed) {
        return { ok: false, message: mod.reason || '内容校验未通过' };
    }
    const post = {
        id: shortId('tm'),
        type: text.includes('交友') || text.includes('好友') ? 'friend' : 'team',
        title: text.slice(0, 28),
        content: text,
        authorQq: params.actorQq,
        authorName: params.actorName,
        planetCode: params.planetCode,
        status: mod.reviewRequired ? 'pending_review' : 'open',
        createdAt: new Date().toISOString(),
    };
    const res = await sourceManager.mutate('team', (adapter, ctx) => adapter.createTeamPost?.(post, ctx));
    if (!res.ok || !res.data) {
        return { ok: false, message: `发布失败：${res.error || '源不可用，请稍后重试'}` };
    }
    touchCooldown('team', params.actorQq, params.groupId);
    appendAuditLog({
        action: 'create',
        domain: 'team',
        actorQq: params.actorQq,
        groupId: params.groupId,
        detail: `${res.data.id} (${res.data.status})`,
    });
    return {
        ok: true,
        post: res.data,
        meta: res.meta,
        message: mod.reviewRequired
            ? `组队信息已提交（${mod.reason}），编号：${res.data.id}`
            : `组队/交友信息发布成功！编号：${res.data.id}`,
    };
}
export async function publishInviteCode(params) {
    const check = validateShareCode(params.code);
    if (!check.ok) {
        return { ok: false, message: check.reason || '邀请码格式错误' };
    }
    const cdSec = settings.getConfig('config')?.safety?.ugcCooldownSec ?? 15;
    const cd = checkCooldown('invite', params.actorQq, params.groupId, cdSec);
    if (!cd.ok) {
        return { ok: false, message: `操作过于频繁，请 ${cd.waitSec} 秒后再试` };
    }
    const url = `https://planet.mihoyo.com/?shareCode=${encodeURIComponent(check.normalized)}`;
    if (!isOfficialPlanetUrl(url)) {
        return { ok: false, message: '邀请码跳转域名不在官方白名单内' };
    }
    const invite = {
        id: shortId('inv'),
        code: check.normalized,
        activity: 'star_gift',
        url,
        authorQq: params.actorQq,
        authorName: params.actorName,
        status: 'active',
        createdAt: new Date().toISOString(),
    };
    const res = await sourceManager.mutate('invites', (adapter, ctx) => adapter.createInvite?.(invite, ctx));
    if (!res.ok || !res.data) {
        return { ok: false, message: `发布失败：${res.error || '源不可用'}` };
    }
    touchCooldown('invite', params.actorQq, params.groupId);
    appendAuditLog({
        action: 'create',
        domain: 'invites',
        actorQq: params.actorQq,
        groupId: params.groupId,
        detail: res.data.code,
    });
    return {
        ok: true,
        invite: res.data,
        meta: res.meta,
        message: `邀请码 ${res.data.code} 已上架！官方链接：${res.data.url}`,
    };
}
export async function publishTrade(params) {
    const itemsRes = await getAllItems();
    const pool = itemsRes.data || [];
    const canonical = resolveAlias(params.rawItemName);
    const matched = pool.find(i => i.name.toLowerCase() === canonical.toLowerCase() || i.aliases.some(a => a.toLowerCase() === canonical.toLowerCase()));
    if (!matched) {
        const candidates = pool
            .filter(i => i.name.includes(canonical) || canonical.includes(i.name))
            .slice(0, 3);
        const fallback = (candidates.length ? candidates : pool.slice(0, 3)).map(i => i.name);
        return {
            ok: false,
            suggestions: fallback,
            message: `物品库未找到「${params.rawItemName}」，请确认物品名称。相近候选：${fallback.join('、')}`,
        };
    }
    const mod = moderateText(`${params.priceRef || ''} ${params.note || ''} ${matched.name}`);
    if (!mod.allowed) {
        return { ok: false, message: mod.reason || '交易信息包含违规内容' };
    }
    const trade = {
        id: shortId(params.type === 'consignment' ? 'cs' : 'wt'),
        type: params.type,
        itemName: matched.name,
        itemId: matched.id,
        quantity: Math.max(1, Math.round(params.quantity || 1)),
        priceRef: params.priceRef,
        note: params.note,
        authorQq: params.actorQq,
        authorName: params.actorName,
        status: mod.reviewRequired ? 'pending_review' : 'open',
        createdAt: new Date().toISOString(),
    };
    const res = await sourceManager.mutate('trade', (adapter, ctx) => adapter.createTrade?.(trade, ctx));
    if (!res.ok || !res.data) {
        return { ok: false, message: `发布失败：${res.error || '请稍后重试'}` };
    }
    appendAuditLog({
        action: 'create',
        domain: 'trade',
        actorQq: params.actorQq,
        groupId: params.groupId,
        detail: `${trade.type}:${trade.itemName}x${trade.quantity}`,
    });
    return {
        ok: true,
        trade: res.data,
        message: mod.reviewRequired
            ? `${params.type === 'consignment' ? '寄售' : '求购'}已提交审核（${mod.reason}），编号：${res.data.id}`
            : `${params.type === 'consignment' ? '寄售' : '求购'}发布成功！编号：${res.data.id}`,
    };
}
export async function submitGiantRanking(params) {
    if (!Number.isFinite(params.sizeCm) || params.sizeCm <= 0) {
        return { ok: false, message: '请输入有效的尺寸数值（单位：厘米），例：p排行 提交 草鱼 72.0 3' };
    }
    const catchCount = Math.max(1, Math.round(params.catchCount || 1));
    const itemsRes = await getAllItems();
    const pool = (itemsRes.data || []).filter(i => i.category === '鱼' || i.category === '海洋生物');
    const canonical = resolveAlias(params.rawSpecies);
    const matched = pool.find(i => i.name.toLowerCase() === canonical.toLowerCase());
    if (!matched) {
        const candidates = pool.slice(0, 3).map(i => i.name);
        return {
            ok: false,
            message: `未在鱼类/海洋生物图鉴找到「${params.rawSpecies}」，候选：${candidates.join('、')}`,
        };
    }
    const bounds = SPECIES_SIZE_BOUNDS[matched.name] || [1, 200];
    const outOfRange = params.sizeCm < bounds[0] || params.sizeCm > bounds[1];
    const entry = {
        id: shortId('rk'),
        species: matched.name,
        category: matched.category === '鱼' ? '鱼类' : '海岸生物',
        sizeCm: Number(params.sizeCm.toFixed(2)),
        catchCount,
        imageUrl: params.imageUrl,
        playerName: params.actorName,
        playerQq: params.actorQq,
        status: outOfRange ? 'pending_review' : 'approved',
        updatedAt: new Date().toISOString(),
    };
    const res = await sourceManager.mutate('ranking', (adapter, ctx) => adapter.submitRanking?.(entry, ctx));
    if (!res.ok || !res.data) {
        return { ok: false, message: `提交失败：${res.error || '请稍后重试'}` };
    }
    appendAuditLog({
        action: 'submit',
        domain: 'ranking',
        actorQq: params.actorQq,
        groupId: params.groupId,
        detail: `${entry.species}:${entry.sizeCm}cm x${catchCount} (${entry.status})`,
    });
    if (outOfRange) {
        return {
            ok: true,
            entry: res.data,
            message: `提交尺寸 ${entry.sizeCm}cm 超出参考合理区间（${bounds[0]}~${bounds[1]}cm），已进入待复核队列，管理员确认后上榜。`,
        };
    }
    return {
        ok: true,
        entry: res.data,
        message: `记录已提交：${res.data.species} ${res.data.sizeCm} cm（捕获 ${res.data.catchCount ?? catchCount} 次，同玩家同物种自动保留最大值）`,
    };
}
export function getCollectProgress(qq) {
    return readJson(`collect/${qq}.json`, {
        qq,
        collectedIds: [],
        updatedAt: new Date().toISOString(),
    });
}
export function saveCollectProgress(progress) {
    progress.updatedAt = new Date().toISOString();
    return writeJson(`collect/${progress.qq}.json`, progress);
}
//# sourceMappingURL=community.js.map