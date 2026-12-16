import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { HYG_SERVER_CN } from '../lib/mysapi/api.js';
import { MysError } from '../lib/mysapi/error.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getAllCodes } from '../model/catalog.js';
import { resolveHygUserContext } from './mys.js';
registerHelpModule({
    id: 'community',
    title: '星谷社区',
    icon: '🌌',
    priority: 40,
    items: [
        {
            title: '兑换码库',
            desc: '列出当前有效官方兑换码、奖励内容及有效期',
            commands: ['兑换码', 'code'],
        },
        {
            title: '兑换码使用',
            desc: '使用指定兑换码，或一键兑换当前全部可用官方兑换码',
            commands: ['兑换码使用 <兑换码>', '一键兑换'],
        },
    ],
});
let redeemBatchDelayMs = 6000;
export function setRedeemBatchDelayMs(ms) {
    redeemBatchDelayMs = Math.max(0, Number(ms) || 0);
}
function getCdkeyCacheKey(uid) {
    return `PLANET:CDKEY:${uid}:USED`;
}
async function loadUsedCdkeys(uid) {
    const r = globalThis.redis;
    if (!uid || !r?.get)
        return new Set();
    try {
        const raw = await r.get(getCdkeyCacheKey(uid));
        if (!raw)
            return new Set();
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return new Set(parsed.map(x => String(x).trim().toUpperCase()).filter(Boolean));
        }
        return new Set();
    }
    catch {
        return new Set();
    }
}
async function saveUsedCdkeys(uid, used) {
    const r = globalThis.redis;
    if (!uid || !r?.set)
        return;
    try {
        await r.set(getCdkeyCacheKey(uid), JSON.stringify([...used]));
    }
    catch {
    }
}
function sleep(ms) {
    if (ms <= 0)
        return Promise.resolve();
    return new Promise(resolve => setTimeout(resolve, ms));
}
function classifyRedeemError(err) {
    const code = err instanceof MysError ? err.code : Number(err?.code ?? err?.result?.retcode ?? NaN);
    const rawMsg = String(err?.result?.message || err?.message || '').trim();
    if (code === -2017 || code === -2018) {
        return {
            kind: 'already',
            label: '已使用',
            detail: rawMsg || '兑换码已被使用或已兑换过同类型礼包',
        };
    }
    if (code === -2001) {
        return {
            kind: 'invalid',
            label: '已过期',
            detail: rawMsg || '兑换码已过期',
        };
    }
    if (code === -2003 || code === -2004) {
        return {
            kind: 'invalid',
            label: '无效码',
            detail: rawMsg || '无效的兑换码',
        };
    }
    if (code === -1071 || code === -100 || /(登录|login|cookie)/i.test(rawMsg)) {
        return {
            kind: 'auth',
            label: '登录失效',
            detail: '米游社 Cookie 已失效，请重新绑定 Cookie',
        };
    }
    if (code === -2016) {
        return {
            kind: 'ratelimit',
            label: '请求频繁',
            detail: rawMsg || '兑换过于频繁，请稍后再试',
        };
    }
    return {
        kind: 'error',
        label: '失败',
        detail: rawMsg || '未知错误',
    };
}
function isCodeCompatibleWithServer(c, isCn) {
    const serverText = `${c.server || ''} ${c.origin || ''}`.trim();
    const isOsOnly = /国际|海外|global|\bos\b/i.test(serverText);
    const isCnOnly = /国服|\bcn\b/i.test(serverText);
    if (isCn)
        return !isOsOnly;
    return isOsOnly || (!isCnOnly && !c.server && c.origin !== '官方');
}
export class Code extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Code',
            dsc: '星布谷地兑换码查询与兑换',
            event: 'message',
            priority: _.get(settings.getConfig('priority'), 'code', 70),
            rule: [
                {
                    reg: `${rulePrefix}\\s*(兑换码|code)$`,
                    fnc: 'queryCodes',
                },
                {
                    reg: `${rulePrefix}\\s*(?:一键兑换(?:码)?|全部兑换|兑换全部|兑换码一键(?:使用|兑换)|一键使用兑换码)$`,
                    fnc: 'redeemAllCodes',
                },
                {
                    reg: `${rulePrefix}\\s*(?:兑换码使用|使用兑换码|兑换|cdk-u|cdk)(?:\\s+(.+))?$`,
                    fnc: 'redeemCode',
                },
            ],
        });
    }
    async queryCodes() {
        const res = await getAllCodes();
        const todayStr = new Date().toISOString().slice(0, 10);
        const active = (res.data || []).filter(c => c.origin && c.status === 'active' && (!c.validUntil || c.validUntil >= todayStr));
        if (!active.length) {
            await this.reply('当前暂无生效中的官方兑换码。');
            return true;
        }
        const fallback = [
            '【星布谷地有效兑换码】',
            ...active.map(c => `▸ ${c.code}${c.server ? '【' + c.server + '】' : ''}\n  奖励：${c.reward}${c.validUntil ? ' | 有效期至：' + c.validUntil : ''}${c.note ? '\n  说明：' + c.note : ''}`),
        ].join('\n');
        return this.replyRender('card/index.html', {
            enTitle: 'REDEEM CODES',
            title: '星布谷地官方兑换码',
            subtitle: '自动隐藏已过期兑换码',
            isMock: res.meta.isMock,
            sections: active.map(c => ({
                title: c.server ? `${c.code}【${c.server}】` : c.code,
                badge: c.server ? c.server : (c.validUntil ? `有效至 ${c.validUntil}` : '长期有效'),
                badgeType: 'mint',
                rows: [
                    { label: '奖励内容', value: c.reward },
                    ...(c.server ? [{ label: '服务器', value: c.server }] : []),
                    ...(c.note ? [{ label: '说明', value: c.note }] : []),
                ],
            })),
        }, fallback);
    }
    async redeemCode() {
        const raw = this.parseMsgPrefix();
        const m = /^(?:兑换码使用|使用兑换码|兑换|cdk-u|cdk)(?:\s+(.+))?$/i.exec(raw);
        const cdkey = (m?.[1] || '').trim();
        if (!cdkey) {
            await this.reply('用法：p兑换码使用 <兑换码>\n如需一键兑换所有可用官方兑换码，请发送：p一键兑换');
            return true;
        }
        const qq = String(this.e.user_id);
        const ctx = await resolveHygUserContext(this.e, qq);
        if (!ctx.ok) {
            await this.reply(ctx.reason);
            return true;
        }
        const { api, uid, gameName } = ctx;
        const upperCode = cdkey.toUpperCase();
        try {
            const res = await api.exchangeCdkey(cdkey);
            const msg = String(res?.data?.msg || '兑换成功，奖励已发放至游戏内邮箱。');
            const usedSet = await loadUsedCdkeys(uid);
            usedSet.add(upperCode);
            await saveUsedCdkeys(uid, usedSet);
            await this.reply(`【星布谷地兑换成功】\n角色：${gameName ? `${gameName} (` : ''}UID ${uid}${gameName ? ')' : ''}\n兑换码：${cdkey}\n结果：${msg}`);
        }
        catch (err) {
            const info = classifyRedeemError(err);
            if (info.kind === 'already') {
                const usedSet = await loadUsedCdkeys(uid);
                usedSet.add(upperCode);
                await saveUsedCdkeys(uid, usedSet);
            }
            await this.reply(`【星布谷地兑换${info.label}】\n角色：${gameName ? `${gameName} (` : ''}UID ${uid}${gameName ? ')' : ''}\n兑换码：${cdkey}\n原因：${info.detail}`);
        }
        return true;
    }
    async redeemAllCodes() {
        const qq = String(this.e.user_id);
        const ctx = await resolveHygUserContext(this.e, qq);
        if (!ctx.ok) {
            await this.reply(ctx.reason);
            return true;
        }
        const res = await getAllCodes();
        const todayStr = new Date().toISOString().slice(0, 10);
        const active = (res.data || []).filter(c => c.origin && c.status === 'active' && (!c.validUntil || c.validUntil >= todayStr));
        if (!active.length) {
            await this.reply('当前暂无生效中的官方兑换码。');
            return true;
        }
        const { api, uid, gameName, region } = ctx;
        const isCn = region === HYG_SERVER_CN || api.gameBiz === 'hyg_cn';
        const targets = active.filter(c => isCodeCompatibleWithServer(c, isCn));
        const skipped = active.filter(c => !isCodeCompatibleWithServer(c, isCn));
        if (!targets.length) {
            await this.reply(`当前暂无适用于${isCn ? '国服' : '国际服'}的生效兑换码。`);
            return true;
        }
        const results = [];
        let authAborted = false;
        const usedSet = await loadUsedCdkeys(uid);
        const cachedTargets = targets.filter(c => usedSet.has(c.code.trim().toUpperCase()));
        const pendingTargets = targets.filter(c => !usedSet.has(c.code.trim().toUpperCase()));
        for (const item of cachedTargets) {
            results.push({
                code: item.code,
                reward: item.reward,
                status: 'already',
                label: '已兑换(缓存)',
                detail: '此前已兑换，已自动跳过',
            });
        }
        if (pendingTargets.length > 0) {
            const waitSec = Math.max(0, Math.round(((pendingTargets.length - 1) * redeemBatchDelayMs) / 1000));
            const cacheNote = cachedTargets.length ? `（已跳过 ${cachedTargets.length} 个已兑换缓存）` : '';
            const etaNote = pendingTargets.length > 1
                ? `每次间隔 ${Math.round(redeemBatchDelayMs / 1000)} 秒，预计等待约 ${waitSec} 秒`
                : '请稍候';
            await this.reply(`开始一键兑换，本次需请求 ${pendingTargets.length} 个兑换码${cacheNote}，${etaNote}...`);
        }
        let cacheDirty = false;
        for (let i = 0; i < pendingTargets.length; i++) {
            const item = pendingTargets[i];
            if (i > 0 && redeemBatchDelayMs > 0) {
                await sleep(redeemBatchDelayMs);
            }
            try {
                const resp = await api.exchangeCdkey(item.code);
                usedSet.add(item.code.trim().toUpperCase());
                cacheDirty = true;
                results.push({
                    code: item.code,
                    reward: item.reward,
                    status: 'success',
                    label: '兑换成功',
                    detail: String(resp?.data?.msg || '奖励已发放至游戏内邮箱'),
                });
            }
            catch (err) {
                const info = classifyRedeemError(err);
                if (info.kind === 'auth') {
                    authAborted = true;
                    results.push({
                        code: item.code,
                        reward: item.reward,
                        status: 'failed',
                        label: info.label,
                        detail: info.detail,
                    });
                    break;
                }
                if (info.kind === 'already') {
                    usedSet.add(item.code.trim().toUpperCase());
                    cacheDirty = true;
                }
                results.push({
                    code: item.code,
                    reward: item.reward,
                    status: info.kind === 'already' ? 'already' : 'failed',
                    label: info.label,
                    detail: info.detail,
                });
            }
        }
        if (cacheDirty) {
            await saveUsedCdkeys(uid, usedSet);
        }
        if (authAborted && results.length === cachedTargets.length + 1 && cachedTargets.length === 0) {
            await this.reply(`一键兑换已中止：${results[0].detail}`);
            return true;
        }
        const successCount = results.filter(r => r.status === 'success').length;
        const alreadyCount = results.filter(r => r.status === 'already').length;
        const failedCount = results.filter(r => r.status === 'failed').length;
        const statusIcon = (s) => (s === 'success' ? '✅' : s === 'already' ? '⏭️' : '❌');
        const fallbackLines = [
            `【星布谷地 · 一键兑换结果】`,
            `角色：${gameName ? `${gameName} · ` : ''}UID ${uid} (${isCn ? '国服' : region})`,
            `统计：成功 ${successCount} · 已使用 ${alreadyCount} · 失败 ${failedCount}${skipped.length ? ` · 跳过非本服 ${skipped.length}` : ''}`,
            ...results.map(r => `${statusIcon(r.status)} ${r.code}（${r.reward}）：${r.label} - ${r.detail}`),
            ...(skipped.length ? [`跳过非本服兑换码：${skipped.map(s => s.code).join('、')}`] : []),
        ];
        return this.replyRender('card/index.html', {
            enTitle: 'BATCH REDEEM',
            title: '星布谷地 · 一键兑换结果',
            subtitle: `${gameName ? `${gameName} · ` : ''}UID ${uid} · 成功 ${successCount}/${results.length}`,
            sourceLabel: '米游社 apicdkey',
            sections: [
                {
                    title: '兑换明细',
                    badge: successCount > 0 ? `成功 ${successCount} 个` : '无新增兑换',
                    badgeType: successCount > 0 ? 'mint' : 'gold',
                    rows: results.map(r => ({
                        label: `${statusIcon(r.status)} ${r.code}`,
                        value: `${r.label}（${r.reward}）· ${r.detail}`,
                    })),
                },
                ...(skipped.length
                    ? [
                        {
                            title: '已跳过（非当前区服）',
                            badge: `${skipped.length} 个`,
                            badgeType: 'blue',
                            rows: skipped.map(s => ({
                                label: s.code,
                                value: `${s.server || '其他区服'} · ${s.reward}`,
                            })),
                        },
                    ]
                    : []),
            ],
            notice: authAborted ? '提示：检测到 Cookie 失效，已提前中止剩余兑换。' : undefined,
        }, fallbackLines.join('\n'));
    }
}
//# sourceMappingURL=code.js.map