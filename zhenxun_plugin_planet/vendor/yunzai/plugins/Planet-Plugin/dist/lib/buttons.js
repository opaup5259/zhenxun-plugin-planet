import settings from './settings.js';
export class PlanetButtons {
    enabled;
    userId;
    constructor(e) {
        const bot = e?.bot;
        this.userId = e?.user_id == null ? '' : String(e.user_id);
        const isGuild = Boolean(e?.isGuild) ||
            this.userId.startsWith('qg_') ||
            String(e?.group_id ?? '').startsWith('qg_');
        const cfgEnable = settings.getConfig('config')?.buttons?.enable ?? true;
        this.enabled =
            Boolean(cfgEnable) &&
                bot?.adapter?.id === 'QQBot' &&
                !isGuild &&
                !e?.at &&
                Boolean(this.userId) &&
                typeof segment !== 'undefined' &&
                typeof segment.button === 'function';
    }
    button(text, command, prefix = '#星布谷地') {
        return {
            text,
            callback: `${prefix}${command}`,
            toCallback: true,
        };
    }
    make(rows) {
        if (!this.enabled || !rows.length)
            return undefined;
        const filtered = rows.filter(r => r.length > 0);
        if (!filtered.length)
            return undefined;
        return segment.button?.(...filtered);
    }
    revoke(label, command) {
        if (!this.enabled || /[\r\n]/.test(command))
            return undefined;
        return this.make([[this.button(label, command)]]);
    }
    quickActions(items) {
        if (!this.enabled || !items.length)
            return undefined;
        const rows = [];
        for (const item of items.slice(0, 10)) {
            if (!item.text || !item.command || /[\r\n]/.test(item.command))
                continue;
            if (rows.length === 0 || rows[rows.length - 1].length >= 2) {
                rows.push([]);
            }
            rows[rows.length - 1].push(this.button(item.text, item.command));
        }
        return this.make(rows);
    }
}
export function appendButtons(msg, buttons) {
    if (!msg)
        return msg;
    return buttons ? [msg, buttons] : msg;
}
//# sourceMappingURL=buttons.js.map