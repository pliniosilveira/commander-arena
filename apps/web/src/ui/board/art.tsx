/**
 * Card images from Scryfall (SPEC 6.2, 11). Cards are looked up by name through Scryfall's
 * documented image redirect
 * (`/cards/named?exact=<name>&format=image&version=<v>`). The browser caches the redirect target,
 * and a failed load (offline, blocked, unknown name, SYNTHETIC card) leaves the drawn frame as is.
 * A card of a deck on the table is drawn from the picture links stored with it first (`deck-images.ts`); the name lookup is for the
 * others. Tokens use a cached exact search of their original definition instead (`token-art.ts`).
 */
import type { ObjectView, TokenDefinition } from '@commander-arena/engine';
import { type CSSProperties, useEffect, useState } from 'react';
import { isSyntheticFace } from '../../game/synthetic-names';
import { useListedArt } from './commander-art';
import { storedImage } from './deck-images';
import { isGameCard } from './deck-printings';
import type { ArtVersion } from './image-uris';
import { createFailureMemory, retryDelayMs } from './lookup-cache';
import { useEmblemArt, useHelperCardArt, useTokenArt } from './token-art';

export type { ArtVersion } from './image-uris';

/**
 * Pictures that failed to load. A burst of requests to Scryfall's image redirect is rate limited, and a picture that failed for that reason
 * stayed blank for the session: it is asked for again after a wait, up to `RETRIES` times.
 */
const failed = createFailureMemory();
const RETRIES = 6;

/** The image URL for a card name, or null for cards that have no Scryfall image. */
export function imageUrl(
  name: string,
  isToken: boolean,
  version: ArtVersion,
  back = false,
): string | null {
  // Token names are ambiguous; only token-art's characteristic search may look them up. A face
  // of a multi-face SYNTHETIC card has no prefix, so the invented faces are listed too.
  if (isToken || name === '' || name.startsWith('SYNTHETIC') || isSyntheticFace(name)) return null;
  // Scryfall matches a double-faced card by its front face name only (D-048).
  const front = name.split(' // ')[0] ?? name;
  const face = back ? '&face=back' : '';
  return `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(front)}&format=image&version=${version}${face}`;
}

/**
 * What to ask Scryfall for to draw an object: the card's front face name, and `back` when the
 * face up is the back of a transforming or modal double-faced card (it has its own art; the
 * request is `face=back`), and `turned` when it is a flipped permanent of a flip card (CR 710.1b): the one picture
 * of the whole card is drawn turned half way round, so the bottom half reads upright. A multi-face card asks by its first face's name whichever face is up,
 * because `ObjectView.name` is the face (or "A // B") and Scryfall finds a card by its front name
 * (D-048). Other cards ask by `name`.
 */
export function artOf(object: ObjectView): {
  readonly name: string;
  readonly back: boolean;
  readonly turned?: true;
} {
  // D-277 (CR 701.42a, 712.4a): a melded permanent is drawn as the combined face, which is a card of its own that Scryfall finds by name: never one of the two front halves.
  if (object.meld !== undefined) return { name: object.name, back: false };
  const front = object.faces?.[0]?.name;
  if (front === undefined) return { name: object.name, back: false };
  const doubleFaced = object.layout === 'transform' || object.layout === 'modal_dfc';
  const flipped =
    object.layout === 'flip' && object.flipped === true && object.zone === 'battlefield';
  return {
    name: front,
    back: doubleFaced && object.face === 1,
    ...(flipped ? { turned: true } : {}),
  };
}

interface ArtProps {
  readonly name: string;
  readonly isToken: boolean;
  readonly version: ArtVersion;
  /** The back face of a double-faced card (`artOf`). */
  readonly back?: boolean;
  /** A flipped permanent of a flip card (`artOf`): the whole card picture is turned; the art crop, the middle picture every half shares, is not. */
  readonly turned?: boolean;
  readonly className: string;
  readonly style?: CSSProperties;
  readonly tokenDefinition?: TokenDefinition;
  /** The object is an emblem: its card is found by name among Scryfall's emblems (the Ring); an effect's generic emblem has none. */
  readonly emblem?: boolean;
  /** An effect's emblem: the name of what made it, whose emblem card ("<name> Emblem") draws it (issue 783). */
  readonly emblemOf?: string;
  /** The emblem's text, to tell the right emblem card when what made it has more than one. */
  readonly emblemText?: string;
  /** One of Scryfall's helper cards ("Poison Counter"), found by its exact name among the extras (issue 783). */
  readonly helperCard?: boolean;
  /** The seat whose deck the card is from: the card is drawn in the printing that deck's list names. None: drawn by name. */
  readonly owner?: number;
  /** Load at once instead of when scrolled near (a battlefield tile: Safari never loads those it deems offscreen, issue 474). */
  readonly eager?: boolean;
}

/** An image that stays invisible until it has loaded and removes itself if it cannot. */
export function Art({
  name,
  isToken,
  version,
  back = false,
  turned: flippedCard = false,
  className,
  style,
  tokenDefinition,
  emblem = false,
  emblemOf,
  emblemText,
  helperCard = false,
  owner,
  eager = false,
}: ArtProps) {
  const tokenPicture = useTokenArt(tokenDefinition, version);
  const emblemUrl = useEmblemArt(emblem ? name : null, version, emblemOf, emblemText);
  const helperUrl = useHelperCardArt(helperCard ? name : null, version);
  // The printing the deck's list names (a precon from Archidekt, or the one the player chose): the front face only, as the lookup
  // answers it. A commander is drawn like any other card, never in a special printing searched for.
  const listed = useListedArt(
    !isToken && !helperCard && tokenDefinition === undefined && !back ? name : null,
    version,
    owner,
  );
  if (listed.pending) return null;
  // Issue 32: a token that is a copy of a card has no token card of its own on Scryfall, so it is drawn with the art of the
  // card it copies. It has the card's mana cost (no real token has one), or, made by Embalm or Eternalize, no mana cost
  // (CR 702.128a, 702.129a) but still the card's name, which a deck of the game lists.
  const copiesACard =
    tokenDefinition !== undefined && (tokenDefinition.manaCost !== null || isGameCard(name));
  const url = helperCard
    ? helperUrl
    : emblem
      ? emblemUrl
      : copiesACard
        ? imageUrl(name, false, version, back)
        : tokenDefinition === undefined
          ? (listed.url ??
            // The picture stored with the card in its owner's deck: no request to Scryfall's API, which limits them. A card the decks
            // do not store, or that has no owner, is asked for by name.
            (!isToken && owner !== undefined ? storedImage(name, owner, back, version) : null) ??
            imageUrl(name, isToken, version, back))
          : (tokenPicture?.url ?? null);
  if (url === null) return null;
  // A Role drawn from the lower half of its flip card is turned, so it reads upright (issue 783).
  const turned =
    (!emblem && !copiesACard && tokenDefinition !== undefined && tokenPicture?.turned === true) ||
    // CR 710.1b: the lower half of a flipped permanent of a flip card, drawn from the card's one picture.
    (flippedCard && version !== 'art_crop');
  return (
    <LoadedArt
      key={url}
      url={url}
      className={turned ? `${className} is-turned` : className}
      style={style}
      eager={eager}
    />
  );
}

function LoadedArt({
  url,
  className,
  style,
  eager,
}: {
  readonly eager: boolean;
  readonly url: string;
  readonly className: string;
  readonly style?: CSSProperties | undefined;
}) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>(
    failed.has(url) ? 'failed' : 'loading',
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (state !== 'failed' || attempt >= RETRIES) return;
    const timer = setTimeout(() => {
      failed.clear(url);
      setAttempt((n) => n + 1);
      setState('loading');
    }, retryDelayMs(attempt));
    return () => clearTimeout(timer);
  }, [state, attempt, url]);
  if (state === 'failed') return null;
  return (
    <img
      className={`${className}${state === 'loaded' ? ' is-loaded' : ''}`}
      style={style}
      src={url}
      alt=""
      aria-hidden="true"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      onLoad={() => setState('loaded')}
      onError={() => {
        failed.mark(url);
        setState('failed');
      }}
    />
  );
}
