import { clampPriority } from '../common.js';
import settings from '../settings.js';
import { XbgdAdapter } from './adapters/xbgd.js';
import { BugubookAdapter } from './adapters/bugubook.js';
import { LocalAdapter } from './adapters/local.js';
import { BuyanAdapter } from './adapters/buyan.js';
import { miyousheAdapter } from './adapters/miyoushe.js';
import { MockAdapter } from './adapters/mock.js';
import { HolyfoxAdapter } from './adapters/holyfox.js';
export class DataSourceManager {
    adapters = new Map();
    constructor() {
        this.registerAdapter(new XbgdAdapter());
        this.registerAdapter(new BugubookAdapter());
        this.registerAdapter(new LocalAdapter());
        this.registerAdapter(new BuyanAdapter());
        this.registerAdapter(new HolyfoxAdapter());
        this.registerAdapter(miyousheAdapter);
        this.registerAdapter(new MockAdapter());
    }
    registerAdapter(adapter) {
        this.adapters.set(adapter.id, adapter);
    }
    getAdapter(id) {
        return this.adapters.get(id);
    }
    listSources(domain) {
        const raw = settings.getConfig('sources')?.items || {};
        const list = Object.entries(raw).map(([key, cfg]) => ({
            ...cfg,
            id: cfg.id || key,
            priority: clampPriority(cfg.priority ?? 50),
            enabled: cfg.enabled !== false,
            domains: Array.isArray(cfg.domains) ? cfg.domains : [],
        }));
        return list
            .filter(s => !domain || s.domains.includes(domain))
            .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
    }
    setSourcePriority(sourceId, priority) {
        const cfg = settings.getConfig('sources');
        const items = { ...(cfg?.items || {}) };
        if (!items[sourceId]) {
            return { ok: false, priority: 0, message: `未找到数据源「${sourceId}」` };
        }
        const clamped = clampPriority(priority);
        items[sourceId] = { ...items[sourceId], priority: clamped };
        settings.setSingleConfig('sources', 'items', items);
        return {
            ok: true,
            priority: clamped,
            message: `已将数据源「${items[sourceId].name || sourceId}」优先级调整为 ${clamped}（0-100，数值越大越优先）`,
        };
    }
    setSourceEnabled(sourceId, enabled) {
        const cfg = settings.getConfig('sources');
        const items = { ...(cfg?.items || {}) };
        if (!items[sourceId]) {
            return { ok: false, message: `未找到数据源「${sourceId}」` };
        }
        items[sourceId] = { ...items[sourceId], enabled };
        settings.setSingleConfig('sources', 'items', items);
        return {
            ok: true,
            message: `已${enabled ? '启用' : '禁用'}数据源「${items[sourceId].name || sourceId}」`,
        };
    }
    async queryFirst(domain, fn, isValid = val => (Array.isArray(val) ? val.length > 0 : val != null)) {
        const candidates = this.listSources(domain).filter(s => s.enabled);
        const errors = [];
        for (const cfg of candidates) {
            const adapter = this.adapters.get(cfg.id);
            if (!adapter)
                continue;
            try {
                const data = await fn(adapter, { config: cfg });
                if (data !== null && data !== undefined && isValid(data)) {
                    return {
                        ok: true,
                        data,
                        meta: {
                            sourceId: cfg.id,
                            sourceName: cfg.name,
                            priority: cfg.priority,
                            isMock: Boolean(cfg.isMock),
                            fromCache: false,
                            reserved: Boolean(cfg.reserved),
                            fetchedAt: new Date().toISOString(),
                        },
                    };
                }
            }
            catch (err) {
                errors.push(`${cfg.name}: ${err?.message || '查询失败'}`);
            }
        }
        return {
            ok: false,
            meta: {
                sourceId: 'none',
                sourceName: '无可用数据源',
                priority: 0,
                isMock: false,
                fromCache: false,
                fetchedAt: new Date().toISOString(),
            },
            error: errors.join('；') || `领域 ${domain} 暂无可用数据`,
        };
    }
    async queryMerged(domain, fn, keyFn, mergeFn) {
        const candidates = this.listSources(domain)
            .filter(s => s.enabled)
            .map(cfg => ({ cfg, adapter: this.adapters.get(cfg.id) }))
            .filter((entry) => Boolean(entry.adapter));
        const seen = new Map();
        const usedSources = [];
        let primaryMeta = null;
        const errors = [];
        const settled = await Promise.allSettled(candidates.map(({ cfg, adapter }) => Promise.resolve(fn(adapter, { config: cfg }))));
        for (let i = 0; i < candidates.length; i++) {
            const { cfg } = candidates[i];
            const result = settled[i];
            if (result.status === 'rejected') {
                errors.push(`${cfg.name}: ${result.reason?.message || '查询失败'}`);
                continue;
            }
            const list = result.value;
            if (!Array.isArray(list) || list.length === 0)
                continue;
            if (!primaryMeta) {
                primaryMeta = {
                    sourceId: cfg.id,
                    sourceName: cfg.name,
                    priority: cfg.priority,
                    isMock: Boolean(cfg.isMock),
                    fromCache: false,
                    reserved: Boolean(cfg.reserved),
                    fetchedAt: new Date().toISOString(),
                };
            }
            usedSources.push(`${cfg.name}(P${cfg.priority})`);
            for (const item of list) {
                const key = keyFn(item);
                const existing = seen.get(key);
                if (!existing) {
                    seen.set(key, item);
                }
                else if (mergeFn) {
                    seen.set(key, mergeFn(existing, item));
                }
            }
        }
        const merged = [...seen.values()];
        if (merged.length > 0 && primaryMeta) {
            primaryMeta.note = `合并源: ${usedSources.join(' > ')}`;
            return { ok: true, data: merged, meta: primaryMeta };
        }
        return {
            ok: false,
            data: [],
            meta: {
                sourceId: 'none',
                sourceName: '无可用数据源',
                priority: 0,
                isMock: false,
                fromCache: false,
                fetchedAt: new Date().toISOString(),
            },
            error: errors.join('；') || `领域 ${domain} 无合并结果`,
        };
    }
    async mutate(domain, fn) {
        const candidates = this.listSources(domain).filter(s => s.enabled);
        const errors = [];
        for (const cfg of candidates) {
            const adapter = this.adapters.get(cfg.id);
            if (!adapter || !adapter.writable)
                continue;
            try {
                const res = await fn(adapter, { config: cfg });
                if (res !== null && res !== undefined) {
                    return {
                        ok: true,
                        data: res,
                        meta: {
                            sourceId: cfg.id,
                            sourceName: cfg.name,
                            priority: cfg.priority,
                            isMock: Boolean(cfg.isMock),
                            fromCache: false,
                            fetchedAt: new Date().toISOString(),
                        },
                    };
                }
            }
            catch (err) {
                errors.push(`${cfg.name}: ${err?.message || '写入失败'}`);
            }
        }
        return {
            ok: false,
            meta: {
                sourceId: 'none',
                sourceName: '无可用写入源',
                priority: 0,
                isMock: false,
                fromCache: false,
                fetchedAt: new Date().toISOString(),
            },
            error: errors.join('；') || `领域 ${domain} 写入失败，请稍后重试`,
        };
    }
}
export const sourceManager = new DataSourceManager();
//# sourceMappingURL=manager.js.map