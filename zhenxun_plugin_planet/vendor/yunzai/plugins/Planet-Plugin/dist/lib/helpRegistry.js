const modules = new Map();
export function registerHelpModule(mod) {
    const existing = modules.get(mod.id);
    if (!existing) {
        modules.set(mod.id, { ...mod, items: [...mod.items] });
        return;
    }
    const seen = new Set(existing.items.map(it => it.title));
    for (const item of mod.items) {
        if (!seen.has(item.title)) {
            existing.items.push(item);
            seen.add(item.title);
        }
    }
}
export function getHelpModules(includeAdmin = false) {
    return [...modules.values()]
        .filter(m => includeAdmin || !m.adminOnly)
        .sort((a, b) => a.priority - b.priority);
}
export function getHelpModuleByName(name, includeAdmin = false) {
    const q = (name || '').trim().toLowerCase();
    if (!q)
        return undefined;
    return getHelpModules(includeAdmin).find(m => m.id.toLowerCase() === q || m.title.toLowerCase().includes(q));
}
//# sourceMappingURL=helpRegistry.js.map