import { readJson, writeJson } from './storage.js';
const STORE = 'bind.json';
export function migrate(raw) {
    const out = {};
    for (const [qq, v] of Object.entries(raw || {})) {
        if (!v || typeof v !== 'object')
            continue;
        const e = v;
        if (e.bindings && typeof e.bindings === 'object') {
            out[qq] = e;
            continue;
        }
        const uid = String(e.uid || '').trim();
        if (!uid && !e.starCode)
            continue;
        const key = uid || `star_${e.starCode || Date.now()}`;
        out[qq] = {
            active: key,
            bindings: {
                [key]: {
                    gameName: e.gameName || '',
                    uid,
                    starCode: e.starCode || '',
                    nickname: e.nickname || '',
                    boundAt: e.boundAt || new Date().toISOString(),
                    updatedAt: e.updatedAt || new Date().toISOString(),
                },
            },
        };
    }
    return out;
}
export function loadStore() { return migrate(readJson(STORE, {})); }
export function saveStore(store) { writeJson(STORE, store); }
export function getActive(qq) {
    const entry = loadStore()[String(qq)];
    if (!entry)
        return null;
    const b = entry.bindings?.[entry.active];
    if (!b)
        return null;
    return { qq: String(qq), ...b, nickname: b.nickname || b.gameName || '' };
}
export function getEntry(qq) { return loadStore()[String(qq)] || null; }
export function getMysBind(qq) {
    const entry = loadStore()[String(qq)];
    if (!entry?.mys || typeof entry.mys !== 'object')
        return null;
    return entry.mys;
}
export function setMysBind(qq, data) {
    const key = String(qq);
    const store = loadStore();
    const entry = store[key] || { active: '', bindings: {} };
    entry.mys = {
        ...(entry.mys || {}),
        ...data,
        updatedAt: new Date().toISOString(),
    };
    store[key] = entry;
    saveStore(store);
    return entry.mys;
}
export function clearMysBind(qq) {
    const key = String(qq);
    const store = loadStore();
    const entry = store[key];
    if (!entry?.mys)
        return false;
    delete entry.mys;
    if (!Object.keys(entry.bindings || {}).length) {
        delete store[key];
    }
    else {
        store[key] = entry;
    }
    saveStore(store);
    return true;
}
//# sourceMappingURL=accountStore.js.map