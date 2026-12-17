/**
 * Effect rule of the Faceless Menace deck (issue 202, Vraska the Unseen): "Until your next turn, whenever a creature deals combat damage to ~, destroy that creature." (CR 611.2a,
 * 613.1f, 603.2, 500.1: a continuous effect that gives the permanent a triggered ability until the next turn of its controller).
 */
import { fail, pattern } from '../../combinators';
import type { IrClause, IrDuration, IrNoun, IrQuotedAbility } from '../../ir/types';
import { parseAbility } from '../../parse-ability';
import { segment } from '../../segment';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.until-next-turn-self-gains-trigger';

/**
 * `effect.until-next-turn-self-gains-trigger`: "Until your next turn, whenever a creature deals combat damage to ~, destroy that creature." (CR 613.1f: a layer 6 effect that gives the
 * permanent with the ability an ability; CR 611.2a, 500.1: it lasts until the next turn of the controller begins, the turn it resolves in not counted). What follows "until your next
 * turn, " to the end of the sentence is read as an ability of its own, by the phrase rules of the abilities of a card, as the text of a quotation is, and only a triggered ability is read;
 * its `~` is the permanent that has it. The engine's `grantAbility` of the permanent. Not read: another duration, a trigger other than a creature dealing damage to `~`,
 * a sentence after it, another recipient.
 */
export const EFFECT_UNTIL_NEXT_TURN_SELF_GAINS_TRIGGER = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 611.2a (Continuous Effects)',
    'CR 603.2 (Handling Triggered Abilities)',
    'CR 500.1 (Beginning of Turn)',
  ],
  examples: [
    'Until your next turn, whenever a creature deals combat damage to ~, destroy that creature',
    'until your next turn, whenever a creature deals combat damage to ~, destroy that creature',
  ],
  rejects: [
    'Until end of turn, whenever a creature deals combat damage to ~, destroy that creature',
    'Until your next turn, destroy that creature',
    'Until your next turn, creatures you control gain vigilance',
    'Until your next turn, {T}: Add {C}',
    'Until your next turn, whenever a creature deals combat damage to ~',
    'Until your next turn, whenever you gain life, draw a card',
    'Until your next turn, whenever a creature an opponent controls attacks, it gets -1/-0 until end of turn',
    'Until your next turn whenever a creature deals combat damage to ~, destroy that creature',
    'Until your next turn, whenever a creature deals combat damage to ~, destroy that creature, then draw a card and',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(/until your next turn, (?=whenever )/iu)(ctx, pos);
    if (!lead.ok) return lead;
    // The ability runs to the end of the sentence, which is the end of the text of the rule or the period that ends it.
    const rest = /^[^.]+/u.exec(ctx.text.slice(lead.pos));
    if (rest === null) return fail(ctx, pos);
    const written = rest[0];
    const end = lead.pos + written.length;
    const outcome = parseAbility(segment(`${written}.`, 'permanent'), ctx.rules);
    if (!outcome.ok) return fail(ctx, pos);
    const [ability, ...more] = outcome.abilities;
    // Only the trigger "a creature deals damage to ~" is read (its lowering is tested); the other "until your next turn, whenever ..." rules (Jace, Architect of Thought) are their own.
    if (
      ability?.kind !== 'triggered' ||
      more.length > 0 ||
      ability.trigger.event !== 'dealtDamageBy'
    ) {
      return fail(ctx, pos);
    }
    const span = { start: lead.pos, end };
    const quoted: IrQuotedAbility = { kind: 'quoted', ability, span, rule: ID, text: written };
    const self: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: lead.pos },
      rule: ID,
    };
    const duration: IrDuration = {
      kind: 'duration',
      scope: 'untilYourNextTurn',
      span: { start: pos, end: lead.pos },
      rule: ID,
    };
    const clause: IrClause = {
      ...makeClause(ID, 'grantTriggeredUntilNextTurn', { objects: self, ability: quoted }, span),
      duration,
    };
    return { ok: true, value: [clause], pos: end };
  },
});

export const UNTIL_NEXT_TURN_TRIGGER_EFFECT_RULES = [EFFECT_UNTIL_NEXT_TURN_SELF_GAINS_TRIGGER];
