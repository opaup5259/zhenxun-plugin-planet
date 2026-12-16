#!/usr/bin/env node
/**
 * Planet-Plugin 的 Yunzai 外层垫片（zhenxun_bot 侧通过 stdio 调用）。
 *
 * 原则：原插件的 dist/ 一行不改。这里只补齐它运行时依赖的 Yunzai 全局：
 *   - globalThis.plugin   （插件基类，含 reply）
 *   - globalThis.logger   （日志）
 *   - globalThis.segment  （image / button 的最小实现）
 * 然后把 zhenxun 发来的消息事件做成 Yunzai 形状的 e，按 Yunzai 的规则
 * （优先级、正则、返 false 继续）调度 dist/apps/*.js 里导出的类。
 *
 * 协议：stdin 每行一个 JSON 请求；stdout 每行一个 JSON 响应；日志走 stderr。
 *   {"id":1,"op":"match","event":{...}}    -> {"id":1,"ok":true,"matched":false}
 *   {"id":2,"op":"dispatch","event":{...}} -> {"id":2,"ok":true,"matched":true,
 *                                               "handled":true,
 *                                               "replies":[{"segments":[...]}]}
 * 定时任务主动推送走 stdout 事件（没有 id）：
 *   {"event":"push","target":{"type":"group","id":"123"},"segments":[...]}
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import schedule from 'node-schedule';
import YAML from 'yaml';
import { createRenderer } from './render_node.mjs';
import { buildPlanetHelp } from './help_node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.join(HERE, 'vendor', 'yunzai', 'plugins', 'Planet-Plugin');

// ---------------------------------------------------------------- 日志（写 stderr）
const COLORS = {
  red: '\x1b[31m', yellow: '\x1b[33m', blue: '\x1b[34m', magenta: '\x1b[35m',
  cyan: '\x1b[36m', green: '\x1b[32m', reset: '\x1b[0m',
};
const colorFn = (name) => (s) => `${COLORS[name]}${s}${COLORS.reset}`;

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function formatArg(v) {
  if (typeof v === 'string') return v;
  if (v instanceof Error) return v.stack || v.message;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function logAt(level, args) {
  const line = `[planet-bridge ${stamp()}][${level}] ` + args.map(formatArg).join(' ');
  process.stderr.write(line + '\n');
}

globalThis.logger = {
  trace: (...a) => logAt('TRACE', a),
  debug: (...a) => logAt('DEBUG', a),
  info: (...a) => logAt('INFO', a),
  warn: (...a) => logAt('WARN', a),
  error: (...a) => logAt('ERROR', a),
  fatal: (...a) => logAt('FATAL', a),
  mark: (...a) => logAt('MARK', a),
  red: colorFn('red'), yellow: colorFn('yellow'), blue: colorFn('blue'),
  magenta: colorFn('magenta'), cyan: colorFn('cyan'), green: colorFn('green'),
  gray: (s) => `\x1b[90m${s}${COLORS.reset}`, white: (s) => `\x1b[37m${s}${COLORS.reset}`,
};

// ---------------------------------------------------------------- Yunzai 全局垫片
// 与 Yunzai lib/plugins/plugin.js 的构造字段保持一致（只实现 Planet-Plugin 用到/可能用到的部分）。
class YunzaiPlugin {
  constructor({
    name = 'your-plugin', dsc = '无', handler, namespace,
    event = 'message', priority = 5000, task = {}, rule = [],
  } = {}) {
    this.name = name;
    this.dsc = dsc;
    this.event = event;
    this.priority = priority;
    this.task = Array.isArray(task) ? task : { name: '', fnc: task?.fnc || '', cron: task?.cron || '' };
    this.rule = rule;
    if (handler) {
      this.handler = handler;
      this.namespace = namespace || '';
    }
  }

  reply(msg = '', quote = false, data = {}) {
    if (!this.e?.reply || !msg) return false;
    return this.e.reply(msg, quote, data);
  }
}
globalThis.plugin = YunzaiPlugin;

// cong Yunzai 的 icqq segment 只用到 image() 与 button()；button 只在 QQBot 适配器下启用，
// 这里 adapter.id 固定为 OneBotv11，故按钮路径默认关闭。
globalThis.segment = {
  image: (file) => ({ type: 'image', file }),
  button: (...rows) => ({ type: 'button', rows }),
  at: (qq) => ({ type: 'at', qq }),
  text: (text) => ({ type: 'text', text }),
};

// 主动推送：定时任务里调用 Bot.pickGroup(gid).sendMsg(msg)。
// Node 侧没有 QQ 连接，这里把消息写成 stdout 的 push 事件，由 Python 走 OneBot API 发出去。
function subscribedGroups() {
  const ids = new Set();
  for (const rel of ['defSet/subscribe.yaml', 'config/subscribe.yaml']) {
    const file = path.join(PLUGIN_ROOT, rel);
    let data = {};
    try {
      data = YAML.parse(fs.readFileSync(file, 'utf8')) || {};
    } catch {
      continue;
    }
    for (const value of Object.values(data)) {
      if (!Array.isArray(value)) continue;
      for (const item of value) {
        if (typeof item === 'number' || (typeof item === 'string' && /^\d+$/.test(item.trim()))) {
          ids.add(String(item).trim());
        }
      }
    }
  }
  return [...ids];
}

function emitPush(targetType, targetId, msg) {
  const segments = [];
  flattenSegments(msg, segments);
  if (!segments.length) return;
  const line = JSON.stringify({
    event: 'push',
    target: { type: targetType, id: String(targetId) },
    segments,
  });
  process.stdout.write(line + '\n');
}

// 原插件活动详情用 makeForwardMsg 发合并转发；OneBot v11 侧按普通图文消息逐段发。
function makeForwardMsg(nodes) {
  const parts = [];
  for (const node of Array.isArray(nodes) ? nodes : [nodes]) {
    if (!node) continue;
    if (node.nickname) parts.push(`【${node.nickname}】\n`);
    if (node.message !== undefined) parts.push(node.message);
    parts.push('\n');
  }
  return parts;
}

globalThis.Bot = {
  // 原代码只通过 Bot.gl.keys() 枚举群；按订阅配置里的群号拼出来，
  // 提醒任务随后还会用 isOn(type, gid) 过滤。
  get gl() {
    const map = new Map();
    for (const gid of subscribedGroups()) map.set(gid, { group_id: gid });
    return map;
  },
  pickGroup(gid) {
    return {
      sendMsg: async (msg) => emitPush('group', gid, msg),
      makeForwardMsg: async (nodes) => makeForwardMsg(nodes),
    };
  },
  pickFriend(uid) {
    return {
      sendMsg: async (msg) => emitPush('private', uid, msg),
      makeForwardMsg: async (nodes) => makeForwardMsg(nodes),
    };
  },
  pickUser(uid) {
    return this.pickFriend(uid);
  },
};

// redis 留空即可：code.js / mysapi.js 都有 r?.get 之类的兜底；留空只是不做这层缓存。

// 模板渲染（e.runtime.render）：Edge/Chrome 无头截图，返回 base64:// 图片。
// 机器上没有浏览器时 available() 为 false，原插件会按自己的判断退回文本。
const renderer = createRenderer({
  pluginRoot: PLUGIN_ROOT,
  enabled: process.env.PLANET_BRIDGE_RENDER !== '0',
});

// ---------------------------------------------------------------- 加载原插件（零改动）
let apps = {};
let instances = [];
let taskEntries = [];
let taskJobs = [];

function collectTaskEntries() {
  const out = [];
  for (const entry of instances) {
    const raw = Array.isArray(entry.app.task) ? entry.app.task : entry.app.task ? [entry.app.task] : [];
    raw.forEach((task, index) => {
      // 与 Yunzai loader.collectTask 一致：必须有 cron 和 name；fnc 可以是函数或方法名。
      if (!task || !task.cron || !task.name) return;
      out.push({
        id: `${entry.key}#${index}`,
        key: entry.key,
        name: task.name,
        cron: String(task.cron),
        fnc: task.fnc,
        log: task.log === true,
        app: entry.app,
        index,
      });
    });
  }
  return out;
}

async function executeTask(entry) {
  const fn = typeof entry.fnc === 'function' ? entry.fnc : entry.app?.[entry.fnc];
  if (typeof fn !== 'function') {
    throw new Error(`找不到定时任务函数：${entry.key}.${String(entry.fnc)}`);
  }
  await fn.call(entry.app);
}

function setupScheduler() {
  taskEntries = collectTaskEntries();
  if (process.env.PLANET_BRIDGE_TASKS === '0') {
    logAt('INFO', [`定时任务已禁用（PLANET_BRIDGE_TASKS=0），共发现 ${taskEntries.length} 个`]);
    return;
  }
  // 与 Yunzai loader.createTask 一样用 node-schedule，cron 语义（6 段、?）保持一致。
  for (const entry of taskEntries) {
    let job;
    try {
      job = schedule.scheduleJob(entry.cron, async () => {
        const started = Date.now();
        logAt('INFO', [`定时任务开始：${entry.name}`, entry.cron]);
        try {
          await executeTask(entry);
          logAt('INFO', [`定时任务完成：${entry.name}`, `${Date.now() - started}ms`]);
        } catch (err) {
          logAt('ERROR', [`定时任务失败：${entry.name}`, err]);
        }
      });
    } catch (err) {
      logAt('ERROR', [`注册定时任务失败：${entry.name}`, entry.cron, err]);
      continue;
    }
    if (!job) {
      logAt('WARN', [`cron 表达式无效，未注册：${entry.name}`, entry.cron]);
      continue;
    }
    entry.job = job;
    taskJobs.push(job);
    logAt('INFO', [`注册定时任务：${entry.name}`, entry.cron]);
  }
  logAt('INFO', [`定时任务就绪 ${taskJobs.length}/${taskEntries.length} 个（按进程本地时区）`]);
}

async function loadPlugin() {
  if (!fs.existsSync(path.join(PLUGIN_ROOT, 'index.js'))) {
    throw new Error(`未找到 Planet-Plugin: ${PLUGIN_ROOT}`);
  }
  const mod = await import(pathToFileURL(path.join(PLUGIN_ROOT, 'index.js')).href);
  apps = mod.apps || {};
  instances = [];
  for (const [key, Cls] of Object.entries(apps)) {
    if (typeof Cls !== 'function') continue;
    const app = new Cls();
    instances.push({ key, app, priority: Number(app.priority) || 0 });
  }
  instances.sort((a, b) => a.priority - b.priority); // Array#sort 是稳定排序，同优先级保持导入顺序
  logAt('INFO', [`已加载 ${instances.length} 个 Planet 模块`, `(${process.version})`]);
  logAt('INFO', [renderer.available()
    ? '渲染器就绪（无头浏览器截图）'
    : '未找到 Edge/Chrome，图鉴/列表将退回文字提示（可用 PLANET_CHROME 指定）']);
  setupScheduler();
}

// ---------------------------------------------------------------- 事件构造
// 复刻 Yunzai loader.dealMsg 对消息文本/图片/@ 的处理。
function buildEvent(input) {
  const replies = [];
  const e = {
    post_type: 'message',
    message_type: input.is_group ? 'group' : 'private',
    sub_type: input.is_group ? 'normal' : 'friend',
    message_id: input.message_id ?? 0,
    user_id: input.user_id,
    group_id: input.group_id ?? undefined,
    self_id: input.self_id,
    isGroup: !!input.is_group,
    isPrivate: !input.is_group,
    isMaster: !!input.is_master,
    isGuild: false,
    message: Array.isArray(input.message) ? input.message : [],
    sender: { ...(input.sender || {}) },
    member: input.member,
    bot: { adapter: { id: 'OneBotv11' }, self_id: input.self_id, uin: input.self_id },
    runtime: renderer.available()
      ? { render: (pluginName, renderPath, renderData, cfg) => renderer.render(pluginName, renderPath, renderData, cfg) }
      : undefined,
    reply: async (msg = '', _quote = false, _data = {}) => {
      if (!msg) return false;
      const segments = [];
      flattenSegments(msg, segments);
      if (!segments.length) return false;
      replies.push({ segments });
      return { message_id: `planet-${replies.length}` };
    },
  };

  // Yunzai dealMsg: 文本拼接、图片收进 e.img、at 收进 e.at / e.atBot
  for (const val of e.message) {
    if (!val || typeof val !== 'object') continue;
    switch (val.type) {
      case 'text':
        e.msg = (e.msg || '')
          + (val.text || '')
            .replace(/^\s*[＃井#]+\s*/, '#')
            .replace(/^\s*[\\*※＊]+\s*/, '*')
            .trim();
        break;
      case 'image': {
        const url = val.url || val.file || val.data?.url || val.data?.file;
        if (!e.img) e.img = [];
        e.img.push(url);
        break;
      }
      case 'at': {
        const qq = val.qq ?? val.data?.qq;
        if (qq == null) break;
        if (String(qq) === String(input.self_id)) {
          e.atBot = true;
        } else {
          e.at = qq; // 多个 at 以最后一个为准
        }
        break;
      }
      case 'file':
        e.file = { name: val.name, fid: val.fid };
        break;
      case 'xml':
      case 'json':
        e.msg = (e.msg || '') + (typeof val.data === 'string' ? val.data : JSON.stringify(val.data));
        break;
      default:
        break;
    }
  }
  e.msg = e.msg || '';

  // 发送者/群聊字段（与 Yunzai dealMsg 的补齐逻辑一致）
  if (e.isPrivate) {
    if (e.sender) {
      e.sender.card = e.sender.card || e.sender.nickname;
    } else {
      e.sender = { card: e.sender?.nickname || '', nickname: e.sender?.nickname || '' };
    }
  } else if (e.isGroup) {
    if (e.sender) {
      e.sender.card = e.sender.card || e.sender.nickname;
    } else {
      e.sender = { card: e.member?.card || e.member?.nickname || '', nickname: e.member?.nickname || '' };
    }
  }

  // e.group / e.friend 不提供：原插件依赖它们的合并转发会退回普通图文消息；
  // 定时任务的主动推送走 globalThis.Bot 垫片（stdout push 事件）。
  return { e, replies };
}

function flattenSegments(value, out) {
  if (value == null || value === '') return;
  if (typeof value === 'string') {
    // 渲染层以后若接上，可能是 base64:// 图片串；这里先按图片识别
    if (/^base64:\/\//.test(value)) {
      out.push({ type: 'image', data: { file: value } });
    } else {
      out.push({ type: 'text', data: { text: value } });
    }
    return;
  }
  if (Buffer.isBuffer(value)) {
    out.push({ type: 'image', data: { file: `base64://${value.toString('base64')}` } });
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) flattenSegments(v, out);
    return;
  }
  if (typeof value !== 'object') {
    out.push({ type: 'text', data: { text: String(value) } });
    return;
  }
  const type = value.type || value.data?.type;
  if (type === 'image') {
    let file = value.file ?? value.url ?? value.data?.file ?? value.data?.url;
    if (file && typeof file === 'object') file = file.url || file.file || file.path || '';
    if (file) out.push({ type: 'image', data: { file: String(file) } });
    return;
  }
  if (type === 'at') {
    const qq = value.qq ?? value.data?.qq;
    if (qq != null) out.push({ type: 'at', data: { qq: String(qq) } });
    return;
  }
  if (type === 'text') {
    const text = value.text ?? value.data?.text;
    if (text) out.push({ type: 'text', data: { text: String(text) } });
    return;
  }
  if (type === 'button') {
    // OneBot v11 没有 Yunzai/QQBot 的回调按钮；按钮里的指令文本才是人眼可见的部分，
    // 但原插件未启用按钮（e.bot.adapter.id !== 'QQBot'），正常不会走到这里。
    return;
  }
  // 兜底：对象里能读到的文本
  const text = value.text ?? value.message ?? value.data?.text;
  if (typeof text === 'string' && text) out.push({ type: 'text', data: { text } });
}

// Yunzai filtEvent：event 形如 "message" / "message.group"
function eventMatches(v, e) {
  if (!v?.event) return true;
  const eventMap = {
    message: ['post_type', 'message_type', 'sub_type'],
    notice: ['post_type', 'notice_type', 'sub_type'],
    request: ['post_type', 'request_type', 'sub_type'],
  };
  const parts = String(v.event).split('.');
  const map = eventMap[e.post_type] || [];
  const actual = parts.map((x, i) => (x === '*' ? '*' : e[map[i]]));
  return String(v.event) === actual.join('.');
}

function matchRule(e) {
  for (const entry of instances) {
    const { app } = entry;
    if (app.event && !eventMatches({ event: app.event }, e)) continue;
    if (!Array.isArray(app.rule)) continue;
    for (const v of app.rule) {
      if (!v || !v.reg) continue;
      if (!eventMatches(v, e)) continue;
      let reg;
      try {
        reg = v.reg instanceof RegExp ? v.reg : new RegExp(v.reg);
      } catch (err) {
        logAt('WARN', [`无效正则 ${entry.key}: ${v.reg}`, err]);
        continue;
      }
      if (reg.test(e.msg)) return { entry, rule: v };
    }
  }
  return null;
}

async function dispatch(e) {
  const replies = e._replies;
  // p帮助改用纯文字分级/分页，不走上游的图片渲染。
  const helpReply = buildPlanetHelp(e);
  if (helpReply) {
    const started = Date.now();
    await e.reply(helpReply);
    logAt('INFO', [`[帮助][文本] ${Date.now() - started}ms`]);
    return { matched: true, handled: true, replies };
  }
  for (const entry of instances) {
    const { app } = entry;
    if (app.event && !eventMatches({ event: app.event }, e)) continue;
    if (!Array.isArray(app.rule)) continue;
    for (const v of app.rule) {
      if (!v || !v.reg) continue;
      if (!eventMatches(v, e)) continue;
      let reg;
      try {
        reg = v.reg instanceof RegExp ? v.reg : new RegExp(v.reg);
      } catch {
        continue;
      }
      if (!reg.test(e.msg)) continue;

      app.e = e;
      const fn = typeof v.fnc === 'function' ? v.fnc : app[v.fnc];
      if (typeof fn !== 'function') {
        logAt('WARN', [`规则命中但找不到处理函数：${entry.key}.${String(v.fnc)}`]);
        return { matched: true, handled: false, replies };
      }
      try {
        const started = Date.now();
        const res = await fn.call(app, e);
        logAt('INFO', [`[${entry.key}][${String(v.fnc)}] ${Date.now() - started}ms`,
          `res=${typeof res === 'object' ? JSON.stringify(res) : String(res)}`]);
        if (res !== false) return { matched: true, handled: true, replies };
        // 返回 false 与 Yunzai 一致：继续尝试后续规则/插件
      } catch (err) {
        logAt('ERROR', [`[${entry.key}][${String(v.fnc)}] 执行失败`, err]);
        return { matched: true, handled: true, replies, error: formatArg(err) };
      }
    }
  }
  return { matched: false, handled: false, replies: [] };
}

// ---------------------------------------------------------------- 协议主循环
await loadPlugin().catch((err) => {
  logAt('ERROR', ['加载 Planet-Plugin 失败', err]);
  process.exitCode = 1;
  process.exit(1);
});

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch (err) {
    logAt('ERROR', ['无法解析请求 JSON', err]);
    return;
  }
  const id = req.id ?? null;
  try {
    // 定时任务管理：清单 / 立即执行（用于自检、也便于以后加管理指令）
    if (req.op === 'tasks') {
      const tasks = taskEntries.map((entry) => ({
        id: entry.id, key: entry.key, name: entry.name, cron: entry.cron, scheduled: !!entry.job,
      }));
      process.stdout.write(JSON.stringify({ id, ok: true, tasks }) + '\n');
      return;
    }
    if (req.op === 'runTask') {
      const query = req.event || {};
      const entry = taskEntries.find((item) =>
        (query.id && item.id === query.id) || (query.name && item.name === query.name));
      if (!entry) {
        process.stdout.write(JSON.stringify({ id, ok: false, error: `未找到定时任务：${query.name || query.id || ''}` }) + '\n');
        return;
      }
      const started = Date.now();
      logAt('INFO', [`手动执行定时任务：${entry.name}`]);
      await executeTask(entry);
      logAt('INFO', [`手动执行定时任务完成：${entry.name}`, `${Date.now() - started}ms`]);
      process.stdout.write(JSON.stringify({ id, ok: true, task: { id: entry.id, name: entry.name, cron: entry.cron } }) + '\n');
      return;
    }
    const { e, replies } = buildEvent(req.event || {});
    e._replies = replies;
    if (req.op === 'match') {
      const hit = matchRule(e);
      process.stdout.write(JSON.stringify({ id, ok: true, matched: !!hit }) + '\n');
      return;
    }
    if (req.op === 'dispatch') {
      const out = await dispatch(e);
      process.stdout.write(JSON.stringify({ id, ok: true, ...out }) + '\n');
      return;
    }
    process.stdout.write(JSON.stringify({ id, ok: false, error: `未知 op: ${req.op}` }) + '\n');
  } catch (err) {
    logAt('ERROR', ['处理请求失败', err]);
    process.stdout.write(JSON.stringify({ id, ok: false, error: formatArg(err) }) + '\n');
  }
});

rl.on('close', async () => {
  logAt('INFO', ['stdin 关闭，退出']);
  for (const job of taskJobs) {
    try {
      job.cancel();
    } catch {}
  }
  await renderer.close();
  process.exit(0);
});
