/// <reference path="./src/@types/yunzai/index.d.ts"/>
import { resourcesPath } from './dist/lib/path.js'
import settings from './dist/lib/settings.js'
import lodash from 'lodash'
import path from 'path'

export function supportGuoba() {
  const allGroup = []
  if (Bot?.gl?.forEach) {
    Bot.gl.forEach((v, k) => {
      allGroup.push({ label: `${v.group_name}(${k})`, value: String(k) })
    })
  }

  const sourceList = [
    { id: 'xbgd', label: '星光小站 (xbgd)' },
    { id: 'bugubook', label: '杏鲍菇手册 (bugubook)' },
    { id: 'local', label: '本地静态库与UGC兜底 (local)' },
    { id: 'buyan', label: 'Buyan Cookbook (buyan)' },
    { id: 'miyoushe', label: '米游社 Planet 预留/Mock (miyoushe)' },
    { id: 'mock', label: '本地 Mock 模拟源 (mock)' },
  ]

  const sourceSchemas = sourceList.flatMap(src => [
    {
      component: 'Divider',
      label: src.label,
    },
    {
      field: `sources.items.${src.id}.enabled`,
      label: `启用 ${src.id}`,
      component: 'Switch',
    },
    {
      field: `sources.items.${src.id}.priority`,
      label: `${src.id} 优先级 (0-100)`,
      bottomHelpMessage: '数值越大优先级越高（0~100），异常时自动降级到下一优先级源',
      component: 'InputNumber',
      componentProps: {
        min: 0,
        max: 100,
        placeholder: '0~100',
      },
    },
    {
      field: `sources.items.${src.id}.baseUrl`,
      label: `${src.id} 接口地址`,
      component: 'Input',
      componentProps: {
        placeholder: '可选自定义 API 地址',
      },
    },
    {
      field: `sources.items.${src.id}.token`,
      label: `${src.id} 服务凭证 Token`,
      component: 'InputPassword',
      componentProps: {
        placeholder: '可选 service_token',
      },
    },
  ])

  return {
    pluginInfo: {
      name: 'Planet-Plugin',
      title: '星布谷地插件',
      author: '@Petitopia',
      authorLink: 'https://github.com/Petitopia',
      link: 'https://github.com/Petitopia/Planet-Plugin',
      isV3: true,
      isV2: false,
      description: '提供《星布谷地》菜谱、图鉴、菜价、互助与社区查询功能',
      icon: 'bi:stars',
      iconColor: '#7ed99e',
      iconPath: path.join(resourcesPath, 'common/images/logo.png'),
    },
    configInfo: {
      schemas: [
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '通用设置',
        },
        {
          field: 'config.render.scale',
          label: '渲染精度',
          bottomHelpMessage: '设置插件图片渲染精度（50~200，建议100；官方 QQBot 建议不超过 85）',
          component: 'InputNumber',
          required: true,
          componentProps: { min: 50, max: 200, placeholder: '100' },
        },
        {
          field: 'config.recallMsg',
          label: '消息撤回时间',
          bottomHelpMessage: '提示类消息自动撤回时间（秒），0~120，0 为不撤回',
          component: 'InputNumber',
          componentProps: { min: 0, max: 120, placeholder: '0' },
        },
        {
          field: 'config.query.others',
          label: '允许查询他人信息',
          bottomHelpMessage: '是否允许通过 @他人 查询绑定或收集进度',
          component: 'Switch',
        },
        {
          field: 'config.buttons.enable',
          label: 'QQBot 快捷按钮',
          bottomHelpMessage: '在支持的 QQBot 环境下附加交互按钮，不支持环境自动回退',
          component: 'Switch',
        },
        {
          field: 'config.update.autoCheck',
          label: '自动检查更新',
          component: 'Switch',
        },
        {
          field: 'config.update.cron',
          label: '更新检查 Cron',
          component: 'EasyCron',
          componentProps: { placeholder: '0 0/10 * * * ?' },
        },
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '多数据源优先级（0-100）',
        },
        ...sourceSchemas,
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '订阅推送与定时任务',
        },
        {
          field: 'subscribe.vegPriceCron',
          label: '菜价刷新前提醒 Cron',
          component: 'EasyCron',
          componentProps: { placeholder: '0 50 7,19 * * ?' },
        },
        {
          field: 'subscribe.vegPriceGroups',
          label: '菜价提醒订阅群',
          component: 'Select',
          componentProps: { mode: 'multiple', options: allGroup },
        },
        {
          field: 'subscribe.dailyGuideCron',
          label: '每日必做提醒 Cron',
          component: 'EasyCron',
          componentProps: { placeholder: '0 30 8 * * ?' },
        },
        {
          field: 'subscribe.dailyGuideGroups',
          label: '每日必做订阅群',
          component: 'Select',
          componentProps: { mode: 'multiple', options: allGroup },
        },
        {
          field: 'subscribe.newsCron',
          label: '米游社资讯检查 Cron',
          component: 'EasyCron',
          componentProps: { placeholder: '0 0/30 * * * ?' },
        },
        {
          field: 'subscribe.newsGroups',
          label: '资讯推送订阅群',
          component: 'Select',
          componentProps: { mode: 'multiple', options: allGroup },
        },
        {
          field: 'subscribe.birthdayGroups',
          label: '友邻生日提醒群',
          component: 'Select',
          componentProps: { mode: 'multiple', options: allGroup },
        },
        {
          component: 'SOFT_GROUP_BEGIN',
          label: '安全与 AI 问答设置',
        },
        {
          field: 'config.safety.wishDailyLimit',
          label: '每日星念投递上限',
          component: 'InputNumber',
          componentProps: { min: 1, max: 20 },
        },
        {
          field: 'config.safety.ugcCooldownSec',
          label: 'UGC 发布冷却时间(秒)',
          component: 'InputNumber',
          componentProps: { min: 0, max: 300 },
        },
        {
          field: 'config.ai.enableLlm',
          label: '启用外部 LLM 兜底',
          bottomHelpMessage: '关闭时仅使用本地知识库回答，防止幻觉且零成本',
          component: 'Switch',
        },
        {
          field: 'config.ai.apiBase',
          label: 'LLM API Base',
          component: 'Input',
        },
        {
          field: 'config.ai.apiKey',
          label: 'LLM API Key',
          component: 'InputPassword',
        },
        {
          field: 'config.ai.model',
          label: 'LLM 模型名称',
          component: 'Input',
        },
      ],
      getConfigData() {
        return settings.merge()
      },
      setConfigData(data, { Result }) {
        const nextConfig = {}
        for (const [keyPath, value] of Object.entries(data)) {
          lodash.set(nextConfig, keyPath, value)
        }
        const merged = lodash.merge({}, settings.merge(), nextConfig)
        settings.analysis(merged)
        return Result.ok({}, '保存成功~')
      },
    },
  }
}
