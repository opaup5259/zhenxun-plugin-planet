import _ from 'lodash';
import { formatTime, rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { loadStore, saveStore } from '../lib/accountStore.js';
import { resolveSharedHygContext } from '../lib/sharedRole.js';
const genshinSwitchHint = '发送「，uid」查看星布 UID 列表，再用「，uid1」切换（把 1 换成对应序号，不是 UID）。';
const genshinDeleteHint = '发送「，uid」查看星布 UID 列表，再用「，删除uid1」删除手动绑定的 UID（把 1 换成对应序号，不是 UID）。通过 CK 绑定的 UID 不能单独删除。';
const genshinStarCodeHint = uid => `使用「，绑定星空码 ${uid} <星空码>」绑定或更新星空码（8 位数字或大写英文字母）。`;
const genshinDeleteStarCodeHint = uid => `只删除星空码可用「，删除星空码 ${uid}」；通过 CK 绑定的星空码不能单独删除。`;
const genshinBindHint = (uid, supportsStarCode) => `使用「，绑定uid ${uid}」绑定星布 UID。${supportsStarCode ? genshinStarCodeHint(uid) : ''}`;
const accountArgs = /\s+(?:(\S.*?)\s+)?(\d{6,12})\s+([A-Za-z0-9]{4,16})$/.source;
const accountLabel = ({ gameName, uid }) => gameName ? `${gameName} · UID ${uid}` : `UID ${uid}`;
registerHelpModule({
    id: 'account',
    title: '个人账号',
    icon: '🪪',
    priority: 10,
    items: [
        { title: '绑定游戏信息', desc: '游戏名选填；同一 QQ 可绑定多个账号', commands: ['绑定 [游戏名] <UID> <星空码>'] },
        { title: '更新游戏信息', desc: '更新星空码；省略游戏名时保留原名', commands: ['更新 [游戏名] <UID> <星空码>'] },
        { title: '切换当前账号', desc: '切换 Planet 本地账号；使用 genshin 星布角色时请用「，uid」查看切换方式', commands: ['切换 <UID>'] },
        { title: '查看绑定信息', desc: '查看本人或 @他人 的绑定账号列表与当前账号', commands: ['我的', '绑定信息', '绑定信息 @某人'] },
        { title: '解除绑定', desc: '解除当前账号绑定；可用「解绑 <UID>」解除指定账号', commands: ['解绑', '解绑 <UID>'] },
    ],
});
export class Account extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Account',
            dsc: '星布谷地账号绑定（游戏名 / UID / 星空码）',
            event: 'message',
            priority: _.get(settings.getConfig('priority'), 'bind', 70),
            rule: [
                { reg: `${rulePrefix}\\s*绑定${accountArgs}`, fnc: 'bindGame' },
                { reg: `${rulePrefix}\\s*更新${accountArgs}`, fnc: 'updateGame' },
                { reg: `${rulePrefix}\\s*切换\\s+(\\d{6,12})$`, fnc: 'switchAccount' },
                { reg: `${rulePrefix}\\s*解绑(?:\\s+(\\d{6,12}))?$`, fnc: 'unbind' },
                { reg: `${rulePrefix}\\s*(我的|绑定信息)$`, fnc: 'myInfo' },
            ],
        });
    }
    nickname() { return this.e?.sender?.card || this.e?.sender?.nickname || ''; }
    async bindGame() {
        const raw = this.parseMsgPrefix();
        const m = new RegExp(`^绑定${accountArgs}`).exec(raw);
        if (!m) {
            await this.reply('用法：p绑定 [游戏名] <UID> <星空码>\n例：p绑定 100000001 XBGD1234');
            return true;
        }
        const [, gameName, uid, starCode] = m;
        const { supported, supportsStarCode, identity } = await resolveSharedHygContext(this.e, String(this.e.user_id));
        const hint = supported ? genshinBindHint(uid, supportsStarCode) : '';
        if (identity) {
            const fallback = supportsStarCode ? '' : `\n此 genshin 版本不支持星空码绑定，可用「p更新 ${uid} <星空码>」补填 Planet 本地星空码。`;
            await this.reply(`当前使用 genshin 的星布 UID ${identity.uid}，请在 genshin 管理星布绑定。\n${hint}${fallback}`);
            return true;
        }
        return this.upsert(gameName, uid, starCode, '绑定', hint);
    }
    async updateGame() {
        const raw = this.parseMsgPrefix();
        const m = new RegExp(`^更新${accountArgs}`).exec(raw);
        if (!m) {
            await this.reply('用法：p更新 [游戏名] <UID> <星空码>');
            return true;
        }
        const [, gameName, uid, starCode] = m;
        const qq = String(this.e.user_id);
        const { supportsStarCode, identity } = await resolveSharedHygContext(this.e, qq);
        const hint = supportsStarCode ? genshinStarCodeHint(uid) : '';
        if (identity && supportsStarCode) {
            await this.reply(`星空码优先在 genshin 管理。${hint}`);
            return true;
        }
        const existed = loadStore()[qq]?.bindings?.[uid];
        return this.upsert(gameName, uid, starCode, existed ? '更新' : '绑定', hint);
    }
    async upsert(gameName, uid, starCode, actionLabel, bindHint = '') {
        const qq = String(this.e.user_id);
        const store = loadStore();
        const now = new Date().toISOString();
        const entry = store[qq] || { active: uid, bindings: {} };
        const prev = entry.bindings[uid];
        entry.bindings[uid] = {
            gameName: gameName?.trim() || prev?.gameName?.trim() || '', uid: String(uid), starCode: String(starCode).toUpperCase(),
            nickname: this.nickname() || prev?.nickname || '', boundAt: prev?.boundAt || now, updatedAt: now,
        };
        const binding = entry.bindings[uid];
        entry.active = uid;
        store[qq] = entry;
        saveStore(store);
        const total = Object.keys(entry.bindings).length;
        const fallback = [
            `【${actionLabel}成功】`, `游戏名：${binding.gameName || '未填写'}`, `UID：${uid}`,
            `星空码：${binding.starCode}`, `当前账号：${uid}（共 ${total} 个绑定）`,
            ...(bindHint ? [bindHint] : []),
        ].join('\n');
        return this.replyRender('card/index.html', {
            enTitle: 'PLANET ACCOUNT', title: `账号${actionLabel}成功`,
            subtitle: accountLabel(binding), sourceLabel: '本地数据存储',
            sections: [{ title: '绑定详情', badge: '已绑定', badgeType: 'mint', rows: [
                        { label: '游戏名', value: binding.gameName || '未填写' }, { label: '游戏 UID', value: uid },
                        { label: '星空码', value: binding.starCode }, { label: '当前账号', value: `${uid}（共 ${total} 个）` },
                        { label: '更新时间', value: formatTime(now) },
                    ] }],
            notice: bindHint || '绑定后即可使用 p商店 发布 / p寄售 发布 / p求购 发布 / p菜价 发布 等功能。',
        }, fallback);
    }
    async switchAccount() {
        const raw = this.parseMsgPrefix();
        const m = /^切换\s+(\d{6,12})$/.exec(raw);
        if (!m)
            return true;
        const uid = m[1];
        const qq = String(this.e.user_id);
        const { supported, identity } = await resolveSharedHygContext(this.e, qq);
        if (identity) {
            await this.reply(`当前使用 genshin 的星布 UID ${identity.uid}，p切换 不会改变这个角色。\n${genshinSwitchHint}`);
            return true;
        }
        const store = loadStore();
        const entry = store[qq];
        const hint = supported ? `\n如需在 genshin 中管理星布角色，可用「，绑定uid ${uid}」绑定。${genshinSwitchHint}` : '';
        if (!entry?.bindings?.[uid]) {
            const list = entry ? Object.keys(entry.bindings) : [];
            const message = list.length ? `你未绑定 UID ${uid}。已绑定：${list.join('、')}` : '你还没有绑定任何账号，请先 p绑定 [游戏名] <UID> <星空码>';
            await this.reply(message + hint);
            return true;
        }
        entry.active = uid;
        saveStore(store);
        const b = entry.bindings[uid];
        await this.reply(`已切换到「${accountLabel(b)}」，星空码 ${b.starCode || '未填'}。${hint}`);
        return true;
    }
    async unbind() {
        const raw = this.parseMsgPrefix();
        const m = /^解绑(?:\s+(\d{6,12}))?$/.exec(raw);
        const qq = String(this.e.user_id);
        const { supported, supportsStarCode, identity } = await resolveSharedHygContext(this.e, qq);
        if (identity) {
            const codeHint = supportsStarCode ? `\n${genshinDeleteStarCodeHint(m?.[1] || identity.uid)}` : '';
            await this.reply(`当前使用 genshin 的星布 UID ${identity.uid}，请在 genshin 删除 UID。\n${genshinDeleteHint}${codeHint}`);
            return true;
        }
        const hint = supported ? `\n如需删除 genshin 的星布 UID，${genshinDeleteHint}` : '';
        const store = loadStore();
        const entry = store[qq];
        if (!entry || !Object.keys(entry.bindings || {}).length) {
            await this.reply(`你当前没有绑定任何账号，无需解绑。${hint}`);
            return true;
        }
        const target = m?.[1] || entry.active;
        if (!entry.bindings[target]) {
            await this.reply(`未找到 UID ${target} 的绑定，已绑定：${Object.keys(entry.bindings).join('、')}${hint}`);
            return true;
        }
        const removed = entry.bindings[target];
        delete entry.bindings[target];
        const remain = Object.keys(entry.bindings);
        if (remain.length) {
            if (entry.active === target)
                entry.active = remain[0];
            store[qq] = entry;
        }
        else
            delete store[qq];
        saveStore(store);
        await this.reply(`已解绑「${accountLabel(removed)}」。${remain.length ? `当前账号：${remain[0]}` : '已无绑定账号。'}${hint}`);
        return true;
    }
    async myInfo() {
        const target = await this.resolveTargetQq();
        if (!target.ok)
            return true;
        const shared = target.isOther ? null : await resolveSharedHygContext(this.e, target.qq);
        const sharedNotice = shared?.identity
            ? `当前使用 genshin 的星布 UID ${shared.identity.uid}。${genshinSwitchHint}`
            : shared?.supported ? `如需切换 genshin 的星布角色，${genshinSwitchHint}` : '';
        const store = loadStore();
        const entry = store[target.qq];
        if (!entry || !Object.keys(entry.bindings || {}).length) {
            const message = target.isOther
                ? `对方（${target.qq}）尚未绑定星布谷地账号。`
                : shared?.identity
                    ? '你尚未在 Planet 本地绑定账号。'
                    : '你尚未在 Planet 本地绑定账号。发送「p绑定 [游戏名] <UID> <星空码>」即可绑定。';
            await this.reply(sharedNotice ? `${sharedNotice}\n${message}` : message);
            return true;
        }
        const active = entry.bindings[entry.active];
        const rows = Object.values(entry.bindings).map((b) => ({
            label: `${b.uid === entry.active ? '★ ' : ''}${accountLabel(b)}`, value: `星空码 ${b.starCode || '未填'}`,
        }));
        const localSwitchHint = !shared?.identity && rows.length > 1 ? '可用 p切换 <UID> 切换 Planet 本地账号。' : '';
        const notice = [sharedNotice, localSwitchHint].filter(Boolean).join(' ');
        const fallback = [
            `【${target.isOther ? '他人' : '我的'}绑定信息】`, `QQ：${target.qq}`,
            `本地当前账号：${active ? accountLabel(active) : '无'}`, `本地星空码：${active?.starCode || '未绑定'}`,
            `共 ${rows.length} 个绑定：`,
            ...Object.values(entry.bindings).map((b) => `  ${b.uid === entry.active ? '★' : '·'} ${accountLabel(b)} / ${b.starCode || '-'}`),
            ...(notice ? [notice] : []),
        ].join('\n');
        return this.replyRender('card/index.html', {
            enTitle: 'PROFILE', title: target.isOther ? '星友账号信息' : '我的账号信息',
            subtitle: active ? accountLabel(active) : '未绑定', sourceLabel: '本地数据存储',
            sections: [{ title: `已绑定账号（${rows.length}）`, badge: '★ 当前', badgeType: 'mint', rows }],
            notice: notice || undefined,
        }, fallback);
    }
}
//# sourceMappingURL=account.js.map