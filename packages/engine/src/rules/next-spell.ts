/**
 * "The next instant or sorcery spell you cast this turn costs {X} less to cast" and "... has storm" (`nextSpellModifier`, issue 121: Kaza, Roil Chaser, Crackling Spellslinger,
 * Smoldering Stagecoach; "spells you cast from your hand this turn gain cascade" is the same effect with `every` (Yidris, CR 702.85a, 702.85c); CR 601.2f, 118.7a, 702.40a, 702.85a, 611.2a). The effect makes a `nextSpell` continuous effect that lasts until end of turn. The first spell its `seat` casts that
 * its `spells` filter describes is changed by it: the cost is reduced where it is determined (`reductionFor` in `rules/cast-cost.ts`) and, as the cast is completed (`finishCast`), the
 * effect is used up and the keyword it grants is given to the spell, before the triggers of the cast are found (CR 603.3b: Storm and Cascade trigger from the spell on the stack).
 */
import type { Effect } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import { allocateTimestamp, opponentsOf, patchObject } from '../state/ops';
import type {
  ChosenTarget,
  ContinuousEffect,
  GameObject,
  GameState,
  ResolutionContext,
} from '../state/types';
import { amountOf } from './amounts';
import { matchesFilter, resolvePlayers, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type NextSpellEffect = ContinuousEffect & {
  readonly change: Extract<ContinuousEffect['change'], { kind: 'nextSpell' }>;
};

function isNextSpell(e: ContinuousEffect): e is NextSpellEffect {
  return e.change.kind === 'nextSpell';
}

/** `nextSpellModifier`: the controller's next spell that matches is changed. The amount is read now, as the effect resolves (CR 608.2c). */
export function runNextSpellModifier(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'nextSpellModifier' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[] = [],
): StepOutcome {
  // The next spell of a target player (Bigger on the Inside): no such player left (CR 608.2b) means no effect.
  let seat = res.controller;
  if (effect.player !== undefined) {
    const [named] = resolvePlayers(state, effect.player, ctx, targets);
    if (named === undefined) return done(state);
    seat = named;
  }
  const less =
    effect.lessGeneric === undefined
      ? 0
      : Math.max(0, amountOf(state, effect.lessGeneric, ctx, []));
  const [timestamp, stamped] = allocateTimestamp(state);
  // CR 607.2d: what the source chose as it entered (the creature type of "the chosen type"), read now and kept.
  const chosen = (state.objects[res.source] ?? state.lki[res.source]?.object)?.chosen;
  const created: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: [],
    until: 'endOfTurn',
    change: {
      kind: 'nextSpell',
      seat,
      spells: effect.spells,
      lessGeneric: less,
      ...(effect.grants === undefined ? {} : { grants: effect.grants }),
      ...(effect.affinity === undefined ? {} : { affinity: effect.affinity }),
      ...(effect.flash === true ? { flash: true as const } : {}),
      ...(effect.uncounterable === true ? { uncounterable: true as const } : {}),
      ...(effect.free === true ? { free: true as const } : {}),
      ...(effect.every === true ? { every: true as const } : {}),
      ...(chosen === undefined ? {} : { sourceChosen: chosen }),
    },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, created] });
}

/** The `nextSpell` effects of `seat` that apply to `spell` (a spell being cast: it is matched as on the stack, CR 601.2a). */
function appliesTo(state: GameState, seat: SeatId, spell: GameObject): NextSpellEffect[] {
  return state.continuousEffects.filter(isNextSpell).filter(
    (e) =>
      e.change.seat === seat &&
      matchesFilter(
        state,
        spell,
        { ...e.change.spells, zone: 'stack' },
        {
          controller: seat,
          source: spell.id,
          ...(e.change.sourceChosen === undefined ? {} : { sourceChosen: e.change.sourceChosen }),
        },
      ),
  );
}

/**
 * CR 702.51a, 702.126a: whether an effect of this turn gives the spell `spell` convoke or improvise (`keyword`) as `seat` casts it, so that creatures or artifacts may pay for it.
 * The keyword is on the spell only once it is cast (`applyNextSpellEffects`), after its cost is paid, so the payment asks here.
 */
export function nextSpellPays(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  keyword: 'convoke' | 'improvise',
): boolean {
  return appliesTo(state, seat, spell).some((e) => e.change.grants === keyword);
}

/** CR 601.3b: whether `seat` may cast the spell `spell` at the timing of an instant because of a "next spell ... can be cast as though it had flash" effect of this turn. */
export function nextSpellFlash(state: GameState, seat: SeatId, spell: GameObject): boolean {
  return appliesTo(state, seat, spell).some((e) => e.change.flash === true);
}

/** CR 118.9 (World War Hulk): whether `seat` may cast the spell `spell` without paying its mana cost because of a "next ... spell ... can be cast without paying its mana cost" effect. */
export function nextSpellFree(state: GameState, seat: SeatId, spell: GameObject): boolean {
  return appliesTo(state, seat, spell).some((e) => e.change.free === true);
}

/** CR 601.2f, 118.7a: how much generic mana the spell's cost goes down by, from the effects of `seat` that name it. */
export function nextSpellReduction(state: GameState, seat: SeatId, spell: GameObject): number {
  // CR 702.125a, 702.125b (Undaunted): {1} less for each opponent of the caster still in the game, counted as the cost is determined (CR 601.2f).
  const opponents = opponentsOf(state, seat).length;
  return appliesTo(state, seat, spell).reduce(
    (n, e) =>
      n +
      e.change.lessGeneric +
      (e.change.grants === 'undaunted' ? opponents : 0) +
      // CR 702.41a (Affinity): {1} less for each permanent of the kind the caster controls, counted now, as the cost is determined (CR 601.2f).
      (e.change.affinity === undefined
        ? 0
        : amountOf(
            state,
            { kind: 'countOf', filter: { ...e.change.affinity, controller: 'you' } },
            { controller: seat, source: spell.id },
            [],
          )),
    0,
  );
}

/**
 * CR 601.2i, 702.40a, 702.85a: the spell `spellId` is cast. Each effect that names it is used up and the keywords they grant are given to the spell until end of turn (a layer 6 grant,
 * CR 613.1f), so Storm and Cascade, which work from the stack, trigger as it was cast.
 */
export function applyNextSpellEffects(
  state: GameState,
  seat: SeatId,
  spellId: ObjectId,
): GameState {
  const spell = state.objects[spellId];
  if (spell === undefined) return state;
  const used = appliesTo(state, seat, spell);
  if (used.length === 0) return state;
  let next = state;
  // CR 101.2, 701.6a (Mistrise Village): "The next spell you cast this turn can't be countered": the spell on the stack remembers it.
  if (used.some((e) => e.change.uncounterable === true) && spell.stack !== null) {
    next = patchObject(next, spellId, { stack: { ...spell.stack, uncounterable: true } });
  }
  const granted: ContinuousEffect[] = [];
  for (const e of used) {
    if (e.change.grants === undefined) continue;
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    granted.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: [spellId],
      until: 'endOfTurn',
      change: { kind: 'grantKeyword', keyword: { kind: e.change.grants } },
    });
  }
  // `every` (Yidris): the effect goes on for the next spell too.
  const gone = new Set(used.filter((e) => e.change.every !== true).map((e) => e.id));
  return {
    ...next,
    continuousEffects: [...next.continuousEffects.filter((e) => !gone.has(e.id)), ...granted],
  };
}
