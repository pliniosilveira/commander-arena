/**
 * CasualAgent and spells that help their target: "Target creature gets +3/+3 until end of turn",
 * "Target creature gains flying until end of turn". The target scoring in `casual-choices.ts` favours
 * the opponent's things, which suits burn and removal and would put a pump on the opponent's best
 * creature. The view carries only rules text, so "helps" is read from it, like "hurts" is for Auras
 * (`casual-attachments.ts`): a plus-sign pump or a keyword gain, and none of the words that hurt
 * ("loses", "becomes", "-N", "can't", damage, destroy, exile, return, tap). A text the agent cannot
 * read is treated as hostile, the old behaviour. Turn to Frog ("loses all abilities and becomes a
 * blue Frog with base power and toughness 1/1") reads as hostile and goes on the opponent's creature.
 */
import type { ChosenTarget, GameView, ObjectView, TargetsDecision } from '@commander-arena/engine';
import { findObject, isCreature, powerOf, withoutReminder } from './casual-view';

const HELPS = new RegExp(
  [
    String.raw`gets? \+\d+/\+\d+`,
    // D-103: "Put X +1/+1 counters on target creature" (a number of counters stays hostile, as before).
    String.raw`put X \+\d+/\+\d+ counters? on target creature`,
    `gains? (flying|first strike|double strike|deathtouch|haste|hexproof|indestructible|lifelink|menace|reach|shroud|trample|vigilance)`,
    // D-451: "gains protection from the color of your choice", "gains protection from red".
    String.raw`gains? protection from`,
  ].join('|'),
  'i',
);
const HURTS = /loses |becomes |gets? [+-]\d+\/-|gets? -|can't|damage|destroy|exile|return|\btap/i;

/**
 * Wording that carries a word of HURTS and is not hurting (D-453, the Feather deck): "Prevent all combat damage that would be dealt to it" protects the creature the
 * spell gave a counter or a keyword, and "becomes red and gains haste" changes a color and gives haste (the color is no harm to the creature). An ability in quotes that
 * rewards combat damage to a player ("Whenever this creature deals combat damage to a player, draw that many cards.", issue 1069) is the creature's own: its damage is dealt
 * by the target, not to it, whatever the reward says.
 */
const NOT_HURTING: readonly RegExp[] = [
  /prevent all combat damage that would be dealt to it/gi,
  /becomes (?:white|blue|black|red|green) and (?=gains haste)/gi,
  /"whenever this creature deals combat damage to (?:a player|an opponent|one or more players)[^"]*"/gi,
];

const plainText = (oracleText: string): string =>
  NOT_HURTING.reduce((t, words) => t.replace(words, ''), withoutReminder(oracleText));

/** Whether the rules text of a spell reads as helping the creature it targets. */
export function helpsItsTarget(oracleText: string): boolean {
  const text = plainText(oracleText);
  return HELPS.test(text) && !HURTS.test(text);
}

/** Whether the rules text carries a word that hurts its target (see HURTS), its reminder text left out. */
export const hurtsItsTarget = (oracleText: string): boolean => HURTS.test(plainText(oracleText));

/** An instant or sorcery whose text helps its target. */
export const isHelpfulSpell = (o: ObjectView): boolean =>
  (o.types.includes('instant') || o.types.includes('sorcery')) && helpsItsTarget(o.oracleText);

/** The helpful spell this targets decision is for, when it is one. */
export function helpfulSpellBeingCast(view: GameView, d: TargetsDecision): ObjectView | undefined {
  const source = findObject(view, d.source);
  return source !== undefined && isHelpfulSpell(source) ? source : undefined;
}

/** "Choose two target creatures", "Two target creatures each get": the spell needs two targets ("one or two" and "up to two" do not). */
const TWO_CREATURES = /(?<!\bor )(?<!\bup to )\btwo target creatures/i;

/** How many creatures of its own the agent needs for a helpful spell to help nobody else. */
export const creaturesToHelp = (oracleText: string): number =>
  TWO_CREATURES.test(oracleText) ? 2 : 1;

/**
 * The creatures to help: the agent's own with the most power, as many as the slot needs (CR 601.2c: one, or its minimum when that is more). When the agent has too few,
 * the slot is filled with the first other legal targets (the cast cannot be undone once it has started).
 */
export function chooseCreatureToHelp(view: GameView, d: TargetsDecision): ChosenTarget[] {
  // Every slot of the spell is filled the same way (D-437: a pump with two targets, one of them "a creature with flying"): the same creature may be the target of two of them (CR 115.3).
  const out: ChosenTarget[] = [];
  for (const slot of d.specs) {
    const own = slot.legal
      .flatMap((target) => {
        const o = target.kind === 'object' ? findObject(view, target.id) : undefined;
        return o !== undefined && o.controller === view.viewer && isCreature(o)
          ? [{ target, power: powerOf(o) }]
          : [];
      })
      .sort((x, y) => y.power - x.power)
      .map((c) => c.target);
    const others = slot.legal.filter((target) => !own.includes(target));
    out.push(...[...own, ...others].slice(0, Math.max(slot.min, 1)));
  }
  return out;
}
