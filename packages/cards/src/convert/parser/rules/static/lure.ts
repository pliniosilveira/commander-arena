/**
 * Static statement of a lure (Treeshaker Chimera, CR 509.1c): "All creatures able to block ~ do so." Every creature that can block `~` must, as far as the maximum number of
 * requirements allows. The engine's `restriction` `mustBeBlockedByAll`.
 */
import { pattern } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

const ID = 'static.all-able-block-self';

/**
 * `static.all-able-block-self`: "All creatures able to block ~ do so." Not read: another span ("this turn"), "target creature", a condition, "creatures you control", a missing period.
 */
export const STATIC_ALL_ABLE_BLOCK_SELF = defineRule<IrStatic>({
  id: ID,
  family: 'static',
  leading: ['all'],
  cites: [
    'CR 509.1c (Declare Blockers Step)',
    'CR 509.1b (Declare Blockers Step)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['All creatures able to block ~ do so.'],
  rejects: [
    'All creatures able to block ~ do so',
    'All creatures able to block ~ this turn do so.',
    'All creatures able to block target creature do so.',
    'All creatures you control able to block ~ do so.',
    'All creatures able to block ~ do so if you control a Wizard.',
    'Creatures able to block ~ do so.',
    'All creatures able to block ~ and do so.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/all creatures able to block ~ do so\./iu)(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        ID,
        subjectNoun('self', '~', { start: pos, end: r.pos }, ID),
        [{ kind: 'restriction', restriction: 'mustBeBlockedByAll' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

const SELF_OR_ENCHANTED_ID = 'static.all-able-block-self-or-enchanted';

/**
 * `static.all-able-block-self-or-enchanted`: "All creatures able to block ~ or enchanted creature do so." (Noble Quarry, a bestow card; CR 509.1c, 702.103b, 702.103f, 303.4b): the lure is the
 * permanent itself and the creature it enchants (the `selfAndEnchanted` subject, the lowering's `attached` with `andThis`). Bestowed it is an Aura and not a creature, so only its
 * host can be blocked; unattached it is a creature and has no host. The lowering needs the face to be able to be an Aura. Not read: "and" for "or", "equipped creature", a duration,
 * a missing period.
 */
export const STATIC_ALL_ABLE_BLOCK_SELF_OR_ENCHANTED = defineRule<IrStatic>({
  id: SELF_OR_ENCHANTED_ID,
  family: 'static',
  leading: ['all'],
  cites: [
    'CR 509.1c (Declare Blockers Step)',
    'CR 702.103 (Bestow)',
    'CR 303.4b (Enchantments)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['All creatures able to block ~ or enchanted creature do so.'],
  rejects: [
    'All creatures able to block ~ or enchanted creature do so',
    'All creatures able to block ~ and enchanted creature do so.',
    'All creatures able to block ~ or equipped creature do so.',
    'All creatures able to block enchanted creature or ~ do so.',
    'All creatures able to block ~ or enchanted creature this turn do so.',
    'All creatures able to block ~ or enchanted creature do so if you control a Wizard.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/all creatures able to block ~ or enchanted creature do so\./iu)(ctx, pos);
    if (!r.ok) return r;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'selfAndEnchanted',
      filter: { raw: '~ or enchanted creature', types: ['creature'] },
      upTo: false,
      plural: true,
      other: false,
      span: { start: pos, end: r.pos },
      rule: SELF_OR_ENCHANTED_ID,
    };
    return {
      ok: true,
      value: staticOf(
        SELF_OR_ENCHANTED_ID,
        subject,
        [{ kind: 'restriction', restriction: 'mustBeBlockedByAll' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const LURE_STATIC_RULES = [
  STATIC_ALL_ABLE_BLOCK_SELF,
  STATIC_ALL_ABLE_BLOCK_SELF_OR_ENCHANTED,
].map(quietly);
