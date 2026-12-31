import liff from '@line/liff';

/** LINE のログイン情報を付けて自分のサーバーの API を呼ぶ */
export const apiFetch = (
  path: string,
  init: RequestInit & { headers?: Record<string, string> } = {}
): Promise<Response> => {
  const token = liff.getAccessToken();
  return fetch(path, {
    ...init,
    headers: { ...init.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  });
};
