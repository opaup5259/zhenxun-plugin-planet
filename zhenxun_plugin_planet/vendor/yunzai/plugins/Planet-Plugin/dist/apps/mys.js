import _ from 'lodash';
import { formatTime, rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { clearMysBind, getActive, getMysBind, loadStore, saveStore, setMysBind } from '../lib/accountStore.js';
import MysHygApi from '../lib/mysapi.js';
import { HYG_GAME_ID, HYG_SERVER_CN, HYG_SIGN_ACT_ID } from '../lib/mysapi/api.js';
import { HYG_GAME_KEY, loadNoteUser, readSelectedHygRole, supportsHygGameKey } from '../lib/sharedRole.js';
registerHelpModule({
    id: 'mys',
    title: '米游社查询',
    icon: '🛰️',
    priority: 15,
    items: [
        {
            title: '绑定米游社 Cookie',
            desc: '绑定米游社 CK 并自动同步星布谷地角色 UID（建议私聊发送）',
            commands: ['绑定ck <Cookie>', '解绑ck'],
        },
        {
            title: '米游社资料与战绩',
            desc: '查询本人或 @他人的已绑定星布谷地战绩，也可通过米游社 UID/昵称查询公开资料',
            commands: ['资料', '米游社资料 <UID/昵称>', '战绩', '名片'],
        },
        {
            title: '米游社每日签到',
            desc: '执行星布谷地米游社每日签到或查看本月签到奖励日历',
            commands: ['签到', '签到奖励'],
        },
    ],
});
let customApiFactory = null;
export function createMysApi(uid, cookie = '', option = {}) {
    if (customApiFactory)
        return customApiFactory(uid, cookie, option);
    return new MysHygApi(uid, cookie, option);
}
function createApi(uid, cookie = '', option = {}) {
    return createMysApi(uid, cookie, option);
}
function fromMysUser(mys) {
    if (!mys?.ck)
        return null;
    return {
        cookie: String(mys.ck),
        mysUid: String(mys.ltuid || MysHygApi.getLtuid(mys.ck) || ''),
        ...((mys.device || mys.device_id) ? { device: String(mys.device || mys.device_id) } : {}),
    };
}
function getRoles(res) {
    return Array.isArray(res?.data?.list) ? res.data.list.filter((role) => role?.game_uid) : [];
}
const roleProbeServers = [HYG_SERVER_CN, 'prod_official_asia'];
async function fetchVerifiedRoles(api) {
    const res = await api.getUserGameRoles(true);
    if (res?.retcode !== 0 || !Array.isArray(res?.data?.list)) {
        throw new Error('无法验证米游社角色列表');
    }
    return getRoles(res);
}
async function resolveSharedMysAccounts(e, targetQq) {
    const selfQq = String(e?.user_id || '');
    const out = [];
    const seen = new Set();
    const pushCk = (item) => {
        if (!item?.cookie)
            return;
        const key = item.mysUid || item.cookie;
        if (seen.has(key))
            return;
        seen.add(key);
        out.push(item);
    };
    let selected = null;
    let selectedRole = null;
    const collectFromNoteUser = (noteUser) => {
        const mysUsers = noteUser?.mysUsers || {};
        for (const mys of Object.values(mysUsers))
            pushCk(fromMysUser(mys));
        if (!noteUser || selected)
            return;
        const role = readSelectedHygRole(noteUser);
        if (!role || (selectedRole && selectedRole.uid !== role.uid))
            return;
        selectedRole ||= role;
        const { uid, data } = role;
        const ownsUid = (mys) => {
            const uids = (supportsHygGameKey(mys) ? mys?.getUids?.(HYG_GAME_KEY) : null) || mys?.uids?.[HYG_GAME_KEY];
            return Array.isArray(uids) && uids.some(id => String(id) === uid);
        };
        const owner = (data?.ltuid && (mysUsers[data.ltuid] || Object.values(mysUsers).find((mys) => String(mys?.ltuid) === String(data.ltuid))))
            || Object.values(mysUsers).find(ownsUid);
        const ck = fromMysUser(owner);
        if (ck)
            selected = { ...ck, uid, region: data?.region || data?.server };
    };
    if (targetQq === selfQq)
        collectFromNoteUser(e?.user);
    if (!selected)
        collectFromNoteUser(await loadNoteUser(targetQq));
    if (!out.length) {
        try {
            const mod = await import('../../../genshin/model/user.js');
            const User = mod?.default;
            if (User) {
                const u = new User({ ...e, user_id: targetQq });
                if (typeof u.getCk === 'function') {
                    const cks = u.getCk();
                    for (const item of Object.values(cks || {})) {
                        if (item?.ck) {
                            pushCk({
                                cookie: String(item.ck),
                                mysUid: String(item.ltuid || MysHygApi.getLtuid(item.ck) || ''),
                                ...(item.device_id ? { device: String(item.device_id) } : {}),
                            });
                        }
                    }
                }
            }
        }
        catch {
        }
    }
    return { selected, selectedRole, sharedCks: out };
}
export async function resolveHygUserContext(e, qq) {
    const { selected, selectedRole, sharedCks } = await resolveSharedMysAccounts(e, qq);
    const active = getActive(qq);
    const requiredUid = String(selectedRole?.uid || selected?.uid || '').trim();
    const activeUid = String(active?.uid || '');
    const makeContext = (ck, uid, region, gameName, role) => {
        const api = createMysApi(uid, ck.cookie, { device: ck.device, server: region });
        return { ok: true, ...ck, uid, region: api.server, gameName: gameName || (activeUid === uid ? active?.gameName : '') || '', api, role };
    };
    if (selected) {
        return makeContext(selected, selected.uid, selected.region || (selected.uid === activeUid ? active?.region : undefined));
    }
    const local = getMysBind(qq);
    const localCk = local?.cookie ? { cookie: local.cookie, mysUid: local.mysUid || MysHygApi.getLtuid(local.cookie) } : null;
    const candidates = localCk ? [localCk, ...sharedCks.filter(ck => ck.cookie !== localCk.cookie)] : sharedCks;
    const targetUid = requiredUid || activeUid;
    const targetRegion = requiredUid
        ? selectedRole?.data?.region || selectedRole?.data?.server || (requiredUid === activeUid ? active?.region : undefined)
        : active?.region;
    for (const ck of candidates) {
        const servers = targetUid ? [targetRegion] : [...new Set([
                ...(ck === localCk && local?.region ? [local.region] : []), ...roleProbeServers,
            ])];
        for (const server of servers) {
            const probe = createMysApi(targetUid || '0', ck.cookie, { device: ck.device, server });
            const roles = await fetchVerifiedRoles(probe).catch(() => []);
            const role = targetUid
                ? roles.find(r => String(r.game_uid) === targetUid)
                : roles.find(r => r.is_chosen) || roles[0];
            if (role)
                return makeContext(ck, String(role.game_uid), role.region || probe.server, role.nickname, role);
        }
    }
    return {
        ok: false,
        reason: targetUid
            ? `未找到可用于星布谷地 UID ${targetUid} 的 Cookie。请私聊发送「p绑定ck <Cookie>」，绑定拥有该角色的账号。`
            : !candidates.length
                ? '未检测到米游社 Cookie。请私聊发送「p绑定ck <Cookie>」；仅有星布角色时，旧版 genshin 的通用绑定可能不支持。'
                : '未能确认米游社 Cookie 对应的星布谷地角色。请私聊重新发送「p绑定ck <Cookie>」。',
    };
}
export class MysQuery extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]MysQuery',
            dsc: '星布谷地米游社 Cookie 绑定、资料/战绩名片查询与每日签到',
            event: 'message',
            priority: _.get(settings.getConfig('priority'), 'mys', 70),
            rule: [
                { reg: `${rulePrefix}\\s*(?:绑定\\s*(?:ck|cookie)|ck\\s*绑定)\\s+([\\s\\S]+)$`, fnc: 'bindCookie' },
                { reg: `${rulePrefix}\\s*(?:解绑|删除)\\s*(?:ck|cookie)$`, fnc: 'unbindCookie' },
                { reg: `${rulePrefix}\\s*(?:米游社资料|资料|战绩|名片)(?:\\s+(.+))?$`, fnc: 'queryProfile' },
                { reg: `${rulePrefix}\\s*(?:米游社)?签到奖励$`, fnc: 'signCalendar' },
                { reg: `${rulePrefix}\\s*(?:米游社)?签到$`, fnc: 'dailySign' },
            ],
        });
    }
    async bindCookie() {
        const raw = this.parseMsgPrefix();
        const m = /^(?:绑定\s*(?:ck|cookie)|ck\s*绑定)\s+([\s\S]+)$/i.exec(raw);
        const cookie = m?.[1]?.trim() || '';
        if (!cookie) {
            await this.reply('用法：p绑定ck <米游社Cookie>（建议私聊发送）');
            return true;
        }
        const ltuid = MysHygApi.getLtuid(cookie);
        if (!ltuid) {
            await this.reply('Cookie 格式无效：未检测到 ltuid / account_id / stuid 字段，请检查后重试。');
            return true;
        }
        const qq = String(this.e.user_id);
        let roles = [];
        let verified = false;
        let verifiedServer = '';
        for (const server of roleProbeServers) {
            try {
                roles = await fetchVerifiedRoles(createApi('0', cookie, { server }));
                verified = true;
                if (roles.length) {
                    verifiedServer = server;
                    break;
                }
            }
            catch {
            }
        }
        if (!verified) {
            await this.reply('无法验证米游社 Cookie，未修改原有绑定。请检查 Cookie 是否有效，或稍后私聊重试。');
            return true;
        }
        const chosen = roles.find((r) => r?.is_chosen) || roles[0];
        setMysBind(qq, {
            cookie,
            mysUid: ltuid,
            region: chosen ? String(chosen.region || verifiedServer) : undefined,
            level: chosen?.level != null ? Number(chosen.level) : undefined,
        });
        if (roles.length) {
            const store = loadStore();
            const now = new Date().toISOString();
            const entry = store[qq] || { active: '', bindings: {} };
            for (const r of roles) {
                const uid = String(r?.game_uid || '').trim();
                if (!uid)
                    continue;
                const prev = entry.bindings[uid];
                entry.bindings[uid] = {
                    gameName: String(r?.nickname || prev?.gameName || '星布谷地旅人'),
                    uid,
                    starCode: prev?.starCode || '',
                    nickname: prev?.nickname || this.e?.sender?.card || this.e?.sender?.nickname || '',
                    region: String(r?.region || verifiedServer),
                    regionName: String(r?.region_name || ''),
                    level: Number(r?.level ?? 0),
                    boundAt: prev?.boundAt || now,
                    updatedAt: now,
                };
                if (!entry.active || r?.is_chosen) {
                    entry.active = uid;
                }
            }
            store[qq] = entry;
            saveStore(store);
        }
        const rows = [
            { label: '米游社 UID', value: ltuid },
            ...(chosen
                ? [
                    { label: '星布谷地角色', value: `${chosen.nickname || '未知'} (UID ${chosen.game_uid})` },
                    { label: '区服 / 等级', value: `${chosen.region_name || chosen.region || '国服'} · Lv.${chosen.level ?? '-'}` },
                ]
                : [
                    {
                        label: '角色同步',
                        value: 'Cookie 已保存，但未检测到星布谷地角色。',
                    },
                ]),
            { label: '绑定时间', value: formatTime(new Date()) },
        ];
        const notice = [
            chosen ? '现在可以使用 p资料 / p战绩 / p签到。' : '请先在米游社或 HoYoLAB 绑定星布谷地角色，再试用资料、签到或兑换功能。',
            ...(this.e?.isGroup ? ['出于账号安全考虑，建议撤回群内的 Cookie 消息，后续请优先私聊绑定。'] : []),
        ].join('\n');
        const fallback = [
            '【米游社 Cookie 绑定成功】',
            ...rows.map(r => `${r.label}：${r.value}`),
            notice,
        ].join('\n');
        return this.replyRender('card/index.html', {
            enTitle: 'MYS ACCOUNT',
            title: '米游社账号绑定成功',
            subtitle: chosen ? `${chosen.nickname} · UID ${chosen.game_uid}` : `米游社 UID ${ltuid}`,
            sourceLabel: '米游社 API',
            sections: [{ title: '绑定详情', badge: chosen ? '已同步角色' : '未检测到角色', badgeType: 'mint', rows }],
            notice,
        }, fallback);
    }
    async unbindCookie() {
        const qq = String(this.e.user_id);
        const ok = clearMysBind(qq);
        await this.reply(ok ? '已解除当前 QQ 的米游社 Cookie 绑定。' : '你当前未绑定米游社 Cookie。');
        return true;
    }
    async queryProfile() {
        const raw = this.parseMsgPrefix();
        const m = /^(?:米游社资料|资料|战绩|名片)(?:\s+(.+))?$/.exec(raw);
        const arg = m?.[1]?.trim() || '';
        let mysUid = '';
        let cookie = '';
        let device = '';
        let gameUid = '';
        let gameRegion = '';
        let hygCard = null;
        let hygRole = null;
        let userInfo = null;
        let firstErrMsg = '';
        if (arg) {
            if (/^\d{5,12}$/.test(arg)) {
                mysUid = arg;
            }
            else {
                const pubApi = createApi('0');
                try {
                    const searchRes = await pubApi.searchBbsUser(arg);
                    const users = Array.isArray(searchRes?.data?.users) ? searchRes.data.users : [];
                    const first = users[0];
                    if (!first?.uid) {
                        await this.reply(`未在米游社搜索到昵称为「${arg}」的用户。`);
                        return true;
                    }
                    mysUid = String(first.uid);
                }
                catch (err) {
                    await this.reply(`搜索米游社用户失败：${err?.message || err}`);
                    return true;
                }
            }
            const pubRes = await createApi('0').getBbsUserFullInfo(mysUid).catch((err) => {
                firstErrMsg = err?.message || String(err);
                return null;
            });
            userInfo = pubRes?.data?.user_info || null;
        }
        else {
            const target = await this.resolveTargetQq();
            if (!target.ok)
                return true;
            const ctx = await resolveHygUserContext(this.e, target.qq);
            if (!ctx.ok) {
                await this.reply(target.isOther
                    ? '未能确认对方的星布谷地绑定，可使用「p资料 <米游社UID或昵称>」查询公开资料。'
                    : ctx.reason);
                return true;
            }
            cookie = ctx.cookie;
            mysUid = ctx.mysUid;
            gameUid = ctx.uid;
            gameRegion = ctx.region;
            device = ctx.device || '';
            const [cardRes, rolesRes] = await Promise.allSettled([
                ctx.api.getGameRecordCard(mysUid),
                ctx.role ? Promise.resolve(null) : ctx.api.getUserGameRoles(true),
            ]);
            hygRole = ctx.role || null;
            if (cardRes.status === 'fulfilled') {
                const cards = cardRes.value?.data?.list;
                hygCard = Array.isArray(cards) ? cards.find(c => Number(c?.game_id) === HYG_GAME_ID && String(c?.game_role_id) === gameUid) : null;
            }
            else {
                firstErrMsg = cardRes.reason?.message || '';
            }
            if (!hygRole && rolesRes.status === 'fulfilled') {
                hygRole = getRoles(rolesRes.value).find(r => String(r.game_uid) === gameUid) || null;
            }
        }
        const resolvedUid = gameUid;
        const resolvedRegion = String(hygRole?.region || hygCard?.region || gameRegion);
        let hygIndexData = null;
        let hygBasicData = null;
        if (cookie && resolvedUid) {
            const api = createApi(resolvedUid, cookie, {
                ...(resolvedRegion ? { server: resolvedRegion } : {}),
                ...(device ? { device } : {}),
            });
            const [idxRes, basicRes] = await Promise.allSettled([
                api.getHygIndex(),
                api.getHygRoleBasicInfo(),
            ]);
            if (idxRes.status === 'fulfilled')
                hygIndexData = idxRes.value?.data || null;
            if (basicRes.status === 'fulfilled')
                hygBasicData = basicRes.value?.data || null;
        }
        if (!userInfo && !hygCard && !hygRole && !hygIndexData && !hygBasicData) {
            await this.reply(`查询米游社资料失败：${firstErrMsg || '未获取到米游社资料'}`);
            return true;
        }
        const rawCardStats = Array.isArray(hygCard?.data)
            ? hygCard.data.map((item) => ({
                name: String(item?.name || '-').trim(),
                value: String(item?.value ?? '-').trim(),
            }))
            : [];
        const findCardVal = (re) => rawCardStats.find((s) => re.test(s.name))?.value;
        const loginDays = findCardVal(/入住天数|已入住/) ?? (hygBasicData?.cumulative_login_days != null ? String(hygBasicData.cumulative_login_days) : '-');
        const neighborCnt = findCardVal(/友邻/) ?? (Array.isArray(hygIndexData?.npc_list) ? String(hygIndexData.npc_list.length) : '-');
        const treeLevel = hygBasicData?.planet_tree_level ?? hygRole?.level ?? hygCard?.level;
        const houseScore = findCardVal(/房屋评分/) ?? '-';
        const cardStats = hygCard || hygBasicData
            ? [
                { name: '已入住', value: `${loginDays}天`.replace(/天天$/, '天') },
                { name: '入住友邻数', value: String(neighborCnt) },
                { name: '露卡树', value: treeLevel != null ? `${treeLevel}级` : '-' },
                { name: '房屋评分', value: String(houseScore) },
            ]
            : [];
        const rawGalaxy = String(hygBasicData?.galaxy_name || '').trim();
        const galaxyName = rawGalaxy ? (rawGalaxy.endsWith('星系') ? rawGalaxy : `${rawGalaxy}星系`) : '';
        const codex = hygIndexData?.codex || null;
        const codexTotal = codex?.total_progress || {};
        const collectionSummary = codex
            ? {
                title: '万象收藏',
                score: codex.codex_score != null ? String(codex.codex_score) : '',
                collected: codexTotal.cur != null && codexTotal.total != null ? `${codexTotal.cur}/${codexTotal.total}` : '',
                rate: codexTotal.percent != null ? `${codexTotal.percent}%` : '',
            }
            : null;
        const categoryStats = Array.isArray(codex?.list)
            ? codex.list.map((item) => ({
                name: String(item?.name || '-').trim(),
                value: `${item?.cur ?? 0}/${item?.total ?? 0}`,
            }))
            : [];
        const displayName = hygBasicData?.nickname || hygRole?.nickname || hygCard?.nickname || userInfo?.nickname || '星布谷地旅人';
        const displayUid = resolvedUid;
        const displayRegion = hygRole?.region_name || hygCard?.region_name || (resolvedRegion === 'prod_gf_cn' ? '国服' : resolvedRegion);
        const displayLevel = hygRole?.level ?? hygCard?.level ?? hygBasicData?.planet_tree_level ?? null;
        const hasAnyCardData = Boolean(cardStats.length || collectionSummary || categoryStats.length);
        const profileData = {
            enTitle: 'MYS PLANET PROFILE',
            title: `${displayName} · 星布谷地名片`,
            subtitle: displayUid
                ? `UID ${displayUid}${displayRegion ? ` · ${displayRegion}` : ''}${displayLevel != null ? ` · Lv.${displayLevel}` : ''}`
                : `米游社 UID ${mysUid}`,
            sourceLabel: cookie ? '米游社战绩名片' : '米游社公开资料',
            nickname: displayName,
            galaxyName,
            role: displayUid
                ? {
                    nickname: displayName,
                    uid: displayUid,
                    region: displayRegion || '国服',
                    level: displayLevel,
                    isPublic: hygCard?.is_public,
                }
                : null,
            collectionSummary,
            categoryStats,
            cardStats,
            notice: !cookie
                ? '这里只展示米游社公开资料；查看本人游戏战绩请发送「p资料」。'
                : !hasAnyCardData
                    ? '提示：暂未获取到战绩名片数据，可能是米游社未公开战绩展示。'
                    : undefined,
        };
        const fbLines = [
            `【${profileData.title}】`,
            ...(galaxyName ? [`当前星系：${galaxyName}`] : []),
            ...(profileData.role
                ? [
                    `角色：${profileData.role.nickname} (UID ${profileData.role.uid} · ${profileData.role.region}${profileData.role.level != null ? ` · Lv.${profileData.role.level}` : ''})`,
                ]
                : []),
            ...cardStats.map((s) => `  · ${s.name}：${s.value}`),
            ...(collectionSummary
                ? [
                    `万象收藏：${collectionSummary.score ? `收藏值 ${collectionSummary.score} · ` : ''}${collectionSummary.collected ? `已收集 ${collectionSummary.collected}` : ''}${collectionSummary.rate ? ` · 收集度 ${collectionSummary.rate}` : ''}`,
                ]
                : []),
            ...categoryStats.map((s) => `  · ${s.name}：${s.value}`),
        ];
        return this.replyRender('mysProfile/index.html', profileData, fbLines.join('\n'));
    }
    async signCalendar() {
        const qq = String(this.e.user_id);
        const ctx = await resolveHygUserContext(this.e, qq);
        const api = ctx.ok ? ctx.api : createApi('0');
        let homeRes;
        try {
            homeRes = await api.getSignHome();
        }
        catch (err) {
            await this.reply(`获取星布谷地签到奖励日历失败：${err?.message || err}`);
            return true;
        }
        let signInfo = null;
        if (ctx.ok) {
            try {
                const infoRes = await api.getSignInfo();
                signInfo = infoRes?.data || null;
            }
            catch {
            }
        }
        return this.renderSignPage({
            home: homeRes?.data || {},
            signInfo,
            uid: ctx.ok ? ctx.uid : '',
            gameName: ctx.ok ? ctx.gameName : '',
            justSigned: false,
            statusText: signInfo
                ? signInfo.is_sign
                    ? `今日已签到 · 本月累计 ${signInfo.total_sign_day ?? 0} 天`
                    : `今日未签到 · 本月已签 ${signInfo.total_sign_day ?? 0} 天`
                : '本月签到奖励预览（发送「p签到」即可打卡）',
        });
    }
    async dailySign() {
        const qq = String(this.e.user_id);
        const ctx = await resolveHygUserContext(this.e, qq);
        if (!ctx.ok) {
            await this.reply(ctx.reason);
            return true;
        }
        const { api, uid, gameName } = ctx;
        let signInfo = {};
        let justSigned = false;
        let statusText = '';
        try {
            const infoRes = await api.getSignInfo();
            signInfo = infoRes?.data || {};
            if (signInfo.is_sign) {
                statusText = `今日已完成签到 · 本月累计 ${signInfo.total_sign_day ?? 0} 天`;
            }
            else {
                await api.sign();
                justSigned = true;
                const refreshed = await api.getSignInfo().catch(() => null);
                if (refreshed?.data) {
                    signInfo = refreshed.data;
                }
                else {
                    signInfo = {
                        ...signInfo,
                        is_sign: true,
                        total_sign_day: Number(signInfo.total_sign_day ?? 0) + 1,
                    };
                }
                statusText = `签到成功！本月累计签到 ${signInfo.total_sign_day ?? 1} 天`;
            }
        }
        catch (err) {
            await this.reply(`米游社签到失败：${err?.message || err}`);
            return true;
        }
        let home = {};
        try {
            const homeRes = await api.getSignHome();
            home = homeRes?.data || {};
        }
        catch {
            home = {};
        }
        return this.renderSignPage({
            home,
            signInfo,
            uid,
            gameName,
            justSigned,
            statusText,
        });
    }
    async renderSignPage(opts) {
        const awardsRaw = Array.isArray(opts.home?.awards) ? opts.home.awards : [];
        const totalSigned = Number(opts.signInfo?.total_sign_day ?? 0);
        const isSignedToday = Boolean(opts.signInfo?.is_sign);
        const awards = awardsRaw.map((a, idx) => {
            const day = idx + 1;
            const signed = totalSigned > 0 && day <= totalSigned;
            const isTodayReward = isSignedToday ? day === totalSigned : day === totalSigned + 1;
            return {
                day,
                name: String(a?.name || '奖励'),
                cnt: Number(a?.cnt ?? 1),
                icon: String(a?.icon || ''),
                signed,
                isToday: isTodayReward,
            };
        });
        const todayAward = awards.find((a) => a.isToday) || awards[0] || null;
        const month = opts.home?.month || new Date().getMonth() + 1;
        const title = `星布谷地 · ${month}月米游社签到`;
        const subtitle = opts.uid
            ? `${opts.gameName ? `${opts.gameName} · ` : ''}UID ${opts.uid}`
            : `活动 ID ${HYG_SIGN_ACT_ID}`;
        const fallback = [
            `【${title}】`,
            opts.statusText,
            ...(todayAward ? [`今日奖励：${todayAward.name} ×${todayAward.cnt}`] : []),
            ...(awards.length
                ? [`本月共 ${awards.length} 天奖励，前 5 天：${awards.slice(0, 5).map((a) => `D${a.day} ${a.name}×${a.cnt}`).join('、')}`]
                : []),
        ].join('\n');
        return this.replyRender('mysSign/index.html', {
            enTitle: 'MYS DAILY SIGN',
            title,
            subtitle,
            sourceLabel: '米游社 luna/sign',
            statusText: opts.statusText,
            justSigned: opts.justSigned,
            isSignedToday,
            totalSigned,
            missedDays: Number(opts.signInfo?.sign_cnt_missed ?? 0),
            todayAward,
            awards,
        }, fallback);
    }
}
export function setMysApiFactory(factory) {
    customApiFactory = factory;
}
//# sourceMappingURL=mys.js.map