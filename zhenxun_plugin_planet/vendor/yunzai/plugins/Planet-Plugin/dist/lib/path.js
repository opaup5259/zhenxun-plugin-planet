import path from 'path';
import { fileURLToPath } from 'url';
const metaUrl = import.meta.url;
const metaPath = fileURLToPath(new URL(metaUrl));
export const pluginPath = path.join(metaPath, '../../../');
export const yunzaiPath = path.join(pluginPath, '../..');
export const srcPath = path.join(pluginPath, 'src');
export const distPath = path.join(pluginPath, 'dist');
export const appPath = path.join(distPath, 'apps');
export const pluginName = path.basename(pluginPath);
export const resourcesPath = path.join(pluginPath, 'resources');
export const configPath = path.join(pluginPath, 'config');
export const defPath = path.join(pluginPath, 'defSet');
export const dataPath = path.join(yunzaiPath, 'data', pluginName);
//# sourceMappingURL=path.js.map