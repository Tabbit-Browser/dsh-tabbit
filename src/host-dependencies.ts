import { findPackageJSON, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

type HostDependencies = {
  '@deepseek-ai/dsh-llm': typeof import('@deepseek-ai/dsh-llm');
  '@deepseek-ai/dsh-tools': typeof import('@deepseek-ai/dsh-tools');
  '@deepseek-ai/dsh-web': typeof import('@deepseek-ai/dsh-web');
  '@deepseek-ai/schemastery': typeof import('@deepseek-ai/schemastery');
  'yaml': typeof import('yaml');
};

/* 优先走 DSH 的正常解析。浏览器预装版可能和 dsh 同在 versions/<id>/node_modules，
 * 此时 Node 找不到 dsh 私有目录里的依赖，改从同一次安装的 dsh 包解析。 */
export function resolveHostDependency(name: keyof HostDependencies | '@deepseek-ai/dsh-tools/package.json'): string {
  try {
    return import.meta.resolve(name);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ERR_MODULE_NOT_FOUND') throw error;

    let hostManifest: string | undefined;
    try {
      hostManifest = findPackageJSON('@deepseek-ai/dsh', import.meta.url);
    } catch (hostError) {
      if ((hostError as NodeJS.ErrnoException).code === 'ERR_MODULE_NOT_FOUND') throw error;
      throw hostError;
    }
    if (!hostManifest) throw error;

    // 只为这次同步解析换起点，保留 ESM 的 import 条件，避免加载 Schemastery 的 CJS 副本。
    const hostUrl = pathToFileURL(hostManifest).href;
    const hook = registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier === name && context.parentURL === import.meta.url) {
          return nextResolve(specifier, { ...context, parentURL: hostUrl });
        }
        return nextResolve(specifier, context);
      },
    });
    try {
      return import.meta.resolve(name);
    } finally {
      hook.deregister();
    }
  }
}

/* 解析与加载分开。依赖包自身执行报错时直接上报，避免把它误当成找不到 peer。 */
export async function importHostDependency<Name extends keyof HostDependencies>(name: Name): Promise<HostDependencies[Name]> {
  return import(resolveHostDependency(name));
}
