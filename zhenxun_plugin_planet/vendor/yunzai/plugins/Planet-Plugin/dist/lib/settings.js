import { configPath, dataPath, defPath, pluginName } from './path.js';
import chokidar from 'chokidar';
import YAML from 'yaml';
import path from 'path';
import fs from 'fs';
function logMark(msg) {
    if (typeof logger !== 'undefined') {
        logger.mark(msg);
    }
}
function logError(msg, err) {
    if (typeof logger !== 'undefined') {
        logger.error(msg, err);
    }
    else {
        console.error(msg, err);
    }
}
class Setting {
    defPath;
    configPath;
    defSet;
    config;
    dataPath;
    data;
    watcher;
    changeHandlers;
    constructor() {
        this.defPath = defPath;
        this.defSet = {};
        this.configPath = configPath;
        this.config = {};
        this.dataPath = dataPath;
        this.data = {};
        this.watcher = { config: {}, defSet: {} };
        this.changeHandlers = {};
        this.initCfg();
    }
    onChange(app, handler) {
        this.changeHandlers[app] = handler;
    }
    initCfg() {
        if (!fs.existsSync(this.defPath))
            return;
        const filesList = fs
            .readdirSync(this.defPath)
            .filter(file => file.endsWith('.yaml'));
        if (!fs.existsSync(this.configPath)) {
            fs.mkdirSync(this.configPath, { recursive: true });
        }
        for (const file of filesList) {
            if (!fs.existsSync(path.join(this.configPath, file))) {
                fs.copyFileSync(path.join(this.defPath, file), path.join(this.configPath, file));
            }
            this.watch(path.join(this.configPath, file), file.replace('.yaml', ''), 'config');
        }
    }
    merge() {
        const sets = {};
        if (!fs.existsSync(this.defPath))
            return sets;
        const appsConfig = fs
            .readdirSync(this.defPath)
            .filter(file => file.endsWith('.yaml'));
        for (const appConfig of appsConfig) {
            const filename = appConfig.replace(/\.yaml$/g, '').trim();
            sets[filename] = this.getConfig(filename);
        }
        return sets;
    }
    analysis(configObj) {
        for (const key of Object.keys(configObj)) {
            this.setConfig(key, configObj[key]);
        }
    }
    getData(filepath, filename) {
        const targetFile = `${filename}.yaml`;
        const fullDir = path.join(this.dataPath, filepath);
        const fullPath = path.join(fullDir, targetFile);
        try {
            if (!fs.existsSync(fullPath))
                return false;
            return YAML.parse(fs.readFileSync(fullPath, 'utf8'));
        }
        catch (error) {
            logError(`[${pluginName}] [${targetFile}] 读取失败`, error);
            return false;
        }
    }
    setData(filepath, filename, data) {
        const targetFile = `${filename}.yaml`;
        const fullDir = path.join(this.dataPath, filepath);
        try {
            if (!fs.existsSync(fullDir)) {
                fs.mkdirSync(fullDir, { recursive: true });
            }
            fs.writeFileSync(path.join(fullDir, targetFile), YAML.stringify(data), 'utf8');
            return true;
        }
        catch (error) {
            logError(`[${pluginName}] [${targetFile}] 写入失败`, error);
            return false;
        }
    }
    getDefSet(app) {
        return this.getYaml(app, 'defSet');
    }
    getdefSet(app) {
        return this.getDefSet(app);
    }
    getConfig(app) {
        const def = this.getDefSet(app);
        const cfg = this.getYaml(app, 'config');
        return deepMerge({}, def, cfg);
    }
    setConfig(app, obj) {
        const current = this.getConfig(app);
        const merged = deepMerge({}, current, obj);
        return this.setYaml(app, 'config', merged);
    }
    setSingleConfig(app, key, value) {
        const current = this.getConfig(app);
        if (value && typeof value === 'object' && !Array.isArray(value)) {
            current[key] = deepMerge({}, current[key] || {}, value);
        }
        else {
            current[key] = value;
        }
        return this.setYaml(app, 'config', current);
    }
    addArrayleConfig(app, key, value) {
        const current = this.getConfig(app);
        const list = Array.isArray(current[key]) ? [...current[key]] : [];
        if (!list.includes(value))
            list.push(value);
        current[key] = list;
        return this.setYaml(app, 'config', current);
    }
    removeArrayleConfig(app, key, value) {
        const current = this.getConfig(app);
        if (!Array.isArray(current[key]))
            return false;
        current[key] = current[key].filter((item) => item !== value);
        return this.setYaml(app, 'config', current);
    }
    setYaml(app, type, obj) {
        const file = this.getFilePath(app, type);
        try {
            const dir = path.dirname(file);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            fs.writeFileSync(file, YAML.stringify(obj), 'utf8');
            this[type][app] = obj;
            this.changeHandlers[app]?.();
            return true;
        }
        catch (error) {
            logError(`[${pluginName}] [${app}] 写入失败`, error);
            return false;
        }
    }
    getYaml(app, type) {
        const file = this.getFilePath(app, type);
        if (this[type][app])
            return this[type][app];
        try {
            if (!fs.existsSync(file))
                return {};
            this[type][app] = YAML.parse(fs.readFileSync(file, 'utf8')) || {};
        }
        catch (error) {
            logError(`[${pluginName}] 读取配置 [${app}] 失败`, error);
            return {};
        }
        this.watch(file, app, type);
        return this[type][app];
    }
    getFilePath(app, type) {
        const appFilename = `${app}.yaml`;
        if (type === 'defSet') {
            return path.join(this.defPath, appFilename);
        }
        const target = path.join(this.configPath, appFilename);
        const defTarget = path.join(this.defPath, appFilename);
        if (!fs.existsSync(target) && fs.existsSync(defTarget)) {
            try {
                if (!fs.existsSync(this.configPath)) {
                    fs.mkdirSync(this.configPath, { recursive: true });
                }
                fs.copyFileSync(defTarget, target);
            }
            catch (error) {
                logError(`[${pluginName}] 缺失默认文件 [${app}]`, error);
            }
        }
        return target;
    }
    watch(file, app, type) {
        if (this.watcher[type][app])
            return;
        if (!fs.existsSync(file))
            return;
        const watcher = chokidar.watch(file, { ignoreInitial: true });
        watcher.on('change', () => {
            delete this[type][app];
            logMark(`[${pluginName}][修改配置文件][${type}][${app}]`);
            this.changeHandlers[app]?.();
        });
        this.watcher[type][app] = watcher;
    }
    async closeWatchers() {
        for (const group of ['config', 'defSet']) {
            for (const key of Object.keys(this.watcher[group])) {
                await this.watcher[group][key]?.close();
                delete this.watcher[group][key];
            }
        }
    }
}
function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}
function deepMerge(target, ...sources) {
    for (const src of sources) {
        if (!isPlainObject(src))
            continue;
        for (const [k, v] of Object.entries(src)) {
            if (isPlainObject(v) && isPlainObject(target[k])) {
                target[k] = deepMerge({ ...target[k] }, v);
            }
            else {
                target[k] = v;
            }
        }
    }
    return target;
}
export default new Setting();
//# sourceMappingURL=settings.js.map