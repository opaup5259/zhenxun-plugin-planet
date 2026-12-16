import fs from 'fs';
import path from 'path';
import { resourcesPath } from '../../path.js';
import { readJson, writeJson } from '../../storage.js';
const DATA_DIR = path.join(resourcesPath, 'data');
const staticCache = new Map();
function loadStatic(filename, fallback) {
    const fullPath = path.join(DATA_DIR, filename);
    try {
        if (!fs.existsSync(fullPath))
            return fallback;
        const stat = fs.statSync(fullPath);
        const cached = staticCache.get(filename);
        if (cached && cached.mtimeMs === stat.mtimeMs) {
            return cached.data;
        }
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        staticCache.set(filename, { mtimeMs: stat.mtimeMs, data: parsed });
        return parsed;
    }
    catch {
        return fallback;
    }
}
export class LocalAdapter {
    id = 'local';
    writable = true;
    async getRecipes() {
        return loadStatic('recipes.json', []);
    }
    async getItems() {
        return loadStatic('items.json', []);
    }
    async getNeighbors() {
        return loadStatic('neighbors.json', []);
    }
    async getIslands() {
        return loadStatic('islands.json', []);
    }
    async getCrossbreed() {
        return loadStatic('crossbreed.json', []);
    }
    async getGuides() {
        return loadStatic('guides.json', []);
    }
    async getCodes() {
        return loadStatic('codes.json', []);
    }
    async getTeamPosts() {
        const rows = readJson('ugc/team.json', []);
        return rows.length ? rows : null;
    }
    async createTeamPost(post) {
        const rows = readJson('ugc/team.json', []);
        rows.unshift(post);
        writeJson('ugc/team.json', rows);
        return post;
    }
    async closeTeamPost(id, actorQq, isAdmin) {
        const rows = readJson('ugc/team.json', []);
        const target = rows.find(r => r.id === id);
        if (!target)
            return { ok: false, reason: `未找到编号为 ${id} 的组队/交友记录` };
        if (!isAdmin && target.authorQq !== actorQq) {
            return { ok: false, reason: '仅发布者本人或管理员可关闭该条记录' };
        }
        target.status = 'closed';
        writeJson('ugc/team.json', rows);
        return { ok: true };
    }
    async getInvites() {
        const rows = readJson('ugc/invites.json', []);
        return rows.length ? rows : null;
    }
    async createInvite(invite) {
        const rows = readJson('ugc/invites.json', []);
        const deduped = rows.filter(r => r.code !== invite.code);
        deduped.unshift(invite);
        writeJson('ugc/invites.json', deduped);
        return invite;
    }
    async removeInvite(id, actorQq, isAdmin) {
        const rows = readJson('ugc/invites.json', []);
        const target = rows.find(r => r.id === id || r.code === id.toUpperCase());
        if (!target)
            return { ok: false, reason: `未找到邀请码 ${id}` };
        if (!isAdmin && target.authorQq !== actorQq) {
            return { ok: false, reason: '仅发布者本人或管理员可下架该邀请码' };
        }
        target.status = 'removed';
        writeJson('ugc/invites.json', rows);
        return { ok: true };
    }
    async pinInvite(id) {
        const rows = readJson('ugc/invites.json', []);
        const target = rows.find(r => r.id === id || r.code === id.toUpperCase());
        if (!target)
            return { ok: false, reason: `未找到邀请码 ${id}` };
        target.pinned = true;
        writeJson('ugc/invites.json', rows);
        return { ok: true };
    }
    async getTrades(type) {
        const rows = readJson('ugc/trade.json', []);
        const filtered = type === 'all' ? rows : rows.filter(r => r.type === type);
        return filtered.length ? filtered : null;
    }
    async createTrade(trade) {
        const rows = readJson('ugc/trade.json', []);
        rows.unshift(trade);
        writeJson('ugc/trade.json', rows);
        return trade;
    }
    async closeTrade(id, actorQq, isAdmin) {
        const rows = readJson('ugc/trade.json', []);
        const target = rows.find(r => r.id === id);
        if (!target)
            return { ok: false, reason: `未找到编号为 ${id} 的交易信息` };
        if (!isAdmin && target.authorQq !== actorQq) {
            return { ok: false, reason: '仅发布者本人或管理员可关闭该条交易' };
        }
        target.status = 'closed';
        writeJson('ugc/trade.json', rows);
        return { ok: true };
    }
    async getRankings(species) {
        const rows = readJson('ugc/ranking.json', []);
        if (!rows.length)
            return null;
        if (!species)
            return rows;
        const q = species.trim().toLowerCase();
        return rows.filter(r => r.species.toLowerCase().includes(q));
    }
    async submitRanking(entry) {
        const rows = readJson('ugc/ranking.json', []);
        const existingIdx = rows.findIndex(r => r.playerQq === entry.playerQq && r.species === entry.species && r.status === entry.status);
        if (existingIdx >= 0) {
            if (entry.sizeCm > rows[existingIdx].sizeCm) {
                rows[existingIdx] = entry;
            }
            else {
                return rows[existingIdx];
            }
        }
        else {
            rows.push(entry);
        }
        writeJson('ugc/ranking.json', rows);
        return entry;
    }
    async getShopReports() {
        const rows = readJson('ugc/shop.json', []);
        return rows.length ? rows : null;
    }
    async createShopReport(report) {
        const rows = readJson('ugc/shop.json', []);
        rows.unshift(report);
        writeJson('ugc/shop.json', rows);
        return report;
    }
    async getPlanetShares() {
        const rows = readJson('ugc/planetShare.json', []);
        return rows.length ? rows : null;
    }
    async createPlanetShare(share) {
        const rows = readJson('ugc/planetShare.json', []);
        rows.unshift(share);
        writeJson('ugc/planetShare.json', rows);
        return share;
    }
    async getVegPrices(_ctx) {
        const localPrices = readJson('ugc/vegPrices.json', null);
        return localPrices;
    }
}
//# sourceMappingURL=local.js.map