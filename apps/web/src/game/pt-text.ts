/**
 * The words of power and toughness that are not plain numbers (D-109, D-115): "gets +1/+1 for each
 * artifact you control", "gets -X/-X until end of turn", "has base power and toughness each equal to
 * the number of lands you control", "power and toughness are each equal to the number of cards in your
 * hand". Read from the AST (`PtAmount`, `StaticPtAmount`, `DefinedPtAmount`, `StaticEffect`). Pure.
 *
 * Honesty (AGENTS.md): an amount or a filter the words cannot say is named "a number"; nothing here
 * ever prints JSON or "undefined".
 */
import type {
  Amount,
  DefinedPtAmount,
  Effect,
  ObjectFilter,
  PtAmount,
  StaticPtAmount,
} from '@commander-arena/engine';
import { type AmountContext, amountPhrase } from './amount-text';
import { countPhrase, thingsPhrase } from './filter-text';

export { countPhrase };

const UNKNOWN = 'a number';

/** The sentence for a count or a multiple of one: "the number of lands you control". */
function amountWords(amount: Amount | PtAmount | DefinedPtAmount, ctx: AmountContext = {}): string {
  if (typeof amount === 'number') return String(amount);
  switch (amount.kind) {
    case 'countersAmong': {
      // "the number of +1/+1 counters on lands you control" (a characteristic-defining ability, CR 604.3).
      const group = countPhrase(amount.filter);
      return group === null
        ? UNKNOWN
        : `the number of ${amount.counter ?? ''}${amount.counter === undefined ? '' : ' '}counters on ${group.replace(/^the number of /, '')}`;
    }
    case 'x':
      return 'X';
    case 'countOf':
      return countPhrase(amount.filter) ?? UNKNOWN;
    case 'powerOf':
      return 'its power';
    case 'manaValueOf':
      // D-646 (CR 202.3, 601.2i): the mana value of the spell a cast trigger names, "that spell's mana value".
      return amount.of.kind === 'triggerSubject' && ctx.spell === true
        ? "that spell's mana value"
        : 'its mana value';
    case 'timesKicked':
      return 'the number of times it was kicked';
    case 'lifeLostThisWay':
      return 'the total life lost this way';
    case 'times':
      return `${amount.factor} times ${amountWords(amount.of, ctx)}`;
    case 'affected':
      // D-145: "+X/+0 where X is its power": the creature each effect is for.
      return `its ${amount.stat}`;
    case 'greatestManaValueAmong': {
      // CR 202.3, 604.3 (Dragon Man): "the greatest mana value among noncreature permanents you control and noncreature cards in your graveyard".
      const among = thingsPhrase(amount.filter, true);
      const also = amount.also === undefined ? null : thingsPhrase(amount.also, true);
      if (among === null || (amount.also !== undefined && also === null)) return UNKNOWN;
      return `the greatest mana value among ${among}${also === null ? '' : ` and ${also}`}`;
    }
    case 'linkedExileManaValue':
      // CR 607.2a, 202.3e (Living Lore): the mana value of the card exiled as it entered.
      return "the exiled card's mana value";
    case 'greatestNoted':
      // CR 604.3 (Bell Borca, Spectral Sergeant): the notes the permanent keeps for the turn.
      return 'the greatest number noted for it this turn';
    case 'affectedControllerPoison':
      // CR 122.1 (Phyresis Outbreak): each creature is changed by its own controller's poison counters.
      return amount.factor === undefined || amount.factor === 1
        ? 'the number of poison counters its controller has'
        : `${amount.factor} times the number of poison counters its controller has`;
    default:
      // D-131: the amounts that read the game (greatest power, devotion, half ...) say themselves.
      return amountPhrase(amount, ctx);
  }
}

/** One of the two numbers of "+N/+N": its sign, its magnitude and what it is counted over. */
interface Part {
  readonly sign: '+' | '-';
  /** "2", "X", "0" ... */
  readonly mag: string;
  /** "for each artifact you control": what a count of one is multiplied by. */
  readonly each?: string;
  /** What the letter X stands for ("its power"), when the number is not a number or an announced X. */
  readonly where?: string;
}

const signOf = (n: number): '+' | '-' => (n < 0 ? '-' : '+');
const magnitude = (n: number): string => (Math.abs(n) === 1 ? '' : String(Math.abs(n)));

/** "for each artifact you control" from "the number of artifacts you control"; null when unknowable. */
function eachPhrase(filter: ObjectFilter): string | null {
  const things = thingsPhrase(filter, false);
  return things === null ? null : `for each ${things}`;
}

function partOf(amount: PtAmount | StaticPtAmount, ctx: AmountContext = {}): Part {
  if (typeof amount === 'number') return { sign: signOf(amount), mag: String(Math.abs(amount)) };
  if (amount.kind === 'x') return { sign: '+', mag: 'X' };
  if (amount.kind === 'countOf') {
    const each = eachPhrase(amount.filter);
    return each === null ? { sign: '+', mag: 'X', where: UNKNOWN } : { sign: '+', mag: '1', each };
  }
  if (amount.kind === 'opponentsBelowHalfStartingLife') {
    // CR 119.1, 903.7 (Anya, Merciless Angel): "+3/+3 for each opponent whose life total is less than half their starting life total".
    return {
      sign: '+',
      mag: String(amount.factor ?? 1),
      each: 'for each opponent whose life total is less than half their starting life total',
    };
  }
  if (amount.kind === 'opponentCount') {
    // CR 102.2, 102.3 (Blazing Sunsteel): "+1/+0 for each opponent you have".
    return {
      sign: '+',
      mag: String('factor' in amount ? (amount.factor ?? 1) : 1),
      each: 'for each opponent you have',
    };
  }
  if (amount.kind === 'playersLost') {
    // CR 104.3, 800.4a (Rampant Frogantua): "+10/+10 for each player who has lost the game".
    return {
      sign: '+',
      mag: String(amount.factor ?? 1),
      each: 'for each player who has lost the game',
    };
  }
  if (amount.kind === 'experienceCounters') {
    // CR 122.1 (Kelsien, the Plague): "+1/+1 for each experience counter you have".
    return {
      sign: '+',
      mag: String('factor' in amount ? (amount.factor ?? 1) : 1),
      each: 'for each experience counter you have',
    };
  }
  if (amount.kind === 'timesAttacked') {
    // D-187 (CR 508.1): "+1/+0 for each time it has attacked this turn".
    return { sign: '+', mag: '1', each: 'for each time it has attacked this turn' };
  }
  if (amount.kind === 'sharedCreatureTypes') {
    // CR 205.3m (Coat of Arms): "+1/+1 for each other creature on the battlefield that shares a creature type with it".
    return {
      sign: '+',
      mag: '1',
      each: 'for each other creature on the battlefield that shares a creature type with it',
    };
  }
  if (amount.kind === 'colorsOfAffected') {
    // CR 105.2 (Knight of New Alara): "+1/+1 for each of its colors".
    return { sign: '+', mag: '1', each: 'for each of its colors' };
  }
  // Bruenor Battlehammer: "+2/+0 for each Equipment attached to it".
  if (amount.kind === 'attachedToAffected') {
    const factor = amount.factor ?? 1;
    return {
      sign: signOf(factor),
      mag: String(Math.abs(factor)),
      each: `${amount.subtype} attached to it`,
    };
  }
  if (amount.kind === 'sameNameAsAffected') {
    // CR 201.2 (Mirror Box): "+1/+1 for each other creature you control with the same name".
    return { sign: '+', mag: '1', each: 'for each other creature you control with the same name' };
  }
  if (amount.kind === 'countersOnSource') {
    // CR 122.1 (Call for Unity): "+1/+1 for each unity counter on this permanent".
    return {
      sign: '+',
      mag: '1',
      each:
        amount.counter === undefined
          ? 'for each counter on this permanent'
          : `for each ${amount.counter} counter on this permanent`,
    };
  }
  if (amount.kind === 'countersOnAffected') {
    // CR 122.1 (Clamavus): "+1/+1 for each +1/+1 counter on it".
    return {
      sign: '+',
      mag: '1',
      each:
        amount.counter === undefined
          ? 'for each counter on it'
          : `for each ${amount.counter} counter on it`,
    };
  }
  if (amount.kind === 'affectedControllerHandSize') {
    // CR 402.1 (Righteous Authority): "+1/+1 for each card in its controller's hand".
    return {
      sign: '+',
      mag: String(amount.factor ?? 1),
      each: "for each card in its controller's hand",
    };
  }
  if (amount.kind === 'unspentMana') {
    // Issue 81 (Omnath, CR 106.4): "+1/+1 for each unspent mana you have".
    return { sign: '+', mag: '1', each: 'for each unspent mana you have' };
  }
  if (amount.kind === 'colorsAmong') {
    // D-179: "+1/+1 for each color among permanents you control".
    const among = thingsPhrase(amount.filter, true);
    return among === null
      ? { sign: '+', mag: 'X', where: UNKNOWN }
      : { sign: '+', mag: '1', each: `for each color among ${among}` };
  }
  if (amount.kind === 'greatestPowerAmong') {
    // CR 613.4c: "+X/+0, where X is the greatest power among creature cards in your graveyard".
    const among = thingsPhrase(amount.filter, true);
    return {
      sign: '+',
      mag: 'X',
      where: among === null ? UNKNOWN : `the greatest power among ${among}`,
    };
  }
  if (amount.kind === 'linkedExilePower') {
    // CR 607.2a: "+X/+0, where X is the exiled card's power".
    return { sign: '+', mag: 'X', where: "the exiled card's power" };
  }
  if (amount.kind === 'linkedExileNameCount') {
    // CR 607.2a: "+1/+1 for each land on the battlefield with the same name as the exiled card".
    return {
      sign: '+',
      mag: '1',
      each: `for each ${amount.cardType} on the battlefield with the same name as the exiled card`,
    };
  }
  if (amount.kind === 'greatestManaValueAmong') {
    // CR 202.3, 613.4c: "+X/+0, where X is the greatest mana value among artifacts you control".
    const among = thingsPhrase(amount.filter, true);
    return {
      sign: '+',
      mag: 'X',
      where: among === null ? UNKNOWN : `the greatest mana value among ${among}`,
    };
  }
  if (amount.kind === 'graveyardsWithAtLeast') {
    // CR 404.1 (Master's Councillors): "+2/+0 for each graveyard with seven or more cards in it".
    const factor = amount.factor ?? 1;
    return {
      sign: signOf(factor),
      mag: String(Math.abs(factor)),
      each: `for each graveyard with ${amount.atLeast} or more cards in it`,
    };
  }
  if (amount.kind === 'times') {
    const { factor, of } = amount;
    if (typeof of === 'number') return partOf(factor * of, ctx);
    if (of.kind === 'x') return { sign: signOf(factor), mag: `${magnitude(factor)}X` };
    // CR 107.1a (Dark Matter Manipulator): "+2/+0 for every seven cards in your graveyard".
    const per = 'per' in amount ? amount.per : undefined;
    if (of.kind === 'countOf' && per !== undefined) {
      const things = thingsPhrase(of.filter, true);
      return things === null
        ? { sign: signOf(factor), mag: 'X', where: UNKNOWN }
        : {
            sign: signOf(factor),
            mag: String(Math.abs(factor)),
            each: `for every ${per} ${things}`,
          };
    }
    if (of.kind === 'countOf') {
      const each = eachPhrase(of.filter);
      return each === null
        ? { sign: signOf(factor), mag: 'X', where: UNKNOWN }
        : { sign: signOf(factor), mag: String(Math.abs(factor)), each };
    }
    return { sign: signOf(factor), mag: `${magnitude(factor)}X`, where: amountWords(of, ctx) };
  }
  return { sign: '+', mag: 'X', where: amountWords(amount, ctx) };
}

const isZero = (p: Part): boolean => p.mag === '0' && p.each === undefined;
const show = (p: Part): string => `${p.sign}${p.mag}`;

/**
 * What "gets <this>" says: "+1/+1 for each artifact you control", "-X/-X", "+X/+0", "+2/+0 and +0/+1
 * for each Elf you control". Never JSON.
 */
export function ptChangeText(
  power: PtAmount | StaticPtAmount,
  toughness: PtAmount | StaticPtAmount,
  ctx: AmountContext = {},
): string {
  const p = partOf(power, ctx);
  const t = partOf(toughness, ctx);
  // The same count of the same things, or a count for one number and nothing for the other.
  if (p.each !== undefined && (t.each === p.each || isZero(t))) {
    return `${show(p)}/${show(t)} ${p.each}`;
  }
  if (t.each !== undefined && isZero(p)) return `${show(p)}/${show(t)} ${t.each}`;
  if (p.each !== undefined || t.each !== undefined) {
    // Two different things counted, or a count next to a number: say each number on its own.
    const zero: Part = { sign: '+', mag: '0' };
    const lone = (part: Part, first: boolean): string =>
      `${first ? show(part) : show(zero)}/${first ? show(zero) : show(part)}${part.each === undefined ? '' : ` ${part.each}`}`;
    return `${lone(p, true)} and ${lone(t, false)}`;
  }
  // An X that stands for something: "+X/+X, where X is its power".
  const wheres = [p.where, t.where].filter((w): w is string => w !== undefined);
  const base = `${show(p)}/${show(t)}`;
  if (wheres.length === 0) return base;
  const same = wheres.every((w) => w === wheres[0]);
  return same || wheres.length === 1
    ? `${base}, where X is ${wheres[0]}`
    : `${base}, where X is ${wheres[0]} and Y is ${wheres[1]}`;
}

/** "-X/-X" and the like: a number alone, for places that have no room for the count. */
export function ptEffectText(
  effect: Extract<Effect, { kind: 'modifyPt' | 'setPt' }>,
  ctx: AmountContext = {},
): string {
  return effect.kind === 'modifyPt'
    ? `gets ${ptChangeText(effect.power, effect.toughness, ctx)}`
    : effect.toughness === null
      ? `has base power equal to ${typeof effect.power === 'number' ? effect.power : amountWords(effect.power)}`
      : setPtText(effect.power, effect.toughness);
}

const sameAmount = (a: PtAmount | DefinedPtAmount, b: PtAmount | DefinedPtAmount): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/** "has base power and toughness 4/4", "... each equal to the number of lands you control". */
function setPtText(power: PtAmount, toughness: PtAmount): string {
  if (typeof power === 'number' && typeof toughness === 'number') {
    return `has base power and toughness ${power}/${toughness}`;
  }
  if (sameAmount(power, toughness)) {
    return `has base power and toughness each equal to ${amountWords(power)}`;
  }
  return `has base power equal to ${amountWords(power)} and base toughness equal to ${amountWords(toughness)}`;
}

/** "equal to the number of cards in your hand": the defining part of a characteristic-defining ability. */
function definitionTail(
  power: DefinedPtAmount | undefined,
  toughness: DefinedPtAmount | undefined,
): string {
  if (power !== undefined && toughness !== undefined && sameAmount(power, toughness)) {
    return `equal to ${amountWords(power)}`;
  }
  return [
    power === undefined ? null : `power equal to ${amountWords(power)}`,
    toughness === undefined ? null : `toughness equal to ${amountWords(toughness)}`,
  ]
    .filter((p): p is string => p !== null)
    .join(', ');
}

/**
 * The tooltip of a power or toughness that an ability defines: "Defined by an ability: equal to the
 * number of cards in your hand".
 */
export function definedByTitle(
  power: DefinedPtAmount | undefined,
  toughness: DefinedPtAmount | undefined,
): string {
  return `Defined by an ability: ${definitionTail(power, toughness)}`;
}
