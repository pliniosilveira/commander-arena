import type { TokenDefinition } from '@commander-arena/engine';

/** The keyword abilities of a token as the words Scryfall prints them in ("first strike", "flying"). */
export function tokenKeywordWords(token: TokenDefinition): string[] {
  return [
    ...new Set(
      token.abilities.flatMap((a) =>
        a.kind === 'keyword'
          ? [a.keyword.kind.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)]
          : [],
      ),
    ),
  ];
}

/**
 * The half of a Scryfall card that is a Role token: "Virtuous" for the Virtuous Role. Scryfall prints every Role as one half of a
 * flip card (Royal // Virtuous, the other half upside down) and names each half without the word "Role" (issue 783). Null for a
 * token that is not a Role.
 */
export function roleHalfName(token: TokenDefinition): string | null {
  return token.subtypes.includes('Role') && token.name.endsWith(' Role') && token.name.length > 5
    ? token.name.slice(0, -' Role'.length)
    : null;
}

/** Search printed token characteristics, never a permanent's counters or continuous effects. */
export function tokenSearchQuery(
  token: TokenDefinition,
  /** `cards`: the best printing of the token (the default); `prints`: every printing, for a picker. */
  unique: 'cards' | 'prints' = 'cards',
): string | null {
  if (token.name === '' || token.name.startsWith('SYNTHETIC') || token.manaCost !== null) {
    return null;
  }
  const quote = JSON.stringify;
  // A Role is half of a flip card: every card that has a half of that name, each printing, so the half can be picked (`token-art.ts`).
  const half = roleHalfName(token);
  if (half !== null) {
    return `t:token t:role layout:flip name:${quote(half)} game:paper unique:prints`;
  }
  const typeLine = [
    ['token', ...token.supertypes, ...token.types].join(' '),
    ...(token.subtypes.length === 0 ? [] : [token.subtypes.join(' ')]),
  ].join(' — ');
  const typePattern = typeLine.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const colors = ['W', 'U', 'B', 'R', 'G'].filter((c) => token.colors.some((v) => v === c));
  const words = token.abilities.flatMap((a) =>
    a.kind === 'keyword' ? [a.keyword.kind.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)] : [],
  );
  // Distinguishes the otherwise identical flying Dragons made by different effects.
  if (
    token.oracleText.includes('+1/+0') ||
    token.abilities.some(
      (a) =>
        a.kind === 'activated' &&
        a.effect.kind === 'modifyPt' &&
        a.effect.objects.kind === 'this' &&
        a.effect.power === 1 &&
        a.effect.toughness === 0,
    )
  ) {
    words.push('+1/+0');
  }
  return [
    `!${quote(token.name)}`,
    't:token',
    // Double-faced token cards count as separate matches even with unique:cards.
    // Prefer a standalone token whose image_uris belong to this exact token.
    'layout:token',
    // Positive type terms alone also match extra types (for example enchantment Zombies).
    `t:/^${typePattern}$/`,
    `c=${colors.join('').toLowerCase() || 'c'}`,
    ...(token.power === null ? [] : [`pow=${token.power === '*' ? quote('*') : token.power}`]),
    ...(token.toughness === null
      ? []
      : [`tou=${token.toughness === '*' ? quote('*') : token.toughness}`]),
    ...[...new Set(words)].map((w) => `o:${quote(w)}`),
    ...(token.abilities.length === 0 && token.oracleText.trim() === '' ? ['-o:/./'] : []),
    unique === 'prints' ? 'game:paper unique:prints' : 'game:paper unique:cards prefer:best',
  ].join(' ');
}
