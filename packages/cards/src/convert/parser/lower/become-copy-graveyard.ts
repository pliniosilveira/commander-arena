/**
 * Lowering of "~ becomes a copy of target creature card in your graveyard with mana value X, except its name is ~, it's legendary in addition to its other types, and it has this
 * ability" (Lazav, the Multifarious; Revenant Recon deck): the engine's `becomeCopy` of this permanent, of the target card, with no end, keeping its name, legendary, and with
 * the ability that is resolving.
 */
import type { IrClause } from '../ir/types';
import { keywordKind, plainKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, failure, operand } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

const BECOME_COPY_FROM_GRAVEYARD: Lowering<IrClause, Effects> = {
  head: 'becomeCopyFromGraveyard',
  id: 'lower.become-copy-from-graveyard',
  needs: [
    'effect:becomeCopy',
    'selector:target',
    'selector:this',
    'ability:becomeCopyWithThisAbility',
  ],
  lower: (clause, ctx) => {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    if (
      objects === undefined ||
      of === undefined ||
      of.kind !== 'noun' ||
      objects.kind !== 'noun' ||
      objects.det !== 'self' ||
      of.det !== 'target' ||
      clause.args.keepName?.kind !== 'flag' ||
      clause.args.addLegendary?.kind !== 'flag' ||
      clause.args.withThisAbility?.kind !== 'flag' ||
      clause.duration !== undefined
    ) {
      return failure(clause);
    }
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: source.value,
          duration: 'permanent',
          keepName: true,
          addSupertypes: ['legendary'],
          withThisAbility: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "~ becomes a copy of target creature card in your graveyard with mana value X, except it has flying and this ability" (Likeness Looter; CR 707.2, 707.9b): the engine's `becomeCopy` of
 * this permanent, of the target card, with no end, with a keyword and the resolving ability among the copiable values; the name is the copied card's.
 */
const BECOME_COPY_FROM_GRAVEYARD_WITH_KEYWORD: Lowering<IrClause, Effects> = {
  head: 'becomeCopyFromGraveyardWithKeyword',
  id: 'lower.become-copy-from-graveyard-with-keyword',
  needs: [
    'effect:becomeCopy',
    'selector:target',
    'selector:this',
    'ability:becomeCopyWithThisAbility',
  ],
  lower: (clause, ctx) => {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    const word = arg(clause, 'keyword');
    if (
      objects === undefined ||
      of === undefined ||
      of.kind !== 'noun' ||
      objects.kind !== 'noun' ||
      objects.det !== 'self' ||
      of.det !== 'target' ||
      word?.kind !== 'keywordName' ||
      word.protection !== undefined ||
      clause.args.withThisAbility?.kind !== 'flag' ||
      clause.duration !== undefined
    ) {
      return failure(clause);
    }
    const kind = keywordKind(word.name);
    if (kind === undefined) return failure(clause);
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: source.value,
          duration: 'permanent',
          abilities: [{ kind: 'keyword', keyword: plainKeyword(kind) }],
          withThisAbility: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "~ becomes a copy of target permanent card in your graveyard until end of turn" (Shifting Woodland; CR 707.2, 611.2a, 514.2): the engine's `becomeCopy` of this permanent, of the target
 * card, until end of turn.
 */
const BECOME_COPY_FROM_GRAVEYARD_PERMANENT: Lowering<IrClause, Effects> = {
  head: 'becomeCopyFromGraveyardPermanent',
  id: 'lower.become-copy-from-graveyard-permanent',
  needs: ['effect:becomeCopy', 'selector:target', 'selector:this'],
  takesDuration: true,
  lower: (clause, ctx) => {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    if (
      objects === undefined ||
      of === undefined ||
      of.kind !== 'noun' ||
      objects.kind !== 'noun' ||
      objects.det !== 'self' ||
      of.det !== 'target' ||
      clause.duration?.scope !== 'untilEndOfTurn'
    ) {
      return failure(clause);
    }
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: source.value,
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "have ~ become a copy of another target permanent until your next turn, except it has this ability" (Crystalline Resonance; CR 707.2, 707.9b, 611.2a, 500.1): the engine's `becomeCopy`
 * of this permanent, of the other target, until the controller's next turn, with the resolving ability among the copiable values.
 */
const BECOME_COPY_WITH_THIS_ABILITY: Lowering<IrClause, Effects> = {
  head: 'becomeCopyWithThisAbility',
  id: 'lower.become-copy-with-this-ability',
  needs: [
    'effect:becomeCopy',
    'selector:target',
    'selector:this',
    'ability:becomeCopyWithThisAbility',
    'duration:untilYourNextTurn',
  ],
  takesDuration: true,
  lower: (clause, ctx) => {
    const objects = operand(clause, 'objects');
    const of = operand(clause, 'of');
    if (
      objects === undefined ||
      of === undefined ||
      of.kind !== 'noun' ||
      objects.kind !== 'noun' ||
      objects.det !== 'self' ||
      of.det !== 'target' ||
      clause.args.withThisAbility?.kind !== 'flag' ||
      clause.duration?.scope !== 'untilYourNextTurn'
    ) {
      return failure(clause);
    }
    const source = objectRefOf(of, ctx);
    if (!source.ok) return source;
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: source.value,
          duration: 'untilYourNextTurn',
          withThisAbility: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

export const BECOME_COPY_GRAVEYARD_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  BECOME_COPY_FROM_GRAVEYARD,
  BECOME_COPY_FROM_GRAVEYARD_WITH_KEYWORD,
  BECOME_COPY_FROM_GRAVEYARD_PERMANENT,
  BECOME_COPY_WITH_THIS_ABILITY,
];
