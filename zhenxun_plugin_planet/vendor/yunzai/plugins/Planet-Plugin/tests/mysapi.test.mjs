import assert from 'node:assert/strict'
import path from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { cleanTestRuntimeData, setupYunzaiGlobals } from './helpers/mock-yunzai.mjs'

setupYunzaiGlobals()
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
cleanTestRuntimeData(rootDir)

const settings = (await import('../dist/lib/settings.js')).default
const { default: MysHygApi } = await import('../dist/lib/mysapi.js')
const { MysError } = await import('../dist/lib/mysapi/error.js')
const { HYG_GAME_BIZ_CN, HYG_GAME_BIZ_OS, HYG_SERVER_CN } = await import('../dist/lib/mysapi/api.js')
const { HygMiyousheClient, miyousheAdapter } = await import('../dist/lib/sources/adapters/miyoushe.js')

beforeEach(() => {
  settings.initCfg()
})

after(async () => {
  await settings.closeWatchers()
  cleanTestRuntimeData(rootDir)
})

test('MysHygApi infers Petit Planet regions and retains legacy ten-digit mappings', () => {
  const cnApi = new MysHygApi('1000001', 'ltuid_v2=123456; cookie_token_v2=abc')
  assert.equal(cnApi.server, HYG_SERVER_CN)
  assert.equal(cnApi.gameBiz, HYG_GAME_BIZ_CN)
  assert.equal(MysHygApi.getLtuid(cnApi.cookie), '123456')
  assert.equal(new MysHygApi('100193020').server, HYG_SERVER_CN)
  assert.equal(new MysHygApi('80000001').server, HYG_SERVER_CN)

  for (const [uid, server] of [
    [600000001, 'prod_official_us'],
    ['700000001', 'prod_official_eu'],
    ['800000001', 'prod_official_asia'],
    ['900000001', 'prod_official_cht'],
    ['1000000001', 'prod_gf_us'],
    ['1500000001', 'prod_gf_eu'],
    ['1300000001', 'prod_gf_jp'],
    ['1700000001', 'prod_gf_sg'],
  ]) {
    const api = new MysHygApi(uid)
    assert.equal(api.server, server, String(uid))
    assert.equal(api.gameBiz, HYG_GAME_BIZ_OS)
  }

  const explicitApi = new MysHygApi('800000001', '', { server: HYG_SERVER_CN })
  assert.equal(explicitApi.server, HYG_SERVER_CN)
  assert.equal(explicitApi.gameBiz, HYG_GAME_BIZ_CN)
})

test('MysHygApi builds hygUser, getFp, hygAuthKey, and reserved endpoint requests', () => {
  const api = new MysHygApi('1000001', 'ltuid_v2=123456; cookie_token_v2=abc', {
    device: 'test-device-uuid',
  })

  const userReq = api.getUrl('hygUser')
  assert.ok(userReq)
  assert.equal(userReq.method, 'GET')
  assert.equal(userReq.reserved, false)
  assert.match(userReq.url, /getUserGameRolesByCookie\?game_biz=hyg_cn&region=prod_gf_cn&game_uid=1000001/)
  assert.ok(userReq.headers.DS)
  assert.equal(userReq.headers['x-rpc-device_id'], 'test-device-uuid')
  assert.equal(userReq.headers.cookie, 'ltuid_v2=123456; cookie_token_v2=abc')

  const fpReq = api.getUrl('getFp')
  assert.ok(fpReq)
  assert.equal(fpReq.method, 'POST')
  assert.equal(fpReq.headers.DS, undefined)
  const fpBody = JSON.parse(fpReq.body)
  assert.equal(fpBody.device_id, 'test-device-uuid')
  assert.equal(fpBody.app_name, 'bbs_cn')

  const authReq = api.getUrl('hygAuthKey')
  assert.ok(authReq)
  assert.equal(authReq.method, 'POST')
  assert.equal(authReq.headers.Host, 'api-takumi.mihoyo.com')
  assert.ok(authReq.headers.DS)

  const noteReq = api.getUrl('hygNote')
  assert.ok(noteReq)
  assert.equal(noteReq.reserved, true)
  assert.match(noteReq.url, /event\/game_record_hyg\/api\/hyg\/note/)
})

test('MysHygApi supports endpointOverrides for future hyg_cn real endpoints', () => {
  const api = new MysHygApi('1000001', 'ltuid_v2=123456', {
    endpointOverrides: {
      hygNote: {
        url: 'https://api-takumi-record.mihoyo.com/event/hyg_real/note',
        reserved: false,
      },
    },
  })

  const req = api.getUrl('hygNote')
  assert.ok(req)
  assert.equal(req.reserved, false)
  assert.match(req.url, /^https:\/\/api-takumi-record\.mihoyo\.com\/event\/hyg_real\/note\?/)
})

test('MysHygApi checkCode invokes mys.req.err handler on 1034 and throws MysError on failure', async () => {
  let handlerCalled = false
  const api = new MysHygApi('1000001', 'ltuid_v2=123456', {
    handler: {
      has: name => name === 'mys.req.err',
      call: async () => {
        handlerCalled = true
        return { retcode: 0, message: 'OK', data: { recovered: true } }
      },
    },
  })

  const recovered = await api.checkCode({ retcode: 1034, message: 'Verification required' }, 'hygNote')
  assert.equal(handlerCalled, true)
  assert.equal(recovered.retcode, 0)

  await assert.rejects(
    () => api.checkCode({ retcode: 10102, message: 'Data is not public for the user' }, 'hygNote'),
    err => err instanceof MysError && err.code === 10102 && /数据未公开/.test(err.message)
  )
})

test('HygMiyousheClient integrates with MiyousheAdapter via custom fetcher', async () => {
  const client = new HygMiyousheClient({
    uid: '1000001',
    cookie: 'ltuid_v2=123456',
    forumId: 101,
    gids: 99,
    enableReservedEndpoints: true,
    fetcher: async url => {
      if (url.includes('getForumPostList')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              {
                is_official: true,
                post: {
                  post_id: '888001',
                  subject: '星布谷地 hyg_cn 公告测试',
                  content: '测试摘要内容',
                  created_at: 1764400000,
                },
              },
            ],
          },
        }
      }
      if (url.includes('/note')) {
        return {
          retcode: 0,
          message: 'OK',
          data: { current_stamina: 140, max_stamina: 160, daily_done: 2, daily_max: 4 },
        }
      }
      return { retcode: 0, message: 'OK', data: { list: [] } }
    },
  })

  miyousheAdapter.setClient(client)
  const news = await miyousheAdapter.getNews({
    config: {
      id: 'miyoushe',
      name: '米游社',
      enabled: true,
      priority: 50,
      domains: ['news', 'account'],
      reserved: true,
    },
  })
  assert.ok(Array.isArray(news))
  assert.equal(news[0].id, 'mys-hyg-888001')
  assert.equal(news[0].isMock, false)

  const note = await miyousheAdapter.getAccountNote('1000001')
  assert.ok(note)
  assert.equal(note.staminaCurrent, 140)
  assert.equal(note.isMock, false)

  miyousheAdapter.resetClient()
})

test('HygMiyousheClient defaults to gids=10 / forumId=949 and merges home/new + forum posts', async () => {
  const seenUrls = []
  const client = new HygMiyousheClient({
    fetcher: async url => {
      seenUrls.push(url)
      if (url.includes('apihub/api/home/new')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            official: {
              forum_id: 949,
              data: [
                {
                  post_id: '79872954',
                  title: '《星布谷地》公测常见问题说明',
                  date: '1796086819',
                  label: '公告',
                  is_top: true,
                  image_url: 'https://upload-bbs.miyoushe.com/top.png',
                },
              ],
            },
          },
        }
      }
      if (url.includes('forum_id=950')) {
        return {
          retcode: 0,
          message: 'OK',
          data: {
            list: [
              {
                post: {
                  post_id: '79881916',
                  f_forum_id: 950,
                  subject: '星空街市互助热帖',
                  content: '欢迎来互助',
                  created_at: 1796102589,
                },
                user: { nickname: '旅人A', certification: { type: 0 } },
                stat: { view_num: 1200, like_num: 45, reply_num: 18 },
              },
            ],
          },
        }
      }
      return {
        retcode: 0,
        message: 'OK',
        data: {
          list: [
            {
              post: {
                post_id: '79872954',
                f_forum_id: 949,
                subject: '《星布谷地》公测常见问题说明',
                content: '<p>公测FAQ内容摘要</p>',
                created_at: 1796086819,
                cover: 'https://upload-bbs.miyoushe.com/cover.png',
              },
              user: { nickname: '星布谷地', certification: { type: 1 } },
              stat: { view_num: 99999, like_num: 2000, reply_num: 300 },
            },
          ],
        },
      }
    },
  })

  const all = await client.fetchNews(5)
  assert.ok(seenUrls.some(u => u.includes('gids=10') && u.includes('forum_id=949')))
  assert.ok(seenUrls.some(u => u.includes('apihub/api/home/new')))
  assert.equal(all.length, 2)
  assert.equal(all[0].id, 'mys-hyg-79872954')
  assert.equal(all[0].isTop, true)
  assert.equal(all[0].label, '公告')
  assert.equal(all[0].summary, '公测FAQ内容摘要')
  assert.equal(all[1].kind, 'hot')

  const hotOnly = await client.fetchNews(5, { kind: 'hot' })
  assert.equal(hotOnly.length, 1)
  assert.equal(hotOnly[0].id, 'mys-hyg-79881916')
})

test('MysHygApi builds real hyg_cn sign, gameRecordCard, and bbsUserFullInfo requests', async () => {
  const api = new MysHygApi('1000001', 'ltuid_v2=378227988; cookie_token_v2=xyz', {
    device: 'test-device-uuid',
  })

  const cardReq = api.getUrl('gameRecordCard', { query: { uid: '378227988' } })
  assert.ok(cardReq)
  assert.equal(cardReq.reserved, false)
  assert.match(cardReq.url, /game_record\/app\/card\/wapi\/getGameRecordCard\?uid=378227988/)
  assert.ok(cardReq.headers.DS)

  const bbsUserReq = api.getUrl('bbsUserFullInfo', { query: { uid: '378227988', gids: 10 } })
  assert.ok(bbsUserReq)
  assert.equal(bbsUserReq.headers.Referer, 'https://www.miyoushe.com/')
  assert.equal(bbsUserReq.headers['x-rpc-client_type'], '4')
  assert.equal(bbsUserReq.headers.DS, undefined)

  const signHomeReq = api.getUrl('hygSignHome')
  assert.ok(signHomeReq)
  assert.equal(signHomeReq.reserved, false)
  assert.equal(signHomeReq.headers['x-rpc-signgame'], 'hyg')
  assert.equal(signHomeReq.url, 'https://api-takumi.mihoyo.com/event/luna/home?lang=zh-cn&act_id=e202611241658231')

  const signInfoReq = api.getUrl('hygSignInfo')
  assert.ok(signInfoReq)
  assert.equal(signInfoReq.reserved, false)
  assert.equal(signInfoReq.headers['x-rpc-signgame'], 'hyg')
  assert.match(signInfoReq.url, /event\/luna\/info\?lang=zh-cn&act_id=e202611241658231&region=prod_gf_cn&uid=1000001/)

  const signReq = api.getUrl('hygSign')
  assert.ok(signReq)
  assert.equal(signReq.method, 'POST')
  assert.equal(signReq.reserved, false)
  assert.equal(signReq.headers['x-rpc-signgame'], 'hyg')
  assert.equal(signReq.url, 'https://api-takumi.mihoyo.com/event/luna/sign')
  assert.deepEqual(JSON.parse(signReq.body), {
    act_id: 'e202611241658231', region: 'prod_gf_cn', uid: '1000001', lang: 'zh-cn',
  })

  const idxReq = api.getUrl('hygIndex')
  assert.ok(idxReq)
  assert.equal(idxReq.reserved, false)
  assert.match(idxReq.url, /^https:\/\/api-takumi\.mihoyo\.com\/event\/game_record_hyg\/api\/hyg\/index\?uid=1000001&region=prod_gf_cn/)

  const basicReq = api.getUrl('hygRoleBasicInfo')
  assert.ok(basicReq)
  assert.equal(basicReq.reserved, false)
  assert.match(basicReq.url, /^https:\/\/api-takumi\.mihoyo\.com\/event\/game_record_hyg\/api\/hyg\/role\/basicInfo\?uid=1000001&region=prod_gf_cn/)

  const cdkReq = api.getUrl('hygExchangeCdkey', { cdkey: 'XBGD1204' })
  assert.ok(cdkReq)
  assert.equal(cdkReq.method, 'POST')
  assert.equal(cdkReq.reserved, false)
  assert.equal(cdkReq.headers.DS, undefined)
  assert.equal(cdkReq.headers['x-rpc-app_id'], 'bll8iq97cem8')
  assert.equal(cdkReq.headers['x-rpc-client_type'], '5')
  assert.equal(cdkReq.headers['x-rpc-game_biz'], 'hyg_cn')
  assert.equal(cdkReq.url, 'https://hyg-sdk.mihoyo.com/common/apicdkey/api/webExchangeCdkeyRisk')
  const cdkBody = JSON.parse(cdkReq.body)
  assert.deepEqual(cdkBody, {
    cdkey: 'XBGD1204',
    game_biz: 'hyg_cn',
    region: 'prod_gf_cn',
    uid: '1000001',
    lang: 'zh-cn',
  })

  const osApi = new MysHygApi('1300000001', 'ltuid=999')
  const osCdkReq = osApi.getUrl('hygExchangeCdkey', { cdkey: 'PTPL1204' })
  assert.ok(osCdkReq)
  assert.equal(osCdkReq.method, 'POST')
  assert.equal(osCdkReq.url, 'https://hyg-sdk-os.hoyoverse.com/common/apicdkey/api/webExchangeCdkeyRisk')
  assert.equal(osCdkReq.headers['x-rpc-game_biz'], 'hyg_global')
  assert.deepEqual(JSON.parse(osCdkReq.body), {
    cdkey: 'PTPL1204',
    game_biz: 'hyg_global',
    region: 'prod_gf_jp',
    uid: '1300000001',
    lang: 'zh-cn',
  })
})

test('MysHygApi sign wrappers use regional defaults and allow a custom activity ID', async () => {
  for (const route of [
    { uid: '100193020', base: 'https://api-takumi.mihoyo.com/event/luna', actId: 'e202611241658231', region: 'prod_gf_cn' },
    { uid: '800000001', base: 'https://sg-act-public-api.hoyolab.com/event/luna/hyg/os', actId: 'e202611201450041' },
  ]) {
    const seen = []
    const api = new MysHygApi(route.uid, 'ltuid_v2=123456', {
      fetcher: async (url, init) => {
        seen.push({ url, ...init })
        return { retcode: 0, message: 'OK' }
      },
    })

    for (const actId of [undefined, 'test-activity']) {
      if (actId === undefined) {
        await api.getSignHome()
        await api.getSignInfo()
        await api.sign()
      } else {
        await api.getSignHome(actId)
        await api.getSignInfo(actId)
        await api.sign(actId)
      }

      const expectedId = actId ?? route.actId
      const query = `lang=zh-cn&act_id=${expectedId}`
      const roleQuery = route.region ? `&region=${route.region}&uid=${route.uid}` : ''
      const roleBody = route.region ? { region: route.region, uid: route.uid } : {}
      const [home, info, sign] = seen.splice(0)
      assert.deepEqual([home.url, info.url, sign.url], [
        `${route.base}/home?${query}`,
        `${route.base}/info?${query}${roleQuery}`,
        `${route.base}/sign`,
      ])
      assert.deepEqual([home.method, info.method, sign.method], ['GET', 'GET', 'POST'])
      assert.equal(home.body, undefined)
      assert.equal(info.body, undefined)
      assert.deepEqual(JSON.parse(sign.body), { act_id: expectedId, ...roleBody, lang: 'zh-cn' })
      for (const req of [home, info, sign]) {
        assert.equal(req.headers['x-rpc-signgame'], 'hyg')
      }
    }
  }
})

test('MysHygApi exchangeCdkey handles success and throws MysError on -2017', async () => {
  const apiOk = new MysHygApi('100193020', 'ltuid_v2=378227988; cookie_token_v2=xyz', {
    fetcher: async () => ({ retcode: 0, message: 'OK', data: { msg: '兑换成功，请前往游戏内邮箱领取' } }),
  })
  const okRes = await apiOk.exchangeCdkey('XBGD1204')
  assert.equal(okRes.retcode, 0)
  assert.equal(okRes.data.msg, '兑换成功，请前往游戏内邮箱领取')

  const apiUsed = new MysHygApi('100193020', 'ltuid_v2=378227988; cookie_token_v2=xyz', {
    fetcher: async () => ({ retcode: -2017, message: '兑换码已被使用', data: null }),
  })
  await assert.rejects(
    () => apiUsed.exchangeCdkey('XBGD1204'),
    err => err instanceof MysError && err.code === -2017 && err.result?.message === '兑换码已被使用'
  )
})


test('MysHygApi falls back HYG → ZZZ → genshin and caches complete device pairs', async t => {
  const hyg = 'HYG:DEVICE_FP:123456'
  const zzz = 'ZZZ:DEVICE_FP:123456'
  const genshin = 'genshin:device_fp:123456'
  const bind = JSON.stringify({ deviceModel: 'MockPhone', androidVersion: '14', deviceFingerprint: 'Mock/Phone/Phone/Build' })
  const rows = new Map([
    [`${zzz}:BIND`, 'invalid-json'],
    [`${zzz}:FP`, 'zzz-fp'],
    [`${genshin}:bind`, bind],
    [`${genshin}:fp`, 'genshin-fp'],
    [`${genshin}:id`, 'genshin-id'],
  ])
  const reads = []
  const writes = []
  const previousRedis = globalThis.redis
  t.after(() => { globalThis.redis = previousRedis })
  const set = (key, value, options) => {
    rows.set(key, value)
    writes.push([key, options.EX])
  }
  globalThis.redis = {
    get: async key => { reads.push(key); return rows.get(key) ?? null },
    ttl: async key => key === `${genshin}:fp` ? 25 : -1,
    set,
    multi: () => {
      const queue = []
      const tx = { set: (...args) => { queue.push(args); return tx }, exec: async () => queue.forEach(args => set(...args)) }
      return tx
    },
  }
  let headers
  const api = new MysHygApi('1000001', 'ltuid_v2=123456', {
    fetcher: async (_url, options) => {
      headers = options.headers
      return { retcode: 0 }
    },
  })
  await api.getData('hygUser')
  assert.equal(headers['x-rpc-device_fp'], 'genshin-fp')
  assert.equal(headers['x-rpc-device_id'], 'genshin-id')
  assert.equal(headers['x-rpc-device_model'], 'MockPhone')
  assert.deepEqual(writes, [[`${hyg}:BIND`, 86400], [`${hyg}:FP`, 25], [`${hyg}:ID`, 25]])

  rows.set(`${zzz}:ID`, 'zzz-id')
  reads.length = 0
  writes.length = 0
  await api.getData('hygUser')
  assert.equal(headers['x-rpc-device_fp'], 'genshin-fp')
  assert.deepEqual(reads, [`${hyg}:BIND`, `${hyg}:FP`, `${hyg}:ID`])
  assert.deepEqual(writes, [])

  rows.delete(`${hyg}:FP`)
  rows.delete(`${hyg}:ID`)
  reads.length = 0
  await api.getData('hygUser')
  assert.equal(headers['x-rpc-device_fp'], 'zzz-fp')
  assert.equal(headers['x-rpc-device_id'], 'zzz-id')
  assert.ok(reads.every(key => !key.startsWith(genshin)))
  assert.deepEqual(writes, [[`${hyg}:FP`, 86400], [`${hyg}:ID`, 86400]])
})
