/**
 * The question of the Dragons slice (D-151) that the engine asks as a `choosePermanent`: "As this artifact enters, you may have it
 * become a copy of any creature on the battlefield" (`entersCopy`, CR 707.9, 614.12). The permanent has not entered yet, so the
 * decision names it as `subject`; `min` is 0 when copying is optional, and the answer is the creature or none. The words read the
 * decision and the objects it names and nothing else; the engine stays the judge of every answer. Pure.
 */
import type { ChoosePermanentDecision, ObjectId } from '@commander-arena/engine';
import { type Index, nameOf, plural } from './lookup';

type Asked = Pick<ChoosePermanentDecision, 'purpose'>;

/** True for the choice of the permanent that a permanent entering becomes a copy of, or that one turned face up becomes a copy of (`turnUpCopy`, CR 708.11). */
export function isEntersCopy(decision: Asked): boolean {
  return decision.purpose === 'entersCopy' || isTurnUpCopy(decision);
}

/** True for the choice of the creature a permanent copies as it is turned face up (Vesuvan Shapeshifter, CR 708.11); the permanent is `subject`. */
export function isTurnUpCopy(decision: Asked): boolean {
  return decision.purpose === 'turnUpCopy';
}

/** True for the second question of "exile two creature cards from graveyards" (The Mimeoplasm, CR 707.9b): the other card, whose power gives the counters. */
export function isEntersCopyOther(decision: Asked): boolean {
  return decision.purpose === 'entersCopyOther';
}

/** "Choose the other creature card to exile: its power is the number of +1/+1 counters, as The Mimeoplasm enters." */
export function entersCopyOtherPrompt(
  decision: Pick<ChoosePermanentDecision, 'subject' | 'source'>,
  index: Index,
): string {
  return `Choose the other creature card to exile: its power is the number of +1/+1 counters, as ${entering(decision, index)} enters.`;
}

/** True for the question of Cipher (CR 702.99): the creature a resolving spell's card is encoded on. */
export function isCipher(decision: Asked): boolean {
  return decision.purpose === 'cipher';
}

/** "Choose a creature to encode Arcane Heist on, or none." */
export function cipherPrompt(
  decision: Pick<ChoosePermanentDecision, 'subject' | 'source'>,
  index: Index,
): string {
  return `Choose a creature to encode ${entering(decision, index)} on, or none. Whenever it deals combat damage to a player, you may cast a copy of the card.`;
}

/** The permanent that is entering, by name: its own object while it is in a hand or on the stack, else "it". */
function entering(
  decision: Pick<ChoosePermanentDecision, 'subject' | 'source'>,
  index: Index,
): string {
  const id = decision.subject ?? decision.source;
  return index.get(id) === undefined ? 'the permanent' : nameOf(index, id);
}

/** " until end of turn" when the card's own text says the copy lasts that long ("... until end of turn, except it has haste"), else ''. */
function lasts(
  decision: Pick<ChoosePermanentDecision, 'subject' | 'source'>,
  index: Index,
): string {
  const text = index.get(decision.subject ?? decision.source)?.oracleText ?? '';
  return /\bbecome a copy of [^.]*until end of turn/i.test(text) ? ' until end of turn' : '';
}

/**
 * "Choose a creature to copy until end of turn, or none, as SYNTHETIC Cursed Looking Glass enters." The kind of permanent is read from
 * the permanents the engine lists ("creature" when they all are); "or none" says that declining is an answer.
 */
export function entersCopyPrompt(
  decision: Pick<ChoosePermanentDecision, 'subject' | 'source' | 'legal' | 'min' | 'exchangeText'> &
    Partial<Asked>,
  index: Index,
  noun: string,
): string {
  const none = decision.min === 0 ? ', or none' : '';
  // CR 612.5 (Deadpool, Trading Card): the permanent copies nothing: the two exchange their rules text.
  if (decision.exchangeText === true) {
    return `Choose a creature to exchange text boxes with${none}, as ${entering(decision, index)} enters.`;
  }
  // CR 708.11: "As ~ is turned face up, you may choose another creature ... it becomes a copy of that creature": the permanent is already on the battlefield.
  if (decision.purpose === 'turnUpCopy') {
    return `Choose ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun} for ${entering(decision, index)} to copy as it is turned face up${none}.`;
  }
  return `Choose ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun} to copy${lasts(decision, index)}${none}, as ${entering(decision, index)} enters.`;
}

/** The title of its dock panel: "Copy a creature" ("Copy a creature as it turns up" when a permanent is turned face up). */
export function entersCopyTitle(
  noun: string,
  purpose?: ChoosePermanentDecision['purpose'],
): string {
  const title = `Copy ${/^[aeiou]/i.test(noun) ? 'an' : 'a'} ${noun}`;
  return purpose === 'turnUpCopy' ? `${title} as it turns up` : title;
}

/** The bar's second line: what a click does, and what Confirm does with nothing chosen. */
export function entersCopyDetail(
  chosen: readonly ObjectId[],
  decision: Pick<ChoosePermanentDecision, 'min' | 'exchangeText'>,
  index: Index,
): string {
  const [one] = chosen;
  if (decision.exchangeText === true) {
    if (one !== undefined) {
      return `Exchanging with ${nameOf(index, one)}. Click it again to take it back.`;
    }
    return decision.min === 0
      ? 'Click a creature, or Confirm to exchange with none.'
      : 'Click a creature.';
  }
  if (one !== undefined) return `Copying ${nameOf(index, one)}. Click it again to take it back.`;
  return decision.min === 0
    ? 'Click a creature to copy it, or Confirm to copy none.'
    : 'Click a creature to copy it.';
}

/** The label of Confirm: "Copy it", or "Copy nothing" when none is chosen and that is allowed. */
export function entersCopyConfirm(
  chosen: readonly ObjectId[],
  decision?: Pick<ChoosePermanentDecision, 'exchangeText'>,
): string {
  if (decision?.exchangeText === true) {
    return chosen.length === 0 ? 'Exchange nothing' : 'Exchange';
  }
  return chosen.length === 0 ? 'Copy nothing' : 'Copy it';
}

/** "1 creature chosen": how many are chosen, for the panel. */
export function entersCopyCount(chosen: readonly ObjectId[]): string {
  return `${plural(chosen.length, 'creature')} chosen`;
}
