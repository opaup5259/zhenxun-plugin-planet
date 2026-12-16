import { sourceManager } from '../lib/sources/manager.js';
export async function getReservedGachaSummary(uid) {
    return sourceManager.queryFirst('gacha', (adapter, ctx) => adapter.getGachaSummary?.(uid, ctx));
}
export async function getReservedAccountNote(uid) {
    return sourceManager.queryFirst('account', (adapter, ctx) => adapter.getAccountNote?.(uid, ctx));
}
//# sourceMappingURL=reserved.js.map