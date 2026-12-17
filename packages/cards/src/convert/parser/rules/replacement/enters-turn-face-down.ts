/**
 * Replacement rule of the Faceless Menace deck (Ixidron): "As ~ enters, turn all other nontoken creatures face down." (CR 614.12, 708.2a, 708.2b.) As the permanent enters, each permanent
 * its group names, of every player, is turned face down, before the permanent is on the battlefield.
 */
import { fail, pattern } from '../../combinators';
import type { IrAbility, IrClause, IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.as-enters-turn-face-down';

/**
 * `replacement.as-enters-turn-face-down`: "As ~ enters, turn all other nontoken creatures face down." (CR 614.12, 708.2a, 708.2b: no choice; the permanents of the group are face-down 2/2
 * creatures before it enters, so no enters ability of theirs triggers, CR 708.8.) The engine's `asEntersTurnFaceDown`. Not read: "each", "target", "up to", a group with a controller ("you
 * control"), "face up", text after the sentence, "may".
 */
export const REPLACEMENT_AS_ENTERS_TURN_FACE_DOWN = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['as'],
  cites: [
    'CR 614.12 (Replacement Effects)',
    'CR 708.2a (Face-Down Spells and Permanents)',
    'CR 708.2b (Face-Down Spells and Permanents)',
  ],
  examples: [
    'As ~ enters, turn all other nontoken creatures face down.',
    'As ~ enters the battlefield, turn all other nontoken creatures face down.',
    'As ~ enters, turn all other creatures face down.',
  ],
  rejects: [
    'As ~ enters, turn all other nontoken creatures face down',
    'As ~ enters, turn all other nontoken creatures face up.',
    'As ~ enters, turn all other nontoken creatures you control face down.',
    'As ~ enters, you may turn all other nontoken creatures face down.',
    'As ~ enters, turn target nontoken creature face down.',
    'As ~ enters, turn each other nontoken creature face down.',
    'As ~ enters, turn all other nontoken creatures face down. Draw a card.',
    'As ~ enters, turn all nontoken creatures face down and draw a card.',
  ],
  parse: (ctx, pos) => {
    const head = pattern(/as ~ enters(?: the battlefield)?, turn /iu)(ctx, pos);
    if (!head.ok) return head;
    const group = family<IrNoun>('noun', { only: ['noun.all-permanents'] })(ctx, head.pos);
    // A group with a controller ("you control") is another card's question: the engine turns down the permanents of every player.
    if (!group.ok || group.value.filter.controller !== undefined) return fail(ctx, pos);
    const tail = pattern(/ face down\./iu)(ctx, group.pos);
    if (!tail.ok) return fail(ctx, pos);
    const span = { start: pos, end: tail.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersTurnFaceDown',
      args: { what: group.value },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: tail.pos };
  },
});

export const ENTERS_TURN_FACE_DOWN_REPLACEMENT_RULES = [
  quietly(REPLACEMENT_AS_ENTERS_TURN_FACE_DOWN),
];
