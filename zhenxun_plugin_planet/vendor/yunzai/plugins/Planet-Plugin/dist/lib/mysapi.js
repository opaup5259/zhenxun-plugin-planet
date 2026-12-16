import crypto from 'crypto';
import _ from 'lodash';
import md5 from 'md5';
import settings from './settings.js';
import { HYG_BBS_GIDS, HYG_GAME_BIZ_CN, HYG_GAME_BIZ_OS, HYG_SERVER_CN } from './mysapi/api.js';
import { MysError } from './mysapi/error.js';
import HygApiTool from './mysapi/tool.js';
function randomString(length = 6) {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let out = '';
    for (let i = 0; i < length; i++) {
        out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
}
function logError(msg) {
    if (typeof logger !== 'undefined') {
        logger.error(msg);
    }
}
function logMark(msg) {
    if (typeof logger !== 'undefined') {
        logger.mark(msg);
    }
}
export default class MysHygApi {
    uid;
    cookie;
    server;
    gameBiz;
    apiTool;
    handler;
    e;
    _device;
    _device_fp;
    timeoutMs;
    fetcher;
    memoryCache = new Map();
    constructor(uid, cookie = '', option = {}) {
        this.uid = String(uid ?? '');
        this.handler = option.handler;
        this.e = option.e || {};
        this.timeoutMs = option.timeoutMs ?? 10000;
        this.fetcher = option.fetcher;
        if (typeof cookie !== 'string' && cookie) {
            const ck = Object.values(cookie).find(item => Boolean(item?.ck) && String(item?.uid) === this.uid);
            if (!ck || !ck.ck) {
                throw new Error(`[HYG] UID:${this.uid} 未绑定 Cookie`);
            }
            this._device = ck.device_id || ck.device || option.device || crypto.randomUUID();
            this.cookie = ck.ck;
        }
        else {
            this.cookie = String(cookie || '');
            this._device = option.device || crypto.randomUUID();
        }
        this.server = option.server || this.getServer();
        this.gameBiz = option.gameBiz || (this.server === HYG_SERVER_CN ? HYG_GAME_BIZ_CN : HYG_GAME_BIZ_OS);
        this.apiTool = new HygApiTool(this.uid, this.server, {
            gameBiz: this.gameBiz,
            endpointOverrides: option.endpointOverrides,
        });
    }
    static getLtuid(cookie = '') {
        const ck = String(cookie || '');
        const v2Id = ck.match(/(?:^|;)\s*(?:ltuid_v2|account_id_v2)=(\d+)\s*(?=;|$)/)?.[1];
        return v2Id || ck.match(/(?:^|;)\s*(?:ltuid|account_id|stuid)=(\d+)\s*(?=;|$)/)?.[1] || '';
    }
    getServer() {
        switch (this.uid.slice(0, -8)) {
            case '6':
                return 'prod_official_us';
            case '7':
                return 'prod_official_eu';
            case '8':
                return 'prod_official_asia';
            case '9':
                return 'prod_official_cht';
            case '10':
                return 'prod_gf_us';
            case '15':
                return 'prod_gf_eu';
            case '13':
                return 'prod_gf_jp';
            case '17':
                return 'prod_gf_sg';
            default:
                return HYG_SERVER_CN;
        }
    }
    getDs(query = '', body = '') {
        const salt = this.server === HYG_SERVER_CN
            ? 'xV8v4Qu54lUKrEYFZkJhB8cuOh9Asafs'
            : 'okr4obncj8bw5a65hbnn5oo6ixjc3l9w';
        const t = Math.round(Date.now() / 1000);
        const r = Math.floor(Math.random() * 900000 + 100000);
        const ds = md5(`salt=${salt}&t=${t}&r=${r}&b=${body}&q=${query}`);
        return `${t},${r},${ds}`;
    }
    getDS2() {
        const t = Math.round(Date.now() / 1000);
        const r = randomString(6);
        const sign = md5(`salt=7a047e46eadd8693f09513e55bdf6bd8&t=${t}&r=${r}`);
        return `${t},${r},${sign}`;
    }
    getHeaders(query = '', body = '') {
        const deviceCfg = settings.getConfig('device');
        const defDeviceCfg = settings.getdefSet('device');
        const osVersion = String(_.get(deviceCfg, 'osVersion') ?? _.get(defDeviceCfg, 'osVersion') ?? '13');
        const modelName = String(_.get(deviceCfg, 'modelName') ?? _.get(defDeviceCfg, 'modelName') ?? 'XQ-BC52');
        const deviceInfo = String(_.get(deviceCfg, 'deviceInfo') ??
            _.get(defDeviceCfg, 'deviceInfo') ??
            'Sony/XQ-BC52_EEA/XQ-BC52:13/61.2.A.0.472A/061002A0000472A0046651803:user/release-keys');
        const deviceDisplay = deviceInfo.split('/')[3] || '61.2.A.0.472A';
        const isCn = this.server === HYG_SERVER_CN;
        const client = isCn
            ? {
                app_version: '2.118.1',
                User_Agent: `Mozilla/5.0 (Linux; Android ${osVersion}; ${modelName} Build/${deviceDisplay}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.118.1`,
                Origin: 'https://act.mihoyo.com',
                Referer: 'https://act.mihoyo.com/',
            }
            : {
                app_version: '4.23.0',
                User_Agent: `Mozilla/5.0 (Linux; Android ${osVersion}; ${modelName} Build/${deviceDisplay}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBSOversea/4.23.0`,
                Origin: 'https://act.hoyolab.com',
                Referer: 'https://act.hoyolab.com/',
            };
        return {
            'x-rpc-app_version': client.app_version,
            'User-Agent': client.User_Agent || 'okhttp/4.9.3',
            'x-rpc-sys_version': osVersion,
            'x-rpc-client_type': '2',
            'x-rpc-channel': 'mihoyo',
            Referer: client.Referer,
            DS: this.getDs(query, body),
            Origin: client.Origin,
        };
    }
    getUrl(type, data = {}) {
        const reqData = { ...data, deviceId: data.deviceId || this._device };
        const urlMap = this.apiTool.getUrlMap(reqData);
        const target = urlMap[type];
        if (!target)
            return false;
        let url = target.url;
        const query = target.query || '';
        const noDs = Boolean(target.noDs);
        const dsSalt = target.dsSalt || '';
        if (query) {
            url += url.includes('?') ? `&${query}` : `?${query}`;
        }
        let extraQuery = '';
        if (reqData.query) {
            if (typeof reqData.query === 'object') {
                const parts = [];
                for (const [key, val] of Object.entries(reqData.query)) {
                    if (val === undefined)
                        continue;
                    if (val === null) {
                        parts.push(key);
                    }
                    else if (Array.isArray(val)) {
                        for (const item of val) {
                            parts.push(`${key}[]=${item}`);
                        }
                    }
                    else {
                        parts.push(`${key}=${val}`);
                    }
                }
                extraQuery = parts.join('&');
            }
            else {
                extraQuery = String(reqData.query);
            }
            if (extraQuery) {
                url += url.includes('?') ? `&${extraQuery}` : `?${extraQuery}`;
            }
        }
        const dsQuery = [query, extraQuery].filter(Boolean).join('&');
        let bodyObj = target.body ? { ...target.body } : undefined;
        let bodyStr = bodyObj ? JSON.stringify(bodyObj) : '';
        let headers = this.getHeaders(dsQuery, bodyStr);
        if (target.headers) {
            headers = { ...headers, ...target.headers };
        }
        if (reqData.headers) {
            headers = { ...headers, ...reqData.headers };
        }
        if (reqData.deviceFp) {
            headers['x-rpc-device_fp'] = reqData.deviceFp;
            this._device_fp = { data: { device_fp: reqData.deviceFp } };
        }
        if (this.cookie) {
            headers.cookie = this.cookie;
        }
        if (this._device) {
            headers['x-rpc-device_id'] = this._device;
        }
        if (reqData.deviceId) {
            headers['x-rpc-device_id'] = reqData.deviceId;
        }
        if (reqData.deviceInfo && reqData.modelName && reqData.osVersion) {
            const osVersion = String(reqData.osVersion);
            const modelName = String(reqData.modelName);
            const parts = String(reqData.deviceInfo).split('/');
            const deviceBrand = parts[0] || 'Sony';
            const deviceDisplay = parts[3] || '61.2.A.0.472A';
            try {
                headers['x-rpc-device_name'] = `${deviceBrand} ${modelName}`;
                headers['x-rpc-device_model'] = modelName;
                headers['x-rpc-csm_source'] = 'myself';
                headers['User-Agent'] = `Mozilla/5.0 (Linux; Android ${osVersion}; ${modelName} Build/${deviceDisplay}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/111.0.5563.116 Mobile Safari/537.36 miHoYoBBS/2.118.1`;
            }
            catch (error) {
                logError(`[HYG] 设备信息解析失败：${error?.message || error}`);
            }
        }
        else {
            const deviceCfg = settings.getConfig('device');
            const defDeviceCfg = settings.getdefSet('device');
            const modelName = String(_.get(deviceCfg, 'modelName') ?? _.get(defDeviceCfg, 'modelName') ?? 'XQ-BC52');
            const deviceInfo = String(_.get(deviceCfg, 'deviceInfo') ??
                _.get(defDeviceCfg, 'deviceInfo') ??
                'Sony/XQ-BC52_EEA/XQ-BC52:13/61.2.A.0.472A/061002A0000472A0046651803:user/release-keys');
            const deviceBrand = deviceInfo.split('/')[0] || 'Sony';
            headers['x-rpc-device_name'] = `${deviceBrand} ${modelName}`;
            headers['x-rpc-device_model'] = modelName;
            headers['x-rpc-csm_source'] = 'myself';
        }
        if (dsSalt === 'web') {
            headers.DS = this.getDS2();
        }
        if (type === 'hygAuthKey') {
            headers = {
                ...headers,
                DS: this.getDS2(),
                Host: 'api-takumi.mihoyo.com',
            };
        }
        else if (!dsSalt) {
            headers.DS = this.getDs(dsQuery, bodyStr);
        }
        if (noDs) {
            delete headers.DS;
            if (bodyObj && type !== 'hygExchangeCdkey' && (reqData.deviceId || this._device)) {
                bodyObj = {
                    ...bodyObj,
                    device_id: reqData.deviceId || this._device,
                };
                bodyStr = JSON.stringify(bodyObj);
            }
        }
        const method = bodyObj ? 'POST' : 'GET';
        if (method === 'POST') {
            headers['Content-Type'] = 'application/json';
        }
        return {
            url,
            method,
            headers,
            ...(method === 'POST' ? { body: bodyStr } : {}),
            reserved: Boolean(target.reserved),
        };
    }
    async checkCode(res, type, data = {}) {
        if (!res) {
            throw new Error('米游社接口返回数据为空');
        }
        res.retcode = Number(res.retcode);
        const code = String(res.retcode);
        const config = settings.getConfig('config') || {};
        const rawCode = _.get(config, 'mysCode', []);
        const configCode = !Array.isArray(rawCode)
            ? [String(rawCode)]
            : rawCode.map((item) => String(item));
        if (code === '1034' ||
            code === '10035' ||
            code === '10041' ||
            configCode.includes(code)) {
            if (this.handler?.has?.('mys.req.err') && this.handler?.call) {
                logMark(`[米游社星布谷地查询失败][UID:${this.uid}][qq:${this.e?.user_id || this.e?.sender?.user_id}] 遇到验证码，尝试调用 Handler mys.req.err`);
                res =
                    (await this.handler.call('mys.req.err', this.e, {
                        mysApi: this,
                        type,
                        res,
                        data,
                        mysInfo: this,
                    })) || res;
            }
        }
        if (Number(res.retcode) === 0) {
            return res;
        }
        throw new MysError(code, this.uid, res);
    }
    async enrichDeviceData(data) {
        const next = {
            ...data,
            headers: { ...(data.headers || {}) },
        };
        if (next.deviceFp) {
            next.headers['x-rpc-device_fp'] = next.deviceFp;
        }
        const ltuid = MysHygApi.getLtuid(this.cookie);
        const r = globalThis.redis;
        if (ltuid && r?.get) {
            const hyg = `HYG:DEVICE_FP:${ltuid}`;
            const sources = [
                [`${hyg}:BIND`, `${hyg}:FP`, `${hyg}:ID`],
                [`ZZZ:DEVICE_FP:${ltuid}:BIND`, `ZZZ:DEVICE_FP:${ltuid}:FP`, `ZZZ:DEVICE_FP:${ltuid}:ID`],
                [`genshin:device_fp:${ltuid}:bind`, `genshin:device_fp:${ltuid}:fp`, `genshin:device_fp:${ltuid}:id`],
            ];
            const maxCacheSeconds = 24 * 60 * 60;
            const cacheSeconds = async (...keys) => {
                if (typeof r.ttl !== 'function')
                    return maxCacheSeconds;
                const ttls = await Promise.all(keys.map(key => r.ttl(key)));
                if (ttls.some(ttl => ttl === -2 || ttl === 0))
                    return 0;
                return Math.min(maxCacheSeconds, ...ttls.filter(ttl => ttl > 0));
            };
            let hasBind = false;
            let hasPair = false;
            for (const [i, [bindKey, fpKey, idKey]] of sources.entries()) {
                if (!hasBind) {
                    try {
                        const raw = await r.get(bindKey);
                        const bind = raw ? JSON.parse(raw) : null;
                        if (bind && typeof bind === 'object' && !Array.isArray(bind)) {
                            hasBind = true;
                            next.productName ??= bind.deviceProduct;
                            next.deviceType ??= bind.deviceName;
                            next.modelName ??= bind.deviceModel;
                            next.oaid ??= bind.oaid;
                            next.osVersion ??= bind.androidVersion;
                            next.deviceInfo ??= bind.deviceFingerprint;
                            next.board ??= bind.deviceBoard;
                            if (i > 0 && r.set) {
                                const ttl = await cacheSeconds(bindKey);
                                if (ttl)
                                    await r.set(`${hyg}:BIND`, raw, { EX: ttl });
                            }
                        }
                    }
                    catch {
                    }
                }
                if (!hasPair) {
                    try {
                        const [fp, id] = typeof r.mGet === 'function'
                            ? await r.mGet([fpKey, idKey])
                            : await Promise.all([r.get(fpKey), r.get(idKey)]);
                        if (fp && id) {
                            hasPair = true;
                            next.deviceFp = fp;
                            next.deviceId = id;
                            next.headers['x-rpc-device_fp'] = fp;
                            next.headers['x-rpc-device_id'] = id;
                            if (i > 0 && r.multi) {
                                const ttl = await cacheSeconds(fpKey, idKey);
                                if (ttl) {
                                    await r.multi()
                                        .set(`${hyg}:FP`, fp, { EX: ttl })
                                        .set(`${hyg}:ID`, id, { EX: ttl })
                                        .exec();
                                }
                            }
                        }
                    }
                    catch {
                    }
                }
                if (hasBind && hasPair)
                    break;
            }
        }
        return next;
    }
    async getData(type, data = {}, cached = false) {
        const enriched = await this.enrichDeviceData(data);
        const built = this.getUrl(type, enriched);
        if (!built) {
            throw new Error(`[HYG] 未知米游社接口类型：${type}`);
        }
        const cacheKey = `${type}:${built.url}:${built.body || ''}`;
        if (cached && this.memoryCache.has(cacheKey)) {
            return this.memoryCache.get(cacheKey);
        }
        let res;
        if (this.fetcher) {
            res = await this.fetcher(built.url, {
                method: built.method,
                headers: built.headers,
                body: built.body,
                timeoutMs: this.timeoutMs,
            });
        }
        else {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), this.timeoutMs);
            try {
                const resp = await fetch(built.url, {
                    method: built.method,
                    headers: built.headers,
                    body: built.body,
                    signal: controller.signal,
                });
                clearTimeout(timer);
                const text = await resp.text();
                try {
                    res = text ? JSON.parse(text) : { retcode: resp.ok ? 0 : resp.status, message: resp.statusText };
                }
                catch {
                    res = { retcode: resp.status || -1, message: text || resp.statusText };
                }
            }
            catch (err) {
                clearTimeout(timer);
                throw new Error(err?.name === 'AbortError' ? `米游社请求超时（>${this.timeoutMs}ms）` : err?.message || '米游社请求失败');
            }
        }
        const checked = await this.checkCode(res, type, enriched);
        if (cached) {
            this.memoryCache.set(cacheKey, checked);
        }
        return checked;
    }
    async getUserGameRoles(listAll = false) {
        return this.getData(listAll ? 'hygUserList' : 'hygUser');
    }
    async getGameRecordCard(ltuid) {
        const uid = ltuid || MysHygApi.getLtuid(this.cookie);
        if (!uid) {
            throw new Error('[HYG] 缺少米游社 UID (ltuid)，请先绑定 Cookie');
        }
        return this.getData('gameRecordCard', { query: { uid } });
    }
    async getBbsUserFullInfo(mysUid) {
        return this.getData('bbsUserFullInfo', {
            query: { uid: mysUid, gids: HYG_BBS_GIDS },
        });
    }
    async searchBbsUser(keyword) {
        return this.getData('bbsSearchUser', {
            query: { keyword: encodeURIComponent(keyword), gids: HYG_BBS_GIDS },
        });
    }
    async getHygIndex() {
        return this.getData('hygIndex');
    }
    async getHygRoleBasicInfo() {
        return this.getData('hygRoleBasicInfo');
    }
    async getHygNpcBasic() {
        return this.getData('hygNpcBasic');
    }
    async getSignHome(actId) {
        return this.getData('hygSignHome', { actId });
    }
    async getSignInfo(actId) {
        return this.getData('hygSignInfo', { actId });
    }
    async sign(actId) {
        return this.getData('hygSign', { actId });
    }
    async exchangeCdkey(cdkey) {
        const code = String(cdkey || '').trim();
        if (!code) {
            throw new Error('[HYG] 兑换码不能为空');
        }
        try {
            return await this.getData('hygExchangeCdkey', { cdkey: code });
        }
        catch (err) {
            if (err instanceof MysError) {
                throw err;
            }
            return this.getData('hygExchangeCdkeyFallback', { cdkey: code });
        }
    }
    async getDeviceFp() {
        return this.getData('getFp');
    }
    async deviceLogin(deviceId) {
        return this.getData('deviceLogin', deviceId ? { deviceId } : {});
    }
    async saveDevice(deviceId) {
        return this.getData('saveDevice', deviceId ? { deviceId } : {});
    }
}
//# sourceMappingURL=mysapi.js.map