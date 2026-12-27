/**
 * "Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less to cast. This effect reduces only the amount of colored mana you pay." (Morophon, the Boundless, issue 115):
 * the `colorCostReduction` static abilities of permanents on the battlefield, applied to the total cost of a spell as it is determined, with the other reductions (CR 601.2f).
 *
 * Each color of a reduction takes off one mana of that color: a symbol of the color, else a Phyrexian symbol of it (CR 118.7f: reduced by one mana of that symbol's color),
 * else a hybrid symbol with the color as one half (CR 118.7e: the payer chooses that half as the reduction is applied; the rulings: "you may choose for the cost to be {2}{W}{U}
 * and then reduce it to {2}"). The halves are chosen so that as many symbols as possible go; reducing a symbol never makes a cost harder to pay. A color the cost has no symbol
 * of takes nothing off: the card says it reduces only colored mana, which sets aside CR 118.7b and 118.7c (a colored reduction turned into generic mana).
 */
import type { Color } from '../characteristics';
import type { ObjectId } from '../ids';
import type { ChosenTarget, GameObject, GameState, LifeColorReduction } from '../state/types';
import { controllerOf } from './control';
import { costReductionSources } from './derive-statics';
import { matchesFilter, type SelectContext } from './select';

/** Where the spell is cast from, as `reductionFor` reads it (D-235: "spells you cast from anywhere other than your hand"). */
type CastFrom = 'hand' | 'command' | 'graveyard' | 'exile' | 'library';

/** The colors the `colorCostReduction` abilities that name `spell` take off its cost, one entry for each mana (every instance applies). */
export function colorReductionFor(
  state: GameState,
  spell: GameObject,
  excluded: ObjectId | undefined,
  optimistic: boolean,
  castFrom: CastFrom | undefined,
  assumed?: readonly ChosenTarget[],
): Color[] {
  const colors: Color[] = [];
  for (const source of costReductionSources(state)) {
    // A `payLifeColorReduction` reduces only the spells its life was paid for: `lifeReductionOffers`, then `StackData.lifeReductions`.
    if (source.colors === undefined || source.life !== undefined) continue;
    // The filter describes a spell being cast: it is on the stack (CR 601.2a).
    const ctx: SelectContext = {
      controller: controllerOf(state, source.object),
      source: source.object.id,
      ...(excluded === undefined ? {} : { excluded }),
      ...(castFrom === undefined ? {} : { castFrom }),
      ...(optimistic ? { spellTargetsMayHold: true } : {}),
      ...(assumed === undefined ? {} : { spellTargetsAssumed: assumed }),
    };
    if (!matchesFilter(state, spell, { ...source.spells, zone: 'stack' }, ctx)) continue;
    colors.push(...source.colors);
  }
  return colors;
}

/**
 * The optional additional costs of life that `payLifeColorReduction` abilities give `spell` as it is cast (the Defiler cycle; CR 118.8, 118.8b, 601.2b): one offer for each permanent
 * on the battlefield, in battlefield order, whose filter describes the spell, with the life it asks and the colors its payment takes off (CR 601.2f).
 */
export function lifeReductionOffers(
  state: GameState,
  spell: GameObject,
  excluded: ObjectId | undefined,
  castFrom: CastFrom | undefined,
): LifeColorReduction[] {
  const offers: LifeColorReduction[] = [];
  for (const source of costReductionSources(state)) {
    if (source.life === undefined || source.colors === undefined) continue;
    const ctx: SelectContext = {
      controller: controllerOf(state, source.object),
      source: source.object.id,
      ...(excluded === undefined ? {} : { excluded }),
      ...(castFrom === undefined ? {} : { castFrom }),
    };
    // The filter describes a spell being cast: it is on the stack (CR 601.2a).
    if (!matchesFilter(state, spell, { ...source.spells, zone: 'stack' }, ctx)) continue;
    offers.push({ source: source.object.id, life: source.life, colors: source.colors });
  }
  return offers;
}

/** Whether a permanent offers `spell` the additional cost of any amount of mana as it is cast (`payAnyManaForCounters`, CR 118.8, 601.2b). */
export function offersAnyMana(
  state: GameState,
  spell: GameObject,
  excluded: ObjectId | undefined,
  castFrom: CastFrom | undefined,
): boolean {
  return costReductionSources(state).some((source) => {
    if (source.anyMana !== true) return false;
    const ctx: SelectContext = {
      controller: controllerOf(state, source.object),
      source: source.object.id,
      ...(excluded === undefined ? {} : { excluded }),
      ...(castFrom === undefined ? {} : { castFrom }),
    };
    return matchesFilter(state, spell, { ...source.spells, zone: 'stack' }, ctx);
  });
}

/** The colors a hybrid symbol may be paid with ("W/U": W and U; "2/W" and "C/W": W), or none for any other symbol. */
function hybridColors(symbol: string): Color[] {
  const parts = symbol.split('/');
  // CR 118.7e, 118.7f: a hybrid symbol, a hybrid Phyrexian one ({G/W/P}) included, has both of its colors.
  const halves = parts.length === 3 && parts[2] === 'P' ? parts.slice(0, 2) : parts;
  if (halves.length !== 2 || halves.includes('P')) return [];
  return halves.filter((p): p is Color => ['W', 'U', 'B', 'R', 'G'].includes(p));
}

/**
 * `symbols` with one mana of each color of `colors` taken off, colored mana only (see the file comment). The hybrid symbols are matched to the colors left by a maximum matching
 * (augmenting paths), so that "{W/U}{W/B}" reduced by {W}{U} loses both. Generic mana, {C}, {X} and snow are never touched.
 */
export function reduceColored(symbols: readonly string[], colors: readonly Color[]): string[] {
  if (colors.length === 0) return [...symbols];
  const removed = new Set<number>();
  const left: Color[] = [];
  for (const color of colors) {
    let at = symbols.findIndex((s, i) => !removed.has(i) && s === color);
    if (at < 0) at = symbols.findIndex((s, i) => !removed.has(i) && s === `${color}/P`);
    if (at < 0) left.push(color);
    else removed.add(at);
  }
  // CR 118.7e: the colors left against the hybrid symbols that have them as a half.
  const hybrids = symbols.flatMap((s, i) =>
    removed.has(i) || hybridColors(s).length === 0 ? [] : [i],
  );
  const owner = new Map<number, number>();
  const tryColor = (c: number, seen: Set<number>): boolean => {
    for (const h of hybrids) {
      const color = left[c];
      if (color === undefined || seen.has(h) || !hybridColors(symbols[h] ?? '').includes(color)) {
        continue;
      }
      seen.add(h);
      const holder = owner.get(h);
      if (holder === undefined || tryColor(holder, seen)) {
        owner.set(h, c);
        return true;
      }
    }
    return false;
  };
  for (let c = 0; c < left.length; c += 1) tryColor(c, new Set());
  for (const h of owner.keys()) removed.add(h);
  return symbols.filter((_, i) => !removed.has(i));
}
