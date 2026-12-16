import { LocalAdapter } from './local.js';
const localFallback = new LocalAdapter();
export class BugubookAdapter {
    id = 'bugubook';
    writable = false;
    async getRecipes(_ctx) {
        const all = await localFallback.getRecipes();
        const matched = all.filter(r => r.source.includes('杏鲍菇手册') || r.source.includes('bugubook'));
        return matched.length ? matched : all;
    }
    async getVegPrices(_ctx) {
        return null;
    }
}
//# sourceMappingURL=bugubook.js.map