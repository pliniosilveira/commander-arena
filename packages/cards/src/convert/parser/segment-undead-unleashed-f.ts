/**
 * Sentences of group 10 of the Undead Unleashed deck that are one instruction, kept together by `segment.ts` (each pair is the first sentence and the one that says what is done with the
 * cards it chose).
 */

/** "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control." (Ghouls' Night Out, CR 608.2d): read by `effect.return-one-card-from-each-graveyard`. */
const FOR_EACH_PLAYER_CHOOSE_GRAVEYARD_CARD =
  /^for each player, choose an? [a-z]+(?: or [a-z]+)? card in that player['’]s graveyard\.$/i;
const PUT_THOSE_CARDS_ONTO_BATTLEFIELD_UNDER_YOUR_CONTROL =
  /^put those cards onto the battlefield under your control\.$/i;

export const UNDEAD_UNLEASHED_F_JOINS: readonly (readonly [RegExp, RegExp])[] = [
  [FOR_EACH_PLAYER_CHOOSE_GRAVEYARD_CARD, PUT_THOSE_CARDS_ONTO_BATTLEFIELD_UNDER_YOUR_CONTROL],
];
