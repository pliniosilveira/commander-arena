/**
 * Card names in the story (issue 1175): the DM marks words of its narration that name a real card ("the old dragon Atla
 * Palani"), and the page highlights them and shows the card on hover. Pure: the split of a paragraph into plain text and
 * mentioned words.
 */

export interface Mention {
  readonly phrase: string;
  readonly card: string;
}

export type Segment =
  | { readonly text: string; readonly card?: undefined }
  | { readonly text: string; readonly card: string };

/** The words of a name or phrase, compared without case, accents, possessives, punctuation or a leading article. */
function wordsOf(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(the|an|a) /, '');
}

/**
 * Do the words name the card, and not only something related to it? The DM once tagged the plane "Eldraine" with a Giant that
 * lives there. They do when they hold the card's name, a face's name or the name before its comma ("the old dragon Atla
 * Palani"), or when they are a proper name the card's name starts with ("Rowan" for Rowan Kenrith).
 */
export function namesCard({ phrase, card }: Mention): boolean {
  const said = wordsOf(phrase);
  if (said === '') return false;
  const proper = /^\p{Lu}/u.test(phrase.trim().replace(/^(the|an|a) /i, ''));
  return [card, ...card.split(' // ')]
    .flatMap((name) => [name, name.split(',')[0] ?? name])
    .map(wordsOf)
    .some(
      (name) =>
        name !== '' &&
        (` ${said} `.includes(` ${name} `) || (proper && `${name} `.startsWith(`${said} `))),
    );
}

/**
 * `text` cut at the first place each phrase stands, longest phrase first so "Atla Palani's nest" wins over "Atla Palani", and
 * a shorter phrase inside a longer one takes its next place. A phrase with no free place in the text is left out.
 */
export function splitMentions(text: string, mentions: readonly Mention[]): Segment[] {
  const placed: { start: number; end: number; card: string }[] = [];
  const longestFirst = [...mentions].sort((a, b) => b.phrase.length - a.phrase.length);
  for (const mention of longestFirst) {
    if (mention.phrase === '') continue;
    // The first place of the phrase that no longer phrase already holds.
    let start = text.indexOf(mention.phrase);
    const overlaps = (at: number) =>
      placed.some((p) => at < p.end && p.start < at + mention.phrase.length);
    while (start >= 0 && overlaps(start)) start = text.indexOf(mention.phrase, start + 1);
    if (start < 0) continue;
    placed.push({ start, end: start + mention.phrase.length, card: mention.card });
  }
  placed.sort((a, b) => a.start - b.start);
  const segments: Segment[] = [];
  let at = 0;
  for (const p of placed) {
    if (p.start > at) segments.push({ text: text.slice(at, p.start) });
    segments.push({ text: text.slice(p.start, p.end), card: p.card });
    at = p.end;
  }
  if (at < text.length) segments.push({ text: text.slice(at) });
  return segments;
}
