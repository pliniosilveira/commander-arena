/**
 * Lowering of "You may cast spells this turn as though they had flash." (Quandrix Unlimited deck, group F; Alchemist's Refuge), of the same permission for one kind of spell and
 * until the next turn of the controller, of the timed "each creature you control enters with an additional +1/+1 counter on it", and of the permission to activate loyalty
 * abilities at instant speed until end of turn (Jace's Machinations).
 */
import type { IrClause } from '../ir/types';
import { withoutZone } from '../rules/noun/phrases';
import { type Effects, failure } from './clauses';
import { lowerFilter } from './nouns';
import type { Lowering } from './types';

/**
 * The engine's `grantCastAsThoughFlash` of "you" until end of turn (CR 601.3b, 702.8a, 611.2): a permission is a "may" by nature, so the "you may" the sentence says
 * (the clause is marked optional) asks nothing more of the player and is accepted. With the spells of a kind ("creature spells") it has their filter as they are cast, the
 * caster's own; "until your next turn" ends as the next turn of its controller begins (CR 611.2a).
 */
const CAST_AS_THOUGH_FLASH: Lowering<IrClause, Effects> = {
  head: 'castAsThoughFlash',
  id: 'lower.cast-as-though-flash',
  needs: ['effect:grantCastAsThoughFlash'],
  acceptsOptional: true,
  takesDuration: true,
  lower(clause) {
    const scope = clause.duration?.scope ?? 'untilEndOfTurn';
    if (scope !== 'untilEndOfTurn' && scope !== 'untilYourNextTurn') return failure(clause);
    const named = clause.args.spells;
    if (named === undefined) {
      return {
        ok: true,
        value: [{ kind: 'grantCastAsThoughFlash', player: { kind: 'you' }, duration: scope }],
        rule: clause.rule,
      };
    }
    if (named.kind !== 'noun') return failure(clause);
    const { stackKind: _kind, ...described } = withoutZone(named.filter);
    const spells = lowerFilter({ ...named, filter: described });
    if (!spells.ok) return spells;
    return {
      ok: true,
      value: [
        {
          kind: 'grantCastAsThoughFlash',
          player: { kind: 'you' },
          spells: { ...spells.value, controller: 'you' },
          duration: scope,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * The engine's `grantEntersWithCounters` (CR 614.1c, 614.12, 122.6, 611.2a): the permanents the noun names, the controller's own, enter with one more counter of the kind until
 * end of turn or until the next turn of the controller.
 */
const ENTERS_WITH_COUNTERS: Lowering<IrClause, Effects> = {
  head: 'entersWithCounters',
  id: 'lower.enters-with-counters-timed',
  needs: ['effect:grantEntersWithCounters'],
  takesDuration: true,
  lower(clause) {
    const scope = clause.duration?.scope;
    const objects = clause.args.objects;
    const counter = clause.args.counter;
    if (
      (scope !== 'untilEndOfTurn' && scope !== 'untilYourNextTurn') ||
      objects?.kind !== 'noun' ||
      counter?.kind !== 'counterSpec'
    ) {
      return failure(clause);
    }
    const what = lowerFilter(objects);
    if (!what.ok) return what;
    return {
      ok: true,
      value: [
        {
          kind: 'grantEntersWithCounters',
          what: { ...what.value, controller: 'you' },
          counter: counter.name,
          count: 1,
          duration: scope,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * The engine's `grantInstantSpeedLoyalty` of "you" until end of turn (CR 606.3, 611.2a; Jace's Machinations): the controller's planeswalkers, of the planeswalker type the
 * clause names when it names one. A permission is a "may" by nature (the rule reads the words). Only "until end of turn" is read: without a duration the words are a static
 * ability, not an effect.
 */
const ACTIVATE_LOYALTY_AT_INSTANT_SPEED: Lowering<IrClause, Effects> = {
  head: 'activateLoyaltyAtInstantSpeed',
  id: 'lower.activate-loyalty-at-instant-speed',
  needs: ['effect:grantInstantSpeedLoyalty'],
  takesDuration: true,
  lower(clause) {
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    const subtype = clause.args.subtype;
    if (subtype !== undefined && subtype.kind !== 'keywordName') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'grantInstantSpeedLoyalty',
          player: { kind: 'you' },
          planeswalkers: {
            types: ['planeswalker'],
            ...(subtype === undefined ? {} : { subtypes: [subtype.name] }),
            controller: 'you',
          },
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * The engine's `grantPlayFromLibraryTop` of "you" until end of turn, with `look` and `lifeForMana` (Gwenom, Remorseless; CR 401.5, 305.1, 601.3, 118.9, 611.2a). A permission is a "may"
 * by nature (the rule reads the words). Only "until end of turn" is read: without a duration the words are a static ability, not an effect.
 */
const MAY_LOOK_AND_PLAY_LIBRARY_TOP_FOR_LIFE: Lowering<IrClause, Effects> = {
  head: 'mayLookAndPlayLibraryTopForLife',
  id: 'lower.may-look-and-play-library-top-for-life',
  needs: ['effect:grantPlayFromLibraryTop'],
  takesDuration: true,
  lower(clause) {
    if (clause.duration?.scope !== 'untilEndOfTurn') return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'grantPlayFromLibraryTop',
          player: { kind: 'you' },
          look: true,
          lifeForMana: true,
          duration: 'untilEndOfTurn',
        },
      ],
      rule: clause.rule,
    };
  },
};

export const FLASH_PERMISSION_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  MAY_LOOK_AND_PLAY_LIBRARY_TOP_FOR_LIFE,
  CAST_AS_THOUGH_FLASH,
  ACTIVATE_LOYALTY_AT_INSTANT_SPEED,
  ENTERS_WITH_COUNTERS,
];
