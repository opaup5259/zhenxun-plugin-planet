import _ from 'lodash';
import { rulePrefix, TRADE_COMPLIANCE_TIP } from '../lib/common.js';
import { fuzzyFilter } from '../utils/fuzzy.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getShopItems, getFeaturedFlowers, publishShop } from '../lib/siteApi.js';
import { resolveImg, gametaImg } from '../lib/planetData.js';
registerHelpModule({
    id: 'trade',
    title: '星谷交易',
    icon: '💰',
    priority: 30,
    items: [
        { title: '格连商店', desc: '按商品名整理分享图，支持按商品名筛选和翻页', commands: ['商店', '商店 <商品名>', '商店 <页码> [商品名]', '商店 小栖地相关'] },
        { title: '商店详细', desc: '查看未去重的完整商品数据（图片，可分页）', commands: ['商店 详细', '商店 详细 <页码>'] },
        { title: '发布商品', desc: '把商品发布到星光小站，可一次发多个（商品名用空格分隔，需绑定账号）', commands: ['商店 发布 <商品名1> <商品名2> …'] },
        { title: '特色花卉种子', desc: '查看/筛选星光小站特色花卉种子数据', commands: ['花卉种子', '花卉种子 <花卉名>'] },
    ],
});
export class Shop extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Shop', dsc: '格连商店 / 花卉种子（对接星光小站）', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'shop', 70),
            rule: [
                { reg: `${rulePrefix}\\s*商店\\s*发布\\s+(.+)$`, fnc: 'publish' },
                { reg: `${rulePrefix}\\s*商店\\s*详细(?:\\s*(\\d+))?$`, fnc: 'detailed' },
                { reg: `${rulePrefix}\\s*商店\\s*小栖地相关$`, fnc: 'habitatNeeds' },
                { reg: `${rulePrefix}\\s*花卉种子(?:\\s+(.+))?$`, fnc: 'flowerSeeds' },
                { reg: `${rulePrefix}\\s*商店(?:\\s+(.+))?$`, fnc: 'listShop' },
            ],
        });
    }
    async publish() {
        const raw = this.parseMsgPrefix();
        const m = /^商店\s*发布\s+(.+)$/.exec(raw);
        const rawNames = (m?.[1] || '').trim();
        if (!rawNames)
            return true;
        const names = rawNames.split(/\s+/).map((x) => x.trim()).filter(Boolean);
        if (!names.length)
            return true;
        const bind = await this.requireBind();
        if (!bind)
            return true;
        const ok = [];
        const fail = [];
        for (const name of names) {
            try {
                await publishShop(bind, name);
                ok.push(name);
            }
            catch (e) {
                fail.push(`${name}（${e?.message || e}）`);
            }
        }
        const lines = [`格连商店发布完成：成功 ${ok.length} 件${fail.length ? `，失败 ${fail.length} 件` : ''}`];
        if (ok.length)
            lines.push(...ok.map((n) => `· ${n}`));
        if (fail.length)
            lines.push('失败：', ...fail.map((n) => `· ${n}`));
        lines.push(`（发布身份：${bind.gameName || bind.nickname} ｜ 星空码：${bind.starCode}）`);
        lines.push(TRADE_COMPLIANCE_TIP);
        await this.tradeReply(lines.join('\n'));
        return true;
    }
    async listShop() {
        const raw = this.parseMsgPrefix();
        const m = /^商店(?:\s+(.+))?$/.exec(raw);
        const arg = (m?.[1] || '').trim();
        const page = /^(\d+)(?:\s+(.+))?$/.exec(arg);
        const kw = page ? (page[2] || '').trim() : arg;
        let title = '格连商店';
        let items;
        try {
            items = await getShopItems(kw);
            if (kw) {
                const matches = items.filter(i => (i.itemName || '').includes(kw));
                items = matches.length ? matches : fuzzyFilter(items, kw, i => i.itemName || '');
            }
        }
        catch (e) {
            await this.tradeReply(`读取格连商店失败：${e?.message || e}`);
            return true;
        }
        if (!items.length) {
            await this.tradeReply(kw ? `格连商店暂无「${kw}」相关商品。` : '格连商店暂无已发布商品。');
            return true;
        }
        const byName = new Map();
        for (const item of items) {
            const name = String(item.itemName || '').trim();
            const code = String(item.starCode || '').trim();
            if (!name || !/^(?=.*[A-Z])[A-Z0-9]{8}$/.test(code))
                continue;
            if (!byName.has(name))
                byName.set(name, new Set());
            byName.get(name).add(code);
        }
        const list = [...byName.entries()]
            .map(([name, set]) => ({ name, img: gametaImg(name) || resolveImg(name), codes: [...set].slice(0, 3) }))
            .sort((a, b) => a.name.localeCompare(b.name, 'zh'));
        if (!list.length) {
            await this.tradeReply(kw ? `格连商店暂无「${kw}」相关商品。` : '格连商店暂无有效商品数据。');
            return true;
        }
        return this.replyShopShare(title, list, { pageNo: Number(page?.[1] || 1), cmd: '商店', keyword: kw });
    }
    async detailed() {
        const raw = this.parseMsgPrefix();
        const m = /^商店\s*详细(?:\s*(\d+))?$/.exec(raw);
        const pageNo = m && m[1] ? Number(m[1]) : 1;
        let items = [];
        try {
            items = await getShopItems();
        }
        catch (e) {
            await this.tradeReply(`读取格连商店失败：${e?.message || e}`);
            return true;
        }
        if (!items.length) {
            await this.tradeReply('格连商店暂无已发布商品。');
            return true;
        }
        const byLabel = new Map();
        for (const it of items) {
            const name = String(it.itemName || '').trim();
            if (!name)
                continue;
            const star = String(it.starCode || '');
            const validStar = /^[A-Za-z0-9]{4,20}$/.test(star);
            const label = validStar ? `星空码 ${star}` : it.authorUid ? `UID ${it.authorUid}` : '未提供有效星空码';
            if (!byLabel.has(label))
                byLabel.set(label, []);
            byLabel.get(label).push({ name, img: resolveImg(name), createdAt: String(it.createdAt || '') });
        }
        const ranked = [...byLabel.entries()].map(([label, arr]) => {
            arr.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
            return { label, arr, firstAt: arr[0]?.createdAt || '' };
        }).sort((a, b) => (a.firstAt || '').localeCompare(b.firstAt || '') || a.label.localeCompare(b.label));
        const groups = ranked.map(g => ({ label: g.label, items: g.arr.map(x => ({ name: x.name, img: x.img })) }));
        return this.replyShopBoard('格连商店 · 详细（未去重）', groups, {
            pageNo, cmd: '商店 详细', enTitle: 'GLENN SHOP', deduped: false,
            noteText: '商品数据：未去重（含重复商品）', detailHint: '指令：p商店 查看去重图', extraActions: [{ text: '去重图', command: '商店' }],
        });
    }
    async habitatNeeds() {
        let items = [];
        try {
            items = await getShopHabitatItems();
        }
        catch (e) {
            await this.tradeReply(`读取小栖地商品失败：${e?.message || e}`);
            return true;
        }
        const nowBj = new Date(Date.now() + 8 * 3600 * 1000);
        const dateStr = `[${nowBj.getUTCMonth() + 1}月${nowBj.getUTCDate()}日]`;
        const order = [];
        const codes = new Map();
        for (const it of items || []) {
            const name = String(it.item_name || '').trim();
            if (!name)
                continue;
            const code = String(it.star_code || '').trim();
            if (!codes.has(name)) {
                codes.set(name, []);
                order.push(name);
            }
            if (code && !codes.get(name).includes(code) && codes.get(name).length < 3)
                codes.get(name).push(code);
        }
        const lines = [`${dateStr}小栖息地商品汇总：`, '直接使用星空码访问即可'];
        let n = 0;
        for (const name of order) {
            const cs = codes.get(name) || [];
            if (!cs.length)
                continue;
            lines.push(`${name}  ${cs.join('  ')}`);
            n++;
        }
        if (!n) {
            await this.tradeReply('小栖地商品当前暂无在售。');
            return true;
        }
        await this.reply(lines.join('\n'));
        return true;
    }
    async flowerSeeds() {
        const raw = this.parseMsgPrefix();
        const m = /^花卉种子(?:\s+(.+))?$/.exec(raw);
        const kw = (m?.[1] || '').trim();
        try {
            let items = await getFeaturedFlowers();
            if (kw) {
                const b = items.filter(f => (f.flower || '').includes(kw));
                items = b.length ? b : fuzzyFilter(items, kw, f => f.flower || '');
            }
            if (!items.length) {
                await this.tradeReply(kw ? `暂无「${kw}」花卉种子数据。` : '暂无特色花卉种子数据。');
                return true;
            }
            const title = kw ? `花卉种子 · ${kw}` : '特色花卉种子';
            const rows = items.map(f => ({ name: f.flower, meta: `${f.starCode || ''} ${f.authorUid ? '· ' + f.authorUid : ''}`.trim(), img: resolveImg(f.flower) }));
            const norm = items.map(f => ({ name: f.flower, star: f.starCode || f.authorUid || '-', author: '' }));
            const byVar = {};
            for (const it of norm) {
                const v = it.name || '花卉种子';
                (byVar[v] = byVar[v] || []).push(it);
            }
            const vars = Object.keys(byVar).sort((a, b) => byVar[b].length - byVar[a].length || a.localeCompare(b));
            const vEntries = vars.map(v => {
                const list = byVar[v];
                const body = list.map((x, i) => `${i + 1}. ${x.star}`).join('\n');
                return { nick: v, text: `${v}（${list.length}个）：\n${body}` };
            });
            return this.replyTextForward(title, vEntries, '使用星空码访问星球即可');
        }
        catch (e) {
            await this.tradeReply(`读取花卉种子失败：${e?.message || e}`);
        }
        return true;
    }
}
//# sourceMappingURL=shop.js.map