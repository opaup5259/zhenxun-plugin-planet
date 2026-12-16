import assert from 'node:assert/strict'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  cleanTestRuntimeData,
  createMockEvent,
  dispatchApp,
  setupYunzaiGlobals,
} from './helpers/mock-yunzai.mjs'

setupYunzaiGlobals()
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
cleanTestRuntimeData(rootDir)

const settings = (await import('../dist/lib/settings.js')).default
const { sourceManager } = await import('../dist/lib/sources/manager.js')
const { miyousheAdapter } = await import('../dist/lib/sources/adapters/miyoushe.js')
const { Help } = await import('../dist/apps/help.js')
const { Account } = await import('../dist/apps/account.js')
const { Activity } = await import('../dist/apps/activity.js')
const { Recipe } = await import('../dist/apps/recipe.js')
const { VegPrice } = await import('../dist/apps/vegPrice.js')
const { Team } = await import('../dist/apps/team.js')
const { Codex } = await import('../dist/apps/codex.js')
const { Flower } = await import('../dist/apps/flower.js')
const { Lists } = await import('../dist/apps/lists.js')
const { Invite } = await import('../dist/apps/invite.js')
const { Trade } = await import('../dist/apps/trade.js')
const { Ranking } = await import('../dist/apps/ranking.js')
const { Neighbor } = await import('../dist/apps/neighbor.js')
const { Island } = await import('../dist/apps/island.js')
const { Shop } = await import('../dist/apps/shop.js')
const { News } = await import('../dist/apps/news.js')
const { Code, setRedeemBatchDelayMs } = await import('../dist/apps/code.js')
const { PlanetShare } = await import('../dist/apps/planet.js')
const { Reminder } = await import('../dist/apps/reminder.js')
const { Ask } = await import('../dist/apps/ask.js')
const { MysQuery, resolveHygUserContext, setMysApiFactory } = await import('../dist/apps/mys.js')
const { loadStore, saveStore } = await import('../dist/lib/accountStore.js')
const { default: MysHygApi } = await import('../dist/lib/mysapi.js')

const origFetch = globalThis.fetch
const mockJson = (data, status = 200) =>
  new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'content-type': 'application/json' },
  })

before(() => {
  settings.initCfg()
  // 测试期间禁用外部网络源，确保离线确定性走 local/mock 适配器
  sourceManager.setSourceEnabled('xbgd', false)
  miyousheAdapter.resetClient()

  // 为 siteApi 请求提供离线确定性 mock
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url)
    const method = (init.method || 'GET').toUpperCase()
    if (method === 'POST') {
      if (u.includes('/ai/chat') || u.includes('/qa')) {
        return mockJson({ answer: '树胶属于基础建造材料，前期不建议出售。' })
      }
      return mockJson({ id: 'mock-created-1', ok: true })
    }
    if (u.includes('/tickets?type=vegetable_price')) {
      return mockJson({
        tickets: [
          { id: 'v1', title: '番茄 168 碎星币', content: '番茄高价', author_name: '云果' },
        ],
      })
    }
    if (u.includes('/vegetable-preset') || u.includes('/veg-preset')) {
      return mockJson({ crops: ['番茄', '土豆', '胡萝卜'] })
    }
    if (u.includes('/team')) {
      return mockJson({
        items: [
          { id: 't1', title: '晚八点钓鱼', game: '啊咪啦牌', max_players: 4, member_count: 1, author_name: '云果' },
        ],
      })
    }
    if (u.includes('/invites')) {
      return mockJson({
        activities: [{ key: 'star_gift', label: '星礼互助' }],
        items: [{ id: 'i1', activity: 'star_gift', code: 'AB12CD34', pinned: true, url: 'https://planet.mihoyo.com/?shareCode=AB12CD34' }],
      })
    }
    if (u.includes('/shop/shop/items')) {
      return mockJson({
        items: [{ id: 's1', item_name: '竹笋', author_name: '云果', star_code: 'XBGD1234', likes: 3 }],
      })
    }
    if (u.includes('/shop/consignment/items')) {
      return mockJson({
        items: [{ id: 'c1', item_name: '笋', price: 50, item_count: 10, author_name: '云果', star_code: 'XBGD1234' }],
      })
    }
    if (u.includes('/shop/wanted/items')) {
      return mockJson({
        items: [{ id: 'w1', item_name: '树胶', item_count: 5, author_name: '云果', star_code: 'XBGD1234' }],
      })
    }
    if (u.includes('/featured-flowers')) {
      return mockJson({ items: [{ id: 'f1', flower: '向日葵', star_code: 'XBGD1234', author_uid: '1000001' }] })
    }
    if (u.includes('/activities')) {
      return mockJson({
        items: [{ id: 'a1', title: '公测前瞻活动', start_time: '2026-12-04 10:00', end_time: '2026-12-10 23:59' }],
      })
    }
    if (u.includes('/planet-share')) {
      return mockJson({
        items: [{ id: 'p1', title: '迷宫花园', uploaderName: '云果', originalUrl: 'https://example.com/p1.png' }],
      })
    }
    return mockJson({ items: [] })
  }
})

after(async () => {
  globalThis.fetch = origFetch
  await settings.closeWatchers()
  cleanTestRuntimeData(rootDir)
})

test('F0 Help renders dynamic registered modules and disclaimer', async () => {
  const e = createMockEvent({ msg: 'p帮助' })
  await dispatchApp(Help, e)
  assert.equal(e._renders.length, 1)
  const titles = e._renders[0].payload.helpData.map(m => m.title)
  for (const expected of ['个人账号', '星谷图鉴', '星谷交易', '星谷社区']) {
    assert.ok(titles.includes(expected), `Expected help module ${expected}`)
  }
  assert.match(e._renders[0].payload.sys.disclaimer, /非官方/)
})

test('F1 Account bind, update, switch, myInfo, query.others enforcement, and unbind', async () => {
  const e1 = createMockEvent({ msg: 'p绑定 云果 1000001 ab12cd34', user_id: 111111 })
  await dispatchApp(Account, e1)
  assert.equal(e1._renders.length, 1)
  assert.equal(e1._renders[0].payload.sections[0].rows.find(r => r.label === '星空码')?.value, 'AB12CD34')

  const eUpd = createMockEvent({ msg: 'p更新 云果 1000001 XYZ98765', user_id: 111111 })
  await dispatchApp(Account, eUpd)
  assert.equal(eUpd._renders.length, 1)
  assert.equal(eUpd._renders[0].payload.sections[0].rows.find(r => r.label === '星空码')?.value, 'XYZ98765')

  const eSw = createMockEvent({ msg: 'p切换 1000001', user_id: 111111 })
  await dispatchApp(Account, eSw)
  assert.match(eSw._replies[0], /已切换到/)

  settings.setSingleConfig('config', 'query', { others: false })
  const eOther = createMockEvent({ msg: 'p我的', user_id: 222222, at: 111111 })
  await dispatchApp(Account, eOther)
  assert.match(eOther._replies[0], /关闭查询他人信息/)

  settings.setSingleConfig('config', 'query', { others: true })
  const eOtherOk = createMockEvent({ msg: 'p我的', user_id: 222222, at: 111111 })
  await dispatchApp(Account, eOtherOk)
  assert.equal(eOtherOk._renders.length, 1)

  // 额外绑定一个账号并解绑测试
  await dispatchApp(Account, createMockEvent({ msg: 'p绑定 绵朵莉 1000002 STAR2222', user_id: 111111 }))
  const eUnbind = createMockEvent({ msg: 'p解绑 1000002', user_id: 111111 })
  await dispatchApp(Account, eUnbind)
  assert.match(eUnbind._replies[0], /已解绑/)
})

test('optional game names stay scoped to the UID and community posts use nicknames before UID', async () => {
  const user_id = 111114
  const uid = '100000001'
  const event = msg => createMockEvent({ msg, user_id, card: '群名片', nickname: 'QQ昵称' })
  const bind = event(`p绑定 ${uid} ab12cd34`)
  await dispatchApp(Account, bind)
  assert.equal(bind._renders[0].payload.subtitle, `UID ${uid}`)
  const current = () => loadStore()[user_id].bindings[uid]
  assert.equal(current().gameName, '')
  assert.equal(current().starCode, 'AB12CD34')
  const shop = new Shop()
  shop.e = event('p商店 发布 竹笋')
  shop.e.sender.card = '当前群名片'
  assert.equal((await shop.requireBind()).gameName, '群名片')
  const store = loadStore()
  store[user_id].bindings[uid].nickname = ''
  saveStore(store)
  assert.equal((await shop.requireBind()).gameName, '当前群名片')
  shop.e.sender.card = '  '
  assert.equal((await shop.requireBind()).gameName, 'QQ昵称')
  shop.e.sender.nickname = ''
  assert.equal((await shop.requireBind()).gameName, `UID ${uid}`)
  assert.equal(current().gameName, '')

  await dispatchApp(Account, event(`p更新 云 果 ${uid} STAR0001`))
  assert.equal((await shop.requireBind()).gameName, '云 果')
  await dispatchApp(Account, event('p绑定 100000002 STAR0002'))
  assert.equal(loadStore()[user_id].bindings['100000002'].gameName, '')
  await dispatchApp(Account, event(`p更新 ${uid} star0003`))
  assert.equal(current().gameName, '云 果')
  assert.equal(current().starCode, 'STAR0003')
  await dispatchApp(Account, event(`p绑定 ${uid} STAR0004`))
  assert.equal(current().gameName, '云 果')
  assert.equal(await dispatchApp(Account, event('p更新')), false)
  assert.equal(await dispatchApp(Account, event(`p绑定 ${uid}`)), false)
  assert.equal(await dispatchApp(Account, event('p绑定ck test')), false)
})

test('account switching points to genshin UID commands only when star roles are supported', async () => {
  const user_id = 111112
  const uid = '1000003'
  const otherUid = '1000004'
  const event = (msg, user) => createMockEvent({ msg, user_id, user })
  await dispatchApp(Account, event(`p绑定 本地一 ${uid} LOCAL001`))
  await dispatchApp(Account, event(`p绑定 本地二 ${otherUid} LOCAL002`))

  const shared = { gameKey: game => game, getGameDs: () => ({ uid: '1000005' }) }
  const bind = event(`p绑定 星布角色 ${uid} NEWCODE1`, shared)
  await dispatchApp(Account, bind)
  assert.match(bind._replies[0], /，绑定uid 1000003/)
  assert.equal(loadStore()[user_id].bindings[uid].starCode, 'LOCAL001')

  const remove = event(`p解绑 ${uid}`, shared)
  await dispatchApp(Account, remove)
  assert.match(remove._replies[0], /，uid.*，删除uid1/)
  assert.equal(loadStore()[user_id].bindings[uid].starCode, 'LOCAL001')

  const redirect = event(`p切换 ${uid}`, shared)
  await dispatchApp(Account, redirect)
  assert.match(redirect._replies[0], /1000005.*不会改变/)
  assert.match(redirect._replies[0], /，uid.*，uid1/)
  assert.equal(loadStore()[user_id].active, otherUid)

  const info = event('p我的', shared)
  await dispatchApp(Account, info)
  assert.match(info._renders[0].payload.notice, /，uid1/)
  assert.doesNotMatch(info._renders[0].payload.notice, /p切换/)

  const noRole = { ...shared, getGameDs: () => ({ uid: '' }) }
  const localUid = '1000006'
  const localBind = event(`p绑定 本地三 ${localUid} LOCAL003`, noRole)
  await dispatchApp(Account, localBind)
  assert.match(localBind._renders[0].payload.notice, /，绑定uid 1000006/)
  assert.equal(loadStore()[user_id].bindings[localUid].starCode, 'LOCAL003')
  const localRemove = event(`p解绑 ${localUid}`, noRole)
  await dispatchApp(Account, localRemove)
  assert.match(localRemove._replies[0], /已解绑.*1000006/)
  assert.match(localRemove._replies[0], /，删除uid1/)
  assert.equal(loadStore()[user_id].bindings[localUid], undefined)

  const empty = event(`p切换 ${uid}`, noRole)
  await dispatchApp(Account, empty)
  assert.match(empty._replies[0], /已切换到/)
  assert.match(empty._replies[0], /，绑定uid 1000003/)
  assert.equal(loadStore()[user_id].active, uid)

  const legacy = event(`p切换 ${otherUid}`, { ...shared, gameKey: () => 'gs' })
  await dispatchApp(Account, legacy)
  assert.match(legacy._replies[0], /已切换到/)
  assert.doesNotMatch(legacy._replies[0], /，uid|genshin/)
  assert.equal(loadStore()[user_id].active, otherUid)
})

test('star code management prefers genshin and keeps local updates for older versions or no shared UID', async () => {
  const user_id = 111113
  const uid = '1000007'
  const event = (msg, user) => createMockEvent({ msg, user_id, user })
  await dispatchApp(Account, event(`p绑定 本地 ${uid} LOCAL001`))

  const legacy = { gameKey: game => game, getGameDs: () => ({ uid }) }
  const unexpectedWrite = () => assert.fail('Planet must not write to genshin directly')
  const shared = { ...legacy, setPetStarCode: unexpectedWrite, deletePetStarCode: unexpectedWrite }
  for (const command of ['绑定', '更新']) {
    const redirected = event(`p${command} 星布角色 ${uid} NEWCODE1`, shared)
    await dispatchApp(Account, redirected)
    assert.match(redirected._replies[0], /，绑定星空码 1000007 <星空码>/)
    assert.doesNotMatch(redirected._replies[0], /NEWCODE1/)
    assert.equal(loadStore()[user_id].bindings[uid].starCode, 'LOCAL001')
  }

  const remove = event(`p解绑 ${uid}`, shared)
  await dispatchApp(Account, remove)
  assert.match(remove._replies[0], /，删除星空码 1000007/)
  assert.equal(loadStore()[user_id].bindings[uid].starCode, 'LOCAL001')

  const oldUpdate = event(`p更新 本地 ${uid} LOCAL002`, legacy)
  await dispatchApp(Account, oldUpdate)
  assert.equal(loadStore()[user_id].bindings[uid].starCode, 'LOCAL002')
  assert.doesNotMatch(oldUpdate._renders[0].payload.notice, /，绑定星空码/)

  const noRole = { ...shared, getGameDs: () => ({ uid: '' }) }
  const localUpdate = event(`p更新 本地 ${uid} LOCAL003`, noRole)
  await dispatchApp(Account, localUpdate)
  assert.equal(loadStore()[user_id].bindings[uid].starCode, 'LOCAL003')
  assert.match(localUpdate._renders[0].payload.notice, /，绑定星空码 1000007/)
})

test('F2 Recipe searches by dish name, ingredient reverse lookup, and handles miss', async () => {
  const eName = createMockEvent({ msg: 'p菜谱 和煦花果茶' })
  await dispatchApp(Recipe, eName)
  assert.equal(eName._renders.length, 1)
  assert.equal(eName._renders[0].payload.title, '和煦花果茶')

  const eIng = createMockEvent({ msg: 'p菜谱 笋' })
  await dispatchApp(Recipe, eIng)
  assert.equal(eIng._renders.length, 1)

  const eMiss = createMockEvent({ msg: 'p菜谱 不存在的暗黑料理' })
  await dispatchApp(Recipe, eMiss)
  assert.match(eMiss._replies[0], /菜谱未找到/)
})

test('F3 VegPrice lists tickets and publishes with bound account', async () => {
  const e = createMockEvent({ msg: 'p菜价' })
  await dispatchApp(VegPrice, e)
  assert.equal(e._replies.length, 1)
  assert.match(e._replies[0], /今日菜价/)

  const eImg = createMockEvent({ msg: 'p菜价 图片' })
  await dispatchApp(VegPrice, eImg)
  assert.equal(eImg._renders.length, 1)

  const ePub = createMockEvent({ msg: 'p菜价 发布 120 150 180', user_id: 111111 })
  await dispatchApp(VegPrice, ePub)
  assert.match(ePub._replies[0], /已发布今日菜价到星光小站/)
})

test('F4 Team lists, requires bind for publish, and publishes valid team post', async () => {
  const unbound = createMockEvent({ msg: 'p组队 发布 啊咪啦牌 一起钓鱼 4 12/31 20:00', user_id: 333333 })
  await dispatchApp(Team, unbound)
  assert.match(unbound._replies[0], /先绑定账号/)

  const bound = createMockEvent({ msg: 'p组队 发布 啊咪啦牌 晚八点钓鱼 4 12/31 20:00', user_id: 111111 })
  await dispatchApp(Team, bound)
  assert.match(bound._replies[0], /联机组队已发布/)

  const listEv = createMockEvent({ msg: 'p组队', user_id: 111111 })
  await dispatchApp(Team, listEv)
  assert.equal(listEv._renders.length, 1)
})

test('community actions use the selected genshin UID and only its own star code', async () => {
  const qq = 333334
  const uid = '100193023'
  const otherUid = '100193024'
  const store = loadStore()
  store[qq] = { active: otherUid, bindings: { [otherUid]: { uid: otherUid, gameName: 'Other', starCode: 'OTHERCODE' } } }
  saveStore(store)
  let sharedStarCode = '  '
  const user = {
    getGameDs: game => { assert.equal(game, 'pet'); return { uid } },
    getUidData: (selectedUid, game) => {
      assert.equal(selectedUid, uid)
      assert.equal(game, 'pet')
      return { type: 'reg', get nickname() { assert.fail('Do not read genshin nicknames') }, starCode: sharedStarCode }
    },
  }
  const event = msg => createMockEvent({ msg, user_id: qq, user })
  const requests = []
  const previousFetch = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === 'POST') requests.push({ path: new URL(String(url)).pathname, body: JSON.parse(init.body) })
    return previousFetch(url, init)
  }
  try {
    const join = event('p组队 加入 1')
    await dispatchApp(Team, join)
    assert.match(join._replies[0], /已加入/)
    assert.deepEqual(requests.shift(), { path: '/api/team-up/t1/join', body: { uid, nickname: join.sender.card } })

    const blocked = event('p商店 发布 竹笋')
    await dispatchApp(Shop, blocked)
    assert.match(blocked._replies[0], new RegExp(`p更新 ${uid} <星空码>`))
    const supported = createMockEvent({ msg: 'p商店 发布 竹笋', user_id: qq, user: {
      ...user, setPetStarCode() {}, deletePetStarCode() {},
    } })
    await dispatchApp(Shop, supported)
    assert.match(supported._replies[0], new RegExp(`，绑定星空码 ${uid} <星空码>`))
    assert.doesNotMatch(supported._replies[0], /p更新/)
    assert.equal(requests.length, 0)

    sharedStarCode = ' GSCODE01 '
    await dispatchApp(Shop, event('p商店 发布 竹笋'))
    assert.deepEqual(requests.shift()?.body, { starCode: 'GSCODE01', authorUid: uid, authorName: join.sender.card, itemName: '竹笋' })

    const updated = loadStore()
    updated[qq].bindings[uid] = { uid, gameName: 'Local Name', starCode: 'OWNCODE1' }
    saveStore(updated)

    await dispatchApp(Team, event('p组队 发布 啊咪啦牌 一起钓鱼 4 12/31 20:00'))
    const publish = requests.shift()?.body
    assert.equal(publish?.uid, uid)
    assert.equal(publish?.starCode, 'GSCODE01')
    assert.equal(publish?.nickname, 'Local Name')

    sharedStarCode = ''
    await dispatchApp(Shop, event('p商店 发布 竹笋'))
    assert.deepEqual(requests.shift()?.body, { starCode: 'OWNCODE1', authorUid: uid, authorName: 'Local Name', itemName: '竹笋' })
    assert.equal(loadStore()[qq].active, otherUid)
    assert.equal(loadStore()[qq].bindings[uid].starCode, 'OWNCODE1')
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('F5 Codex, Flower, and Lists render details and category lists', async () => {
  for (const [q, expectedTitle] of [
    ['p图鉴 草鱼', '草鱼'],
    ['p图鉴 和煦花果茶', '和煦花果茶'],
    ['p图鉴 白冰凌花', '白冰凌花'],
    ['p图鉴 瘦小土豆', '瘦小土豆'],
    ['p图鉴 菱纹双纽毛衣', '菱纹双纽毛衣'],
  ]) {
    const ev = createMockEvent({ msg: q })
    await dispatchApp(Codex, ev)
    assert.equal(ev._renders.length, 1, `Expected render for ${q}`)
    assert.equal(ev._renders[0].payload.title, expectedTitle)
  }

  const fl = createMockEvent({ msg: 'p花卉 太阳菊' })
  await dispatchApp(Flower, fl)
  assert.ok(fl._renders.length === 1 || fl._replies.length === 1)

  const ls = createMockEvent({ msg: 'p海洋生物列表' })
  await dispatchApp(Lists, ls)
  assert.equal(ls._renders.length, 1)
})

test('F6 Invite lists codes and shares code to siteApi', async () => {
  const listEv = createMockEvent({ msg: 'p邀请码', user_id: 111111 })
  await dispatchApp(Invite, listEv)
  assert.equal(listEv._replies.length, 1)
  assert.match(listEv._replies[0], /AB12CD34/)

  const shareEv = createMockEvent({ msg: 'p邀请码 AB12CD34', user_id: 111111 })
  await dispatchApp(Invite, shareEv)
  assert.match(shareEv._replies[0], /邀请码已分享到星光小站：AB12CD34/)
})

test('F10 Neighbor, F11 Island, F12 Shop, F13 News, F15 Code, F18 PlanetShare, Activity, Reminder', async () => {
  for (const [AppCls, msg] of [
    [Neighbor, 'p友邻 云果'],
    [Island, 'p星屿列表'],
    [Island, 'p星屿特产 笋'],
    [Shop, 'p商店'],
    [News, 'p资讯'],
    [News, 'p公告'],
    [News, 'p热帖'],
    [News, 'p攻略帖'],
    [Code, 'p兑换码'],
    [PlanetShare, 'p谷地工坊'],
    [Activity, 'p社区活动'],
    [Reminder, 'p提醒'],
  ]) {
    const e = createMockEvent({ msg, user_id: 111111 })
    await dispatchApp(AppCls, e)
    assert.ok(e._renders.length >= 1 || e._replies.length >= 1, `Expected output for ${msg}`)
  }
})

test('F12 Shop renders grouped images by default and falls back to text when rendering fails', async () => {
  const previousFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    const req = new URL(url)
    if (!req.pathname.endsWith('/shop/shop/items')) return previousFetch(url, init)
    calls.push(req.searchParams.get('cursor'))
    assert.equal(req.searchParams.get('limit'), '100')
    if (req.searchParams.has('cursor')) {
      return mockJson({ items: [
        { item_name: '月光桌', star_code: 'BBBB' },
        { item_name: '测试商品0', star_code: 'CCCC' },
        { item_name: '测试商品追加', star_code: 'BBBB' },
      ] })
    }
    return mockJson({ hasMore: true, nextCursor: 'next+/=', items: Array.from({ length: 100 }, (_, i) => ({
      item_name: `测试商品${i}`, star_code: 'AAAA',
    })) })
  }
  try {
    const filtered = createMockEvent({ msg: 'p商店 月光桌' })
    await dispatchApp(Shop, filtered)
    assert.deepEqual(filtered._renders[0].payload.groups.map(g => [g.label, g.items.map(i => i.name)]), [['星空码 BBBB', ['月光桌']]])
    assert.deepEqual(filtered._replies, ['[IMAGE:datalist/index.html]'])
    assert.deepEqual(calls, [null, 'next+/='])

    const first = createMockEvent({ msg: 'p商店', adapter: 'QQBot' })
    await dispatchApp(Shop, first)
    assert.equal(first._renders.length, 1)
    const payload = first._renders[0].payload
    assert.equal(payload.compact, true)
    assert.equal(payload.groups[0].items.length, 100)
    assert.match(payload.subtitle, /第 1\/2 页 · 共 102 件/)
    const button = first._replies[0][1].data[0][0]
    assert.equal(button.callback, '#星布谷地商店 2')
    assert.equal(Object.hasOwn(button, 'permission'), false)

    const second = createMockEvent({ msg: button.callback })
    await dispatchApp(Shop, second)
    assert.deepEqual(second._renders[0].payload.groups.map(g => [g.label, g.items.map(i => i.name).sort()]), [['星空码 BBBB', ['月光桌', '测试商品追加']]])

    const filteredFirst = createMockEvent({ msg: 'p商店 测试商品', adapter: 'QQBot' })
    await dispatchApp(Shop, filteredFirst)
    const filteredButton = filteredFirst._replies[0][1].data[0][0]
    assert.equal(filteredButton.callback, '#星布谷地商店 2 测试商品')
    const filteredPage = createMockEvent({ msg: filteredButton.callback })
    await dispatchApp(Shop, filteredPage)
    assert.deepEqual(filteredPage._renders[0].payload.groups.map(g => [g.label, g.items.map(i => i.name)]), [['星空码 BBBB', ['测试商品追加']]])

    const fallback = createMockEvent({ msg: 'p商店' })
    fallback.runtime.render = async () => { throw new Error('mock render failure') }
    await dispatchApp(Shop, fallback)
    assert.match(fallback._replies[0], /星空码 AAAA\n· 测试商品/)
    assert.doesNotMatch(fallback._replies[0], /月光桌/)

    const noRuntime = createMockEvent({ msg: 'p商店 2', noRuntime: true })
    await dispatchApp(Shop, noRuntime)
    assert.match(noRuntime._replies[0], /星空码 BBBB\n/)
    assert.match(noRuntime._replies[0], /· 月光桌/)

    globalThis.fetch = async (url, init) => String(url).includes('/shop/shop/items')
      ? mockJson({ items: [] })
      : previousFetch(url, init)
    const flowers = createMockEvent({ msg: 'p商店 向日葵' })
    await dispatchApp(Shop, flowers)
    assert.equal(flowers._renders[0].payload.title, '花卉种子 · 向日葵')
    assert.deepEqual(flowers._replies, ['[IMAGE:datalist/index.html]'])
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('F12 Shop batch publish requires binding and reports partial failure', async () => {
  const previousFetch = globalThis.fetch
  const posted = []
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('/shop/shop/items') || init?.method !== 'POST') return previousFetch(url, init)
    const { itemName } = JSON.parse(init.body)
    posted.push(itemName)
    return itemName === '木桌' ? mockJson({}, 400) : mockJson({ id: 'shop-created' })
  }
  try {
    const unbound = createMockEvent({ msg: 'p商店 发布 竹笋 木桌', user_id: 98765 })
    await dispatchApp(Shop, unbound)
    assert.match(unbound._replies[0], /先绑定账号/)
    assert.deepEqual(posted, [])

    const user_id = 654321
    await dispatchApp(Account, createMockEvent({ msg: 'p绑定 云果 1000001 ABCD1234', user_id }))
    const batch = createMockEvent({ msg: 'p商店 发布 竹笋  木桌 树胶', user_id })
    await dispatchApp(Shop, batch)
    assert.deepEqual(posted, ['竹笋', '木桌', '树胶'])
    assert.match(batch._replies[0], /成功 2 件，失败 1 件/)
    assert.match(batch._replies[0], /失败：\n· 木桌（/)
  } finally {
    globalThis.fetch = previousFetch
  }
})

test('F8 Trade requires bind for publish and lists consignment/wanted', async () => {
  const unbound = createMockEvent({ msg: 'p寄售 发布 笋 10 50', user_id: 333333 })
  await dispatchApp(Trade, unbound)
  assert.match(unbound._replies[0], /先绑定账号/)

  const ok = createMockEvent({ msg: 'p寄售 发布 笋 10 50', user_id: 111111 })
  await dispatchApp(Trade, ok)
  assert.match(ok._replies[0], /寄售已发布到星光小站/)

  const wanted = createMockEvent({ msg: 'p求购 发布 树胶 5', user_id: 111111 })
  await dispatchApp(Trade, wanted)
  assert.match(wanted._replies[0], /求购已发布到星光小站/)

  const listEv = createMockEvent({ msg: 'p寄售', user_id: 111111 })
  await dispatchApp(Trade, listEv)
  assert.equal(listEv._replies.length, 1)
  assert.match(listEv._replies[0], /XBGD1234/)
})

test('F9 Ranking requires bind, image, and catchCount before submitting', async () => {
  const rNoImg = createMockEvent({ msg: 'p排行 提交 草鱼 65.5 3', user_id: 111111 })
  await dispatchApp(Ranking, rNoImg)
  assert.match(rNoImg._replies[0], /截图图片/)

  const rNoCount = createMockEvent({
    msg: 'p排行 提交 草鱼 65.5',
    user_id: 111111,
    img: ['https://example.com/fish.png'],
  })
  await dispatchApp(Ranking, rNoCount)
  assert.match(rNoCount._replies[0], /捕获次数/)

  const r1 = createMockEvent({
    msg: 'p排行 提交 草鱼 65.5 3',
    user_id: 111111,
    img: ['https://example.com/fish.png'],
  })
  await dispatchApp(Ranking, r1)
  assert.match(r1._replies[0], /捕获 3 次/)
})

test('F21 Ask queries siteApi QA helper', async () => {
  const hit = createMockEvent({ msg: 'p智能问答 树胶能卖吗' })
  await dispatchApp(Ask, hit)
  assert.ok(hit._replies.length >= 2)
  assert.match(hit._replies[1], /星光小站 · 星谷互助问答/)
})

test('MysQuery binds cookie, queries profile/record card, and executes daily sign', async () => {
  let signed = false
  setMysApiFactory((uid, cookie = '') => new MysHygApi(uid, cookie, {
    fetcher: async url => {
      if (url.includes('getUserGameRolesByCookie')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              {
                game_biz: 'hyg_cn',
                region: 'prod_gf_cn',
                region_name: '官方服',
                game_uid: '1008601',
                nickname: '春哥',
                level: 12,
                is_chosen: true,
              },
            ],
          },
        }
      }
      if (url.includes('getGameRecordCard')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              {
                game_id: 10,
                game_role_id: '1008601',
                nickname: '春哥',
                region: 'prod_gf_cn',
                region_name: '官方服',
                level: 12,
                is_public: true,
                data: [
                  { name: '入住天数', value: '1' },
                  { name: '入住友邻数', value: '0' },
                  { name: '万象收藏完成度', value: '1.1 %' },
                  { name: '房屋评分', value: '0' },
                ],
              },
            ],
          },
        }
      }
      if (url.includes('/event/game_record_hyg/api/hyg/index')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            codex: {
              codex_score: '270',
              total_progress: { cur: '26', total: '2283', percent: 1.1 },
              list: [
                { id: 1, name: '动物', cur: '0', total: '269' },
                { id: 2, name: '植物', cur: '2', total: '202' },
                { id: 3, name: '食物', cur: '0', total: '157' },
                { id: 4, name: '家具', cur: '0', total: '953' },
                { id: 5, name: '服饰', cur: '24', total: '686' },
                { id: 6, name: '材料', cur: '0', total: '16' },
              ],
            },
          },
        }
      }
      if (url.includes('/event/game_record_hyg/api/hyg/role/basicInfo')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            nickname: '春哥',
            region: 'prod_gf_cn',
            planet_tree_level: 1,
            galaxy_name: '塔法',
          },
        }
      }
      if (url.includes('getUserFullInfo')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            user_info: {
              uid: '378227988',
              nickname: '春哥',
              introduce: '星布谷地开服测试',
              avatar_url: 'https://img-static.mihoyo.com/avatar.png',
              level_exps: [{ game_id: 10, level: 5, exp: 200 }],
              achieve: { like_num: '12', followed_cnt: '34', post_num: '2' },
            },
          },
        }
      }
      if (url.includes('event/luna/info')) {
        return {
          retcode: 0,
          message: 'OK',
          data: { total_sign_day: signed ? 1 : 0, is_sign: signed, sign_cnt_missed: 0 },
        }
      }
      if (url.includes('event/luna/sign')) {
        signed = true
        return { retcode: 0, message: 'OK', data: { code: '' } }
      }
      if (url.includes('event/luna/home')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            month: 12,
            awards: [
              { name: '和煦花果茶', cnt: 1, icon: 'https://example.com/tea.png' },
              { name: '碎石', cnt: 5, icon: 'https://example.com/stone.png' },
            ],
          },
        }
      }
      return { retcode: 0, message: 'OK', data: {} }
    },
  }))

  try {
    const bindEv = createMockEvent({
      msg: 'p绑定ck ltuid_v2=378227988; cookie_token_v2=test_token',
      user_id: 888888,
      isGroup: false,
    })
    await dispatchApp(MysQuery, bindEv)
    assert.equal(bindEv._renders.length, 1)
    assert.equal(bindEv._renders[0].tplPath, 'card/index.html')
    assert.match(bindEv._renders[0].payload.subtitle, /春哥 · UID 1008601/)

    const profEv = createMockEvent({ msg: 'p资料', user_id: 888888 })
    await dispatchApp(MysQuery, profEv)
    assert.equal(profEv._renders.length, 1)
    assert.equal(profEv._renders[0].tplPath, 'mysProfile/index.html')
    assert.equal(profEv._renders[0].payload.galaxyName, '塔法星系')
    assert.equal(profEv._renders[0].payload.collectionSummary.score, '270')
    assert.equal(profEv._renders[0].payload.collectionSummary.collected, '26/2283')
    assert.equal(profEv._renders[0].payload.collectionSummary.rate, '1.1%')
    assert.equal(profEv._renders[0].payload.categoryStats.length, 6)
    assert.equal(profEv._renders[0].payload.cardStats.length, 4)
    assert.deepEqual(profEv._renders[0].payload.cardStats.map(s => s.name), ['已入住', '入住友邻数', '露卡树', '房屋评分'])
    assert.equal(profEv._renders[0].payload.cardStats[0].value, '1天')
    assert.equal(profEv._renders[0].payload.cardStats[2].value, '1级')
    assert.equal(profEv._renders[0].payload.role.uid, '1008601')

    const signEv = createMockEvent({ msg: 'p签到', user_id: 888888 })
    await dispatchApp(MysQuery, signEv)
    assert.equal(signEv._renders.length, 1)
    assert.equal(signEv._renders[0].tplPath, 'mysSign/index.html')
    assert.equal(signEv._renders[0].payload.justSigned, true)
    assert.equal(signEv._renders[0].payload.totalSigned, 1)

    const calEv = createMockEvent({ msg: 'p签到奖励', user_id: 999999 })
    await dispatchApp(MysQuery, calEv)
    assert.equal(calEv._renders.length, 1)
    assert.equal(calEv._renders[0].tplPath, 'mysSign/index.html')

    const unbindEv = createMockEvent({ msg: 'p解绑ck', user_id: 888888 })
    await dispatchApp(MysQuery, unbindEv)
    assert.match(unbindEv._replies[0], /已解除当前 QQ 的米游社 Cookie 绑定/)

    const sharedCkEv = createMockEvent({
      msg: 'p名片',
      user_id: 777777,
      user: {
        mysUsers: {
          '378227988': {
            ltuid: '378227988',
            ck: 'ltuid_v2=378227988; cookie_token_v2=shared_token',
            device: 'shared-device-id',
          },
        },
      },
    })
    await dispatchApp(MysQuery, sharedCkEv)
    assert.equal(sharedCkEv._renders.length, 1)
    assert.equal(sharedCkEv._renders[0].tplPath, 'mysProfile/index.html')
    assert.equal(sharedCkEv._renders[0].payload.role.uid, '1008601')
  } finally {
    setMysApiFactory(null)
  }
})

test('Code redeems a single cdkey and batch-redeems all compatible active codes with Redis cache', async () => {
  const calledCodes = []
  const redisMap = new Map()
  const origRedis = globalThis.redis
  globalThis.redis = {
    get: async key => redisMap.get(key) ?? null,
    set: async (key, val) => { redisMap.set(key, val) },
  }
  setRedeemBatchDelayMs(0)
  setMysApiFactory((uid, cookie, option = {}) => new MysHygApi(uid, cookie, {
    ...option,
    fetcher: async (url, init = {}) => {
      if (url.includes('getUserGameRolesByCookie')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              { game_biz: 'hyg_cn', region: 'prod_gf_cn', region_name: '星海官服', game_uid: '100193020', nickname: '春哥', level: 3, is_chosen: true },
            ],
          },
        }
      }
      if (url.includes('webExchangeCdkeyRisk') || url.includes('webExchangeCdkey')) {
        const body = init.body ? JSON.parse(init.body) : {}
        const cdkey = body.cdkey || new URL(url).searchParams.get('cdkey') || ''
        calledCodes.push(cdkey)
        if (cdkey === 'XBGD1204') {
          return { retcode: -2017, message: '兑换码已被使用', data: null }
        }
        if (cdkey === 'XBGD1204CC') {
          return { retcode: -2001, message: '兑换码已过期', data: null }
        }
        return { retcode: 0, message: 'OK', data: { msg: '兑换成功，请前往游戏内邮箱领取' } }
      }
      return { retcode: 0, message: 'OK', data: {} }
    },
  }))

  const sharedUser = {
    mysUsers: {
      '378227988': {
        ltuid: '378227988',
        ck: 'ltuid_v2=378227988; cookie_token_v2=shared_token',
      },
    },
  }

  try {
    const hintEv = createMockEvent({ msg: 'p兑换码使用', user_id: 666666, user: sharedUser })
    await dispatchApp(Code, hintEv)
    assert.match(hintEv._replies[0], /用法：p兑换码使用/)

    const singleEv = createMockEvent({ msg: 'p兑换码使用 XBGD1204', user_id: 666666, user: sharedUser })
    await dispatchApp(Code, singleEv)
    assert.match(singleEv._replies[0], /已使用/)
    assert.match(singleEv._replies[0], /兑换码已被使用/)

    // 单码已使用会被缓存到 PLANET:CDKEY:100193020:USED，一键兑换自动跳过
    calledCodes.length = 0
    const batchEv = createMockEvent({ msg: 'p一键兑换', user_id: 666666, user: sharedUser })
    await dispatchApp(Code, batchEv)
    assert.ok(batchEv._replies.length >= 1)
    assert.match(batchEv._replies[0], /开始一键兑换，本次需请求 10 个兑换码（已跳过 1 个已兑换缓存）/)
    assert.equal(batchEv._renders.length, 1)
    assert.equal(batchEv._renders[0].tplPath, 'card/index.html')
    assert.equal(batchEv._renders[0].payload.title, '星布谷地 · 一键兑换结果')
    assert.ok(!calledCodes.includes('XBGD1204'))
    assert.ok(!calledCodes.includes('PTPL1204'))
    assert.equal(batchEv._renders[0].payload.sections.length, 2)
    assert.match(batchEv._renders[0].payload.sections[0].badge, /成功 9 个/)
    assert.equal(batchEv._renders[0].payload.sections[1].title, '已跳过（非当前区服）')

    const cachedRaw = redisMap.get('PLANET:CDKEY:100193020:USED')
    assert.ok(cachedRaw)
    const cachedList = JSON.parse(cachedRaw)
    assert.ok(cachedList.includes('XBGD1204'))
    assert.ok(cachedList.includes('XBGD4399ICON'))
    assert.ok(!cachedList.includes('XBGD1204CC'))

    // 再次一键兑换时，9 个成功 + 1 个已使用全走缓存跳过，仅请求过期的 XBGD1204CC
    calledCodes.length = 0
    const batchEv2 = createMockEvent({ msg: 'p一键兑换', user_id: 666666, user: sharedUser })
    await dispatchApp(Code, batchEv2)
    assert.deepEqual(calledCodes, ['XBGD1204CC'])
    assert.match(batchEv2._replies[0], /本次需请求 1 个兑换码（已跳过 10 个已兑换缓存）/)
  } finally {
    globalThis.redis = origRedis
    setMysApiFactory(null)
    setRedeemBatchDelayMs(6000)
  }
})


test('MysQuery and both redeem commands prefer the selected genshin role and its owning CK', async () => {
  const qq = 777778
  const uid = '700193020'
  const localUid = '100193020'
  const region = 'prod_official_eu'
  const wrongCk = 'ltuid=123456; cookie_token=other'
  const owningCk = 'ltuid=234567; cookie_token=owner'
  const device = 'owner-device'
  const store = loadStore()
  store[qq] = { active: localUid, bindings: { [localUid]: { uid: localUid } }, mys: { cookie: wrongCk } }
  saveStore(store)
  const requests = []
  const event = {
    user_id: qq,
    user: {
      getGameDs: game => { assert.equal(game, 'pet'); return { uid } },
      getUidData: (id, game) => {
        assert.equal(id, uid)
        assert.equal(game, 'pet')
        return { ltuid: '234567', get nickname() { assert.fail('Do not read genshin nicknames') } }
      },
      mysUsers: {
        123456: { ck: wrongCk, uids: { pet: [localUid] } },
        234567: { ck: owningCk, device, uids: { pet: [uid] } },
      },
    },
  }
  setRedeemBatchDelayMs(0)
  setMysApiFactory((apiUid, cookie, opts) => new MysHygApi(apiUid, cookie, {
    ...opts,
    fetcher: async (url, init = {}) => {
      requests.push({ apiUid, cookie, opts, url, init })
      let data = {}
      if (url.includes('getUserGameRolesByCookie')) data = { list: [{ game_uid: localUid, is_chosen: true }, { game_uid: uid, region, nickname: 'Selected' }] }
      else if (url.includes('getGameRecordCard')) data = { list: [{ game_id: 10, game_role_id: localUid, data: [{ name: '入住天数', value: '777' }] }] }
      else if (url.includes('/info')) data = { is_sign: true, total_sign_day: 2 }
      return { retcode: 0, data }
    },
  }))

  try {
    const profile = createMockEvent({ ...event, msg: 'p名片' })
    await dispatchApp(MysQuery, profile)
    assert.equal(profile._renders[0].payload.role.uid, uid)
    assert.equal(profile._renders[0].payload.role.nickname, 'Selected')
    assert.ok(profile._renders[0].payload.cardStats.every(stat => !stat.value.includes('777')))

    for (const msg of ['p签到', 'p签到奖励']) {
      const sign = createMockEvent({ ...event, msg })
      await dispatchApp(MysQuery, sign)
      assert.match(sign._renders[0].payload.subtitle, new RegExp(uid))
      assert.equal(sign._renders[0].payload.totalSigned, 2)
    }
    assert.ok(requests.some(r => r.url.includes('/event/luna/hyg/os/info')))

    for (const msg of ['p兑换码使用 PTPL1204', 'p一键兑换']) {
      const before = requests.length
      await dispatchApp(Code, createMockEvent({ ...event, msg }))
      assert.ok(requests.slice(before).some(r => r.url.includes('hyg-sdk-os') && JSON.parse(r.init.body).uid === uid))
    }
    assert.ok(requests.every(r => r.apiUid === uid && r.cookie === owningCk && r.opts.device === device))
  } finally {
    setMysApiFactory(null)
    setRedeemBatchDelayMs(6000)
  }
})

test('a selected manual genshin UID constrains Cookie fallback, even when Planet active UID differs', async () => {
  const qq = 777781
  const uid = '100999997'
  const otherUid = '100999998'
  const ck = 'ltuid=345679; cookie_token=local'
  const store = loadStore()
  store[qq] = { active: otherUid, bindings: { [otherUid]: { uid: otherUid } }, mys: { cookie: ck } }
  saveStore(store)
  const event = { user_id: qq, user: {
    gameKey: game => game,
    getGameDs: () => ({ uid }),
    getUidData: () => ({ type: 'reg' }),
  } }
  let owned = false
  const requests = []
  setMysApiFactory((apiUid, cookie, opts) => new MysHygApi(apiUid, cookie, {
    ...opts,
    fetcher: async url => {
      requests.push({ apiUid, cookie, url })
      assert.match(url, /getUserGameRolesByCookie/)
      return { retcode: 0, data: { list: [
        { game_uid: otherUid, is_chosen: true },
        ...(owned ? [{ game_uid: uid, region: 'prod_gf_cn' }] : []),
      ] } }
    },
  }))
  try {
    assert.equal((await resolveHygUserContext(event, String(qq))).ok, false)
    const sign = createMockEvent({ ...event, msg: 'p签到' })
    await dispatchApp(MysQuery, sign)
    assert.match(sign._replies[0], new RegExp(`UID ${uid}.*Cookie`))
    owned = true
    const ctx = await resolveHygUserContext(event, String(qq))
    assert.equal(ctx.ok, true)
    assert.equal(ctx.uid, uid)
    assert.equal(ctx.cookie, ck)
    assert.ok(requests.every(r => r.apiUid === uid && r.cookie === ck))
  } finally {
    setMysApiFactory(null)
  }
})

test('Planet Cookie binding preserves old credentials on errors, distinguishes empty roles, and discovers global roles', async () => {
  const qq = 777782
  const oldCookie = 'ltuid=345680; cookie_token=old'
  const newCookie = 'ltuid=345681; cookie_token=new'
  const store = loadStore()
  store[qq] = { active: '', bindings: {}, mys: { cookie: oldCookie, region: 'prod_gf_cn' } }
  saveStore(store)
  let mode = 'error'
  const probes = []
  setMysApiFactory((uid, cookie, opts) => ({
    server: opts.server,
    async getUserGameRoles() {
      probes.push(opts.server)
      if (mode === 'error') {
        if (opts.server === 'prod_gf_cn') throw new Error('upstream failure')
        return { retcode: -100, data: { list: [] } }
      }
      const list = mode === 'global' && opts.server !== 'prod_gf_cn'
        ? [{ game_uid: '800999996', region: 'prod_official_asia', is_chosen: true }] : []
      return { retcode: 0, data: { list } }
    },
  }))
  const bind = async () => {
    const e = createMockEvent({ msg: `p绑定ck ${newCookie}`, user_id: qq, isGroup: false })
    await dispatchApp(MysQuery, e)
    return e
  }
  try {
    const failed = await bind()
    assert.match(failed._replies[0], /未修改原有绑定/)
    assert.equal(loadStore()[qq].mys.cookie, oldCookie)
    mode = 'empty'
    const empty = await bind()
    assert.match(JSON.stringify(empty._renders[0].payload), /未检测到星布谷地角色/)
    assert.equal(loadStore()[qq].mys.cookie, newCookie)
    assert.equal(loadStore()[qq].mys.region, undefined)

    mode = 'global'
    probes.length = 0
    const ctx = await resolveHygUserContext({ user_id: qq, user: { gameKey: () => 'gs' } }, String(qq))
    assert.equal(ctx.ok, true)
    assert.equal(ctx.uid, '800999996')
    assert.deepEqual(probes, ['prod_gf_cn', 'prod_official_asia'])
    await bind()
    assert.equal(loadStore()[qq].active, '800999996')
  } finally {
    setMysApiFactory(null)
  }
})

test('third-party profiles use the target binding, while explicit public lookup stays unauthenticated', async () => {
  const qq = 777783
  const target = 777784
  const uid = '100999995'
  const ck = 'ltuid=345682; cookie_token=target'
  const store = loadStore()
  store[target] = { active: uid, bindings: { [uid]: { uid } }, mys: { cookie: ck } }
  saveStore(store)
  const calls = []
  setMysApiFactory((apiUid, cookie) => {
    calls.push({ apiUid, cookie })
    return {
      async getBbsUserFullInfo(id) {
        assert.equal(id, '345682')
        return { data: { user_info: { nickname: '公开昵称' } } }
      },
      async getUserGameRoles() {
        return { retcode: 0, data: { list: [{ game_uid: uid, nickname: '目标角色' }] } }
      },
      async getGameRecordCard() { return { data: { list: [] } } },
      async getHygIndex() { return {} },
      async getHygRoleBasicInfo() { return {} },
    }
  })
  try {
    const at = createMockEvent({ msg: 'p资料', user_id: qq, at: target, isMaster: true, user: {
      gameKey() { assert.fail('must not resolve the sender’s role for a third-party lookup') },
    } })
    await dispatchApp(MysQuery, at)
    assert.equal(at._renders[0].payload.role.uid, uid)
    assert.ok(calls.length && calls.every(c => c.apiUid === uid && c.cookie === ck))
    calls.length = 0
    const explicit = createMockEvent({ msg: 'p资料 345682', user_id: qq })
    await dispatchApp(MysQuery, explicit)
    assert.deepEqual(calls, [{ apiUid: '0', cookie: '' }])
    assert.equal(explicit._renders[0].payload.sourceLabel, '米游社公开资料')
  } finally {
    setMysApiFactory(null)
  }
})

test('HygUserContext validates local UID ownership and rejects unrelated cookies', async () => {
  const qq = 777779
  const uid = '100999999'
  const localCk = 'ltuid=345678; cookie_token=local'
  const unrelatedCk = 'ltuid=456789; cookie_token=unrelated'
  const store = loadStore()
  store[qq] = { active: uid, bindings: { [uid]: { uid } }, mys: { cookie: localCk } }
  saveStore(store)
  const event = {
    user_id: qq,
    user: { getUid: () => uid, getMysUser: () => ({ ck: unrelatedCk }), mysUsers: { other: { ck: unrelatedCk } } },
  }
  let owned = true
  const checked = []
  setMysApiFactory((apiUid, cookie, opts) => new MysHygApi(apiUid, cookie, {
    ...opts,
    fetcher: async url => {
      assert.ok(url.includes('getUserGameRolesByCookie'), 'must not sign with an unrelated CK')
      checked.push(cookie)
      return { retcode: 0, data: { list: [{ game_uid: cookie === localCk && owned ? uid : '100111111', is_chosen: true }] } }
    },
  }))
  try {
    const ctx = await resolveHygUserContext(event, String(qq))
    assert.equal(ctx.ok, true)
    assert.equal(ctx.cookie, localCk)
    assert.equal(ctx.uid, uid)
    assert.deepEqual(checked, [localCk])
    owned = false
    checked.length = 0
    assert.equal((await resolveHygUserContext(event, String(qq))).ok, false)
    assert.deepEqual(checked, [localCk, unrelatedCk])
  } finally {
    setMysApiFactory(null)
  }
})

test('Code merges holyfox API codes with local codes in parallel and redeems the union', async () => {
  const prevFetch = globalThis.fetch
  const calledCodes = []
  setRedeemBatchDelayMs(0)
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('petiti-planet.holyfox.net/api/codes')) {
      return new Response(
        JSON.stringify({
          author: 'MortalCat',
          codes: [
            { code: 'XBGD1204', reward: '奇物海哨*10', all_rewards: '', expires_at: '2027-01-03 10:00' },
            { code: 'HANVT5WDAL86', reward: '碎钱*300 足迹*200', all_rewards: '', expires_at: '' },
            { code: 'EXPIRED_HOLYFOX', reward: '旧奖励', all_rewards: '', expires_at: '2020-01-01 00:00' },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    return prevFetch(url, init)
  }

  setMysApiFactory((uid, cookie, option = {}) => new MysHygApi(uid, cookie, {
    ...option,
    fetcher: async (url, init = {}) => {
      if (url.includes('getUserGameRolesByCookie')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              { game_biz: 'hyg_cn', region: 'prod_gf_cn', region_name: '星海官服', game_uid: '100193099', nickname: '测试号', level: 3, is_chosen: true },
            ],
          },
        }
      }
      if (url.includes('webExchangeCdkeyRisk') || url.includes('webExchangeCdkey')) {
        const body = init.body ? JSON.parse(init.body) : {}
        const cdkey = body.cdkey || new URL(url).searchParams.get('cdkey') || ''
        calledCodes.push(cdkey)
        return { retcode: 0, message: 'OK', data: { msg: '兑换成功' } }
      }
      return { retcode: 0, message: 'OK', data: {} }
    },
  }))

  const sharedUser = {
    mysUsers: {
      '378227999': {
        ltuid: '378227999',
        ck: 'ltuid_v2=378227999; cookie_token_v2=shared_token',
      },
    },
  }

  try {
    const queryEv = createMockEvent({ msg: 'p兑换码', user_id: 666677 })
    await dispatchApp(Code, queryEv)
    assert.equal(queryEv._renders.length, 1)
    const titles = queryEv._renders[0].payload.sections.map(s => s.title)
    assert.ok(titles.includes('HANVT5WDAL86'))
    assert.ok(!titles.includes('EXPIRED_HOLYFOX'))

    const batchEv = createMockEvent({ msg: 'p一键兑换', user_id: 666677, user: sharedUser })
    await dispatchApp(Code, batchEv)
    assert.ok(calledCodes.includes('HANVT5WDAL86'), 'should redeem code from holyfox API')
    assert.ok(calledCodes.includes('XBGD1204'), 'should redeem deduplicated code')
    assert.ok(calledCodes.includes('XBGD666'), 'should redeem code from local source')
    assert.ok(!calledCodes.includes('EXPIRED_HOLYFOX'), 'should skip expired code')
    assert.ok(!calledCodes.includes('PTPL1204'), 'should skip non-CN code')
    // 11 CN codes from local + 1 new CN code (HANVT5WDAL86) from holyfox = 12
    assert.equal(calledCodes.length, 12)
  } finally {
    globalThis.fetch = prevFetch
    setMysApiFactory(null)
    setRedeemBatchDelayMs(6000)
  }
})

test('HygUserContext and p全部兑换 ignore genshin NoteUser when gameKey aliases pet to gs', async () => {
  const qq = 777780
  const gsUid = '261445476'
  const hygUid = '100888999'
  const ck = 'ltuid=378227999; cookie_token=gs_shared_ck'
  const store = loadStore()
  store[qq] = { active: hygUid, bindings: { [hygUid]: { uid: hygUid, gameName: '星布角色', starCode: 'STAR888' } } }
  saveStore(store)

  const genshinAliasedUser = {
    gameKey: () => 'gs',
    getGameDs: () => ({ uid: gsUid }),
    getUid: () => gsUid,
    getUidData: () => ({ ltuid: '378227999', nickname: '原神旅人' }),
    mysUsers: {
      '378227999': {
        ltuid: '378227999',
        ck,
        gameKey: () => 'gs',
        getUids: () => [gsUid],
        uids: { gs: [gsUid] },
      },
    },
  }

  const redeemBodies = []
  setRedeemBatchDelayMs(0)
  setMysApiFactory((apiUid, cookie, opts) => new MysHygApi(apiUid, cookie, {
    ...opts,
    fetcher: async (url, init = {}) => {
      if (url.includes('getUserGameRolesByCookie')) {
        return {
          retcode: 0,
          data: { list: [{ game_uid: hygUid, region: 'prod_gf_cn', nickname: '星布角色', is_chosen: true }] },
        }
      }
      if (url.includes('webExchangeCdkey')) {
        redeemBodies.push(JSON.parse(init.body))
        return { retcode: 0, message: 'OK', data: { msg: '兑换成功' } }
      }
      return { retcode: 0, message: 'OK', data: {} }
    },
  }))

  try {
    const ctx = await resolveHygUserContext({ user_id: qq, user: genshinAliasedUser }, String(qq))
    assert.equal(ctx.ok, true)
    assert.equal(ctx.uid, hygUid)
    assert.notEqual(ctx.uid, gsUid)

    const ev = createMockEvent({ msg: 'p全部兑换', user_id: qq, user: genshinAliasedUser })
    await dispatchApp(Code, ev)
    assert.ok(redeemBodies.length > 0)
    assert.ok(redeemBodies.every(b => b.uid === hygUid))
    assert.match(ev._renders[0].payload.subtitle, new RegExp(hygUid))
    assert.doesNotMatch(ev._renders[0].payload.subtitle, new RegExp(gsUid))
  } finally {
    setMysApiFactory(null)
    setRedeemBatchDelayMs(6000)
  }
})
