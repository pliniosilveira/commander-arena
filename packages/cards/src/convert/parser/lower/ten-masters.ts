/**
 * Lowerings of the Masters of Evil deck (issues 1282-1290), group "masters".
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure, operand } from './clauses';
import { objectRefOf } from './nouns';
import type { Lowering } from './types';

/**
 * "Target creature's owner shuffles it into their library [, then investigates]." (Ominous Cemetery, Blink; CR 108.3, 701.24, 701.16a): the engine's `moveToZone` to the library,
 * `shuffle` of the owner and, with "investigates", a Clue the owner makes.
 */
const OWNER_SHUFFLES_TARGET: Lowering<IrClause, Effects> = {
  head: 'ownerShufflesTarget',
  id: 'lower.owner-shuffles-target',
  needs: ['effect:moveToZone', 'effect:shuffle', 'selector:target', 'selector:ownerOf'],
  lower(clause, ctx) {
    const objects = operand(clause, 'objects');
    if (objects?.kind !== 'noun' || objects.det !== 'target') return failure(clause);
    const target = objectRefOf(objects, ctx);
    if (!target.ok) return target;
    if (target.value.kind !== 'target') return failure(clause);
    const owner = { kind: 'ownerOf', of: target.value } as const;
    const effects: Effect[] = [
      { kind: 'moveToZone', objects: target.value, to: 'library' },
      { kind: 'shuffle', player: owner },
    ];
    if (arg(clause, 'investigates') !== undefined) {
      effects.push({
        kind: 'createToken',
        token: { kind: 'preset', preset: 'Clue' },
        count: 1,
        controller: owner,
        investigate: true,
      });
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "~'s owner shuffles it into their library." (Cerulean Sphinx, Lightning Shrieker; CR 108.3, 701.24): the engine's `moveToZone` of the source to the library, then `shuffle` of its owner.
 */
const OWNER_SHUFFLES_SELF: Lowering<IrClause, Effects> = {
  head: 'ownerShufflesSelf',
  id: 'lower.owner-shuffles-self',
  needs: ['effect:moveToZone', 'effect:shuffle', 'selector:this', 'selector:ownerOf'],
  lower: (clause) => ({
    ok: true,
    value: [
      { kind: 'moveToZone', objects: { kind: 'this' }, to: 'library' },
      { kind: 'shuffle', player: { kind: 'ownerOf', of: { kind: 'this' } } },
    ],
    rule: clause.rule,
  }),
};

/** "~ isn't a creature until end of turn" (Weeping Angel; CR 205.1a, 613.1d): the engine's `setTypes` removing the creature type from the permanent itself. */
const SELF_ISNT_CREATURE: Lowering<IrClause, Effects> = {
  head: 'selfIsntCreature',
  id: 'lower.self-isnt-creature',
  needs: ['effect:setTypes', 'selector:this'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'setTypes',
        objects: { kind: 'this' },
        removeTypes: ['creature'],
        duration: 'untilEndOfTurn',
      },
    ],
    rule: clause.rule,
  }),
};

/** "You may have an opponent gain control of it. If you do, it's goaded for as long as they control it." (Vislor Turlough): the choice, the gift and the goad, the whole offer being optional. */
const OFFER_CONTROL_AND_GOAD: Lowering<IrClause, Effects> = {
  head: 'offerControlAndGoad',
  id: 'lower.offer-control-and-goad',
  needs: ['effect:choosePlayer', 'effect:gainControl', 'effect:goad'],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'choosePlayer', among: 'opponent' },
        {
          kind: 'gainControl',
          objects: { kind: 'this' },
          player: { kind: 'chosenPlayer' },
          duration: 'permanent',
        },
        { kind: 'goad', objects: { kind: 'this' }, whileControllerKeeps: true },
      ],
      rule: clause.rule,
    };
  },
};

/** "Choose a creature card name, then goad all creatures with a name chosen for ~." (Day of the Moon). */
const CHOOSE_NAME_THEN_GOAD: Lowering<IrClause, Effects> = {
  head: 'chooseNameThenGoad',
  id: 'lower.choose-name-then-goad',
  needs: ['effect:chooseCardName', 'effect:goad', 'selector:nameChosenBySource'],
  lower(clause) {
    return {
      ok: true,
      value: [
        { kind: 'chooseCardName', creature: true, remember: true },
        {
          kind: 'goad',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['creature'], nameChosenBySource: true },
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "~ becomes a copy of that creature for as long as that creature remains tapped." (Zygon Infiltrator): "that creature" is the target tapped before. */
const BECOME_COPY_WHILE_TAPPED: Lowering<IrClause, Effects> = {
  head: 'becomeCopyWhileTapped',
  id: 'lower.become-copy-while-tapped',
  needs: ['effect:becomeCopy'],
  lower(clause, ctx) {
    const noun = operand(clause, 'of');
    if (noun?.kind !== 'noun') return failure(clause);
    const of = objectRefOf(noun, ctx);
    if (!of.ok) return of;
    if (of.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: of.value,
          duration: 'whileCopiedRemainsTapped',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "It becomes a copy of ~." (The Flood of Mars). */
const IT_BECOMES_COPY_OF_SELF: Lowering<IrClause, Effects> = {
  head: 'itBecomesCopyOfSelf',
  id: 'lower.it-becomes-copy-of-self',
  needs: ['effect:becomeCopy'],
  lower(clause, ctx) {
    const noun = operand(clause, 'of');
    if (noun?.kind !== 'noun') return failure(clause);
    const objects = objectRefOf(noun, ctx);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [
        {
          kind: 'becomeCopy',
          objects: objects.value,
          of: { kind: 'this' },
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "It becomes an Island in addition to its other types." (The Flood of Mars). */
const IT_BECOMES_ISLAND: Lowering<IrClause, Effects> = {
  head: 'itBecomesIsland',
  id: 'lower.it-becomes-island',
  needs: ['effect:setTypes'],
  lower(clause, ctx) {
    const noun = operand(clause, 'of');
    if (noun?.kind !== 'noun') return failure(clause);
    const objects = objectRefOf(noun, ctx);
    if (!objects.ok) return objects;
    return {
      ok: true,
      value: [
        {
          kind: 'setTypes',
          objects: objects.value,
          subtypes: ['Island'],
          additive: true,
          duration: 'permanent',
        },
      ],
      rule: clause.rule,
    };
  },
};

/** "Until end of turn, if one or more creatures would enter from exile ..., their owners shuffle them into their libraries instead." (Don't Blink). */
const SHUFFLE_ENTRIES_FROM_EXILE: Lowering<IrClause, Effects> = {
  head: 'shuffleEntriesFromExile',
  id: 'lower.shuffle-entries-from-exile',
  needs: ['effect:shuffleEnteringFromExileThisTurn'],
  lower(clause) {
    return {
      ok: true,
      value: [{ kind: 'shuffleEnteringFromExileThisTurn' }],
      rule: clause.rule,
    };
  },
};

/** "Exile a creature you control and put a takeover counter on it." (The Master, Formed Anew). */
const EXILE_OWN_WITH_TAKEOVER: Lowering<IrClause, Effects> = {
  head: 'exileOwnWithTakeover',
  id: 'lower.exile-own-with-takeover',
  needs: ['effect:moveToZone', 'selector:choose', 'effect:addCounters'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
          },
          to: 'exile',
          // CR 608.2d: the controller of the ability chooses among their own creatures.
          player: { kind: 'you' },
        },
        { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'takeover', count: 1 },
      ],
      rule: clause.rule,
    };
  },
};

/** "Exile a nontoken creature you control." (The War Games): the controller chooses one of theirs. */
const EXILE_OWN_NONTOKEN: Lowering<IrClause, Effects> = {
  head: 'exileOwnNontokenCreature',
  id: 'lower.exile-own-nontoken-creature',
  needs: ['effect:moveToZone', 'selector:choose'],
  lower(clause) {
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: {
              zone: 'battlefield',
              types: ['creature'],
              controller: 'you',
              token: false,
            },
          },
          to: 'exile',
          player: { kind: 'you' },
        },
      ],
      rule: clause.rule,
    };
  },
};

export const TEN_MASTERS_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  OWNER_SHUFFLES_TARGET,
  OWNER_SHUFFLES_SELF,
  SELF_ISNT_CREATURE,
  OFFER_CONTROL_AND_GOAD,
  CHOOSE_NAME_THEN_GOAD,
  BECOME_COPY_WHILE_TAPPED,
  IT_BECOMES_COPY_OF_SELF,
  IT_BECOMES_ISLAND,
  SHUFFLE_ENTRIES_FROM_EXILE,
  EXILE_OWN_WITH_TAKEOVER,
  EXILE_OWN_NONTOKEN,
];
