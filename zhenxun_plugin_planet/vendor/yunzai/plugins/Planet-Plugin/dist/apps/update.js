import { exec } from 'child_process';
import { promisify } from 'util';
import _ from 'lodash';
import { rulePrefix } from '../lib/common.js';
import { pluginPath } from '../lib/path.js';
import { PlanetPlugin } from '../lib/plugin.js';
import settings from '../lib/settings.js';
const execAsync = promisify(exec);
export class Update extends PlanetPlugin {
    lastCheckCommit = '';
    constructor() {
        super({
            name: '[Planet-Plugin]Update',
            dsc: '星布谷地插件更新检查',
            event: 'message',
            priority: _.get(settings.getConfig('priority'), 'update', 70),
            rule: [
                {
                    reg: `${rulePrefix}\\s*(插件)?检查更新$`,
                    fnc: 'checkUpdate',
                },
                {
                    reg: `${rulePrefix}\\s*(插件)?(强制)?更新(插件)?$`,
                    fnc: 'doUpdate',
                },
            ],
        });
        const updateCfg = _.get(settings.getConfig('config'), 'update', {});
        this.task = [
            {
                name: 'Planet-Plugin自动检测更新',
                cron: _.get(updateCfg, 'cron', '0 0/10 * * * ?'),
                fnc: () => this.checkUpdateTask(),
            },
        ];
    }
    async checkUpdate() {
        try {
            await execAsync('git fetch --quiet', { cwd: pluginPath, timeout: 10000 });
            const { stdout } = await execAsync('git log HEAD..@{u} --oneline -n 5', {
                cwd: pluginPath,
                timeout: 8000,
            });
            const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
            if (!lines.length) {
                await this.reply('Planet-Plugin 当前已是最新版本。');
            }
            else {
                await this.reply(`检测到 ${lines.length} 个新提交：\n${lines.join('\n')}\n主人可发送「p更新」拉取更新。`);
            }
        }
        catch (err) {
            await this.reply(`检查更新失败（可能未配置上游分支或离线环境）：${err?.message || '未知错误'}`);
        }
        return true;
    }
    async doUpdate() {
        if (!this.e.isMaster) {
            await this.reply('仅 Bot 主人可执行更新插件操作。');
            return true;
        }
        const force = (this.e.msg || '').includes('强制');
        try {
            const cmd = force ? 'git reset --hard && git pull --rebase' : 'git pull --ff-only';
            const { stdout } = await execAsync(cmd, { cwd: pluginPath, timeout: 20000 });
            await this.reply(`Planet-Plugin 更新完成：\n${stdout.trim() || 'Already up to date.'}\n请重启 Yunzai 生效。`);
        }
        catch (err) {
            await this.reply(`更新失败：${err?.message || '请检查工作区是否有未提交改动'}`);
        }
        return true;
    }
    async checkUpdateTask() {
        const updateCfg = _.get(settings.getConfig('config'), 'update', {});
        if (!_.get(updateCfg, 'autoCheck', false) || typeof Bot === 'undefined')
            return;
        try {
            await execAsync('git fetch --quiet', { cwd: pluginPath, timeout: 10000 });
            const { stdout } = await execAsync('git log HEAD..@{u} --oneline -n 3', {
                cwd: pluginPath,
                timeout: 8000,
            });
            const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
            if (!lines.length)
                return;
            const latestHash = lines[0].split(' ')[0];
            if (latestHash === this.lastCheckCommit)
                return;
            this.lastCheckCommit = latestHash;
            logger.info(`[Planet-Plugin] 检测到上游更新：${lines[0]}`);
        }
        catch {
        }
    }
}
//# sourceMappingURL=update.js.map