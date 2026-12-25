/**
 * Lowerings of Armed and Armored (CR 608.2d, 701.3): "Choose a Dwarf you control." and "Attach any number of Equipment you control to it." The group that becomes artifact creatures
 * is the existing `lower.becomes`.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { type Effects, failure } from './clauses';
import type { FeatureRef } from './features';
import { lowerFilter, objectRefOf } from './nouns';
import type { Lowering } from './types';

/** "Choose a Dwarf you control": the engine's `chooseObjects` of exactly one permanent the controller controls; "it" of the sentence after names it (`chosenObjectRefs`). */
const CHOOSE_A_PERMANENT: Lowering<IrClause, Effects> = {
  head: 'chooseAPermanent',
  id: 'lower.choose-a-permanent',
  needs: ['effect:chooseObjects', 'selector:chosen'],
  lower(clause, ctx) {
    const objects = clause.args.objects;
    if (objects?.kind !== 'noun' || objects.ref === undefined) return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    ctx.chosenObjectRefs.add(objects.ref);
    const effect: Effect = {
      kind: 'chooseObjects',
      id: objects.ref,
      filter: { ...filter.value, controller: 'you' },
      count: 1,
      exactly: true,
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/** "Attach any number of Equipment you control to it": the controller chooses none, some or all of their Equipment, and each is attached to the permanent "it" names (CR 701.3). */
const ATTACH_ANY_NUMBER: Lowering<IrClause, Effects> = {
  head: 'attachAnyNumber',
  id: 'lower.attach-any-number',
  needs: ['effect:chooseObjects', 'effect:attach', 'selector:chosen'],
  lower(clause, ctx) {
    const objects = clause.args.objects;
    const to = clause.args.to;
    if (objects?.kind !== 'noun' || objects.ref === undefined || to?.kind !== 'noun') {
      return failure(clause);
    }
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    const host = objectRefOf(to, ctx);
    if (!host.ok) return host;
    // Only a permanent an instruction before chose: "it" of any other kind is not guessed.
    if (host.value.kind !== 'chosen') return failure(clause);
    ctx.chosenObjectRefs.add(objects.ref);
    const effects: Effect[] = [
      {
        kind: 'chooseObjects',
        id: objects.ref,
        filter: { ...filter.value, controller: 'you' },
        count: 1,
        anyNumber: true,
      },
      { kind: 'attach', object: { kind: 'chosen', id: objects.ref }, to: host.value },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/** "You may attach an Equipment you control to it": the controller chooses up to one Equipment of theirs and it is attached to the token the sentence before made (CR 701.3). */
const ATTACH_ONE_EQUIPMENT: Lowering<IrClause, Effects> = {
  head: 'attachOneEquipment',
  id: 'lower.attach-one-equipment',
  needs: ['effect:chooseObjects', 'effect:attach', 'selector:chosen', 'selector:moved'],
  acceptsOptional: true,
  lower(clause, ctx) {
    // Only the offer: choosing none is what "you may" allows.
    if (!clause.optional) return failure(clause);
    const objects = clause.args.objects;
    const to = clause.args.to;
    if (objects?.kind !== 'noun' || to?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    const host = objectRefOf(to, ctx, { token: true });
    if (!host.ok) return host;
    // Only the token the sentence before made.
    if (host.value.kind !== 'moved') return failure(clause);
    const id = 'attachedEquipment';
    ctx.chosenObjectRefs.add(id);
    const effects: Effect[] = [
      {
        kind: 'chooseObjects',
        id,
        filter: { ...filter.value, controller: 'you' },
        count: 1,
      },
      { kind: 'attach', object: { kind: 'chosen', id }, to: host.value },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const VEHICLE_ANIMATE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  CHOOSE_A_PERMANENT,
  ATTACH_ANY_NUMBER,
  ATTACH_ONE_EQUIPMENT,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const VEHICLE_ANIMATE_NEEDS: readonly FeatureRef[] = [
  'effect:chooseObjects',
  'effect:attach',
  'selector:chosen',
  'selector:moved',
];
