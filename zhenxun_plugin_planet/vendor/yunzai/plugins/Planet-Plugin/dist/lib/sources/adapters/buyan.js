import { LocalAdapter } from './local.js';
const localFallback = new LocalAdapter();
export class BuyanAdapter {
    id = 'buyan';
    writable = false;
    async getRecipes(_ctx) {
        const all = await localFallback.getRecipes();
        const matched = all.filter(r => Boolean(r.enName) || r.source.toLowerCase().includes('buyan'));
        return matched.length ? matched : null;
    }
}
//# sourceMappingURL=buyan.js.map