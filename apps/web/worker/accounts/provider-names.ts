/** The names of the sign-in providers, apart from their settings (`providers.ts`) so the database code can check a name too. */

export type Provider = 'google' | 'discord' | 'github' | 'reddit';

/** The providers in the order the start screen offers them. The database keeps any name: a new provider needs no migration. */
export const PROVIDER_IDS: readonly Provider[] = ['google', 'discord', 'github', 'reddit'];

export function isProvider(value: string): value is Provider {
  return (PROVIDER_IDS as readonly string[]).includes(value);
}
