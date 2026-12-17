/**
 * CasualAgent and an exchange of control of a spell (Sudden Substitution, CR 701.12a-b): "Exchange control of target noncreature spell and target creature. Then the spell's controller
 * may choose new targets for it." The spell is a card in the agent's hand that it casts in response to an opponent's spell: the agent gains that spell and gives a creature of its own.
 *
 * It is worth casting when the opponent's spell on top of the stack is a noncreature spell (a creature spell cannot be the target) and the creature it would give up, its least
 * valuable one, is worth no more than the spell is worth twice over (the opponent loses the spell and the agent gains it). The same spell and creature are what it targets: the
 * generic scoring would aim at the opponent's best creature, which would give the opponent nothing and the agent nothing (the same controller on both sides exchanges nothing).
 * The new targets of the spell it gained are chosen by `casual-redirect.ts`.
 */
import type {
  Action,
  ChosenTarget,
  GameView,
  ObjectView,
  TargetsDecision,
} from '@commander-arena/engine';
import { findObject, isCreature, manaValueOf, withoutReminder } from './casual-view';
import { creatureValue } from './evaluate';
import { DEFAULT_WEIGHTS } from './weights';

const EXCHANGES_SPELL = /exchange control of target [^.]*spell and target creature/i;

/** Whether the rules text exchanges control of a target spell and a target creature. */
export const exchangesSpell = (text: string): boolean =>
  EXCHANGES_SPELL.test(withoutReminder(text));

/** A noncreature spell (not an ability) that another player controls: what the exchange can take. */
const isTakableSpell = (view: GameView, o: ObjectView): boolean =>
  o.controller !== view.viewer &&
  o.ability === undefined &&
  o.abilitySource === undefined &&
  !isCreature(o);

/** What the opponent's spell is worth to the agent: a card, as the heuristic agent counts a spell (`main.spellBase`, `main.spellPerMana`). */
const spellValue = (o: ObjectView): number =>
  DEFAULT_WEIGHTS.main.spellBase + DEFAULT_WEIGHTS.main.spellPerMana * manaValueOf(o);

/** The agent's creature it gives up: the least valuable, the first listed on a tie. */
function weakestOwnCreature(view: GameView, among?: readonly string[]): ObjectView | undefined {
  let weakest: ObjectView | undefined;
  for (const o of view.battlefield) {
    if (o.controller !== view.viewer || !isCreature(o)) continue;
    if (among !== undefined && !among.includes(o.id)) continue;
    if (weakest === undefined || creatureValue(o) < creatureValue(weakest)) weakest = o;
  }
  return weakest;
}

/** Whether to cast a spell that exchanges control of a spell and a creature now: see the module comment. */
export function exchangeWorthCasting(view: GameView): boolean {
  const top = view.stack[view.stack.length - 1];
  const give = weakestOwnCreature(view);
  return (
    top !== undefined &&
    give !== undefined &&
    isTakableSpell(view, top) &&
    2 * spellValue(top) >= creatureValue(give)
  );
}

/**
 * The targets of the exchange spell the agent is casting: the slot whose targets are spells on the stack takes the opponent's spell on top, the slot of creatures the agent's weakest
 * creature. Null when the decision is not the exchange's; `cancel` when the agent has no such pair (the cast can be taken back).
 */
export function chooseExchangeTargets(view: GameView, d: TargetsDecision): Action | null {
  if (d.forTrigger === true || d.forCopy === true || d.forChange === true) return null;
  const source = findObject(view, d.source);
  if (source === undefined || !exchangesSpell(source.oracleText)) return null;
  const targets: ChosenTarget[] = [];
  for (const spec of d.specs) {
    const stackIds = new Set(view.stack.map((o) => o.id));
    const onStack = spec.legal.filter((t) => t.kind === 'object' && stackIds.has(t.id));
    let pick: ChosenTarget | undefined;
    if (onStack.length > 0) {
      for (const o of [...view.stack].reverse()) {
        if (o.id === d.source || !isTakableSpell(view, o)) continue;
        pick = onStack.find((t) => t.kind === 'object' && t.id === o.id);
        if (pick !== undefined) break;
      }
    } else {
      const give = weakestOwnCreature(
        view,
        spec.legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
      );
      pick =
        give === undefined
          ? undefined
          : spec.legal.find((t) => t.kind === 'object' && t.id === give.id);
    }
    if (pick === undefined) return { kind: 'cancel' };
    targets.push({ ...pick, specId: spec.specId });
  }
  return { kind: 'chooseTargets', targets };
}
