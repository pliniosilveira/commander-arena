/**
 * Sign-in: `GET /api/auth/<provider>/start` sends the browser to the provider, `GET /api/auth/<provider>/callback` takes it back.
 *
 * Start makes a random `state` and a PKCE verifier, keeps both in the short `__Host-ca_login` cookie and sends the browser to the
 * provider with the state and, where it supports PKCE, the verifier's hash. The callback accepts the answer only when its `state` equals the cookie's (a
 * page of another site cannot start a sign-in that ends in this browser) and trades the code with the client secret and, where the
 * provider supports PKCE, the verifier (a stolen code is useless without it). Then it finds or creates the user, makes a session
 * token, stores only its SHA-256 and sets the session cookie. Every outcome sends the browser back to the start screen with
 * `?account=signed-in`, `cancelled` or `failed`. Nothing here logs: the query holds the code, and the provider's answers hold tokens.
 */
import { clearCookie, LOGIN_COOKIE, readCookie, SESSION_COOKIE, setCookie } from './cookies';
import { pkceChallenge, randomToken, sameText, sha256Hex } from './crypto';
import { type AccountsConfig, LOGIN_SECONDS, redirect, refuse, SESSION_MS } from './http';
import { authorizeUrl, fetchProfile, PROVIDERS } from './providers';
import type { Provider } from './store';

/** The display name kept: the provider's, cut to the column's size. */
const NAME_LENGTH = 64;

export function callbackUrl(config: AccountsConfig, provider: Provider): string {
  return `${config.origin}/api/auth/${provider}/callback`;
}

export async function startLogin(config: AccountsConfig, provider: Provider): Promise<Response> {
  const credentials = config.credentials[provider];
  if (credentials === undefined) return refuse(404, `sign-in with ${provider} is not set up`);
  const state = randomToken();
  const verifier = randomToken();
  const settings = PROVIDERS[provider];
  const location = authorizeUrl(
    settings,
    credentials,
    callbackUrl(config, provider),
    state,
    settings.pkce ? await pkceChallenge(verifier) : null,
  );
  return redirect(location, [
    setCookie(LOGIN_COOKIE, `${provider}.${state}.${verifier}`, LOGIN_SECONDS),
  ]);
}

function back(
  config: AccountsConfig,
  outcome: 'signed-in' | 'cancelled' | 'failed',
  cookies: string[],
) {
  return redirect(`${config.origin}/?account=${outcome}`, cookies);
}

export async function finishLogin(
  config: AccountsConfig,
  provider: Provider,
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);
  // The sign-in cookie is used once, whatever happens.
  const cleared = [clearCookie(LOGIN_COOKIE)];
  const credentials = config.credentials[provider];
  if (credentials === undefined)
    return refuse(404, `sign-in with ${provider} is not set up`, cleared);

  const kept = readCookie(request, LOGIN_COOKIE)?.split('.') ?? [];
  const [keptProvider, keptState, verifier] = kept;
  const state = url.searchParams.get('state') ?? '';
  if (
    kept.length !== 3 ||
    keptProvider !== provider ||
    keptState === undefined ||
    verifier === undefined ||
    !sameText(state, keptState)
  ) {
    return back(config, 'failed', cleared);
  }
  // The player said no at the provider (`error=access_denied`), or the provider refused.
  if (url.searchParams.has('error')) return back(config, 'cancelled', cleared);
  const code = url.searchParams.get('code');
  if (code === null || code === '') return back(config, 'failed', cleared);

  const profile = await fetchProfile(
    PROVIDERS[provider],
    credentials,
    callbackUrl(config, provider),
    code,
    verifier,
    config.fetch,
  );
  if (profile === null) return back(config, 'failed', cleared);

  const now = config.now();
  const displayName = profile.name.slice(0, NAME_LENGTH);
  try {
    let userId = await config.db.findIdentity(provider, profile.id);
    if (userId === null) {
      userId = randomToken(16);
      await config.db.createUser(
        { id: userId, displayName, createdAt: now },
        { provider, providerUserId: profile.id },
      );
    } else {
      await config.db.renameUser(userId, displayName);
      await config.db.deleteExpiredSessions(userId, now);
    }
    const token = randomToken();
    await config.db.createSession(await sha256Hex(token), {
      userId,
      createdAt: now,
      expiresAt: now + SESSION_MS,
    });
    return back(config, 'signed-in', [
      ...cleared,
      setCookie(SESSION_COOKIE, token, Math.floor(SESSION_MS / 1000)),
    ]);
  } catch {
    return back(config, 'failed', cleared);
  }
}
