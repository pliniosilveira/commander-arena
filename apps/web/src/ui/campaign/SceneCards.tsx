/** The pictures of a scene (issue 1175): the art at its head, and the cards it gave, turned face up when the scene is new. */
import { useContext } from 'react';
import type { NumberedScene } from '../../campaign/session';
import { sceneArt, sceneMentions } from './codex-model';
import { CardFace, usePictures } from './DeckPanel';
import { CardClientContext } from './Paragraphs';
import { useCards } from './use-cards';

/** The art of the scene's place, or of the first card it names; nothing when it names none. Its space is kept while it loads. */
export function SceneArt({ scene }: { scene: NumberedScene['scene'] }) {
  const client = useContext(CardClientContext);
  const mentions = sceneMentions(scene.narration, scene.mentions ?? []);
  const { cards, ready } = useCards(client, [...new Set(mentions.map((m) => m.card))]);
  if (!ready) return <div className="cmp-scene-art" aria-hidden="true" />;
  const art = sceneArt(mentions, cards);
  if (art === null || art.crop === null) return null;
  return (
    <figure className="cmp-scene-art">
      <img src={art.crop} alt="" />
      <figcaption>
        {art.card}
        {art.artist !== null && ` · Art by ${art.artist}`}
      </figcaption>
    </figure>
  );
}

const CARD_WORDS = { found: 'You found', quest: 'Quest card' } as const;

/** What a scene gave: found cards, a quest card, and the cards the DM named that could not be given (with why). */
export function SceneCards({
  cards,
  reveal,
}: {
  cards: NonNullable<NumberedScene['scene']['cards']>;
  reveal: boolean;
}) {
  const client = useContext(CardClientContext);
  const given = cards.filter((card) => card.refused === null);
  const pictures = usePictures(
    client,
    given.map((card) => card.name),
  );
  return (
    <ul className={`cmp-scene-cards${reveal ? ' cmp-reveal' : ''}`}>
      {cards.map((card) =>
        card.refused === null ? (
          <li key={card.name}>
            {pictures.has(card.name) && (
              <CardFace name={card.name} picture={pictures.get(card.name)} />
            )}
            <span>
              {`${CARD_WORDS[card.kind]}: ${card.name}${card.kind === 'found' ? ' (in your inventory)' : ''}`}
            </span>
          </li>
        ) : (
          <li key={card.name} className="cmp-refused">
            {`${card.name} could not be given: ${card.refused}.`}
          </li>
        ),
      )}
    </ul>
  );
}
