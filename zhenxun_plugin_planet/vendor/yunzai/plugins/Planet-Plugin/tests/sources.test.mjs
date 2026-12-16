import assert from 'node:assert/strict'
import path from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { cleanTestRuntimeData, setupYunzaiGlobals } from './helpers/mock-yunzai.mjs'

setupYunzaiGlobals()
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
cleanTestRuntimeData(rootDir)

const settings = (await import('../dist/lib/settings.js')).default
const { DataSourceManager } = await import('../dist/lib/sources/manager.js')
const { miyousheAdapter } = await import('../dist/lib/sources/adapters/miyoushe.js')

beforeEach(() => {
  settings.initCfg()
})

after(async () => {
  await settings.closeWatchers()
  cleanTestRuntimeData(rootDir)
})

test('source priorities clamp strictly to 0-100 and sort descending', () => {
  const mgr = new DataSourceManager()
  const over = mgr.setSourcePriority('mock', 180)
  assert.equal(over.ok, true)
  assert.equal(over.priority, 100)

  const under = mgr.setSourcePriority('mock', -25)
  assert.equal(under.ok, true)
  assert.equal(under.priority, 0)

  const list = mgr.listSources('vegPrices')
  for (let i = 1; i < list.length; i++) {
    assert.ok(list[i - 1].priority >= list[i].priority)
  }
})

test('queryFirst falls back from failing high-priority adapter to next priority adapter', async () => {
  const mgr = new DataSourceManager()
  mgr.setSourcePriority('xbgd', 95)
  mgr.setSourcePriority('mock', 40)

  mgr.registerAdapter({
    id: 'xbgd',
    async getVegPrices() {
      throw new Error('simulated xbgd outage')
    },
  })

  const res = await mgr.queryFirst('vegPrices', (adapter, ctx) => adapter.getVegPrices?.(ctx))
  assert.equal(res.ok, true)
  assert.equal(res.meta.sourceId, 'mock')
  assert.equal(res.meta.isMock, true)
  assert.ok(res.data.items.length > 0)
})

test('disabling an adapter skips it cleanly during queryFirst', async () => {
  const mgr = new DataSourceManager()
  mgr.setSourcePriority('xbgd', 99)
  mgr.registerAdapter({
    id: 'xbgd',
    async getVegPrices() {
      return { roundLabel: 'XBGD', nextRefreshAt: '', countdownText: '1h', items: [{ crop: 'TEST', price: 1, prevPrice: 1, changePct: 0, trend: 'flat', updatedAt: '' }] }
    },
  })

  mgr.setSourceEnabled('xbgd', false)
  const res = await mgr.queryFirst('vegPrices', (adapter, ctx) => adapter.getVegPrices?.(ctx))
  assert.equal(res.ok, true)
  assert.notEqual(res.meta.sourceId, 'xbgd')
  mgr.setSourceEnabled('xbgd', true)
})

test('miyoushe reserved adapter defaults to mock and supports custom IMiyousheClient injection', async () => {
  const mgr = new DataSourceManager()
  mgr.setSourcePriority('miyoushe', 90)
  miyousheAdapter.resetClient()

  const mockNews = await mgr.queryFirst('news', (adapter, ctx) => adapter.getNews?.(ctx))
  assert.equal(mockNews.ok, true)
  assert.equal(mockNews.meta.sourceId, 'miyoushe')
  assert.equal(mockNews.data[0].isMock, true)

  miyousheAdapter.setClient({
    async fetchNews() {
      return [
        {
          id: 'real-1',
          title: '正式米游社公告',
          summary: '注入真实客户端后返回',
          url: 'https://www.miyoushe.com/planet/',
          kind: 'official',
          origin: '米游社官方',
          publishedAt: '2026-12-04T10:00:00+08:00',
          isMock: false,
        },
      ]
    },
    async fetchCodes() {
      return []
    },
    async fetchGachaRecords(uid) {
      return { uid, available: false, reserved: true, isMock: false, totalPulls: 0, sinceLastS: 0, pityLimit: 70, distribution: {}, note: 'ok' }
    },
    async fetchAccountNote(uid) {
      return { uid, available: false, reserved: true, isMock: false, staminaCurrent: 160, staminaMax: 160, dailyCommissionsDone: 0, dailyCommissionsMax: 4, note: 'ok' }
    },
  })

  const realNews = await mgr.queryFirst('news', (adapter, ctx) => adapter.getNews?.(ctx))
  assert.equal(realNews.ok, true)
  assert.equal(realNews.data[0].title, '正式米游社公告')
  assert.equal(realNews.data[0].isMock, false)
  miyousheAdapter.resetClient()
})

test('queryMerged runs code adapters in parallel and takes union with normalized format', async () => {
  const { HolyfoxAdapter, normalizeHolyfoxCodes } = await import('../dist/lib/sources/adapters/holyfox.js')
  const normalized = normalizeHolyfoxCodes(
    [
      { code: 'XBGD1204', reward: '奇物海哨*10', all_rewards: '', expires_at: '2027-01-03 10:00' },
      { code: 'HANVT5WDAL86', reward: '', all_rewards: '碎钱*300 足迹*200', expires_at: '' },
      { code: 'EXPIRED01', reward: '过期奖励', all_rewards: '', expires_at: '2025-01-01 00:00' },
    ],
    '2026-12-07'
  )
  assert.equal(normalized.length, 3)
  assert.equal(normalized[0].validUntil, '2027-01-03')
  assert.equal(normalized[0].status, 'active')
  assert.equal(normalized[1].reward, '碎钱*300 足迹*200')
  assert.equal(normalized[1].validUntil, '')
  assert.equal(normalized[2].status, 'expired')

  const mgr = new DataSourceManager()
  mgr.setSourcePriority('holyfox', 85)
  mgr.setSourcePriority('local', 70)

  const timeline = []
  let activeCount = 0
  let maxConcurrent = 0

  mgr.registerAdapter({
    id: 'holyfox',
    async getCodes() {
      activeCount++
      maxConcurrent = Math.max(maxConcurrent, activeCount)
      timeline.push('holyfox:start')
      await new Promise(r => setTimeout(r, 30))
      timeline.push('holyfox:end')
      activeCount--
      return normalizeHolyfoxCodes(
        [
          { code: 'XBGD1204', reward: '奇物海哨*10', expires_at: '2027-01-03 10:00' },
          { code: 'HANVT5WDAL86', reward: '碎钱*300 足迹*200', expires_at: '' },
        ],
        '2026-12-07'
      )
    },
  })

  mgr.registerAdapter({
    id: 'local',
    async getCodes() {
      activeCount++
      maxConcurrent = Math.max(maxConcurrent, activeCount)
      timeline.push('local:start')
      await new Promise(r => setTimeout(r, 30))
      timeline.push('local:end')
      activeCount--
      return [
        {
          id: 'code-106',
          name: 'XBGD1204',
          aliases: [],
          category: '兑换码',
          code: 'xbgd1204',
          origin: '官方',
          validUntil: '',
          reward: '奇物海哨×10',
          status: 'active',
          source: '官方公告',
          verified: 'official',
          updatedAt: '2026-12-04',
          note: '官方前瞻兑换码',
        },
        {
          id: 'code-local-only',
          name: 'LOCALONLY',
          aliases: [],
          category: '兑换码',
          code: 'LOCALONLY',
          origin: '官方',
          validUntil: '',
          reward: '碎钱×50',
          status: 'active',
          source: '官方公告',
          verified: 'official',
          updatedAt: '2026-12-04',
        },
      ]
    },
  })

  const res = await mgr.queryMerged(
    'codes',
    (adapter, ctx) => adapter.getCodes?.(ctx),
    c => c.code.trim().toUpperCase(),
    (existing, incoming) => ({
      ...existing,
      validUntil: existing.validUntil || incoming.validUntil,
      note: existing.note || incoming.note,
    })
  )

  assert.equal(res.ok, true)
  assert.ok(maxConcurrent >= 2, `Expected parallel execution, got maxConcurrent=${maxConcurrent}`)
  assert.equal(res.data.length, 3)
  const merged1204 = res.data.find(c => c.code.toUpperCase() === 'XBGD1204')
  assert.equal(merged1204?.validUntil, '2027-01-03')
  assert.equal(merged1204?.note, '官方前瞻兑换码')
  assert.ok(res.data.some(c => c.code === 'HANVT5WDAL86'))
  assert.ok(res.data.some(c => c.code === 'LOCALONLY'))

  // Ensure HolyfoxAdapter class instantiates cleanly
  const hf = new HolyfoxAdapter()
  assert.equal(hf.id, 'holyfox')
})
