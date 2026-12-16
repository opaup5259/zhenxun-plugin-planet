export class MysError extends Error {
    code;
    uid;
    result;
    constructor(code, uid, result) {
        const codeStr = String(code);
        const msgText = result?.message || '未知错误';
        let msg = '未知错误';
        switch (codeStr) {
            case '10102':
                if (msgText === 'Data is not public for the user') {
                    msg = `UID:${uid}，米游社数据未公开`;
                }
                else {
                    msg = `UID:${uid}，请先去米游社绑定星布谷地角色`;
                }
                break;
            case '10041':
            case '5003':
                msg = `UID:${uid}，米游社账号异常，暂时无法查询，请检查设备指纹配置`;
                break;
            case '10035':
            case '1034':
                msg = `UID:${uid}，米游社查询遇到验证码`;
                break;
            case '-1071':
            case '-100':
                msg = `UID:${uid}，米游社 Cookie 已失效，请重新绑定 Cookie`;
                break;
            default:
                if (/(登录|login)/i.test(msgText)) {
                    msg = `UID:${uid}，米游社 Cookie 已失效，请重新绑定 Cookie`;
                }
                else {
                    msg = `UID:${uid}，米游社接口报错：${msgText}`;
                }
        }
        super(msg);
        this.code = Number(code);
        this.uid = uid;
        this.result = result;
        this.name = 'MysError';
    }
}
//# sourceMappingURL=error.js.map