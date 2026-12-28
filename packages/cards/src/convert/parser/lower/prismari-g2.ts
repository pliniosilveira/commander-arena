/**
 * Lowerings of group 2 of the Prismari deck (issue 87, D-647 and later): the spell that exiles itself with time counters (CR 608.2n, 122.1), and the copy of the card an effect just
 * exiled that may be cast (CR 707.12, 608.2g). The other pieces of the group are the lowerings they extend (`createToken`, `addMana`) and the engine nodes the grammar already knew.
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { isGrantable, keywordKind, plainKeyword } from '../rules/keyword/vocabulary';
import { amountArg, arg, type Effects, failure, operand } from './clauses';
import { objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/** "Exile ~ with three time counters on it": the spell's own text; the spell is the card that is exiled as it finishes resolving. */
const EXILE_SELF_TIME_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'exileSelfTimeCounters',
  id: 'lower.exile-self-time-counters',
  needs: ['effect:exileSpellWithTimeCounters'],
  lower(clause, ctx) {
    // An ability's `~` is a permanent, which is not exiled by this instruction (and the engine refuses it): only the text of a spell.
    if (ctx.owner !== 'spell') return failure(clause);
    const count = amountArg(clause, 'count', ctx);
    if (!count.ok) return count;
    if (typeof count.value !== 'number' || count.value < 1) return failure(clause);
    const effect: Effect = {
      kind: 'exileSpellWithTimeCounters',
      count: count.value,
      ...(arg(clause, 'scream')?.kind === 'flag' ? { counter: 'scream' } : {}),
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "... and copy it. You may cast the copy without paying its mana cost": the copy of the card the exile before it moved. Only after an exile of a target the same text chose, which
 * the grammar has read first (the two clauses of one rule).
 */
const COPY_CARD_AND_CAST: Lowering<IrClause, Effects> = {
  head: 'copyCardAndCast',
  id: 'lower.copy-card-and-cast',
  needs: [
    'effect:copyCardAndCast',
    'selector:moved',
    'effect:conditional',
    'condition:movedAtLeast',
    'selector:copyCardAtRandom',
  ],
  lower(clause, ctx) {
    // Mysterious Stranger (CR 608.2d, 707.12): "If two or more cards are exiled this way, choose one of them at random and copy it": one card, picked by the game, when at least two were exiled.
    if (arg(clause, 'atRandom')?.kind === 'flag' && arg(clause, 'ifAtLeastTwo')?.kind === 'flag') {
      if (ctx.exiledRef === null) return failure(clause);
      return {
        ok: true,
        value: [
          {
            kind: 'conditional',
            condition: { kind: 'movedAtLeast', count: 2 },
            effect: { kind: 'copyCardAndCast', objects: { kind: 'moved' }, atRandom: true },
          },
        ],
        rule: clause.rule,
      };
    }
    // The card the exile before it put into exile (`moved`), the exile of a target the text chose: read by the engine as it is in exile.
    if (ctx.exiledRef === null) return failure(clause);
    // "Copy that card three times" (Mnemonic Deluge): the number of copies of each card.
    let times: number | undefined;
    if (arg(clause, 'times') !== undefined) {
      const amount = amountArg(clause, 'times', ctx);
      if (!amount.ok) return amount;
      if (typeof amount.value !== 'number' || amount.value < 2) return failure(clause);
      times = amount.value;
    }
    const effect: Effect = {
      kind: 'copyCardAndCast',
      objects: { kind: 'moved' },
      ...(times === undefined ? {} : { times }),
      // "Cast the copies if able" (Spelltwine): the cast is not optional.
      ...(arg(clause, 'mandatory')?.kind === 'flag' ? { mandatory: true as const } : {}),
    };
    return { ok: true, value: [effect], rule: clause.rule };
  },
};

/**
 * "... with \"During your turn, ~ has first strike.\"": the keyword the permanent has while it is its controller's turn, until end of turn (CR 604.1, 109.5, 611.2a). Only `~` itself
 * (the ability is the permanent's own) and a keyword the engine can grant without parameters.
 */
const GRANT_KEYWORD_YOUR_TURN: Lowering<IrClause, Effects> = {
  head: 'grantKeywordYourTurn',
  id: 'lower.grant-keyword-your-turn',
  needs: ['effect:grantKeyword', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    const word = arg(clause, 'keyword');
    if (subject?.kind !== 'noun' || subject.det !== 'self') return failure(clause);
    if (word?.kind !== 'keywordName' || word.protection !== undefined) return failure(clause);
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    const kind = keywordKind(word.name);
    if (
      kind === undefined ||
      !isGrantable(kind) ||
      kind === 'riot' ||
      kind === 'unleash' ||
      kind === 'readAhead'
    )
      return failure(clause);
    const objects = objectSelectorOf(subject, ctx);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [
        {
          kind: 'grantKeyword',
          objects: objects.value,
          keyword: plainKeyword(kind),
          duration: 'untilEndOfTurn',
          duringYourTurn: true,
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Switch ~'s power and toughness until end of turn" and "switch the power and toughness of each of any number of target creatures until end of turn" (CR 613.4d). */
const SWITCH_SELF_PT: Lowering<IrClause, Effects> = {
  head: 'switchPt',
  id: 'lower.switch-self-pt',
  needs: ['effect:switchPt', 'duration:untilEndOfTurn'],
  takesDuration: true,
  lower(clause, ctx) {
    const subject = operand(clause, 'objects');
    if (subject?.kind !== 'noun') return failure(clause);
    // `~` itself, or (Inversion Behemoth, CR 115.1) each of a slot of any number of targets.
    const anyNumberTargets = subject.det === 'target' && subject.anyNumber === true;
    // "target creature's" (About Face, CR 115.1): the one target of the ability.
    const oneTarget = subject.det === 'target' && subject.anyNumber !== true;
    // "each creature's" (Reverse the Polarity).
    if (subject.det !== 'self' && subject.det !== 'each' && !anyNumberTargets && !oneTarget) {
      return failure(clause);
    }
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    const objects = objectSelectorOf(subject, ctx);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [{ kind: 'switchPt', objects: objects.value, duration: 'untilEndOfTurn' }],
      rule: clause.rule,
    };
  },
};

export const PRISMARI_G2_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  EXILE_SELF_TIME_COUNTERS,
  COPY_CARD_AND_CAST,
  GRANT_KEYWORD_YOUR_TURN,
  SWITCH_SELF_PT,
];
