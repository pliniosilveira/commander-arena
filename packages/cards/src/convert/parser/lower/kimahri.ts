/**
 * "Have ~ become a copy of that creature, except its name is ~ and it has vigilance and this ability" (Kimahri, Valiant Guardian; CR 707.2, 707.9a, 707.9b): the engine's `becomeCopy`
 * of this permanent, of the creature an earlier instruction named, for good, keeping its name, with a keyword and the resolving ability among the copiable values.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { keywordKind, plainKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, failure, operand } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const BECOME_COPY_KEEPING_ABILITY: Lowering<IrClause, Effects> = {
  head: 'becomeCopyKeepingAbility',
  id: 'lower.become-copy-keeping-ability',
  needs: ['effect:becomeCopy', 'effect:may'],
  // "Then you may have ~ become a copy ...": the offer is the engine's `may` of the copy.
  acceptsOptional: true,
  lower(clause, ctx) {
    const of = operand(clause, 'of');
    const word = arg(clause, 'keyword');
    if (
      of?.kind !== 'noun' ||
      word?.kind !== 'keywordName' ||
      word.protection !== undefined ||
      clause.args.keepName?.kind !== 'flag' ||
      clause.args.thisAbility?.kind !== 'flag' ||
      ctx.owner !== 'ability'
    ) {
      return failure(clause);
    }
    const kind = keywordKind(word.name);
    if (kind === undefined) return failure(clause);
    // "..., it's legendary in addition to its other types" (Lazav, Dimir Mastermind; CR 707.9b, 205.4a): a flag only the rule of that text sets, and only as `true`.
    const legendary = clause.args.addLegendary;
    if (legendary !== undefined && (legendary.kind !== 'flag' || legendary.value !== true)) {
      return failure(clause);
    }
    // "Whenever a creature card is put into an opponent's graveyard, you may have ~ become a copy of that card": the copied card is the one the trigger is about.
    const source = objectRefOf(of, ctx, { triggerSubject: true });
    if (!source.ok) return source;
    if (source.value.kind !== 'target' && source.value.kind !== 'triggerSubject') {
      return failure(clause);
    }
    const copy: Effect = {
      kind: 'becomeCopy',
      objects: { kind: 'this' },
      of: source.value,
      duration: 'permanent',
      keepName: true,
      ...(legendary === undefined ? {} : { addSupertypes: ['legendary' as const] }),
      abilities: [{ kind: 'keyword', keyword: plainKeyword(kind) }],
      withThisAbility: true,
    };
    return {
      ok: true,
      value: [clause.optional ? { kind: 'may', effect: copy } : copy],
      rule: clause.rule,
    };
  },
};

/**
 * "Whenever ~ attacks, you may have it become a copy of another target Dinosaur you control, except its name is ~ and it has this ability" (Sunfrill Imitator; CR 707.2, 707.9a, 707.9b,
 * 115.1): the engine's `becomeCopy` of this permanent, of the target the ability chose, for good, keeping its name and with the resolving ability among the copiable values. "It" must
 * be this permanent (an attack trigger of the permanent itself), never another creature the trigger is about.
 */
const BECOME_COPY_IT_KEEPING_ABILITY: Lowering<IrClause, Effects> = {
  head: 'becomeCopyItKeepingAbility',
  id: 'lower.become-copy-it-keeping-ability',
  needs: ['effect:becomeCopy', 'effect:may', 'selector:target'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    if (
      objects?.kind !== 'noun' ||
      of?.kind !== 'noun' ||
      clause.args.keepName?.kind !== 'flag' ||
      clause.args.thisAbility?.kind !== 'flag' ||
      ctx.owner !== 'ability'
    ) {
      return failure(clause);
    }
    const self = objectRefOf(objects, ctx);
    if (!self.ok) return self;
    if (self.value.kind !== 'this') return failure(clause);
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    if (source.value.kind !== 'target') return failure(clause);
    const copy: Effect = {
      kind: 'becomeCopy',
      objects: { kind: 'this' },
      of: source.value,
      duration: 'permanent',
      keepName: true,
      withThisAbility: true,
    };
    return {
      ok: true,
      value: [clause.optional ? { kind: 'may', effect: copy } : copy],
      rule: clause.rule,
    };
  },
};

export const KIMAHRI_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOME_COPY_KEEPING_ABILITY,
  BECOME_COPY_IT_KEEPING_ABILITY,
];
