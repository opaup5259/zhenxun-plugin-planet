import settings from '../lib/settings.js';
import { fetchJson } from '../utils/http.js';
import { resolveAlias } from '../utils/fuzzy.js';
import { getAllCrossbreed, getAllGuides, getAllIslands, getAllItems, getAllNeighbors, getAllRecipes, } from './catalog.js';
export async function answerQuestion(question) {
    const qRaw = (question || '').trim();
    if (!qRaw) {
        return {
            answered: false,
            usedLlm: false,
            answer: '请输入具体问题，例如：#星布谷地问 树胶能卖吗 / 第3天干什么 / 钓鱼料理怎么做',
            facts: [],
        };
    }
    const canonical = resolveAlias(qRaw);
    const rawTokens = canonical
        .replace(/[？?！!。,.，、\s]+/g, ' ')
        .split(' ')
        .filter(t => t.length >= 1);
    const bigrams = [];
    for (const tk of rawTokens) {
        if (tk.length >= 2) {
            for (let i = 0; i < tk.length - 1; i++) {
                bigrams.push(tk.slice(i, i + 2));
            }
        }
    }
    const tokens = [...new Set([...rawTokens, ...bigrams])];
    const [recipesRes, itemsRes, neighborsRes, islandsRes, guidesRes, crossRes] = await Promise.all([
        getAllRecipes(),
        getAllItems(),
        getAllNeighbors(),
        getAllIslands(),
        getAllGuides(),
        getAllCrossbreed(),
    ]);
    const candidates = [];
    const qLower = canonical.toLowerCase();
    const scoreText = (haystack, entityNames = []) => {
        const low = haystack.toLowerCase();
        let score = 0;
        if (low.includes(qLower))
            score += 12;
        for (const nm of entityNames) {
            const nmLow = nm.trim().toLowerCase();
            if (nmLow.length >= 2 && qLower.includes(nmLow)) {
                score += 12;
            }
        }
        for (const tk of tokens) {
            if (tk.length >= 2 && low.includes(tk.toLowerCase())) {
                score += tk.length >= 3 ? 4 : 2;
            }
        }
        return score;
    };
    for (const r of recipesRes.data || []) {
        const text = `${r.name} ${r.aliases.join(' ')} ${r.cooker} ${r.effects.map(e => `${e.name}${e.tier}:${e.desc}`).join(' ')} ${r.slots.map(s => (s.anyOf || [s.type]).join('/')).join('+')}`;
        const s = scoreText(text, [r.name, ...r.aliases]);
        if (s > 0) {
            candidates.push({
                title: `菜谱：${r.name}`,
                category: '菜谱',
                content: `类别：${r.category}（Lv.${r.level}，${r.cooker}）；体力 +${r.stamina}；效果：${r.effects.map(e => `${e.name}(${e.tier}) ${e.desc}`).join('；')}；食材：${r.slots.map(sl => (sl.anyOf || [sl.type]).join('/')).join(' + ')}`,
                source: r.source,
                score: s,
            });
        }
    }
    for (const it of itemsRes.data || []) {
        const text = `${it.name} ${it.aliases.join(' ')} ${it.category} ${it.obtain.place} ${it.usage.join(' ')} ${it.sellPriority}`;
        const s = scoreText(text, [it.name, ...it.aliases]);
        if (s > 0) {
            candidates.push({
                title: `物品：${it.name}（${it.category}）`,
                category: '图鉴',
                content: `获取：${it.obtain.place}（${it.obtain.time}/${it.obtain.weather}）；用途：${it.usage.join('、')}；出售建议：${it.sellPriority}`,
                source: it.source,
                score: s,
            });
        }
    }
    for (const nb of neighborsRes.data || []) {
        const text = `${nb.name} ${nb.aliases.join(' ')} ${nb.buff} ${nb.giftLikes.join(' ')} ${nb.job}`;
        const s = scoreText(text, [nb.name, ...nb.aliases]);
        if (s > 0) {
            candidates.push({
                title: `友邻：${nb.name}`,
                category: '友邻',
                content: `定位：${nb.job}；增益：${nb.buff}；喜好礼物：${nb.giftLikes.join('、')}；生日：${nb.birthday}`,
                source: nb.source,
                score: s,
            });
        }
    }
    for (const isl of islandsRes.data || []) {
        const text = `${isl.name} ${isl.galaxy} ${isl.specialties.join(' ')}`;
        const s = scoreText(text, [isl.name, ...isl.aliases, ...isl.specialties]);
        if (s > 0) {
            candidates.push({
                title: `星屿：${isl.name}（${isl.galaxy}星海）`,
                category: '星屿',
                content: `特产：${isl.specialties.join('、')}；耗电参考：${isl.batteryCost}；优先级：${isl.priority}`,
                source: isl.source,
                score: s,
            });
        }
    }
    for (const gd of guidesRes.data || []) {
        const text = `${gd.name} 第${gd.day}天 ${gd.tasks.map(t => t.title).join(' ')} ${gd.pitfalls.join(' ')}`;
        const s = scoreText(text, [`第${gd.day}天`, ...gd.aliases]);
        if (s > 0) {
            candidates.push({
                title: gd.name,
                category: '开荒',
                content: `任务：${gd.tasks.map(t => t.title).join('；')}；避坑：${gd.pitfalls.join('；')}`,
                source: gd.source,
                score: s,
            });
        }
    }
    for (const cb of crossRes.data || []) {
        const text = `${cb.name} ${cb.inputs.join(' ')} ${cb.outputs.join(' ')} ${cb.layout}`;
        const s = scoreText(text, [cb.name, ...cb.aliases, ...cb.outputs]);
        if (s > 0) {
            candidates.push({
                title: cb.name,
                category: '杂交/变异',
                content: `组合：${cb.inputs.join('+')} → ${cb.outputs.join('/')}；布局：${cb.layout}；说明：${cb.probNote}`,
                source: cb.source,
                score: s,
            });
        }
    }
    candidates.sort((a, b) => b.score - a.score);
    const topFacts = candidates.filter(c => c.score >= 4).slice(0, 3);
    if (topFacts.length > 0) {
        const lines = [
            `【星布谷地知识库回答】`,
            ...topFacts.map((f, idx) => `${idx + 1}. ${f.title}\n   ${f.content}\n   [来源：${f.source}]`),
        ];
        return {
            answered: true,
            usedLlm: false,
            answer: lines.join('\n'),
            facts: topFacts,
        };
    }
    const aiCfg = settings.getConfig('config')?.ai;
    if (aiCfg?.enableLlm && aiCfg.apiBase && aiCfg.apiKey) {
        const endpoint = `${aiCfg.apiBase.replace(/\/+$/, '')}/chat/completions`;
        const res = await fetchJson(endpoint, {
            method: 'POST',
            headers: { Authorization: `Bearer ${aiCfg.apiKey}` },
            body: {
                model: aiCfg.model || 'gpt-4o-mini',
                temperature: 0.2,
                messages: [
                    {
                        role: 'system',
                        content: '你是《星布谷地》Bot知识助手。若无法确认游戏事实，必须明确回答不知道，严禁编造具体数值。',
                    },
                    { role: 'user', content: qRaw },
                ],
            },
            timeoutMs: 10000,
        });
        const llmText = res.data?.choices?.[0]?.message?.content;
        if (res.ok && llmText) {
            return {
                answered: true,
                usedLlm: true,
                answer: `${llmText}\n\n[来源：外部 LLM 辅助回答，仅供参考，请以游戏内实际为准]`,
                facts: [],
            };
        }
    }
    return {
        answered: false,
        usedLlm: false,
        answer: '抱歉，当前本地知识库未收录该问题的确切来源条目（为防止编造信息，暂不猜测）。\n你可以尝试使用以下指令检索：\n- p菜谱 <菜名/食材>\n- p图鉴 <物品名>\n- p友邻 <名字>\n- p星屿 <星屿名>\n- p开荒 第N天',
        facts: [],
    };
}
//# sourceMappingURL=qa.js.map