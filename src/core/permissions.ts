import { validateEndpoint } from './endpoint-validation';

export interface PermissionsApi {
  contains(permissions: { origins?: string[] }): Promise<boolean>;
  request(permissions: { origins?: string[] }): Promise<boolean>;
  remove(permissions: { origins?: string[] }): Promise<boolean>;
  getAll?(): Promise<{ origins?: string[] }>;
}

export function originPatternForUrl(baseUrl: string): string | null {
  const result = validateEndpoint(baseUrl, {
    allowHttp: true,
    allowPrivateNetwork: true,
  });
  return result.valid ? (result.originPattern ?? null) : null;
}

export async function hasOriginPermission(
  api: PermissionsApi,
  baseUrl: string,
): Promise<boolean> {
  const pattern = originPatternForUrl(baseUrl);
  if (!pattern) return false;
  return api.contains({ origins: [pattern] });
}

export async function requestOriginPermission(
  api: PermissionsApi,
  baseUrl: string,
): Promise<boolean> {
  const pattern = originPatternForUrl(baseUrl);
  if (!pattern) return false;
  return api.request({ origins: [pattern] });
}

export async function removeOriginPermission(
  api: PermissionsApi,
  baseUrl: string,
): Promise<boolean> {
  const pattern = originPatternForUrl(baseUrl);
  if (!pattern) return false;
  try {
    return await api.remove({ origins: [pattern] });
  } catch {
    return false;
  }
}

export async function clearAllPermissions(api: PermissionsApi): Promise<void> {
  if (!api.getAll) return;
  const granted = await api.getAll();
  const origins = granted.origins ?? [];
  for (const origin of origins) {
    try {
      await api.remove({ origins: [origin] });
    } catch {
      // Required origins (such as content-script match patterns) cannot be
      // removed. Ignore them and continue clearing the optional ones.
    }
  }
}
