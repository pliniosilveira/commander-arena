/**
 * Claude's replies in the deck builder as blocks the panel draws with React elements, never as HTML: paragraphs (split
 * at blank lines), lists ("- " or "* " lines) and **bold** spans. Any other markdown (headings, links) stays as text,
 * with a heading's "#" marks dropped. The prompt asks for plain text, so this only catches what slips through.
 */

export interface Span {
  readonly text: string;
  readonly bold: boolean;
}

export type ReplyBlock =
  | { readonly kind: 'paragraph'; readonly spans: readonly Span[] }
  | { readonly kind: 'list'; readonly items: readonly (readonly Span[])[] };

/** A line's **bold** spans; an unpaired "**" stays as text. */
export function spansOf(line: string): Span[] {
  const parts = line.split('**');
  if (parts.length % 2 === 0) return [{ text: line, bold: false }];
  return parts.map((text, i) => ({ text, bold: i % 2 === 1 })).filter((span) => span.text !== '');
}

const ITEM = /^\s*[-*•]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+/;

export function replyBlocks(text: string): ReplyBlock[] {
  const blocks: ReplyBlock[] = [];
  let paragraph: string[] = [];
  let items: Span[][] = [];
  const flushParagraph = () => {
    if (paragraph.length > 0)
      blocks.push({ kind: 'paragraph', spans: spansOf(paragraph.join(' ')) });
    paragraph = [];
  };
  const flushList = () => {
    if (items.length > 0) blocks.push({ kind: 'list', items });
    items = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const item = ITEM.exec(raw);
    if (line === '') {
      flushParagraph();
      flushList();
    } else if (item !== null) {
      flushParagraph();
      items.push(spansOf((item[1] ?? '').trim()));
    } else {
      flushList();
      paragraph.push(line.replace(HEADING, ''));
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}
