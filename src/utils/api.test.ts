import liff from '@line/liff';
import { apiFetch } from './api';

beforeEach(() => { global.fetch = jest.fn().mockResolvedValue({ ok: true }); });

test('トークンを付けて送る', async () => {
  await apiFetch('/api/x', { headers: { 'Content-Type': 'application/json' } });
  expect(global.fetch).toHaveBeenCalledWith('/api/x', {
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer test-token' }
  });
});
test('LIFF の初期化前で例外になっても、トークンなしで送る', async () => {
  jest.spyOn(liff, 'getAccessToken').mockImplementation(() => { throw new Error('not initialized'); });
  await apiFetch('/api/x');
  expect(global.fetch).toHaveBeenCalledWith('/api/x', { headers: {} });
});
