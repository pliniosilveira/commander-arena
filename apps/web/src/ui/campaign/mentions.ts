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
