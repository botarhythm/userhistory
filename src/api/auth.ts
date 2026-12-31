/**
 * LINE ログインの確認。
 * リクエストが名乗る lineUid は信じず、Authorization: Bearer <LIFF のアクセストークン> を
 * LINE に問い合わせて得た userId だけを本人とみなす。確認できないときは必ず拒否する。
 */
import { createHash } from 'crypto';
import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { isAccessAllowed } from '../config/permissions.js';

// LIFF ID（<チャネルID>-<英数字>）の前半。LIFF ID は公開情報
const channelId = (): string =>
    process.env['LINE_LOGIN_CHANNEL_ID'] || (process.env['VITE_LIFF_ID'] || '').split('-')[0] || '2007843798';

const TIMEOUT_MS = 8000;
const CACHE_MS = 60 * 1000;
const CACHE_MAX = 500;
const cache = new Map<string, { userId: string; expiresAt: number }>();

export const clearAuthCache = (): void => cache.clear();

/** 有効なトークンなら userId、無効なら null。LINE に確認できなかったときは例外 */
export const verifyAccessToken = async (token: string): Promise<string | null> => {
    const key = createHash('sha256').update(token).digest('hex');
    const hit = cache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.userId;
    cache.delete(key);

    const verifyRes = await fetch(
        `https://api.line.me/oauth2/v2.1/verify?access_token=${encodeURIComponent(token)}`,
        { signal: AbortSignal.timeout(TIMEOUT_MS) }
    );
    if (verifyRes.status >= 500 || verifyRes.status === 429) throw new Error(`LINE verify ${verifyRes.status}`);
    if (!verifyRes.ok) return null;
    const verified = await verifyRes.json() as { client_id?: string; expires_in?: number };
    // ほかのアプリが発行したトークンを受け付けない
    if (verified.client_id !== channelId() || !(Number(verified.expires_in) > 0)) return null;

    const profileRes = await fetch('https://api.line.me/v2/profile', {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (profileRes.status >= 500 || profileRes.status === 429) throw new Error(`LINE profile ${profileRes.status}`);
    if (!profileRes.ok) return null;
    const { userId } = await profileRes.json() as { userId?: string };
    if (!userId) return null;

    if (cache.size >= CACHE_MAX) cache.clear();
    cache.set(key, { userId, expiresAt: Date.now() + Math.min(CACHE_MS, Number(verified.expires_in) * 1000) });
    return userId;
};

/** ログイン必須。確認できた userId を res.locals.lineUid に入れる */
export const requireLogin: RequestHandler = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1];
    if (!token) {
        res.status(401).json({ error: 'Login required' });
        return;
    }
    let userId: string | null;
    try {
        userId = await verifyAccessToken(token);
    } catch (error) {
        // トークンを含みうる URL はログに出さない
        console.error('LINE login verification unavailable:', error instanceof Error ? error.name : 'unknown');
        res.status(503).json({ error: 'Login verification unavailable' });
        return;
    }
    if (!userId) {
        res.status(401).json({ error: 'Login required' });
        return;
    }
    res.locals['lineUid'] = userId;
    next();
};

/** 管理者だけ（requireLogin の後に置く） */
export const requireAdmin: RequestHandler = (_req, res, next): void => {
    if (!isAccessAllowed(res.locals['lineUid'])) {
        res.status(403).json({ error: 'Forbidden' });
        return;
    }
    next();
};

/** 名乗っている ID が本人のものか（requireLogin の後に置く）。allowAdmin なら管理者も通す */
export const requireSelf = (
    getClaimedUid: (req: Request) => unknown,
    { allowAdmin = false }: { allowAdmin?: boolean } = {}
): RequestHandler => (req, res, next): void => {
    const uid = res.locals['lineUid'];
    if (uid && (getClaimedUid(req) === uid || (allowAdmin && isAccessAllowed(uid)))) {
        next();
        return;
    }
    res.status(403).json({ error: 'Forbidden' });
};
