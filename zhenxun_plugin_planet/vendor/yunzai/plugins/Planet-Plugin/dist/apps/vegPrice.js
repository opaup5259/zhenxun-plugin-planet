import _ from 'lodash';
import { rulePrefix, TRADE_COMPLIANCE_TIP } from '../lib/common.js';
import { fuzzyFilter } from '../utils/fuzzy.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getVegTickets, getVegPreset, publishVegPrice } from '../lib/siteApi.js';
import { resolveImg } from '../lib/planetData.js';
registerHelpModule({
    id: 'trade',
    title: '星谷交易',
    icon: '💰',
    priority: 30,
    items: [
        { title: '今日菜价', desc: '查看/筛选星光小站今日菜价', commands: ['菜价', '菜价 <农作物>'] },
        { title: '发布菜价', desc: '按菜价板作物顺序发布三档菜价（需绑定账号）', commands: ['菜价 发布 <价1> <价2> <价3>'] },
    ],
});
export class VegPrice extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]VegPrice', dsc: '星光小站今日菜价', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'vegPrice', 70),
            rule: [
                { reg: `${rulePrefix}\\s*菜价\\s*发布\\s+(\\S+)\\s+(\\S+)\\s+(\\S+)$`, fnc: 'publish' },
                { reg: `${rulePrefix}\\s*(?:今日)?菜价(?:\\s+(.+))?$`, fnc: 'list' },
            ],
        });
    }
    async presetText() {
        try {
            const p = await getVegPreset();
            return p.length ? p : [];
        }
        catch {
            return [];
        }
    }
    async publish() {
        const raw = this.parseMsgPrefix();
        const m = /^菜价\s*发布\s+(\S+)\s+(\S+)\s+(\S+)$/.exec(raw);
        if (!m)
            return true;
        const prices = [m[1], m[2], m[3]];
        const crops = await this.presetText();
        const bind = await this.requireBind();
        if (!bind)
            return true;
        if (crops.length && crops.length !== prices.length) {
            await this.tradeReply(`星光小站当前需填写 ${crops.length} 个菜价：${crops.map((c, i) => `${i + 1}=${c}`).join('，')}`);
            return true;
        }
        try {
            await publishVegPrice(bind, crops.length ? crops : ['菜价1', '菜价2', '菜价3'], prices);
            const map = (crops.length ? crops : ['菜价1', '菜价2', '菜价3']).map((c, i) => `菜价${i + 1}（${c}）= ${prices[i]}`).join('\n');
            await this.tradeReply(`已发布今日菜价到星光小站：\n${map}\n（发布身份：${bind.gameName || bind.nickname} ｜ 星空码：${bind.starCode}）\n${TRADE_COMPLIANCE_TIP}`);
        }
        catch (e) {
            await this.tradeReply(`发布失败：${e?.message || e}`);
        }
        return true;
    }
    async list() {
        const raw = this.parseMsgPrefix();
        const m = /^(?:今日)?菜价(?:\s+(.+))?$/.exec(raw);
        let kw = (m?.[1] || '').trim();
        const pm = /^图片(?:\s*(\d+))?$/.exec(kw);
        const imageMode = !!pm;
        const pageNo = pm && pm[1] ? Number(pm[1]) : 1;
        if (imageMode)
            kw = '';
        let tickets = [];
        try {
            tickets = await getVegTickets();
        }
        catch (e) {
            await this.tradeReply(`读取菜价失败：${e?.message || e}`);
            return true;
        }
        if (kw) {
            const b = tickets.filter(t => `${t.title || ''} ${t.content || ''} ${t.cropName || ''}`.includes(kw));
            tickets = b.length ? b : fuzzyFilter(tickets, kw, t => t.cropName || t.title || '');
        }
        const crops = await this.presetText();
        const hint = crops.length ? `\n发布格式：p菜价 发布 <价1> <价2> <价3>（顺序：${crops.map((c, i) => `${i + 1}=${c}`).join('，')}）` : '';
        if (!tickets.length) {
            await this.tradeReply(`今日暂无菜价数据。${hint}`);
            return true;
        }
        const title = kw ? `菜价 · ${kw}` : '今日菜价';
        const pricesOf = (t) => {
            const out = [];
            const push = (c, p) => { const n = Number(p); const crop = String(c || '').trim(); if (crop && Number.isFinite(n))
                out.push({ crop, price: n }); };
            if (t.cropName && Number.isFinite(Number(t.price)))
                push(t.cropName, t.price);
            let cd = t.cropsData;
            if (typeof cd === 'string') {
                try {
                    cd = JSON.parse(cd);
                }
                catch { }
                if (typeof cd === 'string') {
                    for (const seg of cd.split(/[|,;，；\n]+/)) {
                        const mm = /^(.+?)\s*[:：]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(seg.trim());
                        if (mm)
                            push(mm[1], mm[2]);
                    }
                    cd = null;
                }
            }
            if (cd && Array.isArray(cd.crops) && Array.isArray(cd.prices))
                cd.crops.forEach((c, i) => push(c, cd.prices[i]));
            return out;
        };
        const cropMap = {};
        for (const t of tickets)
            for (const x of pricesOf(t))
                (cropMap[x.crop] = cropMap[x.crop] || []).push({ star: t.starCode || '-', price: x.price, author: t.authorName || '' });
        const cropList = Object.keys(cropMap);
        const rowsOf = (c) => {
            const seen = new Set();
            return cropMap[c].filter((x) => { const k = `${x.star}|${x.price}`; if (seen.has(k))
                return false; seen.add(k); return true; })
                .sort((a, b) => b.price - a.price).slice(0, 5);
        };
        const maxOf = (c) => cropMap[c].reduce((mx, x) => Math.max(mx, x.price), -1);
        cropList.sort((a, b) => maxOf(b) - maxOf(a));
        if (imageMode) {
            const rows = [];
            for (const crop of cropList)
                for (const x of rowsOf(crop))
                    rows.push({ name: `${crop} · ${x.price}`, meta: [x.star && x.star !== '-' ? `星空码 ${x.star}` : '', x.author || ''].filter(Boolean).join(' · '), img: resolveImg(crop) });
            return this.replyPaged(title, rows, { cols: 3, page: 100, pageNo, firstOnly: true, cmd: '菜价 图片', banner: { kind: 'brand' }, enTitle: 'VEG PRICE' });
        }
        const entries = cropList.map((crop) => {
            const arr = rowsOf(crop);
            const body = arr.map((x, i) => `${i + 1}. ${x.star}  ${x.price}碎钱`).join('\n');
            return { nick: crop, text: `${crop}菜价排行（前5）：\n${body}` };
        });
        return this.replyTextForward(title, entries, '使用星空码访问星球即可');
    }
}
//# sourceMappingURL=vegPrice.js.map