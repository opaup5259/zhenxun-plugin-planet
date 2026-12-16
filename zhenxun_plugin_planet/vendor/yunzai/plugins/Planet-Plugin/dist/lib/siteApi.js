import _ from 'lodash';
import { fetchJson } from '../utils/http.js';
import settings from './settings.js';
const DEFAULT_BASE = 'https://xbgd.sanha2333.cn/api';
export function base() {
    const s = settings.getConfig('sources');
    const b = _.get(s, 'items.xbgd.baseUrl') || DEFAULT_BASE;
    return String(b).replace(/\/+$/, '');
}
async function get(p, timeoutMs = 9000) {
    const res = await fetchJson(`${base()}${p}`, { timeoutMs });
    if (!res.ok || res.data?.success === false)
        throw new Error(res.error || res.data?.message || '接口异常');
    return res.data?.data ?? res.data;
}
async function post(p, body, timeoutMs = 12000) {
    const res = await fetchJson(`${base()}${p}`, { method: 'POST', body, timeoutMs });
    if (!res.ok || res.data?.success === false)
        throw new Error(res.error || res.data?.message || '写入失败');
    return res.data?.data ?? res.data;
}
const num = v => (v == null || v === '' ? null : Number(v));
export async function getShopItems(search = '') {
    const items = [];
    const seenCursors = new Set();
    let cursor = '';
    const sq = search ? `&search=${encodeURIComponent(search)}` : '';
    const maxPages = search ? 200 : 50;
    for (let page = 0; page < maxPages; page++) {
        const d = await get(`/shop/shop/items?limit=100${sq}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        items.push(...(d.items || []));
        if (!d.hasMore || !d.nextCursor || seenCursors.has(d.nextCursor))
            break;
        cursor = d.nextCursor;
        seenCursors.add(cursor);
    }
    return items.map(r => ({ id: r.id, itemName: r.item_name, authorName: r.author_name, starCode: r.star_code, likes: r.likes, createdAt: r.created_at, status: r.status }));
}
export async function getConsignment() {
    const d = await get('/shop/consignment/items?limit=200');
    return (d.items || []).map(r => ({ id: r.id, itemName: r.item_name, price: r.price, count: r.item_count ?? r.count, authorName: r.author_name, starCode: r.star_code, createdAt: r.created_at }));
}
export async function getWanted() {
    const d = await get('/shop/wanted/items?limit=200');
    return (d.items || []).map(r => ({ id: r.id, itemName: r.item_name, count: r.item_count ?? r.count, authorName: r.author_name, starCode: r.star_code, note: r.description, createdAt: r.created_at }));
}
export async function getFeaturedFlowers() {
    const d = await get('/featured-flowers?limit=100');
    return (d.items || []).map(r => ({ id: r.id, flower: r.flower, starCode: r.star_code, authorUid: r.author_uid, createdAt: r.created_at }));
}
export async function getVegTickets() {
    let all = [];
    let cursor = '';
    for (let guard = 0; guard < 30; guard++) {
        const d = await get(`/tickets?type=vegetable_price&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        all = all.concat(d.tickets || d.items || []);
        if (!d.hasMore || !d.nextCursor)
            break;
        cursor = d.nextCursor;
    }
    return all.map(r => ({ id: r.id, title: r.title, content: r.content, authorName: r.author_name, cropName: r.related_name, price: r.related_value, starCode: r.star_code, cropsData: r.crops_data, createdAt: r.created_at }));
}
export async function getShopHabitatItems() {
    let all = [];
    for (let page = 1; page <= 20; page++) {
        const d = await get(`/shop/shop/items?limit=100&page=${page}&search=&habitat=1`);
        const items = d.items || [];
        all = all.concat(items);
        const pg = d.pagination || {};
        if (!pg.totalPages || page >= pg.totalPages)
            break;
    }
    return all;
}
export async function getHabitats() {
    const d = await get('/habitats');
    return d;
}
export async function getActivities() {
    const d = await get('/activities?limit=50');
    const origin = base().replace(/\/api\/?$/, '');
    return (d.items || []).map(r => ({ id: r.id, title: r.title, link: r.link, linkType: r.link_type, signupTime: r.signup_time, startTime: r.start_time, endTime: r.end_time, startAt: r.start_at, endAt: r.end_at, phase: r.phase, detail: r.detail, reward: r.reward, organizer: r.organizer, imageUrl: r.image_url ? (/^https?:/i.test(r.image_url) ? r.image_url : origin + r.image_url) : null }));
}
export async function getActivity(id) {
    const d = await get('/activities/' + encodeURIComponent(id));
    return d.item || d;
}
export async function getPlanetShares() {
    const d = await get('/planet-share?limit=60');
    return (d.items || []).map(r => ({ id: r.id, title: r.title, author: r.uploaderName || r.author, image: r.originalUrl || r.render3d, desc: r.description }));
}
export async function getTeamPosts() {
    const d = await get('/team-up?limit=60');
    return (d.items || []).map(r => ({ id: r.id, title: r.title, game: r.game, authorName: r.authorName ?? r.author_name, authorUid: r.authorUid ?? r.author_uid, starCode: r.starCode ?? r.star_code, maxPlayers: r.maxPlayers ?? r.max_players, memberCount: r.memberCount ?? (r.members || []).length, members: r.members || [], startAt: r.startAt ?? r.start_at }));
}
export async function getInvites() {
    const d = await get('/invites');
    return {
        items: (d.items || []).map(r => ({ id: r.id, code: r.code, url: r.url, activity: r.activity, title: r.title, pinned: Boolean(r.pinned ?? r.isPinned), authorName: r.authorName || r.author_name })),
        activities: d.activities || [],
    };
}
export async function aiQa(question) {
    const d = await post('/ai-qa/chat', { question, message: question }, 60000);
    return d.answer || d.reply || d.content || d.text || '';
}
export async function publishShop(idt, itemName) {
    return post('/shop/shop/items', { starCode: idt.starCode, authorUid: idt.uid, authorName: idt.gameName || idt.nickname || '', itemName });
}
export async function publishConsignment(idt, itemName, price, count) {
    return post('/shop/consignment/items', { starCode: idt.starCode, authorUid: idt.uid, authorName: idt.gameName || idt.nickname || '', itemName, price: num(price) ?? undefined, count: num(count) ?? undefined });
}
export async function publishWanted(idt, itemName, count) {
    return post('/shop/wanted/items', { starCode: idt.starCode, authorUid: idt.uid, authorName: idt.gameName || idt.nickname || '', itemName });
}
export async function publishTeam(idt, { title, game, maxPlayers, startAt }) {
    return post('/team-up', { title, game, uid: idt.uid, starCode: idt.starCode, nickname: idt.gameName || '', maxPlayers, startAt });
}
export async function joinTeam(id, idt) {
    return post(`/team-up/${encodeURIComponent(id)}/join`, { uid: idt.uid, nickname: idt.gameName || '' });
}
export async function publishInvite(code, activity, url, idt) {
    return post('/invites', { code, activity: activity || 'star_gift', url, author_name: idt?.gameName || '' });
}
export async function getVegPreset() {
    const d = await get('/admin/vegetable-preset/public');
    return Array.isArray(d) ? d : (d?.items || []);
}
export async function publishVegPrice(idt, crops, prices) {
    const out = [];
    for (let i = 0; i < crops.length; i++) {
        const price = Number(prices[i]);
        if (!Number.isInteger(price) || price < 0)
            continue;
        out.push(await post('/tickets', {
            type: 'vegetable_price', title: `${crops[i]} 今日菜价 ${price}`, content: `${crops[i]}：${price}`,
            authorName: idt.gameName || idt.nickname || '', authorUid: idt.uid, starCode: idt.starCode,
            additionalData: { cropName: crops[i], price },
        }));
    }
    return out;
}
export function imgUrl(u) {
    if (!u)
        return null;
    if (/^https?:\/\//.test(u))
        return u;
    return base().replace(/\/api$/, '') + u;
}
export async function uploadRankingImage(imageUrl) {
    const r = await fetch(imageUrl, { signal: AbortSignal.timeout(20000) });
    if (!r.ok)
        throw new Error('图片下载失败 ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    const ct = (r.headers.get('content-type') || '').split(';')[0].trim();
    const mime = /^image\//.test(ct) ? ct : (/\.png(\?|$)/i.test(imageUrl) ? 'image/png' : /\.webp(\?|$)/i.test(imageUrl) ? 'image/webp' : 'image/jpeg');
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const fd = new FormData();
    fd.append('image', new Blob([buf], { type: mime }), 'ranking.' + ext);
    const res = await fetch(`${base()}/rankings/upload-image`, { method: 'POST', body: fd });
    let j = {};
    try {
        j = await res.json();
    }
    catch { }
    if (!res.ok || j.success === false)
        throw new Error(j.message || '图片上传失败');
    return j.data?.url || j.data?.imageUrl || j.url || null;
}
export async function submitRanking(bind, species, sizeCm, catchCount, imageUrl, extra = {}) {
    let url = null;
    if (imageUrl)
        url = await uploadRankingImage(imageUrl);
    return post('/tickets', {
        type: 'ranking', title: `${species} - ${sizeCm}cm`,
        content: `尺寸 ${sizeCm}cm ×${catchCount}（UID ${bind.uid}）`,
        authorName: bind.gameName || bind.nickname || '', authorUid: bind.uid, starCode: bind.starCode,
        additionalData: { itemName: species, itemCategory: (extra && extra.category) || '鱼类', sizeValue: Number(sizeCm), captureCount: Number(catchCount), imageUrl: url, ...extra },
    });
}
//# sourceMappingURL=siteApi.js.map