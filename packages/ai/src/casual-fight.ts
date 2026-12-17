/**
 * Spells in which a creature of the agent's fights or bites one of an opponent's (issue 1068): "Target creature you control fights target creature you don't control",
 * "... gets +X/+X until end of turn. Then it fights up to one target creature you don't control", "... deals damage equal to its power to target creature an opponent controls".
 * The pair is judged by what it does (CR 701.14a: each deals damage equal to its power to the other; a bite deals only the agent's): what dies on their side less what dies on
 * the agent's. Damage already marked, deathtouch (CR 702.2b) and indestructible (CR 702.12b) count, and so does what the spell gives the agent's creature first.
 *
 * - The spell is cast only when some pair gains (`fightWorthCasting`): into an indestructible creature with deathtouch the agent only loses its own, so the card waits.
 * - The targets are the pair that gains the most (`chooseFight`). When none gains, a slot that may stay empty ("up to one") stays empty.
 *
 * Only a spell whose whole text is of this shape is read (no modes, one creature on each side); any other keeps the ordinary choice.
 */
import type { ChosenTarget, GameView, ObjectView, TargetsDecision } from '@commander-arena/engine';
import { isModalText } from './casual-modes';
import {
  findObject,
  isCreature,
  manaValueOf,
  powerOf,
  toughnessOf,
  withoutReminder,
} from './casual-view';
import { creatureValue } from './evaluate';
import { lethalTo } from './heuristic-duel';
import { ownUnits } from './heuristic-mana';

const OWN = /\btarget creature you control\b/i;
const THEIRS = /\btarget creature(?: or planeswalker)? (?:you don't control|an opponent controls)/i;
const FIGHTS = /\bfights\b/i;
const BITES = /\bdeals damage equal to its power to (?:up to one )?target\b/i;
/** What the spell gives the agent's creature first: "gets +2/+2", "gets +X/+X", "Put a +1/+1 counter on target creature you control". */
const PUMP = /\bgets \+(\d+|X)\/\+(\d+|X)/i;
const COUNTER = /\bput a \+1\/\+1 counter on target creature you control\b/i;

interface FightSpell {
  /** The opponent's creature deals its damage too. */
  readonly mutual: boolean;
  readonly power: number;
  readonly toughness: number;
}

/** The spell as a fight or a bite, with what it gives the agent's creature when its X is `x`; null for any other spell. */
function fightOf(spell: ObjectView, x: number): FightSpell | null {
  if (!spell.types.includes('instant') && !spell.types.includes('sorcery')) return null;
  const text = withoutReminder(spell.oracleText);
  if (isModalText(text) || !OWN.test(text) || !THEIRS.test(text)) return null;
  const mutual = FIGHTS.test(text);
  if (!mutual && !BITES.test(text)) return null;
  const pump = PUMP.exec(text);
  const amount = (s: string | undefined): number =>
    s === undefined ? 0 : s.toUpperCase() === 'X' ? x : Number(s);
  const counter = COUNTER.test(text) ? 1 : 0;
  return { mutual, power: amount(pump?.[1]) + counter, toughness: amount(pump?.[2]) + counter };
}

/** What the fight of `mine` and `theirs` gains the agent: the value of what dies on their side less the value of what dies on its own. */
function gainOf(spell: FightSpell, mine: ObjectView, theirs: ObjectView): number {
  const fighter: ObjectView = {
    ...mine,
    power: powerOf(mine) + spell.power,
    toughness: toughnessOf(mine) + spell.toughness,
  };
  const damage = powerOf(fighter);
  if (!isCreature(theirs)) {
    // CR 120.3c: a planeswalker loses that many loyalty counters; any of it is a gain, all of it the most.
    return Math.min(damage, theirs.counters.loyalty ?? 0);
  }
  const won = lethalTo(fighter, damage, theirs) ? creatureValue(theirs) : 0;
  const lost = spell.mutual && lethalTo(theirs, powerOf(theirs), fighter) ? creatureValue(mine) : 0;
  return won - lost;
}

/** The pair that gains the most, when one gains (ties: the first in the order given). */
function bestPair<T>(
  spell: FightSpell,
  mine: readonly (readonly [T, ObjectView])[],
  theirs: readonly (readonly [T, ObjectView])[],
): readonly [T, T] | null {
  let best: { pair: readonly [T, T]; gain: number } | undefined;
  for (const [a, me] of mine) {
    for (const [b, foe] of theirs) {
      const gain = gainOf(spell, me, foe);
      if (gain > 0 && (best === undefined || gain > best.gain)) best = { pair: [a, b], gain };
    }
  }
  return best?.pair ?? null;
}

/** Whether a fight or a bite is worth casting now; null when the spell is neither. */
export function fightWorthCasting(view: GameView, spell: ObjectView): boolean | null {
  // CR 107.3a: X is announced as the spell is cast, so it is judged with the mana that is left for it.
  const xs = (spell.manaCost ?? []).filter((c) => c === 'X').length;
  const left = ownUnits(view).length - manaValueOf(spell);
  const x = xs === 0 ? 0 : Math.max(Math.floor(left / xs), 0);
  const fight = fightOf(spell, x);
  if (fight === null) return null;
  const side = (own: boolean): [ObjectView, ObjectView][] =>
    view.battlefield
      .filter((o) => (o.controller === view.viewer) === own)
      .filter((o) => isCreature(o) || (!own && o.types.includes('planeswalker')))
      .map((o) => [o, o]);
  const foes = /creature or planeswalker/i.test(spell.oracleText)
    ? side(false)
    : side(false).filter(([o]) => isCreature(o));
  return bestPair(fight, side(true), foes) !== null;
}

/** The targets of a fight or a bite being cast; null when the spell is neither, or no pair gains and the opponent's slot must be filled. */
export function chooseFight(view: GameView, d: TargetsDecision): ChosenTarget[] | null {
  const source = findObject(view, d.source);
  const fight = source === undefined ? null : fightOf(source, source.x ?? 0);
  if (fight === null || d.specs.length !== 2) return null;
  const creatures = (legal: readonly ChosenTarget[], own: boolean) =>
    legal.flatMap((t): [ChosenTarget, ObjectView][] => {
      const o = t.kind === 'object' ? findObject(view, t.id) : undefined;
      return o !== undefined && (o.controller === view.viewer) === own ? [[t, o]] : [];
    });
  const [first, second] = d.specs;
  if (first === undefined || second === undefined) return null;
  const mine = creatures(first.legal, true);
  const theirs = creatures(second.legal, false);
  if (mine.length !== first.legal.length || theirs.length !== second.legal.length) return null;
  const pair = bestPair(fight, mine, theirs);
  if (pair !== null) return [...pair];
  if (second.min > 0) return null;
  // Nothing to gain from the fight: the strongest creature takes what else the spell gives, and the slot stays empty.
  const strongest = [...mine].sort(([, a], [, b]) => powerOf(b) - powerOf(a))[0];
  return strongest === undefined ? null : [strongest[0]];
}
