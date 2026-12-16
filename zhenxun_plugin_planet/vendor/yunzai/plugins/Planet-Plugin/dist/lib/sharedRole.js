export const HYG_GAME_KEY = 'pet';
export function supportsHygGameKey(target) {
    return typeof target?.gameKey !== 'function' || target.gameKey(HYG_GAME_KEY) === HYG_GAME_KEY;
}
export function readSelectedHygRole(noteUser) {
    if (!supportsHygGameKey(noteUser))
        return null;
    const uid = String((typeof noteUser?.getGameDs === 'function'
        ? noteUser.getGameDs(HYG_GAME_KEY)?.uid
        : noteUser?.getUid?.(HYG_GAME_KEY)) || '').trim();
    if (!/^\d+$/.test(uid) || /^0+$/.test(uid))
        return null;
    const data = noteUser?.getUidData?.(uid, HYG_GAME_KEY);
    return { uid, data };
}
export async function loadNoteUser(qq) {
    try {
        const noteUserPath = '../../../genshin/model/mys/NoteUser.js';
        const { default: NoteUser } = await import(noteUserPath);
        return await NoteUser?.create?.(qq);
    }
    catch {
        return null;
    }
}
export async function resolveSharedHygContext(e, qq) {
    const eventUser = String(e?.user_id || '') === qq ? e?.user : null;
    const eventRole = readSelectedHygRole(eventUser);
    const noteUser = eventRole ? null : await loadNoteUser(qq);
    const role = eventRole || readSelectedHygRole(noteUser);
    const supported = Boolean(role) || [eventUser, noteUser].some(user => typeof user?.gameKey === 'function' && supportsHygGameKey(user));
    const identity = role ? {
        uid: role.uid,
        starCode: String(role.data?.starCode || '').trim(),
    } : null;
    const supportsStarCode = [eventUser, noteUser].some(user => supportsHygGameKey(user) && typeof user?.setPetStarCode === 'function' && typeof user?.deletePetStarCode === 'function');
    return { supported, supportsStarCode, identity };
}
export async function resolveSharedHygIdentity(e, qq) {
    return (await resolveSharedHygContext(e, qq)).identity;
}
//# sourceMappingURL=sharedRole.js.map