/**
 * Static rules of the Masters of Evil deck (issues 1282-1290), group "masters".
 */
import { pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const SHUFFLE_ID = 'static.prevent-and-shuffle';

/**
 * `static.prevent-and-shuffle`: "If ~ would deal combat damage to a creature, prevent that damage and that creature's owner shuffles it into their library." (Weeping Angel; CR 615.1,
 * 615.5, 701.24): a prevention of the combat damage the permanent deals to creatures, whose additional effect shuffles the creature into its owner's library. The engine's
 * `preventDamageAround` `dealtByThisToCreatures` with `shuffleRecipient`. Not read: noncombat damage, a player, another source, another place.
 */
export const STATIC_PREVENT_AND_SHUFFLE = defineRule<IrStatic>({
  id: SHUFFLE_ID,
  family: 'static',
  leading: ['if'],
  cites: ['CR 615.1 (Prevention Effects)', 'CR 615.5 (Prevention Effects)', 'CR 701.24 (Shuffle)'],
  examples: [
    "If ~ would deal combat damage to a creature, prevent that damage and that creature's owner shuffles it into their library.",
  ],
  rejects: [
    "If ~ would deal damage to a creature, prevent that damage and that creature's owner shuffles it into their library.",
    "If ~ would deal combat damage to a player, prevent that damage and that creature's owner shuffles it into their library.",
    'If ~ would deal combat damage to a creature, prevent that damage.',
    "If ~ would deal combat damage to a creature, that creature's owner shuffles it into their library.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /if ~ would deal combat damage to a creature, prevent that damage and that creature['’]s owner shuffles it into their library\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        SHUFFLE_ID,
        subjectNoun('self', '~', { start: pos, end: r.pos }, SHUFFLE_ID),
        [
          {
            kind: 'preventDamageAround',
            scope: 'combat',
            events: 'dealtByThisToCreatures',
            shuffleRecipient: true,
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

const SAFE_ID = 'static.creature-tokens-safe-from-own-triggers';

/**
 * `static.creature-tokens-safe-from-own-triggers`: "Triggered abilities you control can't cause you to sacrifice or exile creature tokens you control." (The Master, Multiplied; CR 101.2,
 * 603.3, 701.21a): the engine's `creatureTokensSafeFromOwnTriggers`. Not read: other permanents, other players, one of the two verbs.
 */
export const STATIC_TOKENS_SAFE_FROM_OWN_TRIGGERS = defineRule<IrStatic>({
  id: SAFE_ID,
  family: 'static',
  leading: ['triggered'],
  cites: ['CR 101.2 (The Magic Golden Rules)', 'CR 603.3 (Handling Triggered Abilities)'],
  examples: [
    "Triggered abilities you control can't cause you to sacrifice or exile creature tokens you control.",
  ],
  rejects: [
    "Triggered abilities you control can't cause you to sacrifice creature tokens you control.",
    "Triggered abilities you control can't cause you to sacrifice or exile permanents you control.",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /triggered abilities you control can['’]t cause you to sacrifice or exile creature tokens you control\./iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        SAFE_ID,
        subjectNoun('self', '~', { start: pos, end: r.pos }, SAFE_ID),
        [{ kind: 'tokensSafeFromOwnTriggers' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const TEN_MASTERS_STATIC_RULES = [
  STATIC_PREVENT_AND_SHUFFLE,
  STATIC_TOKENS_SAFE_FROM_OWN_TRIGGERS,
];
