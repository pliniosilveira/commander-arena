/**
 * The sign-in providers, as OAuth 2.0 authorization-code flows (RFC 6749 section 4.1) with PKCE (RFC 7636) where the provider
 * supports it. Each asks for the smallest scope that names the user, never the e-mail: Google `openid profile`, Discord `identify`,
 * GitHub no scope at all (the public profile), Reddit `identity`. The access token is used once, to read the user id and display
 * name, and is never stored or logged.
 */
import type { Provider } from './store';

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface ProviderProfile {
  /** The provider's stable user id (Google `sub`, Discord, GitHub and Reddit `id`). */
  readonly id: string;
  readonly name: string;
}

export interface ProviderConfig {
  readonly id: Provider;
  readonly authorizeUrl: string;
  readonly tokenUrl: string;
  readonly profileUrl: string;
  /** Empty: no `scope` parameter (GitHub's public profile). */
  readonly scope: string;
  /** False where the provider does not document PKCE (Reddit): the `state` check and the client secret still protect the code. */
  readonly pkce: boolean;
  /** The token request sends the client id and secret as HTTP Basic auth (Reddit) instead of in the body. */
  readonly basicAuth: boolean;
  /** Further parameters of the authorization request. */
  readonly extra: Readonly<Record<string, string>>;
  /** The profile in the provider's answer, or null when it has no usable id. */
  profileOf(body: Record<string, unknown>): ProviderProfile | null;
}

export interface ClientCredentials {
  readonly clientId: string;
  readonly clientSecret: string;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

export const PROVIDERS: Readonly<Record<Provider, ProviderConfig>> = {
  google: {
    id: 'google',
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    // OpenID Connect userinfo: `sub` and, with the `profile` scope, `name`.
    profileUrl: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid profile',
    pkce: true,
    basicAuth: false,
    extra: { prompt: 'select_account' },
    profileOf: (body) => {
      const id = text(body.sub);
      if (id === null) return null;
      return { id, name: text(body.name) ?? text(body.given_name) ?? 'Player' };
    },
  },
  discord: {
    id: 'discord',
    authorizeUrl: 'https://discord.com/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    profileUrl: 'https://discord.com/api/users/@me',
    scope: 'identify',
    pkce: true,
    basicAuth: false,
    extra: {},
    profileOf: (body) => {
      const id = text(body.id);
      if (id === null) return null;
      return { id, name: text(body.global_name) ?? text(body.username) ?? 'Player' };
    },
  },
  github: {
    id: 'github',
    authorizeUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    profileUrl: 'https://api.github.com/user',
    // No scope: read-only access to the public profile.
    scope: '',
    pkce: true,
    basicAuth: false,
    extra: {},
    profileOf: (body) => {
      const id =
        typeof body.id === 'number' && Number.isSafeInteger(body.id) ? String(body.id) : null;
      if (id === null) return null;
      return { id, name: text(body.name) ?? text(body.login) ?? 'Player' };
    },
  },
  reddit: {
    id: 'reddit',
    authorizeUrl: 'https://www.reddit.com/api/v1/authorize',
    tokenUrl: 'https://www.reddit.com/api/v1/access_token',
    profileUrl: 'https://oauth.reddit.com/api/v1/me',
    scope: 'identity',
    pkce: false,
    basicAuth: true,
    // A one-hour token with no refresh token: it is used once.
    extra: { duration: 'temporary' },
    profileOf: (body) => {
      const id = text(body.id);
      if (id === null) return null;
      return { id, name: text(body.name) ?? 'Player' };
    },
  },
};

/** The providers in the order the start screen offers them. */
export const PROVIDER_IDS: readonly Provider[] = ['google', 'discord', 'github', 'reddit'];

export function isProvider(value: string): value is Provider {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}

/** GitHub's and Reddit's APIs refuse a request without a `User-Agent`. */
const USER_AGENT = 'web:commander-arena:1.0';

/** The provider's sign-in page for this attempt. */
export function authorizeUrl(
  provider: ProviderConfig,
  credentials: ClientCredentials,
  redirectUri: string,
  state: string,
  /** Null for a provider without PKCE. */
  codeChallenge: string | null,
): string {
  const params = new URLSearchParams({
    client_id: credentials.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    ...(provider.scope === '' ? {} : { scope: provider.scope }),
    state,
    ...(codeChallenge === null
      ? {}
      : { code_challenge: codeChallenge, code_challenge_method: 'S256' }),
    ...provider.extra,
  });
  return `${provider.authorizeUrl}?${params}`;
}

async function json(answer: Response): Promise<Record<string, unknown> | null> {
  if (!answer.ok) return null;
  try {
    const body: unknown = await answer.json();
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Trades the code for an access token at the provider's token endpoint, then reads the profile with it. Null on any failure; the
 * reason is not kept, because the provider's answers may contain the code or a token.
 */
export async function fetchProfile(
  provider: ProviderConfig,
  credentials: ClientCredentials,
  redirectUri: string,
  code: string,
  codeVerifier: string,
  fetchFn: Fetch,
): Promise<ProviderProfile | null> {
  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    });
    const headers: Record<string, string> = {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
      'user-agent': USER_AGENT,
    };
    if (provider.basicAuth) {
      headers.authorization = `Basic ${btoa(`${credentials.clientId}:${credentials.clientSecret}`)}`;
    } else {
      body.set('client_id', credentials.clientId);
      body.set('client_secret', credentials.clientSecret);
    }
    if (provider.pkce) body.set('code_verifier', codeVerifier);
    const token = await json(
      await fetchFn(provider.tokenUrl, { method: 'POST', headers, body: body.toString() }),
    );
    const accessToken = text(token?.access_token);
    if (accessToken === null) return null;
    const profile = await json(
      await fetchFn(provider.profileUrl, {
        headers: {
          authorization: `Bearer ${accessToken}`,
          accept: 'application/json',
          'user-agent': USER_AGENT,
        },
      }),
    );
    return profile === null ? null : provider.profileOf(profile);
  } catch {
    return null;
  }
}
