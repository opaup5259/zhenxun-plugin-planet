import { fetchJson } from '../../../utils/http.js';
import { readCache, writeCache } from '../../storage.js';
const DEFAULT_CODES_URL = 'https://petiti-planet.holyfox.net/api/codes';
function normalizeValidUntil(raw) {
    const val = String(raw ?? '').trim();
    if (!val)
        return '';
    const dateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(val);
    return dateMatch ? dateMatch[1] : val;
}
export function normalizeHolyfoxCodes(rows, todayStr = new Date().toISOString().slice(0, 10)) {
    const out = [];
    for (const raw of rows) {
        const code = String(raw?.code || '').trim();
        if (!code)
            continue;
        const validUntil = normalizeValidUntil(raw.expires_at);
        const isExpired = raw.status === 'expired' || (Boolean(validUntil) && validUntil < todayStr);
        const reward = String(raw.reward || raw.all_rewards || '未知奖励').trim();
        const origin = String(raw.origin || '官方').trim();
        const server = raw.server ? String(raw.server).trim() : undefined;
        const note = raw.note ? String(raw.note).trim() : undefined;
        out.push({
            id: `holyfox-${code.toLowerCase()}`,
            name: String(raw.name || code).trim(),
            aliases: [],
            category: '兑换码',
            code,
            origin,
            validUntil,
            reward,
            status: isExpired ? 'expired' : raw.status === 'pending' ? 'pending' : 'active',
            ...(server ? { server } : {}),
            ...(note ? { note } : {}),
            source: 'Holyfox 兑换码库',
            verified: 'community',
            updatedAt: todayStr,
        });
    }
    return out;
}
export class HolyfoxAdapter {
    id = 'holyfox';
    writable = false;
    async getCodes(ctx) {
        const url = (ctx.config.baseUrl || DEFAULT_CODES_URL).replace(/\/+$/, '');
        const timeoutMs = ctx.config.timeoutMs ?? 8000;
        const res = await fetchJson(url, { timeoutMs });
        if (!res.ok) {
            const cached = readCache(this.id, 'codes');
            if (cached) {
                return cached.data;
            }
            throw new Error(res.error || 'Holyfox 兑换码接口不可达');
        }
        const rawList = Array.isArray(res.data?.codes) ? res.data.codes : [];
        if (rawList.length === 0) {
            return [];
        }
        const normalized = normalizeHolyfoxCodes(rawList);
        if (normalized.length > 0) {
            writeCache(this.id, 'codes', normalized);
        }
        return normalized;
    }
}
//# sourceMappingURL=holyfox.js.map