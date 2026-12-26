/**
 * SYNTHETIC CARDS FOR TIME TRAVEL. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of `timeTravel` (CR 701.56a) and of `removeSuspendedTime` (CR 702.62b): sorceries that do them and permanents that carry time counters. Names start
 * with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

const sorcery = (name: string, oracleText: string, effect: Effect): CardDefinition =>
  singleFace({
    name,
    manaCost: ['U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText,
    spell: { effect },
  });

export const SYNTHETIC_TIME_TRAVEL_LIST: readonly CardDefinition[] = [
  sorcery('SYNTHETIC Time Step', 'Time travel.', { kind: 'timeTravel' }),
  sorcery('SYNTHETIC Time Leap', 'Time travel three times.', { kind: 'timeTravel', times: 3 }),
  sorcery('SYNTHETIC Time Snatch', 'Remove two time counters from a suspended card you own.', {
    kind: 'removeSuspendedTime',
    count: 2,
  }),
  singleFace({
    name: 'SYNTHETIC Fading Wisp',
    manaCost: ['U'],
    types: ['creature'],
    subtypes: ['Spirit'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText: 'Vanishing 3',
    abilities: [{ kind: 'keyword', keyword: { kind: 'vanishing', count: 3 } }],
  }),
];
