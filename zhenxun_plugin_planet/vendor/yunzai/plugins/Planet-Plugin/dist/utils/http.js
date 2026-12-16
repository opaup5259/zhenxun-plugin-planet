export async function fetchJson(url, options = {}) {
    const timeoutMs = options.timeoutMs ?? 8000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const headers = {
            Accept: 'application/json',
            'User-Agent': 'Planet-Plugin/0.1.0 (Yunzai-Bot; +https://github.com/Petitopia/Planet-Plugin)',
            ...(options.headers || {}),
        };
        let bodyStr;
        if (options.body !== undefined) {
            headers['Content-Type'] = 'application/json';
            bodyStr = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
        }
        const res = await fetch(url, {
            method: options.method || 'GET',
            headers,
            body: bodyStr,
            signal: controller.signal,
        });
        clearTimeout(timer);
        const text = await res.text();
        let parsed;
        try {
            parsed = text ? JSON.parse(text) : undefined;
        }
        catch {
            parsed = text;
        }
        if (!res.ok) {
            return {
                ok: false,
                status: res.status,
                data: parsed,
                error: parsed?.message || `HTTP ${res.status}`,
            };
        }
        return { ok: true, status: res.status, data: parsed };
    }
    catch (err) {
        clearTimeout(timer);
        return {
            ok: false,
            status: 0,
            error: err?.name === 'AbortError' ? `请求超时（>${timeoutMs}ms）` : err?.message || '网络请求失败',
        };
    }
}
export class BackoffTracker {
    baseCooldownMs;
    maxCooldownMs;
    failures = 0;
    nextAllowedAt = 0;
    constructor(baseCooldownMs, maxCooldownMs) {
        this.baseCooldownMs = baseCooldownMs;
        this.maxCooldownMs = maxCooldownMs;
    }
    canRun(now = Date.now()) {
        if (now >= this.nextAllowedAt)
            return { allowed: true, waitSec: 0 };
        return { allowed: false, waitSec: Math.ceil((this.nextAllowedAt - now) / 1000) };
    }
    recordSuccess(now = Date.now()) {
        this.failures = 0;
        this.nextAllowedAt = now + this.baseCooldownMs;
    }
    recordFailure(now = Date.now()) {
        this.failures++;
        const delay = Math.min(this.maxCooldownMs, this.baseCooldownMs * Math.pow(2, this.failures - 1));
        this.nextAllowedAt = now + delay;
        return delay;
    }
    getFailureCount() {
        return this.failures;
    }
    reset() {
        this.failures = 0;
        this.nextAllowedAt = 0;
    }
}
//# sourceMappingURL=http.js.map