/**
 * Trigger rule of destruction by a spell or ability (Karmic Justice; CR 701.8a, 603.2): "a spell or ability an opponent controls destroys a noncreature permanent you control". What
 * the engine can run is the lowering's business (`lower/triggers.ts`).
 */
import { fail, map, pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrTrigger } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.destroyed-by-spell-or-ability';

/**
 * `trigger.destroyed-by-spell-or-ability`: "a spell or ability an opponent controls destroys a noncreature permanent you control", "a spell or ability you control destroys an
 * artifact you control". Once for each permanent destroyed (CR 603.2c). Not read: a plural or "one or more", another controller than the player of the ability for the permanent, a spell
 * alone or an ability alone, "exiles", "you" without "a permanent".
 */
export const TRIGGER_DESTROYED_BY = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['a'],
  cites: ['CR 701.8a (Destroy)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: [
    'a spell or ability an opponent controls destroys a noncreature permanent you control',
    'a spell or ability an opponent controls destroys an artifact you control',
    'a spell or ability you control destroys a creature you control',
  ],
  rejects: [
    'a spell an opponent controls destroys a noncreature permanent you control',
    'a spell or ability an opponent controls exiles a noncreature permanent you control',
    'a spell or ability an opponent controls destroys a noncreature permanent',
    'a spell or ability an opponent controls destroys one or more permanents you control',
    'a spell or ability an opponent controls destroys a permanent an opponent controls',
    'an ability an opponent controls destroys a noncreature permanent you control',
  ],
  parse: (ctx, pos) => {
    // Quiet: "a spell or ability an opponent controls causes you to discard" and the other events of a spell or ability are other rules'.
    const r = quiet(
      sequence(
        pattern(/a spell or ability (an opponent controls|you control) destroys /iu),
        pattern(/an? /iu),
        spanned(map(permanentPhrase(false, 'all'), withoutZone)),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [head, , group] = r.value;
    if (group.value.controller !== 'you') return fail(ctx, pos);
    const subject: IrNoun = makeNoun(ID, group.span, 'a', group.value);
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'destroyedByEffect',
        subject,
        args: {},
        by: (head[1] ?? '').toLowerCase() === 'you control' ? 'you' : 'opponent',
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const DESTROYED_BY_TRIGGER_RULES = [TRIGGER_DESTROYED_BY].map(quietly);
