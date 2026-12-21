/**
 * `effect.exchange-hand-library`: "exchange your hand and library" (Mordenkainen; CR 701.12d, 701.12f: the cards of one zone are exchanged with the cards of another, even when one is empty).
 * The engine's `exchangeHandAndLibrary` of the controller; the shuffle after it ("then shuffle") is an instruction of its own. The lowering is in `lower/exchange-hand-library.ts`. Not read:
 * another player, another pair of zones, the zones the other way round.
 */
import { pattern } from '../../combinators';
import { BOUNDARY } from '../noun/phrases';
import { defineRule } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.exchange-hand-library';

export const EFFECT_EXCHANGE_HAND_LIBRARY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exchange'],
  cites: ['CR 701.12d (Exchange)', 'CR 701.12f (Exchange)', 'CR 121.1 (Drawing a Card)'],
  examples: ['exchange your hand and library', 'Exchange your hand and library'],
  rejects: [
    'exchange your hand and graveyard',
    'exchange your library and hand',
    "exchange target player's hand and library",
    'exchange your hand with your library',
    'exchange your hand and libraries',
  ],
  parse: single(ID, pattern(new RegExp(`exchange your hand and library${BOUNDARY}`, 'iu')), () => ({
    verb: 'exchangeHandAndLibrary',
    args: {},
  })),
});

export const EXCHANGE_HAND_LIBRARY_EFFECT_RULES = [EFFECT_EXCHANGE_HAND_LIBRARY];
