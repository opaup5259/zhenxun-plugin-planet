import settings from './settings.js';
const CONTACT_PATTERNS = [
    { label: '手机号', regex: /(?<!\d)1[3-9]\d{9}(?!\d)/ },
    { label: '微信号/QQ联系方式', regex: /(?:wx|vx|微信|v信|加q|qq号?|企鹅)\s*[:：]?\s*[a-zA-Z0-9_-]{5,}/i },
    { label: '外部链接', regex: /https?:\/\/[^\s]+/i },
];
const ALLOWED_OFFICIAL_HOSTS = new Set([
    'planet.mihoyo.com',
    'act.mihoyo.com',
    'mhyurl.cn',
    'www.miyoushe.com',
    'miyoushe.com',
]);
export function moderateText(text, options = {}) {
    const content = (text || '').trim();
    if (!content) {
        return { allowed: false, reviewRequired: false, reason: '内容不能为空' };
    }
    if (options.blockContacts) {
        for (const pat of CONTACT_PATTERNS) {
            if (pat.regex.test(content)) {
                return {
                    allowed: false,
                    reviewRequired: false,
                    reason: `内容疑似包含${pat.label}，为保护隐私已拦截`,
                };
            }
        }
    }
    const cfg = settings.getConfig('config');
    const riskWords = cfg?.safety?.riskWords || [];
    const whitelistWords = cfg?.safety?.whitelistWords || [];
    const lower = content.toLowerCase();
    for (const w of riskWords) {
        if (w && lower.includes(w.toLowerCase())) {
            return {
                allowed: true,
                reviewRequired: true,
                hitWord: w,
                reason: `命中风险词「${w}」，已转入人工审核队列`,
            };
        }
    }
    if (options.forceReview) {
        return {
            allowed: true,
            reviewRequired: true,
            reason: '该栏目启用全量内容审核，已进入待审队列',
        };
    }
    const whitelisted = whitelistWords.some(w => w && lower.includes(w.toLowerCase()));
    return {
        allowed: true,
        reviewRequired: false,
        whitelisted,
    };
}
export function isOfficialPlanetUrl(rawUrl) {
    try {
        const u = new URL(rawUrl);
        return u.protocol === 'https:' && ALLOWED_OFFICIAL_HOSTS.has(u.hostname.toLowerCase());
    }
    catch {
        return false;
    }
}
export function validateShareCode(code) {
    const normalized = (code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{6,16}$/.test(normalized)) {
        return {
            ok: false,
            normalized,
            reason: '邀请码格式无效：需为 6~16 位字母/数字/连字符（例：D96CUB8N）',
        };
    }
    return { ok: true, normalized };
}
export function validateStarCode(code) {
    const normalized = (code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{4,24}$/.test(normalized)) {
        return {
            ok: false,
            normalized,
            reason: '星空码格式无效：仅支持大写字母和数字（例：AB12CD34）',
        };
    }
    return { ok: true, normalized };
}
//# sourceMappingURL=safety.js.map