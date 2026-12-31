import liff from '@line/liff';

const getToken = (): string | null => {
  try {
    return liff.getAccessToken();
  } catch {
    // LIFF の初期化前は例外になる。トークンなしで送り、可否はサーバーが決める
    return null;
  }
};

/** LINE のログイン情報を付けて自分のサーバーの API を呼ぶ */
export const apiFetch = (
  path: string,
  init: RequestInit & { headers?: Record<string, string> } = {}
): Promise<Response> => {
  const token = getToken();
  return fetch(path, {
    ...init,
    headers: { ...init.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  });
};
