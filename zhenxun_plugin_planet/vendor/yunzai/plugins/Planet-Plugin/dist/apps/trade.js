import _ from 'lodash';
import { rulePrefix, TRADE_COMPLIANCE_TIP } from '../lib/common.js';
import { fuzzyFilter } from '../utils/fuzzy.js';
import { registerHelpModule } from '../lib/helpRegistry.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
import { getConsignment, getWanted, publishConsignment, publishWanted } from '../lib/siteApi.js';
import { resolveImg } from '../lib/planetData.js';
registerHelpModule({
    id: 'trade',
    title: '星谷交易',
    icon: '💰',
    priority: 30,
    items: [
        { title: '寄售', desc: '查看星光小站寄售数据 / 按物品名筛选 / 发布', commands: ['寄售', '寄售 <物品名>', '寄售 发布 <物品名> [数量] [价格]'] },
        { title: '求购', desc: '查看星光小站求购数据 / 按物品名筛选 / 发布', commands: ['求购', '求购 <物品名>', '求购 发布 <物品名> [数量]'] },
    ],
});
export class Trade extends PlanetPlugin {
    constructor() {
        super({
            name: '[Planet-Plugin]Trade', dsc: '星光小站寄售/求购', event: 'message',
            priority: _.get(settings.getConfig('priority'), 'trade', 70),
            rule: [
                { reg: `${rulePrefix}\\s*(寄售|求购)\\s*发布\\s+(\\S+)(?:\\s+(\\d+))?(?:\\s+([\\d.]+))?$`, fnc: 'publish' },
                { reg: `${rulePrefix}\\s*(寄售|求购)(?:\\s+(.+))?$`, fnc: 'listTrade' },
            ],
        });
    }
    async publish() {
        const raw = this.parseMsgPrefix();
        const m = /^(寄售|求购)\s*发布\s+(\S+)(?:\s+(\d+))?(?:\s+([\d.]+))?$/.exec(raw);
        const kind = m?.[1];
        const itemName = m?.[2];
        const count = m?.[3];
        const price = m?.[4];
        if (!kind || !itemName)
            return true;
        const bind = await this.requireBind();
        if (!bind)
            return true;
        try {
            if (kind === '寄售')
                await publishConsignment(bind, itemName, count || 1, price);
            else
                await publishWanted(bind, itemName, count || 1);
            await this.tradeReply(`${kind}已发布到星光小站：${itemName} ×${count || 1}${price ? ' 参考价 ' + price : ''}\n（发布身份：${bind.gameName || bind.nickname} ｜ 星空码：${bind.starCode}）\n${TRADE_COMPLIANCE_TIP}`);
        }
        catch (e) {
            await this.tradeReply(`发布失败：${e?.message || e}`);
        }
        return true;
    }
    async listTrade() {
        const raw = this.parseMsgPrefix();
        const m = /^(寄售|求购)(?:\s+(.+))?$/.exec(raw);
        const kind = m?.[1] || '寄售';
        const arg = (m?.[2] || '').trim();
        const pm = /^(\d+)(?:\s+(.+))?$/.exec(arg);
        const kw = (pm ? (pm[2] || '') : arg).trim();
        const pageNo = pm ? Number(pm[1]) : 1;
        try {
            let items = kind === '寄售' ? await getConsignment() : await getWanted();
            if (kw) {
                const b = items.filter(i => (i.itemName || '').includes(kw));
                items = b.length ? b : fuzzyFilter(items, kw, i => i.itemName || '');
            }
            if (!items.length) {
                await this.tradeReply(`${kind}${kw ? `「${kw}」` : ''}暂无数据。`);
                return true;
            }
            const title = `星光小站 · ${kind}${kw ? ' · ' + kw : ''}`;
            const rows = items.map((i) => ({
                name: `${i.itemName}${i.count ? ' ×' + i.count : ''}`,
                meta: [i.starCode ? `星空码 ${i.starCode}` : '', i.authorName || '', i.price ? `参考价 ${i.price}` : ''].filter(Boolean).join(' · '),
                img: resolveImg(i.itemName),
            }));
            return this.replyPaged(title, rows, { cols: 3, page: 100, pageNo, firstOnly: true, cmd: kind, banner: { kind: 'brand' }, enTitle: kind === '寄售' ? 'CONSIGNMENT' : 'WANTED' });
        }
        catch (e) {
            await this.tradeReply(`读取${kind}失败：${e?.message || e}`);
        }
        return true;
    }
}
//# sourceMappingURL=trade.js.map