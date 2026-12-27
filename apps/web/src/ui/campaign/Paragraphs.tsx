import type { ScryfallClient } from '@commander-arena/cards';
import { createContext, useContext } from 'react';
import { type Mention, namesCard, splitMentions } from '../../campaign/mentions';
import { usePictures } from './DeckPanel';

/** The card lookup of the campaign screen, for the pictures of the cards a story names. */
export const CardClientContext = createContext<ScryfallClient | undefined>(undefined);

/** Words of the story that name a card: highlighted, with the card's picture on hover or focus. */
function MentionedCard({ text, card, picture }: { text: string; card: string; picture: string }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: focus shows the card picture to keyboard players too
    <span className="cmp-mention" tabIndex={0}>
      {text}
      <img className="cmp-mention-card" src={picture} alt={card} loading="lazy" />
    </span>
  );
}

function Paragraph({
  text,
  mentions,
  pictures,
}: {
  text: string;
  mentions: readonly Mention[];
  pictures: ReadonlyMap<string, string>;
}) {
  // A name the card lookup did not find stays plain text: only real cards are highlighted.
  const known = mentions.filter((m) => pictures.has(m.card));
  if (known.length === 0) return <p>{text}</p>;
  return (
    <p>
      {splitMentions(text, known).map((segment, i) => {
        const picture = segment.card === undefined ? undefined : pictures.get(segment.card);
        return segment.card === undefined || picture === undefined ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed text's pieces
          <span key={i}>{segment.text}</span>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed text's pieces
          <MentionedCard key={i} text={segment.text} card={segment.card} picture={picture} />
        );
      })}
    </p>
  );
}

/**
 * Claude's story text as paragraphs, split at blank lines and drawn as text (never as HTML). Words that name a card
 * (`mentions`) are highlighted once the card's picture is found.
 */
export function Paragraphs({
  text,
  className,
  mentions: given = [],
}: {
  text: string;
  className?: string;
  mentions?: readonly Mention[];
}) {
  const client = useContext(CardClientContext);
  // Checked here and not only when a scene is saved, so scenes saved before the check are right too.
  const mentions = given.filter(namesCard);
  const pictures = usePictures(client, [...new Set(mentions.map((m) => m.card))]);
  const parts = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
  return (
    <div className={className}>
      {parts.map((p, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed text's paragraphs
        <Paragraph key={i} text={p} mentions={mentions} pictures={pictures} />
      ))}
    </div>
  );
}
