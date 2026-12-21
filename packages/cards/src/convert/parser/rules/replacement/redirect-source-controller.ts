/**
 * Replacement rule of the Psemilla deck (issue 1165, Harsh Judgment): "If an instant or sorcery spell of the chosen color would deal damage to you, it deals that damage to its
 * controller instead." (CR 614.9: a redirection effect; CR 614.1a: "instead" makes it a replacement effect of the permanent; CR 120.3: the same damage from the same source).
 */
import { literal, pattern } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { spellPhrase } from '../noun/phrases';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.redirect-damage-to-source-controller';

/** " would deal damage to you, it deals that damage to its controller instead." */
const TAIL = literal(' would deal damage to you, it deals that damage to its controller instead.');

/**
 * `replacement.redirect-damage-to-source-controller`: "If an instant or sorcery spell of the chosen color would deal damage to you, it deals that damage to its controller instead."
 * (CR 614.9, 614.1a, 120.3, 609.7: a spell is a source): the engine's `redirectDamage` to `sourceController`, for the controller of the permanent as a player, and the spells the
 * phrase describes. Not read: a source that is not a spell ("a red source"), "an opponent controls", another recipient ("to you or a permanent you control", "to a creature"),
 * another new recipient ("to you", "to target player"), "that much damage plus 1", and a missing period.
 */
export const REPLACEMENT_REDIRECT_DAMAGE_TO_SOURCE_CONTROLLER = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.9 (Replacement Effects)',
    'CR 614.1a (Replacement Effects)',
    'CR 120.3 (Damage)',
    'CR 609.7 (Sources of Damage)',
    'CR 607.2d (Linked Abilities)',
  ],
  examples: [
    'If an instant or sorcery spell of the chosen color would deal damage to you, it deals that damage to its controller instead.',
    'If a red instant or sorcery spell would deal damage to you, it deals that damage to its controller instead.',
    'If an instant spell would deal damage to you, it deals that damage to its controller instead.',
  ],
  rejects: [
    'If an instant or sorcery spell of the chosen color would deal damage to you, it deals that damage to its controller instead',
    'If a red source would deal damage to you, it deals that damage to its controller instead.',
    'If an instant or sorcery spell would deal damage to you or a permanent you control, it deals that damage to its controller instead.',
    'If an instant or sorcery spell would deal damage to a creature, it deals that damage to its controller instead.',
    'If an instant or sorcery spell would deal damage to you, it deals that damage to you instead.',
    'If an instant or sorcery spell would deal damage to you, it deals that much damage plus 1 to its controller instead.',
    'If an instant or sorcery spell an opponent controls would deal damage to you, it deals that damage to its controller instead.',
    'If an instant or sorcery spell would deal damage to you, it deals that damage to its controller instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/if an? /iu)(ctx, pos);
    if (!head.ok) return head;
    const spells = spellPhrase()(ctx, head.pos);
    if (!spells.ok) return spells;
    const tail = TAIL(ctx, spells.pos);
    if (!tail.ok) return tail;
    const span = { start: pos, end: tail.pos };
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: spells.value,
      upTo: false,
      plural: false,
      other: false,
      span: { start: head.pos, end: spells.pos },
      rule: ID,
    };
    const event: IrClause = {
      kind: 'clause',
      verb: 'redirectDamage',
      args: { you: { kind: 'flag', value: true, span, rule: ID }, sources },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: tail.pos };
  },
});

export const REDIRECT_SOURCE_CONTROLLER_REPLACEMENT_RULES = [
  REPLACEMENT_REDIRECT_DAMAGE_TO_SOURCE_CONTROLLER,
].map(quietly);
