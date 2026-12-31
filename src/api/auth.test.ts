import { clearAuthCache, requireAdmin, requireLogin, requireSelf } from './auth';
import { ALLOWED_USER_IDS } from '../config/permissions';

const ADMIN = ALLOWED_USER_IDS[0] as string;
const CH = '2007843798';
const reply = (status: number, body: unknown = {}) => ({ status, ok: status < 400, json: async () => body });
const fetchMock = () => global.fetch as jest.Mock;
const line = (userId: string, client_id = CH, expires_in = 100) =>
  fetchMock().mockResolvedValueOnce(reply(200, { client_id, expires_in })).mockResolvedValueOnce(reply(200, { userId }));

const run = async (handlers: any[], { token, claimed }: { token?: string; claimed?: string } = {}) => {
  const req: any = { headers: token ? { authorization: `Bearer ${token}` } : {}, body: { lineUid: claimed } };
  const res: any = { locals: {}, statusCode: 200, status(c: number) { this.statusCode = c; return this; }, json() { return this; } };
  for (const h of handlers) {
    let passed = false;
    await h(req, res, () => { passed = true; });
    if (!passed) return res.statusCode;
  }
  return 'ok';
};
const self = requireSelf((r: any) => r.body.lineUid);

beforeAll(() => { (AbortSignal as any).timeout ??= () => undefined; });
beforeEach(() => {
  clearAuthCache();
  global.fetch = jest.fn();
  delete process.env['LINE_LOGIN_CHANNEL_ID'];
  delete process.env['VITE_LIFF_ID'];
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

test('トークンなしは 401 で、LINE にも問い合わせない', async () => {
  expect(await run([requireLogin, self], { claimed: 'Uaaa' })).toBe(401);
  expect(global.fetch).not.toHaveBeenCalled();
});
test('本人は通る', async () => {
  line('Uaaa');
  expect(await run([requireLogin, self], { token: 't', claimed: 'Uaaa' })).toBe('ok');
});
test('他人の ID を名乗ると 403', async () => {
  line('Uaaa');
  expect(await run([requireLogin, self], { token: 't', claimed: 'Ubbb' })).toBe(403);
});
test('ID を名乗らないと 403', async () => {
  line('Uaaa');
  expect(await run([requireLogin, self], { token: 't' })).toBe(403);
});
test('ほかのチャネルのトークンは 401', async () => {
  line('Uaaa', '9999');
  expect(await run([requireLogin], { token: 't' })).toBe(401);
});
test('期限切れ・無効のトークンは 401', async () => {
  fetchMock().mockResolvedValueOnce(reply(400));
  expect(await run([requireLogin], { token: 't' })).toBe(401);
  line('Uaaa', CH, 0);
  expect(await run([requireLogin], { token: 't' })).toBe(401);
});
test('LINE に確認できないときは通さず 503', async () => {
  fetchMock().mockRejectedValueOnce(new Error('network'));
  expect(await run([requireLogin], { token: 't' })).toBe(503);
  fetchMock().mockResolvedValueOnce(reply(500));
  expect(await run([requireLogin], { token: 't' })).toBe(503);
});
test('管理用は管理者だけ', async () => {
  line('Uaaa');
  expect(await run([requireLogin, requireAdmin], { token: 't1' })).toBe(403);
  line(ADMIN);
  expect(await run([requireLogin, requireAdmin], { token: 't2' })).toBe('ok');
});
test('allowAdmin のときだけ管理者が他人の分を見られる', async () => {
  line(ADMIN);
  const adminOk = requireSelf((r: any) => r.body.lineUid, { allowAdmin: true });
  expect(await run([requireLogin, adminOk], { token: 't', claimed: 'Ubbb' })).toBe('ok');
  expect(await run([requireLogin, self], { token: 't', claimed: 'Ubbb' })).toBe(403);
});
