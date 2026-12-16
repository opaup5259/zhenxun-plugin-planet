import _ from 'lodash';
import { fuzzyFilter } from '../utils/fuzzy.js';
import { rulePrefix } from '../lib/common.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { REGIONS, NEIGHBORS, MAP_POS } from '../lib/starseaData.js';
import { resolveImg, logoImg, imgFile } from '../lib/planetData.js';
function buildMapSvg(region, highlightNo) {
    const W = 712, H = 356, PADX = 48, PADY = 50;
    const innerW = W - PADX * 2, innerH = H - PADY * 1.7;
    const outline = 'M150,96 C120,60 200,44 268,64 C330,80 360,52 430,58 C520,66 590,54 606,110 C620,158 588,196 606,236 C618,272 540,288 470,276 C410,266 360,296 300,282 C240,268 190,290 150,258 C110,226 128,160 150,132 Z';
    const outline2 = 'M300,150 C324,120 384,118 414,142 C450,170 442,212 402,224 C358,238 298,220 292,188 Z';
    const RES = [['蟹', 16, 30], ['麦', 30, 16], ['矿', 47, 32], ['鱼', 21, 54], ['晶', 41, 64], ['林', 61, 24], ['花', 69, 56], ['贝', 81, 30], ['虾', 33, 80], ['萄', 85, 62], ['虫', 56, 84], ['石', 75, 80]];
    const res = RES.map(([c, x, y]) => {
        const cx = W * x / 100, cy = H * y / 100;
        return `<g opacity="0.92"><circle cx="${cx}" cy="${cy}" r="9.5" fill="#0b1a26" stroke="#ffd27f" stroke-width="1.4"/><text x="${cx}" y="${cy + 3.6}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#ffe4ad">${c}</text></g>`;
    }).join('');
    const pts = MAP_POS.map(([px, py]) => ({ cx: PADX + (px / 100) * innerW, cy: PADY + (py / 100) * innerH }));
    const markers = (region.islands || []).map((it, i) => {
        const p = pts[i] || { cx: W / 2, cy: H / 2 };
        const col = it.no <= 8 ? '#ff6b6b' : '#5ea0ff';
        const hl = highlightNo && it.no === highlightNo;
        const r = hl ? 16 : 12;
        const right = p.cx < W - 150;
        const lx = right ? p.cx + r + 6 : p.cx - r - 6;
        const anchor = right ? 'start' : 'end';
        return `<g><circle cx="${p.cx}" cy="${p.cy}" r="${r + 5}" fill="${col}" opacity="${hl ? 0.4 : 0.16}"/>`
            + `<circle cx="${p.cx}" cy="${p.cy}" r="${r}" fill="#0b1a26" stroke="${col}" stroke-width="2.6"/>`
            + `<text x="${p.cx}" y="${p.cy + 4}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${col}">${it.no}</text>`
            + `<text x="${lx}" y="${p.cy + 4}" text-anchor="${anchor}" font-size="13" font-weight="700" fill="#eaf3ee" paint-order="stroke" stroke="#0a1622" stroke-width="3">${it.name}</text></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`
        + `<defs><linearGradient id="sea" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f2c3d"/><stop offset="1" stop-color="#0a1622"/></linearGradient>`
        + `<filter id="glow"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
        + `<rect width="${W}" height="${H}" fill="url(#sea)"/>`
        + `<rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="14" fill="none" stroke="#1d4b5e" stroke-width="1.5"/>`
        + `<path d="${outline}" fill="rgba(20,60,80,0.45)" stroke="#5ec8ff" stroke-width="2.6" filter="url(#glow)" opacity="0.95"/>`
        + `<path d="${outline2}" fill="rgba(16,50,70,0.5)" stroke="#5ec8ff" stroke-width="1.6" opacity="0.7"/>`
        + res
        + `<text x="22" y="30" font-size="16" font-weight="800" fill="#ffe4ad">${region.title}</text>`
        + markers + `</svg>`;
}
const REGION_MAP = { H84: 'h84map.jpg', T31: 't31map.jpg', H83: 'h83map.jpg' };
const labelsOf = (r, hlNo) => (r.islands || []).map((it, i) => ({ no: it.no, name: it.name, x: (MAP_POS[i] || [50, 50])[0], y: (MAP_POS[i] || [50, 50])[1], hl: hlNo && it.no === hlNo ? 1 : 0 }));
const chunkNames = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n)
    o.push(arr.slice(i, i + n).join('、')); return o; };
function regionView(r) {
    return {
        key: r.key, title: r.title, mapImg: imgFile(REGION_MAP[r.key]), labels: labelsOf(r),
        islands: (r.islands || []).map((i) => ({ no: i.no, name: i.name, type: i.type, specialty: i.specialty, note: i.note, speciesText: (i.species && i.species.length ? i.species.join('、') : i.type), speciesLines: chunkNames(i.species && i.species.length ? i.species : [i.type], 8) })),
        neighbors: (NEIGHBORS[r.key] || []).map((n) => ({ name: n, img: resolveImg(n) || logoImg() })),
    };
}
function neighborView(key) {
    return (NEIGHBORS[key] || []).map((n) => ({ name: n, img: resolveImg(n) || logoImg() }));
}
registerHelpModule({
    id: 'codex',
    title: '星谷图鉴',
    icon: '🏝️',
    priority: 23,
    items: [
        { title: '星屿图鉴', desc: '星屿列表展示三个区域的星海地图与各岛物种产出文字表；星屿 <岛屿名> 查看单岛物种图鉴与所在区域图', commands: ['星屿列表', '星屿 <岛屿名>'] },
        { title: '特产反查', desc: '按材料/物种反查所在岛屿', commands: ['星屿特产 <材料名>'] },
    ],
});
export class Island extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Island', dsc: '星海地图 · 星屿图鉴', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'island', 63),
            rule: [
                { reg: `${rulePrefix}\\s*星屿列表$`, fnc: 'listRegions' },
                { reg: `${rulePrefix}\\s*星屿特产\\s+(.+)$`, fnc: 'bySpecialty' },
                { reg: `${rulePrefix}\\s*星屿\\s+(\\S+)$`, fnc: 'byIsland' },
            ],
        });
    }
    async listRegions() {
        const views = REGIONS.map(regionView);
        if (!views.length) {
            await this.reply('暂无星屿数据。');
            return true;
        }
        const imgs = [];
        for (let i = 0; i < views.length; i++) {
            const img = await this.render('starseamap/index.html', { enTitle: 'STARSEA', title: '星海地图', subtitle: views[i].title, region: views[i] }, { retType: 'base64' });
            if (img)
                imgs.push({ img, i });
        }
        if (!imgs.length) {
            await this.reply('星屿地图渲染失败，请稍后重试。');
            return true;
        }
        const e = this.e;
        const nodes = imgs.map((x) => ({ message: x.img, nickname: views[x.i].title, user_id: String(e?.user_id || '') }));
        try {
            if (imgs.length > 1 && e?.group?.makeForwardMsg)
                await this.reply(await e.group.makeForwardMsg(nodes));
            else if (imgs.length > 1 && e?.friend?.makeForwardMsg)
                await this.reply(await e.friend.makeForwardMsg(nodes));
            else
                for (const x of imgs)
                    await this.reply(x.img);
        }
        catch {
            for (const x of imgs) {
                try {
                    await this.reply(x.img);
                }
                catch { }
            }
        }
        return true;
    }
    async byIsland() {
        const raw = this.parseMsgPrefix();
        const m = /^星屿\s+(\S+)$/.exec(raw);
        const q = (m?.[1] || '').trim();
        if (!q)
            return true;
        for (const r of REGIONS) {
            const hit = (r.islands || []).find((it) => it.name === q) || (r.islands || []).find((it) => it.name.includes(q));
            if (hit) {
                const single = {
                    regionTitle: r.title, mapImg: imgFile(REGION_MAP[r.key]), labels: labelsOf(r, hit.no),
                    island: { no: hit.no, name: hit.name, type: hit.type, specialty: hit.specialty, note: hit.note },
                    species: (hit.species || []).map((n) => ({ name: n, img: resolveImg(n) })),
                    neighbors: neighborView(r.key),
                };
                const fb = [`【${r.title} · ${hit.name}】`, `编号：${hit.no} ｜ 类型：${hit.type}`, `特产：${hit.specialty}${hit.note ? ' ｜ 备注：' + hit.note : ''}`, `物种 ${single.species.length} 种：${(hit.species || []).join('、')}`].join('\n');
                return this.replyRender('starseamap/index.html', { enTitle: 'STARSEA', title: `星屿 · ${hit.name}`, subtitle: r.title, single }, fb);
            }
        }
        const flat = [];
        for (const r of REGIONS)
            for (const it of (r.islands || []))
                flat.push({ ...it, _region: r });
        const fz = fuzzyFilter(flat, q, (x) => x.name)[0];
        if (fz) {
            const r = fz._region;
            const single = { regionTitle: r.title, mapImg: imgFile(REGION_MAP[r.key]), labels: labelsOf(r, fz.no), island: { no: fz.no, name: fz.name, type: fz.type, specialty: fz.specialty, note: fz.note }, species: (fz.species || []).map((n) => ({ name: n, img: resolveImg(n) })), neighbors: neighborView(r.key) };
            return this.replyRender('starseamap/index.html', { enTitle: 'STARSEA', title: `星屿 · ${fz.name}`, subtitle: r.title, single }, `【${r.title} · ${fz.name}】`);
        }
        await this.reply(`未找到岛屿「${q}」。可发送「p星屿列表」查看全部。`);
        return true;
    }
    async bySpecialty() {
        const raw = this.parseMsgPrefix();
        const m = /^星屿特产\s+(.+)$/.exec(raw);
        const q = (m?.[1] || '').trim();
        if (!q)
            return true;
        const lines = [];
        for (const r of REGIONS)
            for (const it of (r.islands || []))
                if (`${it.specialty} ${(it.species || []).join(' ')}`.includes(q))
                    lines.push(`${r.title} · ${it.no} ${it.name}（特产：${it.specialty}）`);
        if (!lines.length) {
            await this.reply(`未找到含「${q}」的岛屿特产/物种。`);
            return true;
        }
        await this.reply(['【星屿特产反查：' + q + '】', ...lines].join('\n'));
        return true;
    }
}
//# sourceMappingURL=island.js.map