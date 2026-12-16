import fs from 'node:fs'
import path from 'node:path'

export function setupYunzaiGlobals() {
  if (!globalThis.logger) {
    globalThis.logger = {
      trace: () => {},
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: () => {},
      fatal: () => {},
      mark: () => {},
      red: s => s,
      yellow: s => s,
      blue: s => s,
      magenta: s => s,
      cyan: s => s,
      green: s => s,
    }
  }

  if (!globalThis.segment) {
    globalThis.segment = {
      button: (...rows) => ({ type: 'button', data: rows }),
      image: file => ({ type: 'image', file }),
    }
  }

  if (!globalThis.plugin) {
    globalThis.plugin = class MockPlugin {
      constructor(opts = {}) {
        this.name = opts.name || 'mock'
        this.dsc = opts.dsc || ''
        this.event = opts.event || 'message'
        this.priority = opts.priority ?? 50
        this.rule = opts.rule || []
        this.task = opts.task
        this.e = null
      }

      async reply(msg) {
        if (this.e && Array.isArray(this.e._replies)) {
          this.e._replies.push(msg)
        }
        return { message_id: 'mock-msg' }
      }
    }
  }
}

export function createMockEvent(overrides = {}) {
  const replies = []
  const renders = []
  return {
    msg: overrides.msg ?? '',
    user_id: overrides.user_id ?? 900001,
    group_id: overrides.group_id ?? 800001,
    isGroup: overrides.isGroup ?? true,
    isPrivate: overrides.isPrivate ?? false,
    isGuild: overrides.isGuild ?? false,
    isMaster: overrides.isMaster ?? false,
    at: overrides.at,
    img: overrides.img,
    message: overrides.message,
    user: overrides.user,
    sender: {
      user_id: overrides.user_id ?? 900001,
      nickname: overrides.nickname ?? '测试旅人',
      card: overrides.card ?? '测试旅人',
      role: overrides.role ?? 'member',
    },
    bot: overrides.bot ?? {
      adapter: { id: overrides.adapter ?? 'OneBotv11' },
    },
    runtime: overrides.noRuntime
      ? undefined
      : {
          render: async (pluginName, tplPath, data, cfg) => {
            const payload = cfg?.beforeRender ? cfg.beforeRender({ data: { ...data, pluResPath: '/res/' } }) : data
            renders.push({ pluginName, tplPath, payload })
            if (overrides.renderImage !== undefined) return overrides.renderImage
            return `[IMAGE:${tplPath}]`
          },
        },
    _replies: replies,
    _renders: renders,
    reply: async msg => {
      replies.push(msg)
      return { message_id: 'mock-reply' }
    },
  }
}

export async function dispatchApp(AppClass, e) {
  const instance = new AppClass()
  instance.e = e
  for (const r of instance.rule || []) {
    const reg = r.reg instanceof RegExp ? r.reg : new RegExp(r.reg)
    if (reg.test(e.msg || '')) {
      const fn = instance[r.fnc]
      if (typeof fn === 'function') {
        return await fn.call(instance)
      }
    }
  }
  return false
}

export function cleanTestRuntimeData(pluginRoot) {
  const cfgDir = path.join(pluginRoot, 'config')
  const yunzaiDataDir = path.resolve(pluginRoot, '../../data/Planet-Plugin')
  for (const dir of [cfgDir, yunzaiDataDir]) {
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
}
