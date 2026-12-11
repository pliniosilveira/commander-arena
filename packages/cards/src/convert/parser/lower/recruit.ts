/**
 * Lowering of the keyword action recruit: "you recruit" is "Draw a card, then discard a card. If you discarded a nonland card, create a 1/1 white Human Soldier creature token." (the reminder
 * text). The engine's `draw` and `discard` of the controller, then a `conditional` on `thisWayAtLeast` of `discardedNonland` (CR 608.2c) with a `createToken` (CR 111.4).
 */
import type { TokenDefinition } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import type { Effects } from './clauses';
import type { Lowering } from './types';

const HUMAN_SOLDIER: TokenDefinition = {
  name: 'Human Soldier',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Human', 'Soldier'],
  colors: ['W'],
  power: 1,
  toughness: 1,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [],
};

const RECRUIT: Lowering<IrClause, Effects> = {
  head: 'recruit',
  id: 'lower.recruit',
  needs: [
    'effect:draw',
    'effect:discard',
    'effect:conditional',
    'condition:thisWayAtLeast',
    'effect:createToken',
  ],
  lower: (clause) => ({
    ok: true,
    value: [
      { kind: 'draw', player: { kind: 'you' }, count: 1 },
      { kind: 'discard', player: { kind: 'you' }, count: 1 },
      {
        kind: 'conditional',
        condition: { kind: 'thisWayAtLeast', what: 'discardedNonland', count: 1 },
        effect: {
          kind: 'createToken',
          token: { kind: 'custom', definition: HUMAN_SOLDIER },
          count: 1,
        },
      },
    ],
    rule: clause.rule,
  }),
};

export const RECRUIT_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [RECRUIT];
