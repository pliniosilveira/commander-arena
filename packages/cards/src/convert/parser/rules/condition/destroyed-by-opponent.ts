/**
 * Condition of Cobra Trap: "a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled" (CR 701.8a, 701.8b: destroy; CR 102.3:
 * opponents; CR 118.9, 601.2b: read after the "if" of an alternative cost as the spell is cast).
 */
import { pattern } from '../../combinators';
import type { IrCondition } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, spanned } from '../registry';

const TYPES = 'artifact|creature|enchantment|land|planeswalker|battle';

/**
 * `condition.destroyed-by-opponent`: "a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled": a spell or ability an opponent of the
 * controller controlled destroyed a permanent the controller controlled this turn (only the word "destroy" counts, CR 701.8b: not an exile, a sacrifice or lethal damage), of the card
 * type the words name ("a permanent", "an artifact") or not of it ("a noncreature permanent"). The engine's `destroyedThisTurn`, read from the turn log. Not read: "a spell an opponent
 * controlled" alone, "by an opponent", a permanent of another player, a count, a plural, another period, a quality other than one card type.
 */
export const CONDITION_DESTROYED_BY_OPPONENT = defineRule<IrCondition>({
  id: 'condition.destroyed-by-opponent',
  family: 'condition',
  leading: ['a', 'an'],
  cites: ['CR 701.8a (Destroy)', 'CR 701.8b (Destroy)', 'CR 102.3 (Players)'],
  examples: [
    'a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled',
    'a permanent under your control was destroyed this turn by a spell or ability an opponent controlled',
    'an artifact under your control was destroyed this turn by a spell or ability an opponent controlled',
    'a nonland permanent under your control was destroyed this turn by a spell or ability an opponent controlled',
  ],
  rejects: [
    'a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled.',
    'a noncreature permanent under your control was destroyed this turn by a spell an opponent controlled',
    'a noncreature permanent under your control was destroyed this turn by an opponent',
    'a noncreature permanent under your control was destroyed this turn',
    'a noncreature permanent under your control was destroyed last turn by a spell or ability an opponent controlled',
    "a noncreature permanent under an opponent's control was destroyed this turn by a spell or ability you controlled",
    'a noncreature permanent you control was destroyed this turn by a spell or ability an opponent controlled',
    'two noncreature permanents under your control were destroyed this turn by a spell or ability an opponent controlled',
    'a red permanent under your control was destroyed this turn by a spell or ability an opponent controlled',
    'a noncreature permanent under your control was exiled this turn by a spell or ability an opponent controlled',
    'an noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled',
    'a artifact under your control was destroyed this turn by a spell or ability an opponent controlled',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `(?:a (?:non(${TYPES}) )?permanent|a (creature|enchantment|land|planeswalker|battle)|an (artifact)) under your control was destroyed this turn by a spell or ability an opponent controlled${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const m = r.value.value;
    const non = m[1]?.toLowerCase();
    const type = (m[2] ?? m[3])?.toLowerCase();
    return {
      ok: true,
      value: {
        kind: 'condition',
        test: {
          kind: 'destroyedThisTurn',
          ...(type === undefined ? {} : { types: [type] }),
          ...(non === undefined ? {} : { notTypes: [non] }),
        },
        span: { start: pos, end: r.pos },
        rule: 'condition.destroyed-by-opponent',
      },
      pos: r.pos,
    };
  },
});

export const DESTROYED_BY_OPPONENT_CONDITION_RULES = [CONDITION_DESTROYED_BY_OPPONENT];
