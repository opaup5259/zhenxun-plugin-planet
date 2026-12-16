import fs from 'fs';
import path from 'path';
import { dataPath } from './path.js';
export function readJson(relativePath, fallback) {
    const fullPath = path.isAbsolute(relativePath)
        ? relativePath
        : path.join(dataPath, relativePath);
    try {
        if (!fs.existsSync(fullPath))
            return fallback;
        const raw = fs.readFileSync(fullPath, 'utf8');
        if (!raw.trim())
            return fallback;
        return JSON.parse(raw);
    }
    catch {
        return fallback;
    }
}
export function writeJson(relativePath, data) {
    const fullPath = path.isAbsolute(relativePath)
        ? relativePath
        : path.join(dataPath, relativePath);
    try {
        const dir = path.dirname(fullPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        const tmpPath = `${fullPath}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
        fs.renameSync(tmpPath, fullPath);
        return true;
    }
    catch (err) {
        if (typeof logger !== 'undefined') {
            logger.error(`[Planet-Plugin] 写入 JSON 失败: ${relativePath}`, err);
        }
        return false;
    }
}
export function readCache(sourceId, key, maxAgeSec = 0) {
    const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    const env = readJson(`cache/${sourceId}/${safeKey}.json`, null);
    if (!env)
        return null;
    if (maxAgeSec > 0 && Date.now() - env.cachedAt > maxAgeSec * 1000) {
        return null;
    }
    return env;
}
export function writeCache(sourceId, key, data) {
    const safeKey = key.replace(/[^a-zA-Z0-9._-]/g, '_');
    const env = {
        cachedAt: Date.now(),
        fetchedAt: new Date().toISOString(),
        data,
    };
    writeJson(`cache/${sourceId}/${safeKey}.json`, env);
}
const rateBuckets = new Map();
export function checkCooldown(scope, userId, groupId, cooldownSec) {
    if (cooldownSec <= 0)
        return { ok: true, waitSec: 0 };
    const now = Date.now();
    const userKey = `${scope}:u:${userId}`;
    const lastUser = rateBuckets.get(userKey) || 0;
    const userDiff = (now - lastUser) / 1000;
    if (userDiff < cooldownSec) {
        return { ok: false, waitSec: Math.ceil(cooldownSec - userDiff) };
    }
    if (groupId) {
        const groupKey = `${scope}:g:${groupId}`;
        const lastGroup = rateBuckets.get(groupKey) || 0;
        const groupCooldown = Math.max(2, Math.floor(cooldownSec / 3));
        const groupDiff = (now - lastGroup) / 1000;
        if (groupDiff < groupCooldown) {
            return { ok: false, waitSec: Math.ceil(groupCooldown - groupDiff) };
        }
    }
    return { ok: true, waitSec: 0 };
}
export function touchCooldown(scope, userId, groupId) {
    const now = Date.now();
    rateBuckets.set(`${scope}:u:${userId}`, now);
    if (groupId) {
        rateBuckets.set(`${scope}:g:${groupId}`, now);
    }
}
export function appendAuditLog(entry) {
    const logs = readJson('audit.log.json', []);
    logs.unshift({
        ...entry,
        createdAt: new Date().toISOString(),
    });
    if (logs.length > 500) {
        logs.length = 500;
    }
    writeJson('audit.log.json', logs);
}
//# sourceMappingURL=storage.js.map