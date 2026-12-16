// 给 Planet-Plugin 的 e.runtime.render 用的最小 Yunzai 渲染器：
// art-template 渲染 templates -> Edge/Chrome(headless) 截图 #container -> base64://
// 原插件期望的 render(pluginName, tplPath, data, cfg) 形状与 Yunzai 一致。

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import template from 'art-template';
import puppeteer from 'puppeteer-core';

function scanForBrowsers(root, depth = 4) {
  const found = [];
  const names = new Set(['chrome', 'chromium', 'headless_shell', 'chrome-headless-shell', 'msedge', 'google-chrome']);
  const walk = (dir, level) => {
    if (level > depth || !dir) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, level + 1);
      } else if (ent.isFile() && names.has(ent.name)) {
        found.push(full);
      }
    }
  };
  walk(root, 0);
  return found;
}

function findBrowser() {
  const env = process.env.PLANET_CHROME || process.env.PLANET_BROWSER
    || process.env.HTMLRENDER_BROWSER_EXECUTABLE_PATH
    || process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH || '';
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const candidates = [
    env,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/usr/lib/chromium/chromium',
    '/usr/lib/chromium-browser/chromium-browser',
    '/usr/bin/microsoft-edge',
    '/usr/bin/microsoft-edge-stable',
    '/opt/google/chrome/chrome',
    '/opt/microsoft/msedge/msedge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    home ? path.join(home, '.cache/puppeteer') : '',
    process.env.PLAYWRIGHT_BROWSERS_PATH || '',
    home ? path.join(home, '.cache/ms-playwright') : '',
    '/root/.cache/ms-playwright',
    '/ms-playwright',
  ];
  for (const item of candidates) {
    if (!item) continue;
    try {
      if (fs.existsSync(item)) {
        if (fs.statSync(item).isDirectory()) {
          const found = scanForBrowsers(item, 5);
          if (found.length) return found[0];
        } else {
          return item;
        }
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function dbg(...args) {
  if (process.env.PLANET_BRIDGE_DEBUG) {
    process.stderr.write(`[planet-bridge][DEBUG] ${args.join(' ')}\n`);
  }
}

async function withTimeout(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} 超时（${ms}ms）`)), ms);
        if (timer.unref) timer.unref();
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createRenderer({ pluginRoot, enabled = true }) {
  const resourcesPath = path.join(pluginRoot, 'resources');
  const tmpDir = path.join(pluginRoot, '.render-tmp');
  const profileDir = path.join(pluginRoot, '.render-profile');
  const executable = enabled ? findBrowser() : null;
  let browserPromise = null;
  let seq = 0;
  dbg('渲染器', enabled ? '启用' : '关闭', '浏览器', executable || '未找到');

  function available() {
    return !!executable;
  }

  async function getBrowser() {
    if (!executable) throw new Error('未找到 Edge/Chrome（可用 PLANET_CHROME 指定）');
    if (!browserPromise) {
      browserPromise = puppeteer
        .launch({
          executablePath: executable,
          headless: true,
          protocolTimeout: Number(process.env.PLANET_BRIDGE_PROTOCOL_TIMEOUT || 45000),
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-gpu',
            '--disable-dev-shm-usage',
            '--hide-scrollbars',
            '--allow-file-access-from-files',
            `--user-data-dir=${profileDir}`,
          ],
        })
        .then((browser) => {
          browser.on('disconnected', () => {
            browserPromise = null;
          });
          return browser;
        })
        .catch((err) => {
          browserPromise = null;
          throw err;
        });
    }
    return browserPromise;
  }

  async function render(pluginName, renderPath, renderData = {}, cfg = {}) {
    if (!available()) return null;
    try {
      // 与 Yunzai 一样，模板里的 resources 路径由插件 beforeRender 接管；
      // 这里用正斜杠的磁盘路径，模板语法里的 path.join 在 Windows 上仍可用。
      const resPath = resourcesPath.replaceAll('\\', '/') + '/';
      let data = { ...renderData, pluResPath: resPath };
      if (typeof cfg.beforeRender === 'function') {
        data = cfg.beforeRender({ data });
      }
      dbg('开始渲染', renderPath);
      const tplFile = path.join(resourcesPath, renderPath);
      if (!fs.existsSync(tplFile)) throw new Error(`模板不存在: ${tplFile}`);

      let html = template(tplFile, data);
      // 页面里的资源路径要换成 file:// URL。注意 getImg() 已经返回了 file://<磁盘路径>，
      // 只替换磁盘路径前缀会把 file:// 前缀叠成 file://file://...，导致图片全部加载失败。
      // 三种形态都要识别：file:///<磁盘路径>、file://<磁盘路径>、<磁盘路径>。
      const resUrl = pathToFileURL(resourcesPath).href.replace(/\/?$/, '/');
      const resPathRe = resPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      html = html.replace(
        new RegExp(`file:///${resPathRe}|file://${resPathRe}|${resPathRe}`, 'g'),
        resUrl,
      );
      dbg('模板完成', renderPath, 'html长度', html.length);

      fs.mkdirSync(tmpDir, { recursive: true });
      const htmlFile = path.join(tmpDir, `render-${Date.now()}-${++seq}.html`);
      fs.writeFileSync(htmlFile, html, 'utf8');

      let page = null;
      try {
        dbg('等待浏览器');
        const browser = await withTimeout(getBrowser(), 30000, '浏览器启动');
        dbg('浏览器就绪');
        page = await withTimeout(browser.newPage(), 20000, '新建页面');
        dbg('页面就绪');
        await withTimeout(
          page.setViewport({ width: 1500, height: 1200, deviceScaleFactor: 1 }),
          10000,
          '设置视口',
        );
        // 不用 waitUntil: 'load'：大陆服务器访问外链图片（gameta.gg 等）可能长时间挂起，
        // 到 domcontentloaded 就够，图片下面按 4 秒上限等。
        await withTimeout(
          page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'domcontentloaded', timeout: 20000 }),
          25000,
          '打开页面',
        );
        dbg('页面打开', renderPath);
        // 等图片/字体；外链图挂了也不影响截图
        const imageStats = await withTimeout(
          page.evaluate(async () => {
            try {
              await Promise.race([
                document.fonts?.ready,
                new Promise((resolve) => setTimeout(resolve, 4000)),
              ]);
            } catch {}
            await Promise.all(
              Array.from(document.images || []).map((img) =>
                img.complete
                  ? Promise.resolve()
                  : new Promise((resolve) => {
                      const done = () => resolve();
                      img.addEventListener('load', done, { once: true });
                      img.addEventListener('error', done, { once: true });
                      setTimeout(done, 4000);
                    }),
              ),
            );
            const imgs = Array.from(document.images || []);
            return {
              total: imgs.length,
              broken: imgs
                .filter((img) => img.complete && !img.naturalWidth)
                .map((img) => img.src)
                .slice(0, 3),
            };
          }),
          7000,
          '等待图片/字体',
        ).catch(() => null);
        if (imageStats) {
          dbg(
            '图片',
            `${imageStats.total} 张，未加载 ${imageStats.broken.length} 张`,
            imageStats.broken.join(' '),
          );
        }
        dbg('资源等待完成', renderPath);
        const handle = await withTimeout(
          (async () => (await page.$('#container')) || (await page.$('body')))(),
          10000,
          '查找截图节点',
        );
        const format = (process.env.PLANET_BRIDGE_RENDER_FORMAT || 'jpeg').toLowerCase();
        dbg('开始截图', renderPath);
        const png = await withTimeout(
          handle.screenshot(
            format === 'jpeg' || format === 'jpg'
              ? { type: 'jpeg', quality: Number(process.env.PLANET_BRIDGE_RENDER_QUALITY || 90), captureBeyondViewport: true }
              : { type: 'png', captureBeyondViewport: true },
          ),
          30000,
          '截图',
        );
        dbg('截图完成', renderPath, '字节', png.length);
        return 'base64://' + Buffer.from(png).toString('base64');
      } finally {
        if (page) {
          await withTimeout(page.close().catch(() => {}), 5000, '关闭页面').catch(() => {});
        }
        try {
          fs.rmSync(htmlFile, { force: true });
        } catch {}
      }
    } catch (err) {
      // 渲染失败不打断指令：返回 null，让原插件走自己的文字兜底
      process.stderr.write(`[planet-bridge][WARN] 渲染失败（${renderPath}）：${err?.stack || err}\n`);
      return null;
    }
  }

  async function close() {
    const pending = browserPromise;
    browserPromise = null;
    if (pending) {
      const browser = await pending.catch(() => null);
      if (browser) await browser.close().catch(() => {});
    }
  }

  return { render, close, available };
}
