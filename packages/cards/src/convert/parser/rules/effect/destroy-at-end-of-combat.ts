/**
 * Effect rule of Gorgon Recluse (deck support issue 203): a creature destroyed at end of combat.
 *
 * - `effect.destroy-at-end-of-combat`: "destroy that creature at end of combat" (CR 603.7, 603.7c, 701.8, 511.1): the instruction `effect.destroy` reads, made a delayed triggered ability of
 *   the controller about the object it names. The lowering of the sentences reads it where the engine can bind that object ("that creature" or "it" of a trigger that names one) and refuses
 *   it anywhere else.
 * - `effect.return-at-end-of-combat`: "return it to its owner's hand at end of combat" (Wall of Junk, CR 603.7, 603.7c, 511.1): the instruction `effect.return` reads, made a delayed
 *   triggered ability the same way.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun, IrZoneSpec } from '../../ir/types';
import { defineRule, family, quietly, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.destroy-at-end-of-combat';

/** `effect.destroy-at-end-of-combat`: "destroy that creature" and "at end of combat" (or "at the end of combat"), ending the sentence. */
export const EFFECT_DESTROY_AT_END_OF_COMBAT = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['destroy'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 701.8 (Destroy)',
    'CR 511.1 (End of Combat Step)',
  ],
  examples: [
    'destroy that creature at end of combat',
    'destroy it at end of combat',
    'destroy that creature at the end of combat',
  ],
  rejects: [
    'destroy that creature',
    'destroy that creature at the beginning of the next end step',
    'destroy that creature at end of turn',
    'destroy that creature at end of combat and draw a card',
    'destroy that creature at the end of combat on your turn',
    'destroy that creature at end of the combat',
    'at end of combat',
  ],
  parse: (ctx, pos) => {
    // Only a sentence that says "at end of combat" is read: reading the plain destroy instruction of any other "destroy ..." text here would
    // move the diagnostics' closest rule (the later plain `effect.destroy` read comes from the parser's cache and records nothing).
    if (!/^[^.]*? at (?:the )?end of combat(?![\p{L}\p{N}])/iu.test(ctx.text.slice(pos))) {
      return fail(ctx, pos);
    }
    const r = spanned(
      sequence(
        family<Clauses>('effect', { only: ['effect.destroy'] }),
        pattern(/ at (?:the )?end of combat(?![\p{L}\p{N}])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [inner] = r.value.value[0];
    if (inner === undefined || r.value.value[0].length !== 1) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(ID, 'destroyAtEndOfCombat', inner.args, r.value.span)],
      pos: r.pos,
    };
  },
});

const RETURN_ID = 'effect.return-at-end-of-combat';

/** `effect.return-at-end-of-combat`: "return it to its owner's hand" and "at end of combat" (or "at the end of combat"), ending the sentence. */
export const EFFECT_RETURN_AT_END_OF_COMBAT = defineRule<Clauses>({
  id: RETURN_ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 511.1 (End of Combat Step)',
  ],
  examples: [
    "return it to its owner's hand at end of combat",
    "return it to its owner's hand at the end of combat",
  ],
  rejects: [
    "return it to its owner's hand",
    "return it to its owner's hand at end of turn",
    "return it to its owner's hand at end of combat and draw a card",
    'at end of combat',
  ],
  parse: (ctx, pos) => {
    // As for the destroy above: only a sentence that says "at end of combat" is read, so the diagnostics of any other "return ..." text do not move.
    if (!/^[^.]*? at (?:the )?end of combat(?![\p{L}\p{N}])/iu.test(ctx.text.slice(pos))) {
      return fail(ctx, pos);
    }
    const r = spanned(
      sequence(
        family<Clauses>('effect', { only: ['effect.return'] }),
        pattern(/ at (?:the )?end of combat(?![\p{L}\p{N}])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [inner] = r.value.value[0];
    if (inner === undefined || r.value.value[0].length !== 1) return fail(ctx, pos);
    return {
      ok: true,
      value: [makeClause(RETURN_ID, 'returnAtEndOfCombat', inner.args, r.value.span)],
      pos: r.pos,
    };
  },
});

const RETURN_THAT_ID = 'effect.return-that-creature-at-end-of-combat';

/**
 * `effect.return-that-creature-at-end-of-combat`: "return that creature to its owner's hand at end of combat" (Wall of Tears, Aether Membrane, Kaijin of the Vanishing Touch, CR 603.7,
 * 603.7c, 400.7, 511.1): the return of `effect.return-at-end-of-combat` said of "that creature", the other creature of the combat the trigger names; the lowering binds it as for the
 * destroy of Gorgon Recluse and refuses any other object. Not read: another destination, another time, a group, more text.
 */
export const EFFECT_RETURN_THAT_CREATURE_AT_END_OF_COMBAT = defineRule<Clauses>({
  id: RETURN_THAT_ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 400.7 (Zone Changes)',
    'CR 511.1 (End of Combat Step)',
  ],
  examples: [
    "return that creature to its owner's hand at end of combat",
    "return that creature to its owner's hand at the end of combat",
  ],
  rejects: [
    "return that creature to its owner's hand",
    "return that creature to its owner's hand at end of turn",
    "return that creature to its owner's hand at end of combat and draw a card",
    "return those creatures to their owners' hands at end of combat",
    'return that creature to the battlefield at end of combat',
    "return that card to its owner's hand at end of combat",
    'at end of combat',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        pattern(/return /iu),
        family<IrNoun>('noun', { only: ['noun.that-object'] }),
        pattern(/ to its owner['’]s hand at (?:the )?end of combat(?![\p{L}\p{N}])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const objects = r.value.value[1];
    if (objects.filter.raw !== 'that creature') return fail(ctx, pos);
    const span = r.value.span;
    const to: IrZoneSpec = {
      kind: 'zoneSpec',
      zone: 'hand',
      whose: 'owner',
      span,
      rule: RETURN_THAT_ID,
    };
    return {
      ok: true,
      value: [makeClause(RETURN_THAT_ID, 'returnAtEndOfCombat', { objects, to }, span)],
      pos: r.pos,
    };
  },
});

const SELF_ID = 'effect.self-at-end-of-combat';

/**
 * `effect.self-at-end-of-combat`: "sacrifice it at end of combat" (Mardu Blazebringer, Fog Elemental, Crumbling Colossus), "remove a +1/+1 counter from it at end of combat" (Clockwork
 * Beetle) and "put a -1/-1 counter on it at end of combat" (Wicker Warcrawler) (CR 603.7, 603.7c, 511.1, 701.21, 122.1): the instruction the plain rule reads, made a delayed triggered
 * ability of the controller about the permanent with the ability (`~` or "it"), at the end of combat step. The clause keeps the plain instruction's arguments, under the verb that names
 * it with "AtEndOfCombat" after it. Not read: another instruction, a target, a group, a duration, a second clause, any other time.
 */
export const EFFECT_SELF_AT_END_OF_COMBAT = defineRule<Clauses>({
  id: SELF_ID,
  family: 'effect',
  leading: ['sacrifice', 'remove', 'put'],
  cites: [
    'CR 603.7 (Delayed Triggered Abilities)',
    'CR 603.7c (Delayed Triggered Abilities)',
    'CR 511.1 (End of Combat Step)',
    'CR 701.21 (Sacrifice)',
    'CR 122.1 (Counters)',
  ],
  examples: [
    'sacrifice it at end of combat',
    'sacrifice ~ at end of combat',
    'sacrifice it at the end of combat',
    'remove a +1/+1 counter from it at end of combat',
    'put a -1/-1 counter on it at end of combat',
    'put a -1/-1 counter on ~ at end of combat',
  ],
  rejects: [
    'sacrifice it',
    'sacrifice it at end of turn',
    'sacrifice it at the beginning of the next end step',
    'sacrifice it at end of combat and draw a card',
    'sacrifice target creature at end of combat',
    'sacrifice a creature at end of combat',
    'remove a +1/+1 counter from it',
    'remove a +1/+1 counter from target creature at end of combat',
    'put a -1/-1 counter on it',
    'put a -1/-1 counter on target creature at end of combat',
    'at end of combat',
  ],
  parse: (ctx, pos) => {
    // Only a sentence that says "at end of combat" is read, so the diagnostics of any other "sacrifice ...", "remove ..." or "put ..." text do not move.
    if (
      !/^(?:sacrifice (?:it|~)|remove [^.]*? counters? from (?:it|~)|put [^.]*? counters? on (?:it|~)) at (?:the )?end of combat(?![\p{L}\p{N}])/iu.test(
        ctx.text.slice(pos),
      )
    ) {
      return fail(ctx, pos);
    }
    const r = spanned(
      sequence(
        family<Clauses>('effect', {
          only: ['effect.sacrifice', 'effect.remove-counters-self', 'effect.add-counters'],
        }),
        pattern(/ at (?:the )?end of combat(?![\p{L}\p{N}])/iu),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [inner] = r.value.value[0];
    if (inner === undefined || r.value.value[0].length !== 1) return fail(ctx, pos);
    if (!['sacrifice', 'removeCountersSelf', 'addCounters'].includes(inner.verb)) {
      return fail(ctx, pos);
    }
    return {
      ok: true,
      value: [makeClause(SELF_ID, `${inner.verb}AtEndOfCombat`, inner.args, r.value.span)],
      pos: r.pos,
    };
  },
});

export const DESTROY_AT_END_OF_COMBAT_EFFECT_RULES = [
  EFFECT_DESTROY_AT_END_OF_COMBAT,
  EFFECT_RETURN_AT_END_OF_COMBAT,
  EFFECT_RETURN_THAT_CREATURE_AT_END_OF_COMBAT,
  EFFECT_SELF_AT_END_OF_COMBAT,
].map(quietly);
