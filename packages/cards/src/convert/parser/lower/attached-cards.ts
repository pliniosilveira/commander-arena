/**
 * Lowerings of Cass, Hand of Vengeance (CR 701.3, 303.4f, 603.10a, 608.2d): "return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to
 * target creature" is the engine's `moveToZone` of a choice among the Aura cards that were attached to the permanent the trigger is about, put onto the battlefield attached to the target;
 * "attach any number of Equipment that were attached to it to that creature" is its `attachChosen`.
 */
import type { IrClause } from '../ir/types';
import { type Effects, failure, operand } from './clauses';
import { missingFeatures } from './features';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const RETURN_ATTACHED_AURAS: Lowering<IrClause, Effects> = {
  head: 'returnAttachedAuras',
  id: 'lower.return-attached-auras',
  needs: ['effect:moveToZone', 'selector:choose', 'selector:attachedToTriggerSubject'],
  lower(clause, ctx) {
    const host = operand(clause, 'host');
    if (host?.kind !== 'noun') return failure(clause);
    const ref = objectRefOf(host, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    const blocked = missingFeatures(this.needs);
    if (blocked.length > 0) return failure(clause, blocked);
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: {
              zone: 'graveyard',
              controller: 'you',
              subtypes: ['Aura'],
              attachedTo: { kind: 'triggerSubject' },
            },
            anyNumber: true,
            optional: true,
          },
          to: 'battlefield',
          controller: 'you',
          attachTo: { kind: 'target', id: ref.value.id },
        },
      ],
      rule: clause.rule,
    };
  },
};

const ATTACH_ATTACHED_EQUIPMENT: Lowering<IrClause, Effects> = {
  head: 'attachAttachedEquipment',
  id: 'lower.attach-attached-equipment',
  needs: ['effect:attachChosen', 'selector:attachedToTriggerSubject'],
  lower(clause, ctx) {
    const host = operand(clause, 'host');
    if (host?.kind !== 'noun') return failure(clause);
    const ref = objectRefOf(host, ctx);
    if (!ref.ok) return ref;
    if (ref.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'attachChosen',
          filter: { subtypes: ['Equipment'], attachedTo: { kind: 'triggerSubject' } },
          to: ref.value,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const ATTACHED_CARDS_LOWERINGS = [RETURN_ATTACHED_AURAS, ATTACH_ATTACHED_EQUIPMENT];
