import path from 'path';
import _ from 'lodash';
import { DISCLAIMER_TEXT, rulePrefix } from './common.js';
import { pluginName, resourcesPath } from './path.js';
import settings from './settings.js';
import version from './version.js';
import { getActive, getEntry } from './accountStore.js';
import { resolveSharedHygContext } from './sharedRole.js';
import { PlanetButtons, appendButtons } from './buttons.js';
export class PlanetPlugin extends plugin {
    parseMsgPrefix() {
        return (this.e?.msg || '').replace(new RegExp(rulePrefix), '').trim();
    }
    getBindInfo(qq) {
        const targetQq = String(qq || this.e?.user_id || '');
        if (!targetQq)
            return null;
        return getActive(targetQq);
    }
    async resolveTargetQq() {
        const selfQq = String(this.e?.user_id || '');
        const atQq = this.e?.at ? String(this.e.at) : '';
        if (!atQq || atQq === selfQq) {
            return { ok: true, qq: selfQq, isOther: false };
        }
        const allowOthers = _.get(settings.getConfig('config'), 'query.others', true);
        if (!allowOthers && !this.e?.isMaster) {
            await this.reply('当前配置已关闭查询他人信息，仅支持查询自己的数据。');
            return { ok: false, qq: atQq, isOther: true };
        }
        return { ok: true, qq: atQq, isOther: true };
    }
    async requireBind({ requireStarCode = true } = {}) {
        const qq = String(this.e?.user_id || '');
        const context = qq ? await resolveSharedHygContext(this.e, qq) : null;
        const shared = context?.identity;
        const entry = qq ? getEntry(qq) : null;
        const candidate = entry?.bindings?.[shared?.uid || entry?.active];
        const local = shared && String(candidate?.uid || '') !== shared.uid ? null : candidate;
        const uid = shared?.uid || String(local?.uid || '');
        const starCode = shared?.starCode || String(local?.starCode || '').trim();
        if (shared && requireStarCode && !starCode) {
            const command = context?.supportsStarCode
                ? `，绑定星空码 ${uid} <星空码>`
                : `p更新 ${uid} <星空码>`;
            await this.reply(`云崽当前星布谷地角色 UID ${uid} 未绑定星空码，请为这个角色补绑：\n${command}`);
            return null;
        }
        if (!uid || (requireStarCode && !starCode)) {
            if (context?.supportsStarCode) {
                await this.reply(requireStarCode
                    ? '请优先在 genshin 绑定星布谷地角色和星空码：\n，绑定uid <UID>\n，绑定星空码 <UID> <星空码>\n也可使用「p绑定 <UID> <星空码>」建立 Planet 本地绑定。'
                    : '加入组队需先绑定星布谷地 UID，请使用「，绑定uid <UID>」，或用「p绑定 <UID> <星空码>」建立 Planet 本地绑定。');
                return null;
            }
            await this.reply(requireStarCode
                ? '发布/提交类功能需先绑定账号（UID + 星空码），请发送：\np绑定 <UID> <星空码>\n例：p绑定 100000001 XBGD1234'
                : '加入组队需先绑定星布谷地 UID，请在云崽绑定角色，或发送「p绑定 <UID> <星空码>」。');
            return null;
        }
        const nickname = local?.nickname?.trim() || this.e?.sender?.card?.trim() || this.e?.sender?.nickname?.trim() || '';
        const gameName = local?.gameName?.trim() || nickname || `UID ${uid}`;
        return { uid, starCode, gameName, nickname };
    }
    extractImages() {
        const urls = [];
        if (Array.isArray(this.e?.img)) {
            for (const item of this.e.img) {
                if (typeof item === 'string' && item.trim()) {
                    urls.push(item.trim());
                }
            }
        }
        if (Array.isArray(this.e?.message)) {
            for (const seg of this.e.message) {
                if (seg && typeof seg === 'object' && seg.type === 'image') {
                    const val = seg.url || seg.file;
                    if (typeof val === 'string' && val.trim() && !urls.includes(val.trim())) {
                        urls.push(val.trim());
                    }
                }
            }
        }
        return urls;
    }
    isGroupAdminOrMaster() {
        if (this.e?.isMaster)
            return true;
        if (!this.e?.isGroup)
            return false;
        const role = this.e?.sender?.role;
        if (role === 'owner' || role === 'admin')
            return true;
        if (typeof this.e?.member?.is_admin === 'boolean' && this.e.member.is_admin)
            return true;
        if (typeof this.e?.member?.is_owner === 'boolean' && this.e.member.is_owner)
            return true;
        return false;
    }
    getRecallSeconds() {
        const val = Number(_.get(settings.getConfig('config'), 'recallMsg', 0));
        return Number.isFinite(val) && val > 0 ? Math.min(120, val) : 0;
    }
    async render(renderPath, renderData = {}, cfg = {}) {
        const e = this.e || cfg?.e;
        if (!e?.runtime?.render) {
            return null;
        }
        const renderCfg = _.get(settings.getConfig('config'), 'render', { scale: 100 });
        const scaleCfg = _.get(renderCfg, 'scale', 100);
        const scaleCfgValue = Math.min(2, Math.max(0.5, scaleCfg / 100)) * 1.45;
        const scale = (cfg?.scale || 1) * scaleCfgValue;
        const pct = `style='transform:scale(${scale})'`;
        const layoutPathFull = path.join(resourcesPath, 'common/layout/');
        return e.runtime.render(pluginName, renderPath, renderData, {
            ...cfg,
            beforeRender({ data }) {
                const resPath = data.pluResPath || `${resourcesPath}/`;
                const layoutPath = `${resPath}common/layout/`;
                const idx = renderPath.lastIndexOf('/');
                const renderPathDir = idx >= 0 ? renderPath.substring(0, idx + 1) : '';
                const renderPathFull = `${resPath}${renderPathDir}`;
                return {
                    player: e?.playerCard,
                    ...data,
                    _res_path: resPath,
                    _layout_path: layoutPath,
                    defaultLayout: path.join(layoutPathFull, 'index.html'),
                    sys: {
                        scale: pct,
                        resourcesPath: resPath,
                        currentPath: renderPathFull,
                        header: path.join(layoutPathFull, 'header.html'),
                        disclaimer: DISCLAIMER_TEXT,
                        copyright: `Created By ${version.name} ${version.yunzai} & ${pluginName} v${version.version}`,
                        createdby: `Created By <span class="highlight">${pluginName}</span> <span class="ver">v${version.version}</span> & <span class="highlight">Petitopia</span>`,
                    },
                    quality: cfg.quality || 65,
                };
            },
        });
    }
    groupStarEntries(items, lineFn) {
        const map = new Map();
        for (const it of (items || [])) {
            const k = String(it.star || '-');
            if (!map.has(k))
                map.set(k, { star: k, author: it.author || '', lines: [] });
            const g = map.get(k);
            g.lines.push(lineFn(it));
            if (!g.author && it.author)
                g.author = it.author;
        }
        const out = [];
        for (const g of map.values()) {
            out.push({ nick: g.author || '星光小站', text: `星空码 ${g.star}${g.author ? ' ｜ ' + g.author : ''}\n` + g.lines.join('\n') });
        }
        return out;
    }
    async tradeReply(msg) { return this.reply('使用星空码访问星球即可\n' + msg); }
    async replyGroupedPages(title, groups, opts) {
        const pageSize = 100;
        const total = groups.reduce((sum, group) => sum + group.items.length, 0);
        if (!total) {
            await this.reply(`【${title}】暂无含有效星空码的商品`);
            return true;
        }
        const pages = [[]];
        let count = 0;
        for (const { label, items } of groups) {
            for (let offset = 0; offset < items.length;) {
                if (count === pageSize || (count > 0 && offset === 0 && count + items.length > pageSize)) {
                    pages.push([]);
                    count = 0;
                }
                const chunk = items.slice(offset, offset + pageSize - count);
                pages[pages.length - 1].push({ label, items: chunk });
                count += chunk.length;
                offset += chunk.length;
            }
        }
        const pageNo = Math.min(Math.max(1, opts.pageNo || 1), pages.length);
        const command = (page) => `${opts.cmd} ${page}${opts.keyword ? ` ${opts.keyword}` : ''}`;
        const hint = pages.length > 1 ? `翻页指令：p${command('<页码>')}` : '';
        const subtitle = pages.length > 1 ? `第 ${pageNo}/${pages.length} 页 · 共 ${total} 件` : `共 ${total} 件`;
        const pageGroups = pages[pageNo - 1];
        const buttons = new PlanetButtons(this.e);
        const actions = [];
        if (pageNo > 1)
            actions.push({ text: '上一页', command: command(pageNo - 1) });
        if (pageNo < pages.length)
            actions.push({ text: '下一页', command: command(pageNo + 1) });
        if (opts.extraActions)
            for (const a of opts.extraActions)
                actions.push(a);
        return this.replyRender('datalist/index.html', {
            enTitle: opts.enTitle, title, subtitle, cols: 6, banner: { kind: 'brand' }, compact: true,
            groups: pageGroups.map(g => ({ ...g, count: `${g.items.length}件` })), foot: hint,
        }, [`【${title}】${subtitle}`, ...pageGroups.map(g => `${g.label}\n${g.items.map(i => `· ${i.name}`).join('\n')}`), hint].filter(Boolean).join('\n'), buttons.quickActions(actions));
    }
    async replyShopBoard(title, groups, opts) {
        const pageSize = 100;
        const total = groups.reduce((sum, g) => sum + g.items.length, 0);
        if (!total) {
            await this.reply(`【${title}】暂无商品`);
            return true;
        }
        const pages = [[]];
        let count = 0;
        for (const g of groups) {
            if (count > 0 && count + g.items.length > pageSize) {
                pages.push([]);
                count = 0;
            }
            pages[pages.length - 1].push(g);
            count += g.items.length;
        }
        const pageNo = Math.min(Math.max(1, opts.pageNo || 1), pages.length);
        const command = (pg) => `${opts.cmd} ${pg}${opts.keyword ? ` ${opts.keyword}` : ''}`;
        const pageHint = pages.length > 1 ? `翻页指令：p${command('<页码>')}（第 ${pageNo}/${pages.length} 页）` : '';
        const subtitle = pages.length > 1 ? `第 ${pageNo}/${pages.length} 页 · 共 ${total} 件` : `共 ${total} 件`;
        const pageGroups = pages[pageNo - 1].map(g => ({ label: g.label, count: `${g.items.length}件`, items: g.items }));
        const buttons = new PlanetButtons(this.e);
        const actions = [];
        if (pageNo > 1)
            actions.push({ text: '上一页', command: command(pageNo - 1) });
        if (pageNo < pages.length)
            actions.push({ text: '下一页', command: command(pageNo + 1) });
        if (opts.extraActions)
            for (const a of opts.extraActions)
                actions.push(a);
        const noteText = opts.noteText || (opts.deduped ? '商品数据：已去重（同名商品仅显示一次）' : '商品数据：未去重（含重复商品）');
        const fallback = [`【${title}】${subtitle}`, noteText, ...pageGroups.map(g => `${g.label}\n${g.items.map(i => `· ${i.name}`).join('\n')}`), opts.detailHint || '', pageHint].filter(Boolean).join('\n');
        return this.replyRender('shopboard/index.html', {
            enTitle: opts.enTitle || 'GLENN SHOP', title, subtitle, deduped: !!opts.deduped,
            noteText, groups: pageGroups, detailHint: opts.detailHint || '', pageHint,
            banner: { kind: 'brand' },
        }, fallback, buttons.quickActions(actions));
    }
    async replyShopShare(title, items, opts) {
        const PAGE = 60;
        const total = items.length;
        if (!total) {
            await this.reply('暂无商品');
            return true;
        }
        const pages = Math.max(1, Math.ceil(total / PAGE));
        const pageNo = Math.min(Math.max(1, Number(opts.pageNo) || 1), pages);
        const slice = items.slice((pageNo - 1) * PAGE, pageNo * PAGE);
        const command = (p) => `${opts.cmd} ${p}${opts.keyword ? ` ${opts.keyword}` : ''}`;
        const pageHint = pages > 1 ? `翻页指令：p${command('<页码>')}（第 ${pageNo}/${pages} 页）` : '';
        const buttons = new PlanetButtons(this.e);
        const actions = [];
        if (pageNo > 1)
            actions.push({ text: '上一页', command: command(pageNo - 1) });
        if (pageNo < pages)
            actions.push({ text: '下一页', command: command(pageNo + 1) });
        const fallback = [`【${title}】共 ${total} 种商品（第 ${pageNo}/${pages} 页）`, ...slice.map((x) => `${x.name}  ${(x.codes || []).join('  ')}`)].join('\n');
        return this.replyRender('shopshare/index.html', {
            enTitle: 'GLENN SHOP · SHARE ALL', title,
            subtitle: pages > 1 ? `第 ${pageNo}/${pages} 页 · 共 ${total} 种商品` : `共 ${total} 种商品`,
            items: slice, banner: { kind: 'brand' }, foot: `按商品名排序 · 每个商品下为星空码${pageHint ? ' ｜ ' + pageHint : ''}`,
        }, fallback, buttons.quickActions(actions));
    }
    async replyTextForward(title, entries, tip, showCount = true) {
        const e = this.e;
        const uid = String(e?.user_id || '');
        const list = (entries || []).filter((x) => x && (x.text || x.image));
        if (!list.length) {
            await this.reply(`【${title}】暂无数据`);
            return true;
        }
        const nodes = [{ message: `${tip ? tip + '\n' : ''}${title}${showCount ? `（共 ${list.length} 项）` : ''}`, nickname: '星光小站', user_id: uid },
            ...list.map((en) => ({ message: en.image || String(en.text), nickname: String(en.nick || '星光小站'), user_id: uid }))];
        try {
            if (e?.group?.makeForwardMsg) {
                await this.reply(await e.group.makeForwardMsg(nodes));
                return true;
            }
            if (e?.friend?.makeForwardMsg) {
                await this.reply(await e.friend.makeForwardMsg(nodes));
                return true;
            }
        }
        catch { }
        await this.reply(`【${title}】\n` + list.filter((x) => x.text).map((x) => x.text).join('\n\n'));
        return true;
    }
    async replyPaged(title, rows, opts = {}) {
        const PAGE = opts.page || 150;
        const cols = opts.cols || 6;
        const banner = opts.banner;
        const enTitle = opts.enTitle || 'PLANET CODEX';
        if (!rows || !rows.length) {
            await this.reply(`【${title}】暂无数据`);
            return true;
        }
        const pages = Math.ceil(rows.length / PAGE);
        if (opts.firstOnly && pages > 1) {
            const pageNo = Math.min(Math.max(1, Number(opts.pageNo) || 1), pages);
            const sub = rows.slice((pageNo - 1) * PAGE, pageNo * PAGE);
            const hint = `翻页指令：p${opts.cmd || ''} <页码>（第 ${pageNo}/${pages} 页，共 ${rows.length} 项）`;
            const img = await this.render('datalist/index.html', {
                enTitle, title,
                subtitle: `第 ${pageNo}/${pages} 页 · 共 ${rows.length} 项`,
                cols, banner, groups: [{ items: sub }], foot: hint,
            }, { retType: 'base64' });
            if (!img) {
                await this.reply(`【${title}】共 ${rows.length} 项`);
                return true;
            }
            const pb = new PlanetButtons(this.e);
            const br = [];
            if (pageNo > 1)
                br.push([pb.button('上一页', `${opts.cmd || ''} ${pageNo - 1}`.trim())]);
            if (pageNo < pages)
                br.push([pb.button('下一页', `${opts.cmd || ''} ${pageNo + 1}`.trim())]);
            await this.reply(appendButtons(img, pb.make(br)));
            return true;
        }
        const imgs = [];
        for (let i = 0; i < pages; i++) {
            const sub = rows.slice(i * PAGE, (i + 1) * PAGE);
            const img = await this.render('datalist/index.html', {
                enTitle, title,
                subtitle: pages > 1 ? `第 ${i + 1}/${pages} 页 · 共 ${rows.length} 项` : `共 ${rows.length} 项`,
                cols, banner, groups: [{ items: sub }], warnText: opts.warnText, foot: opts.foot || `共 ${rows.length} 项`,
            }, { retType: 'base64' });
            if (img)
                imgs.push({ img, i });
        }
        if (!imgs.length) {
            await this.reply(`【${title}】共 ${rows.length} 项`);
            return true;
        }
        if (imgs.length === 1) {
            await this.reply(imgs[0].img);
            return true;
        }
        const e = this.e;
        const nodes = imgs.map((x) => ({ message: x.img, nickname: `${title} ${x.i + 1}/${pages}`, user_id: String(e?.user_id || '') }));
        try {
            if (e?.group?.makeForwardMsg)
                await this.reply(await e.group.makeForwardMsg(nodes));
            else if (e?.friend?.makeForwardMsg)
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
    async replyRender(renderPath, renderData, fallbackText, buttons) {
        try {
            const img = await this.render(renderPath, renderData, { retType: 'base64' });
            if (img) {
                await this.reply(appendButtons(img, buttons));
                return true;
            }
        }
        catch (err) {
            if (typeof logger !== 'undefined') {
                logger.warn(`[${pluginName}] 渲染 ${renderPath} 失败，回退文本输出`, err);
            }
        }
        await this.reply(appendButtons(fallbackText, buttons));
        return true;
    }
}
//# sourceMappingURL=plugin.js.map