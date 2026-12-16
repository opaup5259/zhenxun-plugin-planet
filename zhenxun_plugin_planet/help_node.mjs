/**
 * p帮助 的文字版：分级（分类 → 指令详情）、分页、纯文本美化。
 *
 * 原插件的 Help 会把 helpRegistry 渲染成图片；适配层在桥接调度前拦下
 * 帮助指令，直接回文本，避免启动浏览器，也方便手机端复制指令。
 * 指令清单实时读取原插件的 helpRegistry，适配层只负责分类与排版。
 */

import { rulePrefix } from './vendor/yunzai/plugins/Planet-Plugin/dist/lib/common.js';
import { getHelpModules } from './vendor/yunzai/plugins/Planet-Plugin/dist/lib/helpRegistry.js';

const DIVIDER = '━━━━━━━━━━━━━━';
const SUPPORTED_PREFIXES = 'p / planet / #星布谷地 / #星布';
const ROOT_PAGE_SIZE = 6;
const DETAIL_PAGE_SIZE = 5;
const HELP_RE = new RegExp(`${rulePrefix}\\s*(?:帮助|help)(?:\\s+(.+))?$`);

const CATEGORY_DEFS = [
  {
    id: 'account',
    title: '账号',
    icon: '🪪',
    desc: '绑定、更新、切换、查看与解绑游戏账号',
    moduleIds: ['account'],
  },
  {
    id: 'mys',
    title: '米游社',
    icon: '🛰️',
    desc: '米游社 Cookie、资料/战绩和每日签到',
    moduleIds: ['mys'],
  },
  {
    id: 'codex',
    title: '图鉴',
    icon: '📘',
    desc: '物品、生物、花卉、菜谱、作物、星屿与友邻',
    moduleIds: ['codex'],
  },
  {
    id: 'community',
    title: '社区',
    icon: '🌌',
    desc: '资讯、活动、排行、组队、邀请码，以及商店/交易/菜价',
    moduleIds: ['community', 'trade'],
  },
  {
    id: 'push',
    title: '推送',
    icon: '🔔',
    desc: '全局提醒开关与米游社资讯订阅',
    items: [
      {
        title: '提醒设置',
        commands: ['提醒', '提醒 设置'],
        desc: '查看本群活动提醒、菜价刷新提醒和活动截止提醒的开关状态（默认关闭）',
      },
      {
        title: '活动提醒',
        commands: ['提醒 开 活动', '提醒 关 活动'],
        desc: '社区活动报名开始、开始、报名截止前 1 小时，在群内自动发布活动详情',
      },
      {
        title: '菜价刷新提醒',
        commands: ['提醒 开 菜价', '提醒 关 菜价'],
        desc: '每天 12/20 点前 1 小时提醒今日菜价将刷新，并附各菜最高价星空码',
      },
      {
        title: '活动截止提醒',
        commands: ['提醒 开 截止', '提醒 关 截止'],
        desc: '活动 / 官方邀请码活动截止前一天自动提醒',
      },
      {
        title: '资讯订阅',
        commands: ['资讯订阅'],
        desc: '群管理员或 Bot 主人开启 / 关闭本群米游社官方资讯定时推送',
      },
    ],
  },
];

const CATEGORY_ALIASES = {
  account: 'account',
  个人账号: 'account',
  mys: 'mys',
  米游社查询: 'mys',
  codex: 'codex',
  星谷图鉴: 'codex',
  community: 'community',
  星谷社区: 'community',
  push: 'push',
  全局提醒: 'push',
};

function isGroupAdminOrMaster(e) {
  if (e?.isMaster) return true;
  if (!e?.isGroup) return false;
  const role = String(e?.sender?.role || '');
  if (role === 'owner' || role === 'admin') return true;
  return e?.member?.is_admin === true || e?.member?.is_owner === true;
}

function collectModules(isAdmin = false) {
  const byId = new Map();
  for (const mod of getHelpModules(isAdmin)) {
    if (mod?.id) byId.set(mod.id, mod);
  }
  return byId;
}

function categoryItems(category, modules) {
  if (Array.isArray(category.items)) return category.items;
  const items = [];
  for (const id of category.moduleIds || []) {
    const mod = modules.get(id);
    if (mod?.items?.length) items.push(...mod.items);
  }
  return items;
}

function formatCommands(commands) {
  return (commands || [])
    .filter((cmd) => cmd != null && String(cmd).trim())
    .map((cmd) => `\`p${String(cmd).trim()}\``)
    .join(' / ');
}

function itemBlock(item, { withIcon = false } = {}) {
  const lines = [];
  const icon = withIcon && item.icon ? `${item.icon} ` : '';
  lines.push(`✦ ${icon}${item.title || '未命名指令'}`);
  const commands = formatCommands(item.commands);
  if (commands) lines.push(commands);
  let desc = String(item.desc || '').trim();
  if (item.needBind) desc += '（需先绑定账号）';
  if (item.adminOnly) desc += '（仅管理员 / 主人可用）';
  if (desc) lines.push(desc);
  return lines.join('\n');
}

function renderPage(items, { header, footer, withIcon = false }) {
  const blocks = items.map((item) => itemBlock(item, { withIcon }));
  const body = blocks.length
    ? `${DIVIDER}\n${blocks.join(`\n${DIVIDER}\n`)}\n${DIVIDER}`
    : `${DIVIDER}\n暂无内容\n${DIVIDER}`;
  return [...header, '', body, '', ...footer].join('\n');
}

function pageCount(total, pageSize) {
  return Math.max(1, Math.ceil(total / pageSize));
}

function pageError(message) {
  return `⚠ ${message}`;
}

function rootItemList(categories) {
  return [
    {
      title: 'p帮助',
      icon: '📖',
      commands: ['帮助 [分类] [页码]'],
      desc: '查看分类目录，或查看指定分类的详细指令',
    },
    ...categories.map((category) => ({
      title: category.title,
      icon: category.icon,
      commands: [`帮助 ${category.title}`],
      desc: category.desc,
    })),
  ];
}

function buildRoot(categories, modules, page) {
  const allItems = rootItemList(categories);
  const totalPages = pageCount(allItems.length, ROOT_PAGE_SIZE);
  if (page > totalPages) {
    return pageError(`帮助目录共 ${totalPages} 页，没有第 ${page} 页。\n发送 \`p帮助 1\` 查看第一页。`);
  }
  const start = (page - 1) * ROOT_PAGE_SIZE;
  const items = allItems.slice(start, start + ROOT_PAGE_SIZE);
  const header = [
    '🌌 星布谷地 · 指令帮助',
    `📚 ${categories.length} 个分类 · 第 ${page}/${totalPages} 页`,
    '发送 `p帮助 <分类>` 查看该分类的详细指令',
    `支持前缀：${SUPPORTED_PREFIXES}`,
  ];
  const footer = [];
  if (page > 1 || page < totalPages) {
    const nav = [];
    if (page > 1) nav.push(`上一页 \`p帮助 ${page - 1}\``);
    if (page < totalPages) nav.push(`下一页 \`p帮助 ${page + 1}\``);
    footer.push(nav.join(' · '));
  }
  footer.push('发送 `p帮助 账号` 开始查看分类');
  return renderPage(items, { header, footer, withIcon: true });
}

function findCategory(query) {
  const key = String(query || '').trim().toLowerCase();
  const id = CATEGORY_ALIASES[key];
  return CATEGORY_DEFS.find((category) => category.id === id)
    || CATEGORY_DEFS.find((category) => category.title.toLowerCase() === key || category.id === key);
}

function buildCategory(category, modules, page) {
  const allItems = categoryItems(category, modules);
  const totalPages = pageCount(allItems.length, DETAIL_PAGE_SIZE);
  if (!allItems.length) {
    return `${category.icon} ${category.title} · 详细帮助\n\n${DIVIDER}\n暂无内容\n${DIVIDER}\n\n发送 \`p帮助\` 返回分类`;
  }
  if (page > totalPages) {
    return pageError(
      `「${category.title}」共 ${totalPages} 页，没有第 ${page} 页。\n`
      + `发送 \`p帮助 ${category.title} 1\` 查看第一页。`,
    );
  }
  const start = (page - 1) * DETAIL_PAGE_SIZE;
  const items = allItems.slice(start, start + DETAIL_PAGE_SIZE);
  const header = [
    `${category.icon} ${category.title} · 详细帮助`,
    `共 ${allItems.length} 条 · 第 ${page}/${totalPages} 页`,
    `支持前缀：${SUPPORTED_PREFIXES}`,
  ];
  const footer = [`第 ${page}/${totalPages} 页 · 共 ${allItems.length} 条`];
  const nav = [];
  if (page > 1) nav.push(`上一页 \`p帮助 ${category.title} ${page - 1}\``);
  if (page < totalPages) nav.push(`下一页 \`p帮助 ${category.title} ${page + 1}\``);
  if (nav.length) footer.push(nav.join(' · '));
  footer.push('发送 `p帮助` 返回分类');
  return renderPage(items, { header, footer });
}

/**
 * 如果消息是 p帮助（含可选分类、页码），返回文本；否则返回 null。
 * @param {{msg?: string, isGroup?: boolean, isMaster?: boolean, sender?: any, member?: any}} e
 */
export function buildPlanetHelp(e) {
  const text = String(e?.msg || '');
  const match = HELP_RE.exec(text);
  if (!match) return null;
  let query = String(match[1] || '').trim();
  let page = null;
  if (query) {
    const tokens = query.split(/\s+/).filter(Boolean);
    if (tokens.length && /^\d+$/.test(tokens[tokens.length - 1])) {
      page = Number(tokens.pop());
      query = tokens.join(' ').trim();
    }
  }
  if (page !== null && (!Number.isInteger(page) || page < 1)) {
    return pageError('页码需为大于 0 的整数。\n例：`p帮助 账号 2`；发送 `p帮助` 查看分类');
  }
  const currentPage = page ?? 1;
  const categories = CATEGORY_DEFS;
  const modules = collectModules(isGroupAdminOrMaster(e));
  if (!query) return buildRoot(categories, modules, currentPage);
  const category = findCategory(query);
  if (!category) {
    return [
      `❓ 未找到分类「${query}」`,
      '',
      `可用分类：${categories.map((c) => c.title).join(' / ')}`,
      '发送 `p帮助` 查看分类目录',
    ].join('\n');
  }
  return buildCategory(category, modules, currentPage);
}

export const __helpInternals = {
  CATEGORY_DEFS,
  DIVIDER,
  DETAIL_PAGE_SIZE,
  ROOT_PAGE_SIZE,
  isGroupAdminOrMaster,
};
