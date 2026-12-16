function nextRoundWindow() {
    const now = new Date();
    const next = new Date(now);
    if (now.getHours() < 8) {
        next.setHours(8, 0, 0, 0);
    }
    else if (now.getHours() < 20) {
        next.setHours(20, 0, 0, 0);
    }
    else {
        next.setDate(next.getDate() + 1);
        next.setHours(8, 0, 0, 0);
    }
    const diff = Math.max(0, next.getTime() - now.getTime());
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    return {
        roundLabel: now.getHours() >= 8 && now.getHours() < 20 ? '日间轮次（08:00-20:00）' : '夜间轮次（20:00-08:00）',
        nextRefreshAt: next.toISOString(),
        countdownText: `${h}小时${m}分钟`,
    };
}
export class MockAdapter {
    id = 'mock';
    writable = false;
    async getVegPrices(_ctx) {
        const nowIso = new Date().toISOString();
        return {
            ...nextRoundWindow(),
            presets: ['番茄', '小麦', '卷心菜', '茄子', '辣椒', '南瓜'],
            items: [
                {
                    crop: '番茄',
                    price: 186,
                    prevPrice: 112,
                    changePct: 66.1,
                    trend: 'up',
                    reporter: '模拟行情员',
                    updatedAt: nowIso,
                    history: [98, 112, 145, 186],
                },
                {
                    crop: '小麦',
                    price: 94,
                    prevPrice: 70,
                    changePct: 34.3,
                    trend: 'up',
                    reporter: '模拟行情员',
                    updatedAt: nowIso,
                    history: [64, 70, 82, 94],
                },
                {
                    crop: '辣椒',
                    price: 142,
                    prevPrice: 125,
                    changePct: 13.6,
                    trend: 'up',
                    reporter: '模拟行情员',
                    updatedAt: nowIso,
                    history: [120, 125, 130, 142],
                },
                {
                    crop: '卷心菜',
                    price: 88,
                    prevPrice: 95,
                    changePct: -7.4,
                    trend: 'down',
                    reporter: '模拟行情员',
                    updatedAt: nowIso,
                    history: [108, 95, 91, 88],
                },
                {
                    crop: '茄子',
                    price: 76,
                    prevPrice: 102,
                    changePct: -25.5,
                    trend: 'down',
                    reporter: '模拟行情员',
                    updatedAt: nowIso,
                    history: [115, 102, 85, 76],
                },
            ],
        };
    }
    async getTeamPosts() {
        return [
            {
                id: 'mock_team_1',
                type: 'team',
                title: '星空街市 12 人垂钓 & 菜价互助房',
                content: '晚间 20:00 一起蹲高价番茄，欢迎刚入坑萌新来摸鱼',
                planetCode: 'XBGD-8821',
                timeSlot: '20:00 - 23:00',
                authorQq: '100001',
                authorName: '云谷旅人（Mock）',
                status: 'open',
                createdAt: '2026-11-30T10:00:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
            {
                id: 'mock_team_2',
                type: 'friend',
                title: '互填邀请码 + 每日浇花串门搭子',
                content: '长期在线，主岛种植向，有竹屿特产可换矿石',
                planetCode: 'XBGD-3049',
                timeSlot: '全天活跃',
                authorQq: '100002',
                authorName: '杏鲍菇星主（Mock）',
                status: 'open',
                createdAt: '2026-11-30T09:30:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
        ];
    }
    async getInvites() {
        return [
            {
                id: 'mock_inv_1',
                code: 'D96CUB8N',
                activity: 'star_gift',
                url: 'https://planet.mihoyo.com/?shareCode=D96CUB8N',
                authorQq: '100001',
                authorName: '测试星主（Mock）',
                pinned: true,
                status: 'active',
                createdAt: '2026-11-29T18:00:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
            {
                id: 'mock_inv_2',
                code: 'PETIT2026',
                activity: 'star_gift',
                url: 'https://planet.mihoyo.com/?shareCode=PETIT2026',
                authorQq: '100002',
                authorName: '星海漫游者（Mock）',
                pinned: false,
                status: 'active',
                createdAt: '2026-11-29T16:20:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
        ];
    }
    async getTrades(type) {
        const all = [
            {
                id: 'mock_tr_1',
                type: 'consignment',
                itemName: '竹笋',
                quantity: 20,
                priceRef: '交换银杏木或碎星币',
                note: '晚间在线可发房间码交易',
                authorQq: '100001',
                authorName: '竹林小站（Mock）',
                status: 'open',
                createdAt: '2026-11-30T11:00:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
            {
                id: 'mock_tr_2',
                type: 'wanted',
                itemName: '树胶',
                quantity: 15,
                priceRef: '可换紫色鱼类或蔬菜',
                note: '友邻升级急需，游戏内互换',
                authorQq: '100003',
                authorName: '筑梦工匠（Mock）',
                status: 'open',
                createdAt: '2026-11-30T10:15:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
        ];
        return type === 'all' ? all : all.filter(i => i.type === type);
    }
    async getRankings(species) {
        const all = [
            {
                id: 'mock_rk_1',
                species: '樱鳟',
                category: '鱼类',
                sizeCm: 72.0,
                playerName: '三测钓王（Mock）',
                playerQq: '100001',
                status: 'approved',
                updatedAt: '2026-11-29T12:00:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
            {
                id: 'mock_rk_2',
                species: '草鱼',
                category: '鱼类',
                sizeCm: 77.4,
                playerName: '河流守望者（Mock）',
                playerQq: '100002',
                status: 'approved',
                updatedAt: '2026-11-29T11:20:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
            {
                id: 'mock_rk_3',
                species: '眼斑龙虾',
                category: '海岸生物',
                sizeCm: 48.5,
                playerName: '赶海达人（Mock）',
                playerQq: '100003',
                status: 'approved',
                updatedAt: '2026-11-28T21:10:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
        ];
        if (!species)
            return all;
        const q = species.trim().toLowerCase();
        return all.filter(r => r.species.toLowerCase().includes(q));
    }
    async getShopReports() {
        return [
            {
                id: 'mock_shop_1',
                shopType: 'glenn',
                items: ['星光露营灯', '原木餐桌', '碎花围裙'],
                note: '今日格连商店部分上新参考（Mock）',
                authorQq: '100001',
                authorName: '小铺观察员（Mock）',
                status: 'approved',
                reportedAt: '2026-11-30T08:15:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
            {
                id: 'mock_shop_2',
                shopType: 'tv',
                items: ['星空毛线帽', '云朵地毯'],
                note: '电视购物今日轮换（Mock）',
                authorQq: '100002',
                authorName: '电视买家（Mock）',
                status: 'approved',
                reportedAt: '2026-11-30T08:30:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
        ];
    }
    async getPlanetShares() {
        return [
            {
                id: 'mock_pl_1',
                code: '76723',
                title: '谷地工坊-迷宫76723',
                description: '花园迷宫与露营区一体化设计，三测热门分享图纸（Mock）',
                authorQq: '100001',
                authorName: '迷宫设计师（Mock）',
                verifiedWithWorkshop: false,
                workshopUrl: 'https://petitmaker.com.cn/?id=76723',
                siteUrl: 'https://xbgd.sanha2333.cn/',
                createdAt: '2026-11-29T15:00:00+08:00',
                source: 'Mock模拟源',
                isMock: true,
            },
        ];
    }
    async getNews() {
        return [
            {
                id: 'mock_news_1',
                title: '《星布谷地》公测开荒前瞻与兑换码提示（Mock）',
                summary: '本地 Mock 兜底资讯：公测将于 2026-12-04 开启，可提前使用 p开荒 查看 7 天指引。',
                url: 'https://planet.mihoyo.com/',
                kind: 'official',
                origin: 'Mock模拟源',
                publishedAt: '2026-11-30T09:00:00+08:00',
                isMock: true,
            },
        ];
    }
    async getCodes() {
        return [];
    }
    async getGachaSummary(uid) {
        return {
            uid,
            available: false,
            reserved: true,
            isMock: true,
            totalPulls: 0,
            sinceLastS: 0,
            pityLimit: 70,
            distribution: {},
            note: '抽卡记录导出接口暂未开放（Mock）。',
        };
    }
    async getAccountNote(uid) {
        return {
            uid,
            available: false,
            reserved: true,
            isMock: true,
            staminaCurrent: 160,
            staminaMax: 160,
            dailyCommissionsDone: 0,
            dailyCommissionsMax: 4,
            note: '官方账号体力接口暂未开放（Mock）。',
        };
    }
}
//# sourceMappingURL=mock.js.map