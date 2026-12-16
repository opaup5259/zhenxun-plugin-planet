import fs from 'fs';
import path from 'path';
import { pluginPath, yunzaiPath } from './path.js';
function mdLineToHtml(line) {
    return line
        .replace(/^\s*\*\s*/, '')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .trim();
}
function readPackageJson(filePath) {
    try {
        if (fs.existsSync(filePath)) {
            return JSON.parse(fs.readFileSync(filePath, 'utf8'));
        }
    }
    catch {
    }
    return {};
}
const logPath = path.join(pluginPath, 'CHANGELOG.md');
const pluginPkg = readPackageJson(path.join(pluginPath, 'package.json'));
const yunzaiPkg = readPackageJson(path.join(yunzaiPath, 'package.json'));
const changelogs = [];
let currentVersion = pluginPkg.version || '0.1.0';
try {
    if (fs.existsSync(logPath)) {
        const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/);
        let current = null;
        let lastItem = null;
        for (const line of lines) {
            const versionRet = /^#\s*([0-9a-zA-Z.\\~-]+)\s*$/.exec(line);
            if (versionRet?.[1]) {
                const v = versionRet[1].trim();
                if (current) {
                    changelogs.push(current);
                }
                else {
                    currentVersion = v;
                }
                current = { version: v, logs: [] };
                lastItem = null;
                continue;
            }
            if (!line.trim() || !current)
                continue;
            if (/^\*/.test(line)) {
                lastItem = { title: mdLineToHtml(line), logs: [] };
                current.logs.push(lastItem);
            }
            else if (/^\s{2,}\*/.test(line) && lastItem) {
                lastItem.logs.push(mdLineToHtml(line));
            }
        }
        if (current)
            changelogs.push(current);
    }
}
catch {
}
const yunzaiVersion = yunzaiPkg.version || '3.0.0';
const isV3 = yunzaiVersion.startsWith('3');
let isMiao = false;
let yunzaiName = 'Yunzai-Bot';
if (yunzaiPkg.name === 'miao-yunzai') {
    isMiao = true;
    yunzaiName = 'Miao-Yunzai';
}
else if (yunzaiPkg.name === 'trss-yunzai') {
    isMiao = true;
    yunzaiName = 'TRSS-Yunzai';
}
else if (yunzaiPkg.name === 'MangoCat-Yunzai') {
    isMiao = true;
    yunzaiName = 'MangoCat-Yunzai';
}
export default {
    isV3,
    isMiao,
    name: yunzaiName,
    version: currentVersion,
    pluginVersion: pluginPkg.version || currentVersion,
    yunzai: yunzaiVersion,
    changelogs,
};
//# sourceMappingURL=version.js.map