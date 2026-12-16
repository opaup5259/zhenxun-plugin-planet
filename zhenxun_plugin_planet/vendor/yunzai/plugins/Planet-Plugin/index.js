/// <reference path="./src/@types/yunzai/index.d.ts"/>
import { configPath, dataPath, appPath } from './dist/lib/path.js'
import fs from 'fs'

try {
  await import('source-map-support/register.js')
} catch {
  //
}

logger.info('*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*')
logger.info('Planet-Plugin 加载中')
logger.info('仓库地址 https://github.com/Petitopia/Planet-Plugin')
logger.info('Created By Petitopia')
logger.info('*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*-*')

void [configPath, dataPath].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
})

const files = fs.existsSync(appPath)
  ? fs.readdirSync(appPath).filter(file => file.endsWith('.js'))
  : []

const ret = []

files.forEach(file => {
  ret.push(import(`./dist/apps/${file}`))
})

const retPromise = await Promise.allSettled(ret)

const apps = {}

for (const i in files) {
  const name = files[i].replace('.js', '')

  if (retPromise[i].status != 'fulfilled') {
    logger.error(`[Planet-Plugin] 载入模块${logger.red(name)}错误`)
    logger.error(retPromise[i].reason)
    continue
  }

  apps[name] = retPromise[i].value[Object.keys(retPromise[i].value)[0]]
}

export { apps }
