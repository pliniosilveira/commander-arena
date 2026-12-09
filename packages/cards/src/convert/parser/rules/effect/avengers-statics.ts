/**
 * Effect rule of the Avengers Assemble deck, group "statics" (issue 82, Heroic Sacrifice): a creature the player controls is chosen as a target, the damage that would be dealt to the
 * player and their creatures is dealt to it until end of turn, and a delayed triggered ability waits for it to die and then moves its counters.
 */
import { fail, literal, pattern, refuseAt, sequence } from '../../combinators';
import type { IrClause, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.choose-target-redirect-dies-counters';
const END = "(?![\\p{L}\\p{N}'’])";

/** "target creature you control" (CR 115.1): one creature of the controller's that is a target, not "up to". */
const targetCreatureYouControl = refuseAt(
  family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
  (n) =>
    !n.plural &&
    !n.upTo &&
    n.count === undefined &&
    n.det === 'target' &&
    n.filter.anyOf === undefined &&
    n.filter.controller === 'you' &&
    n.filter.types?.length === 1 &&
    n.filter.types[0] === 'creature',
  (_n, _ctx, start) => start,
);

/** "up to one target creature you control" (CR 115.1, 115.2): the slot of the delayed ability. */
const upToOneTargetCreatureYouControl = refuseAt(
  family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
  (n) =>
    !n.plural &&
    n.upTo &&
    n.det === 'target' &&
    n.filter.anyOf === undefined &&
    n.filter.controller === 'you' &&
    n.filter.types?.length === 1 &&
    n.filter.types[0] === 'creature',
  (_n, _ctx, start) => start,
);

/**
 * `effect.choose-target-redirect-dies-counters`: "Choose target creature you control. Until end of turn, all damage that would be dealt to you and creatures you control is dealt to the
 * chosen creature instead (if it's still on the battlefield). When that creature dies this turn, put its counters on up to one target creature you control and draw a card." (Heroic
 * Sacrifice; CR 115.1, 614.9, 616.1, 603.7, 603.7c, 603.10a, 122.1, 514.2). The three sentences are one instruction (`segment.ts`): the creature is a target of the spell, the engine's
 * `redirectDamageTo` of that target for the creatures of the controller, and its `delayedDies` with a target slot of its own whose effect puts the counters the creature had as it died on
 * that target and draws a card. Not read: another kind of permanent, "a creature or planeswalker", another recipient, "this turn" left out, a second effect for the delayed ability,
 * "may", a count of targets, "return" or another thing to do with the counters.
 */
export const EFFECT_CHOOSE_TARGET_REDIRECT_DIES_COUNTERS = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 614.9 (Replacement Effects)',
    'CR 616.1 (Interacting Replacement Effects)',
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 122.1 (Counters)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'choose target creature you control. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies this turn, put its counters on up to one target creature you control and draw a card',
    "Choose target creature you control. Until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead (if it's still on the battlefield). When that creature dies this turn, put its counters on up to one target creature you control and draw a card",
  ],
  rejects: [
    'choose target creature you control. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead',
    'choose target creature. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies this turn, put its counters on up to one target creature you control and draw a card',
    'choose target creature you control. until end of turn, all damage that would be dealt to you and permanents you control is dealt to the chosen creature instead. when that creature dies this turn, put its counters on up to one target creature you control and draw a card',
    'choose target creature you control. until end of turn, all damage that would be dealt to you is dealt to the chosen creature instead. when that creature dies this turn, put its counters on up to one target creature you control and draw a card',
    'choose target creature you control. all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies this turn, put its counters on up to one target creature you control and draw a card',
    'choose target creature you control. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies, put its counters on up to one target creature you control and draw a card',
    'choose target creature you control. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies this turn, put its counters on target creature you control and draw a card',
    'choose target creature you control. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies this turn, put its counters on up to one target creature you control',
    'choose target creature you control. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies this turn, you may put its counters on up to one target creature you control and draw a card',
    'choose target creature you control. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies this turn, put its counters on up to two target creatures you control and draw a card',
    'choose target creature you control. until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead. when that creature dies this turn, put its counters on up to one target creature you control and draw two cards',
  ],
  parse: (ctx, pos) => {
    const head = sequence(literal('choose '), targetCreatureYouControl, literal('. '))(ctx, pos);
    if (!head.ok) return head;
    const [, chosen] = head.value;
    const redirect = pattern(
      /until end of turn, all damage that would be dealt to you and creatures you control is dealt to the chosen creature instead(?: \(if it['’]s still on the battlefield\))?\. /iu,
    )(ctx, head.pos);
    if (!redirect.ok) return fail(ctx, head.pos);
    const dies = literal('when that creature dies this turn, put its counters on ')(
      ctx,
      redirect.pos,
    );
    if (!dies.ok) return fail(ctx, redirect.pos);
    const slot = upToOneTargetCreatureYouControl(ctx, dies.pos);
    if (!slot.ok) return slot;
    const tail = pattern(new RegExp(` and draw a card${END}`, 'iu'))(ctx, slot.pos);
    if (!tail.ok) return fail(ctx, slot.pos);
    const span = { start: pos, end: tail.pos };
    const clause: IrClause = {
      ...makeClause(
        ID,
        'chooseTargetRedirectDies',
        { objects: chosen, counterTarget: slot.value },
        span,
      ),
    };
    return { ok: true, value: [clause], pos: tail.pos };
  },
});

export const AVENGERS_STATICS_EFFECT_RULES = [EFFECT_CHOOSE_TARGET_REDIRECT_DIES_COUNTERS];
