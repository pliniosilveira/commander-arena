/**
 * The picture of a battlefield tile, a card in a hand, a zone viewer or a decision: the whole printed
 * card, Scryfall's `normal` image, border included. Only a face-down permanent keeps its drawn back.
 * Over a tile's card, the current power and toughness and a planeswalker's loyalty are drawn on the
 * boxes the card prints (`board.css`). Pure, so which cards get it is unit tested without a DOM.
 */
import type { ObjectView } from '@commander-arena/engine';
import { isFaceDownPermanent } from '../../game/face-down-text';

/** Scryfall's `normal` card image, in pixels. */
const IMAGE_W = 488;
const IMAGE_H = 680;

/** Width over height of a card, and so of a tile. */
export const CARD_ASPECT = IMAGE_W / IMAGE_H;

/** The height of a battlefield tile at the normal text size: every row's tile is a whole card this tall. */
export const TILE_HEIGHT = 260;

/** Whether the object is drawn as its printed card: every object but a face-down permanent. */
export function showsCardImage(o: ObjectView): boolean {
  return !isFaceDownPermanent(o);
}

/** The height of a tile, or of a card in a hand or a zone viewer, `w` wide. */
export function cardHeight(w: number): number {
  return Math.round(w / CARD_ASPECT);
}
