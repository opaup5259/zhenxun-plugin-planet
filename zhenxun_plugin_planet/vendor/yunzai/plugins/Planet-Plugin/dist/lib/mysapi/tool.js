import crypto from 'crypto';
import _ from 'lodash';
import settings from '../settings.js';
import { BBS_API, HYG_BBS_FORUM_OFFICIAL, HYG_BBS_GIDS, HYG_GAME_BIZ_CN, HYG_GAME_BIZ_OS, HYG_LUNA_HOME_API, HYG_LUNA_INFO_API, HYG_LUNA_OS_API, HYG_LUNA_SIGN_API, HYG_SDK_OS_URL, HYG_SDK_URL, HYG_SERVER_CN, HYG_SIGN_ACT_ID, HYG_SIGN_ACT_ID_OS, HYG_SIGN_GAME, NEW_URL, OLD_URL, OS_ACCOUNT_API, OS_HOST, OS_PUBLIC_DATA_API, OS_RECORD_HOST, PUBLIC_DATA_API, } from './api.js';
function generateSeed(length = 19) {
    const chars = '0123456789abcdef';
    let out = '';
    for (let i = 0; i < length; i++) {
        out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
}
export default class HygApiTool {
    uid;
    isHyg = true;
    server;
    game = 'hyg';
    uuid;
    gameBiz;
    host;
    hostRecord;
    hostPublicData;
    hostBbs = '';
    accountApi_os = '';
    hygUrlMap;
    endpointOverrides;
    constructor(uid, server = HYG_SERVER_CN, options) {
        this.uid = String(uid || '');
        this.server = server || HYG_SERVER_CN;
        this.uuid = crypto.randomUUID();
        this.endpointOverrides = options?.endpointOverrides || {};
        if (this.isCnServer()) {
            this.gameBiz = options?.gameBiz || HYG_GAME_BIZ_CN;
            this.host = `${OLD_URL}/`;
            this.hostRecord = `${NEW_URL}/`;
            this.hostPublicData = `${PUBLIC_DATA_API}/`;
            this.hostBbs = `${BBS_API}/`;
        }
        else {
            this.gameBiz = options?.gameBiz || HYG_GAME_BIZ_OS;
            this.host = `${OS_HOST}/`;
            this.hostRecord = `${OS_RECORD_HOST}/`;
            this.hostPublicData = `${OS_PUBLIC_DATA_API}/`;
            this.accountApi_os = `${OS_ACCOUNT_API}/`;
        }
        this.hygUrlMap = {
            hygUser: {
                url: `${this.host}binding/api/getUserGameRolesByCookie`,
                query: `game_biz=${this.gameBiz}&region=${this.server}&game_uid=${this.uid}`,
            },
            hygUserList: {
                url: `${this.host}binding/api/getUserGameRolesByCookie`,
                query: `game_biz=${this.gameBiz}`,
            },
            gameRecordCard: {
                url: `${this.hostRecord}game_record/app/card/wapi/getGameRecordCard`,
            },
            bbsForumPosts: {
                url: `${this.hostBbs || `${BBS_API}/`}post/wapi/getForumPostList`,
                query: `forum_id=${HYG_BBS_FORUM_OFFICIAL}&gids=${HYG_BBS_GIDS}&is_good=false&is_hot=false&page_size=10&sort_type=1`,
                noDs: true,
            },
            bbsHomeNew: {
                url: `${this.hostBbs || `${BBS_API}/`}apihub/api/home/new`,
                query: `gids=${HYG_BBS_GIDS}&parts=1%2C3%2C4&device=OnePlus%20IN2025&cpu=placeholder&version=3`,
                noDs: true,
            },
            bbsUserFullInfo: {
                url: `${this.hostBbs || `${BBS_API}/`}user/wapi/getUserFullInfo`,
                noDs: true,
                headers: {
                    Referer: 'https://www.miyoushe.com/',
                    Origin: 'https://www.miyoushe.com',
                    'x-rpc-client_type': '4',
                },
            },
            bbsSearchUser: {
                url: `${this.hostBbs || `${BBS_API}/`}user/wapi/searchUser`,
                noDs: true,
                headers: {
                    Referer: 'https://www.miyoushe.com/',
                    Origin: 'https://www.miyoushe.com',
                    'x-rpc-client_type': '4',
                },
            },
            bbsPostFull: {
                url: `${this.hostBbs || `${BBS_API}/`}post/wapi/getPostFull`,
                noDs: true,
                headers: {
                    Referer: 'https://www.miyoushe.com/',
                    Origin: 'https://www.miyoushe.com',
                    'x-rpc-client_type': '4',
                },
            },
            hygIndex: {
                url: `${this.host}event/game_record_hyg/api/hyg/index`,
                query: `uid=${this.uid}&region=${this.server}`,
            },
            hygRoleBasicInfo: {
                url: `${this.host}event/game_record_hyg/api/hyg/role/basicInfo`,
                query: `uid=${this.uid}&region=${this.server}`,
            },
            hygNpcBasic: {
                url: `${this.host}event/game_record_hyg/api/hyg/npc/basic`,
                query: `uid=${this.uid}&region=${this.server}`,
            },
            hygNote: {
                url: `${this.hostRecord}event/game_record_hyg/api/hyg/note`,
                query: `role_id=${this.uid}&server=${this.server}`,
                reserved: true,
            },
            hygMonthly: {
                url: `${this.host}event/hyg_ledger/month_info`,
                query: `uid=${this.uid}&region=${this.server}`,
                reserved: true,
            },
            ...this.getSignEndpoints(),
        };
    }
    isCnServer() {
        return [HYG_SERVER_CN].includes(this.server);
    }
    getSignEndpoints(actId) {
        const isCn = this.isCnServer();
        const activity = actId ?? (isCn ? HYG_SIGN_ACT_ID : HYG_SIGN_ACT_ID_OS);
        const query = `lang=zh-cn&act_id=${activity}`;
        const headers = { 'x-rpc-signgame': HYG_SIGN_GAME };
        return {
            hygSignHome: {
                url: isCn ? HYG_LUNA_HOME_API : `${HYG_LUNA_OS_API}/home`,
                query,
                noDs: true,
                headers,
            },
            hygSignInfo: {
                url: isCn ? HYG_LUNA_INFO_API : `${HYG_LUNA_OS_API}/info`,
                query: isCn ? `${query}&region=${this.server}&uid=${this.uid}` : query,
                headers,
            },
            hygSign: {
                url: isCn ? HYG_LUNA_SIGN_API : `${HYG_LUNA_OS_API}/sign`,
                body: {
                    act_id: activity,
                    ...(isCn ? { region: this.server, uid: this.uid } : {}),
                    lang: 'zh-cn',
                },
                headers,
            },
        };
    }
    getUrlMap(data = {}) {
        const deviceCfg = settings.getConfig('device');
        const defDeviceCfg = settings.getdefSet('device');
        const productName = data.productName ?? _.get(deviceCfg, 'productName') ?? _.get(defDeviceCfg, 'productName') ?? 'XQ-BC52_EEA';
        const deviceType = data.deviceType ?? _.get(deviceCfg, 'productType') ?? _.get(defDeviceCfg, 'productType') ?? 'XQ-BC52';
        const modelName = data.modelName ?? _.get(deviceCfg, 'modelName') ?? _.get(defDeviceCfg, 'modelName') ?? 'XQ-BC52';
        const oaid = data.oaid ?? this.uuid;
        const osVersion = String(data.osVersion ?? _.get(deviceCfg, 'osVersion') ?? _.get(defDeviceCfg, 'osVersion') ?? '13');
        const deviceInfo = data.deviceInfo ??
            _.get(deviceCfg, 'deviceInfo') ??
            _.get(defDeviceCfg, 'deviceInfo') ??
            'Sony/XQ-BC52_EEA/XQ-BC52:13/61.2.A.0.472A/061002A0000472A0046651803:user/release-keys';
        const board = data.board ?? _.get(deviceCfg, 'board') ?? _.get(defDeviceCfg, 'board') ?? 'lahaina';
        const parts = String(deviceInfo).split('/');
        const deviceBrand = parts[0] || 'Sony';
        const deviceDisplay = parts[3] || '61.2.A.0.472A';
        const cnDeviceEndpoints = {
            getFp: {
                url: `${this.hostPublicData}device-fp/api/getFp`,
                body: {
                    app_name: 'bbs_cn',
                    bbs_device_id: `${this.uuid}`,
                    device_fp: '38d805c20d53d',
                    device_id: 'cc57c40f763ae4cc',
                    ext_fields: JSON.stringify({
                        proxyStatus: 1,
                        isRoot: 0,
                        romCapacity: '768',
                        deviceName: modelName,
                        productName,
                        romRemain: '657',
                        hostname: 'BuildHost',
                        screenSize: '1096x2434',
                        isTablet: 0,
                        aaid: this.uuid,
                        model: modelName,
                        brand: deviceBrand,
                        hardware: 'qcom',
                        deviceType,
                        devId: 'REL',
                        serialNumber: 'unknown',
                        sdCapacity: 224845,
                        buildTime: '1692775759000',
                        buildUser: 'BuildUser',
                        simState: 1,
                        ramRemain: '115803',
                        appUpdateTimeDiff: 1794929333391,
                        deviceInfo,
                        vaid: this.uuid,
                        buildType: 'user',
                        sdkVersion: '33',
                        ui_mode: 'UI_MODE_TYPE_NORMAL',
                        isMockLocation: 0,
                        cpuType: 'arm64-v8a',
                        isAirMode: 0,
                        ringMode: 2,
                        chargeStatus: 1,
                        manufacturer: deviceBrand,
                        emulatorStatus: 0,
                        appMemory: '768',
                        osVersion,
                        vendor: 'unknown',
                        accelerometer: '1.8478572x6.262017x7.4356966',
                        sdRemain: 115675,
                        buildTags: 'release-keys',
                        packageName: 'com.mihoyo.hyperion',
                        networkType: 'WiFi',
                        oaid,
                        debugStatus: 1,
                        ramCapacity: '224845',
                        magnetometer: '-28.593752x2.775x80.7375',
                        display: deviceDisplay,
                        appInstallTimeDiff: 1740498108042,
                        packageVersion: '2.44.0',
                        gyroscope: '0.0030543238x-0.004123337x0.007788526',
                        batteryStatus: 88,
                        hasKeyboard: 0,
                        board,
                    }),
                    platform: '2',
                    seed_id: `${this.uuid}`,
                    seed_time: String(Date.now()),
                },
                noDs: true,
            },
            hygAuthKey: {
                url: `${this.host}binding/api/genAuthKey`,
                body: {
                    auth_appid: 'webview_gacha',
                    game_biz: this.gameBiz,
                    game_uid: this.uid,
                    region: this.server,
                },
                dsSalt: 'web',
            },
            deviceLogin: {
                url: `${this.hostBbs}apihub/api/deviceLogin`,
                body: {
                    app_version: '2.118.1',
                    device_id: data.deviceId,
                    device_name: `${deviceBrand}${modelName}`,
                    os_version: '33',
                    platform: 'Android',
                    registration_id: generateSeed(19),
                },
            },
            saveDevice: {
                url: `${this.hostBbs}apihub/api/saveDevice`,
                body: {
                    app_version: '2.118.1',
                    device_id: data.deviceId,
                    device_name: `${deviceBrand}${modelName}`,
                    os_version: '33',
                    platform: 'Android',
                    registration_id: generateSeed(19),
                },
            },
        };
        const osDeviceEndpoints = {
            getFp: {
                url: `${this.hostPublicData}device-fp/api/getFp`,
                body: {
                    app_name: 'bbs_oversea',
                    device_fp: '38d7f4c72b736',
                    device_id: 'cc57c40f763ae4cc',
                    ext_fields: JSON.stringify({
                        proxyStatus: 1,
                        isRoot: 0,
                        romCapacity: '768',
                        deviceName: modelName,
                        productName,
                        romRemain: '738',
                        hostname: 'BuildHost',
                        screenSize: '1096x2434',
                        isTablet: 0,
                        model: modelName,
                        brand: deviceBrand,
                        hardware: 'qcom',
                        deviceType,
                        devId: 'REL',
                        serialNumber: 'unknown',
                        sdCapacity: 224845,
                        buildTime: '1692775759000',
                        buildUser: 'BuildUser',
                        simState: 1,
                        ramRemain: '115710',
                        appUpdateTimeDiff: 1794929519098,
                        deviceInfo,
                        buildType: 'user',
                        sdkVersion: '33',
                        ui_mode: 'UI_MODE_TYPE_NORMAL',
                        isMockLocation: 0,
                        cpuType: 'arm64-v8a',
                        isAirMode: 0,
                        ringMode: 2,
                        app_set_id: this.uuid,
                        chargeStatus: 3,
                        manufacturer: deviceBrand,
                        emulatorStatus: 0,
                        appMemory: '768',
                        osVersion,
                        vendor: 'unknown',
                        accelerometer: '0.2865405x7.4273214x6.939784',
                        sdRemain: 115582,
                        buildTags: 'release-keys',
                        packageName: 'com.mihoyo.hoyolab',
                        networkType: 'WiFi',
                        debugStatus: 1,
                        ramCapacity: '224845',
                        magnetometer: '13.81875x-14.6625x82.443756',
                        display: deviceDisplay,
                        appInstallTimeDiff: 1740498134990,
                        packageVersion: '2.44.0',
                        gyroscope: '-0.20586143x-0.11514801x-0.019089524',
                        batteryStatus: 88,
                        hasKeyboard: 0,
                        board,
                    }),
                    hoyolab_device_id: `${this.uuid}`,
                    platform: '2',
                    seed_id: `${this.uuid}`,
                    seed_time: String(Date.now()),
                },
                noDs: true,
            },
            AuthKeyByCookieToken: {
                url: `${this.accountApi_os}binding/api/genAuthKeyByCookieToken`,
                body: {
                    auth_appid: 'webview_gacha',
                    game_biz: this.gameBiz,
                    game_uid: this.uid,
                    region: this.server,
                },
            },
        };
        const baseMap = {
            ...(this.isCnServer() ? cnDeviceEndpoints : osDeviceEndpoints),
            hygGachaRecord: {
                url: `${this.hostRecord}event/game_record_hyg/api/hyg/gacha_record`,
                query: `lang=zh-cn&uid=${this.uid}&region=${this.server}&gacha_type=${data.gachaType ?? data.type ?? ''}&end_id=${data.endId ?? 0}`,
                reserved: true,
            },
            hygExchangeCdkey: {
                url: `${this.isCnServer() ? HYG_SDK_URL : HYG_SDK_OS_URL}/common/apicdkey/api/webExchangeCdkeyRisk`,
                body: {
                    cdkey: String(data.cdkey || '').trim(),
                    game_biz: this.gameBiz,
                    region: this.server,
                    uid: this.uid,
                    lang: 'zh-cn',
                },
                headers: {
                    Accept: 'application/json',
                    ...(this.isCnServer() ? { 'x-rpc-app_id': 'bll8iq97cem8' } : {}),
                    'x-rpc-client_type': '5',
                    'x-rpc-game_biz': this.gameBiz,
                },
                noDs: true,
            },
            hygExchangeCdkeyFallback: {
                url: `${this.isCnServer() ? HYG_SDK_URL : HYG_SDK_OS_URL}/common/apicdkey/api/webExchangeCdkey`,
                query: `uid=${this.uid}&region=${this.server}&cdkey=${encodeURIComponent(String(data.cdkey || '').trim())}&game_biz=${this.gameBiz}&lang=zh-cn&t=${Date.now()}`,
                headers: {
                    Accept: 'application/json',
                    ...(this.isCnServer() ? { 'x-rpc-app_id': 'bll8iq97cem8' } : {}),
                    'x-rpc-client_type': '5',
                    'x-rpc-game_biz': this.gameBiz,
                },
                noDs: true,
            },
            ...this.hygUrlMap,
            ...(data.actId === undefined ? {} : this.getSignEndpoints(data.actId)),
        };
        const mergedOverrides = {
            ...this.endpointOverrides,
            ...(data.endpointOverrides || {}),
        };
        for (const [key, patch] of Object.entries(mergedOverrides)) {
            if (patch && baseMap[key]) {
                baseMap[key] = { ...baseMap[key], ...patch };
            }
            else if (patch && patch.url) {
                baseMap[key] = patch;
            }
        }
        return baseMap;
    }
}
//# sourceMappingURL=tool.js.map