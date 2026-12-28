/**
 * Pieces shared by the effect rules: operand lists ("A, B, and C"), the words that join clauses,
 * and a builder for clauses. None of these is a rule: a rule is one phrase with an id.
 */
import {
  choice,
  fail,
  literal,
  map,
  type Parser,
  pattern,
  refuseAt,
  separatedBy1,
} from '../../combinators';
import type { IrArg, IrClause, IrDuration, IrNoun, IrNounList, Span } from '../../ir/types';
import { family, node, spanned } from '../registry';

/** Between the items of "target A, target B, and target C" (also "target A and target B"). */
export const LIST_SEPARATOR = choice(
  literal(', and '),
  literal(', '),
  // " and it can't be blocked this turn" (stage P49, D-206): "it" followed by a verb is the subject of another clause, not one more object of the list. The same for "~"
  // (Rapid Augmenter: "put a +1/+1 counter on ~ and ~ can't be blocked this turn"), which only the verbs of a restriction make a clause of its own.
  map(
    pattern(
      / and (?!it (?:can['’]t|doesn['’]t|gains?|gets?|has|have|attacks?|must|becomes)(?![\p{L}\p{N}]))(?!~ (?:can['’]t|attacks?|must)(?![\p{L}\p{N}]))/iu,
    ),
    () => ' and ',
  ),
);

/** Between two clauses of one sentence: "Destroy target creature, then draw a card." */
export const CLAUSE_JOIN = choice(
  literal(', and then '),
  literal(', then '),
  literal(' and then '),
  literal(' then '),
  literal(', and '),
  literal(' and '),
);

/**
 * Between the verbs one player subject shares: "target opponent sacrifices a creature, discards a card, and loses 3 life."
 * (D-372, CR 608.2c: the instructions are followed in the order written). The clause joins above, and a bare comma: a comma alone only
 * separates verbs of one subject, where the next words are a verb phrase and not a subject, so only `effect.player` uses it.
 */
export const VERB_LIST_JOIN = choice(CLAUSE_JOIN, literal(', '));

/** How a join connects what is before it to what follows (the `connector` of the clause before). */
export function connectorOf(join: string): 'and' | 'then' {
  return /\bthen\b/i.test(join) ? 'then' : 'and';
}

/** " under your control", " under its owner's control": who controls what enters (CR 110.2a). */
export const UNDER_CONTROL: Parser<'you' | 'owner'> = choice(
  map(literal(' under your control'), () => 'you' as const),
  map(pattern(/ under its owner['’]s control/i), () => 'owner' as const),
);

/** The noun rules a verb about permanents accepts as its operand. */
export const PERMANENT_OPERANDS = [
  'noun.target-commander',
  'noun.target-activated-planeswalker-or-tapped-creature',
  'noun.target-permanent',
  // Sword of Hearth and Home's wording (CR 108.3, 115.6): "up to one target creature you own".
  'noun.up-to-one-target-permanent-you-own',
  'noun.all-permanents',
  // CR 111.1: "all creature tokens".
  'noun.all-tokens',
  // Shaun, Father of Synths (CR 111.1, 205.3m): "all Synth tokens you control".
  'noun.all-subtype-tokens',
  // CR 208.1: "all creatures with power greater than target creature's power".
  'noun.all-with-power-above-target',
  // Mandate of Abaddon (CR 208.1): "all creatures with power less than that creature's power".
  'noun.all-with-power-below-chosen',
  // Expel the Interlopers (CR 208.1): "all creatures with power greater than or equal to the chosen number".
  'noun.all-with-power-at-least-chosen-number',
  'noun.each-with-power-at-least-die-result',
  // Nightmare Unmaking (CR 208.1, 402.1): "each creature with power greater than the number of cards in your hand".
  'noun.each-with-power-versus-hand-size',
  // Selective Obliteration (CR 105.2, 101.4): "each permanent unless it's colorless or it's only the color its controller chose".
  'noun.each-permanent-unless-colorless-or-chosen-color',
  // D-426 (Danitha group 3): "all creatures that aren't enchanted".
  'noun.all-enchanted',
  // Planeswalker Party deck (issue 132): "all nonland permanents that aren't legendary".
  'noun.all-not-legendary',
  'noun.each-permanent',
  // D-268: "each artifact and creature your opponents control".
  'noun.each-type-union',
  // Hylda group 3: "any number of target tapped creatures with different controllers".
  'noun.any-number-targets-controllers',
  // Abzan Armor deck: "target permanent you own" and "up to two target artifacts and/or enchantments controlled by different players".
  'noun.target-permanent-you-own',
  'noun.up-to-targets-controlled-by-different-players',
] as const;

/** What a verb that acts on a permanent can also say of the permanent it is on: "untap ~". */
export const SELF_OR_PERMANENT_OPERANDS = ['noun.self', ...PERMANENT_OPERANDS] as const;

export const GRAVEYARD_OPERANDS = [
  // Reunion of the House (CR 208.1): "any number of target creature cards with total power 10 or less from your graveyard".
  'noun.any-number-target-graveyard-cards-total-power',
  // Ancient Brass Dragon (CR 202.3): "any number of target creature cards with total mana value X or less from graveyards".
  'noun.any-number-target-graveyard-cards-total-mana-value',
  'noun.up-to-graveyard-cards',
  // Froghemoth (CR 510.2, 603.3d): "up to that many target cards from their graveyard", as many as the combat damage dealt.
  'noun.up-to-that-many-target-graveyard-cards',
  // Power Pack (CR 115.1, 603.3d): "target ... card from your graveyard chosen at random", before the plain rule stops at "chosen".
  'noun.target-graveyard-card-at-random',
  // Rekindling Phoenix (CR 201.2): "target card named ~ from your graveyard".
  'noun.target-card-named-self',
  // Waste Management (CR 115.1, 404.1): "up to two target cards from a single graveyard".
  'noun.target-cards-single-graveyard',
  'noun.target-graveyard-card',
  'noun.all-graveyard-cards',
] as const;

/** The nouns an instruction that deals damage can name as the recipient: a target, any target, a player, a group. */
export const DAMAGE_RECIPIENTS = [
  // Radiance (Cleansing Beam), before `noun.any-target` and the plain targets, which would stop at "target creature".
  'noun.target-and-color-sharers',
  // Killer (CR 205.3m): the target and the creatures that share a creature type with it.
  'noun.target-and-type-sharers',
  // Tinder Wall (CR 509.1g): "target creature it's blocking", before `noun.target-permanent` would stop at "target creature".
  'noun.target-creature-it-blocks',
  'noun.any-target',
  // Special Move (CR 115.3): "any other target", not the target of the slot before it.
  'noun.any-other-target',
  // Explosion of Riches (CR 115.1, 603.3d): "target opponent chosen at random from among your opponents", before `noun.player` would stop at "target opponent".
  'noun.target-opponent-at-random',
  // D-295: "each of one or two targets".
  'noun.one-or-two-targets',
  // Batroc the Leaper (CR 107.3c, 603.3d): "each of up to X targets, where X is ...".
  'noun.each-of-up-to-x-targets',
  // Meteor Blast (CR 115.1, 601.2c): "each of X targets".
  'noun.each-of-x-targets',
  // Jaya's Immolating Inferno (CR 115.1, 601.2c): "each of up to three targets".
  'noun.each-of-up-to-n-targets',
  'noun.player',
  // Stage P37 (D-180): "target player or planeswalker" and "each creature that player controls".
  'noun.player-or-planeswalker',
  'noun.opponent-or-their-creature-or-planeswalker',
  'noun.each-permanent-of-player',
  // Rowan Kenrith: "each tapped creature target player controls", the player a target of the ability.
  'noun.each-permanent-of-target-player',
  // Stage P34 (D-152): "each other opponent".
  'noun.each-other-opponent',
  // Aurelia, the Law Above: "~ deals 3 damage to each of your opponents" (CR 102.2), before `noun.player`.
  'noun.each-of-your-opponents',
  // Snort (CR 701.9a): "each opponent who discarded their hand this way", before `noun.player` would stop at "each opponent".
  'noun.each-player-discarded-their-hand',
  // Limit Break deck, group 1 (Barret Wallace, CR 508.5): "it deals damage equal to the number of equipped creatures you control to defending player".
  'noun.defending-player',
  // Stuffy Doll (CR 614.12a): "it deals that much damage to the chosen player".
  'noun.entered-chosen-player',
  // "~ deals 3 damage to that player" (stage P29, D-133): the player the event of the trigger is about.
  'noun.that-player',
  // "~ deals 2 damage to that permanent's controller" (stage P35, D-176, CR 109.4, 608.2h): the controller of an object the text named.
  'noun.its-controller',
  // Exit from Exile deck (Bonecrusher Giant): "that spell's controller", the controller of the spell that targeted.
  'noun.that-spells-controller',
  // Refuse (CR 115.1, 109.4): "target spell's controller", the controller of a target spell.
  'noun.target-spells-controller',
  // Breaking of the Fellowship (CR 115.3): "another target creature that player controls", a second target of the controller of the first.
  'noun.another-target-of-same-controller',
  // Fear, Fire, Foes! (CR 109.4, 608.2c): "1 damage to each other creature with the same controller", the controller of the target before it.
  'noun.each-other-of-same-controller',
  // Ghyrson Starn (CR 120.2, 603.2): "~ deals 2 damage to that permanent or player", what the damage of the trigger went to.
  'noun.that-permanent-or-player',
  // Embrose, Dean of Shadow (CR 608.2c): "~ deals 2 damage to that creature", the creature an earlier clause named.
  'noun.that-object',
  // Fear of Burning Alive (CR 115.1, 109.4, 603.2): "~ deals that amount of damage to target creature that player controls", the player of the event of the trigger.
  'noun.target-permanent-of-that-player',
  ...PERMANENT_OPERANDS,
  // "~ deals 1 damage to the player or planeswalker it's attacking" (stage P31, D-140): what the creature attacks.
  'noun.attacked-by-it',
] as const;

/**
 * The verbs a clause can start with after "and": "~ deals 3 damage to target creature and you gain 3 life" is two
 * clauses, and "you" is not a second recipient (stage P28). A player noun followed by one of these words is the
 * subject of the next clause.
 */
const NEXT_CLAUSE_VERB =
  /^ (?:gains?|loses?|draws?|discards?|mills?|sacrifices?|creates?|investigates?|puts?|deals?|becomes?|may|can|controls?|adds?|returns?|exiles?|destroys?|shuffles?|scry|scries|surveils?)(?![\p{L}\p{N}])/iu;

/** "~ deals" and "it deals" after a list item: the item is the subject of a damage clause, which follows the list. */
const SELF_DEALS = /^ deals?(?![\p{L}\p{N}])/iu;

/** Refuses an operand the verb cannot take, failing at the words that were refused. */
export interface Restriction {
  readonly accept: (noun: IrNoun) => boolean;
  readonly locate: (noun: IrNoun, text: string) => number;
}

/**
 * One or more operands of a verb: a single noun, or a list of them (each its own effect once
 * lowered). `only` names the noun rules the verb accepts (a selectional restriction), and
 * `restriction` refuses a noun one of them read, failing where its offending words began so the
 * diagnostic points at them.
 */
export function operands(
  only: readonly string[],
  rule: string,
  restriction?: Restriction,
): Parser<IrNoun | IrNounList> {
  // A player noun with a verb right after it is the subject of the next clause, not another operand.
  const read = family<IrNoun>('noun', { only });
  const noun: Parser<IrNoun> = (ctx, pos) => {
    const r = read(ctx, pos);
    if (!r.ok) return r;
    const player =
      ['you', 'eachPlayer', 'eachOpponent'].includes(r.value.det) ||
      (r.value.det === 'target' && r.value.filter.player !== undefined);
    // Ashling the Pilgrim: "remove all +1/+1 counters from ~, and ~ deals that much damage ...": the permanent that deals the damage is the subject of the next clause, not a second operand.
    const dealer =
      (r.value.det === 'self' || r.value.det === 'anaphor') &&
      SELF_DEALS.test(ctx.text.slice(r.pos));
    return (player && NEXT_CLAUSE_VERB.test(ctx.text.slice(r.pos))) || dealer ? fail(ctx, pos) : r;
  };
  const item =
    restriction === undefined
      ? noun
      : refuseAt(noun, restriction.accept, (value, ctx) => restriction.locate(value, ctx.text));
  return map(
    spanned(separatedBy1(item, LIST_SEPARATOR)),
    ({ value: items, span }): IrNoun | IrNounList => {
      const [first] = items;
      if (items.length === 1 && first !== undefined) return first;
      return { kind: 'nounList', items, span, rule };
    },
  );
}

/** A clause with the defaults ("you may", conditions and durations are not read yet). */
export function makeClause(
  rule: string,
  verb: string,
  args: Readonly<Record<string, IrArg>>,
  span: Span,
): IrClause {
  return { kind: 'clause', verb, args, optional: false, span, rule };
}

/** The items of a list and the join in front of each item after the first. */
export function listWithJoins<T>(
  item: Parser<T>,
  join: Parser<string>,
): Parser<{ items: T[]; joins: string[] }> {
  return (ctx, start) => {
    const first = item(ctx, start);
    if (!first.ok) return first;
    const items = [first.value];
    const joins: string[] = [];
    let pos = first.pos;
    for (;;) {
      const sep = join(ctx, pos);
      if (!sep.ok) break;
      const next = item(ctx, sep.pos);
      if (!next.ok) break;
      items.push(next.value);
      joins.push(sep.value);
      pos = next.pos;
    }
    return { ok: true, value: { items, joins }, pos };
  };
}

export type Clauses = readonly IrClause[];

/** A rule that reads one clause: `build` turns what was read into the verb and its arguments. */
export function single<V>(
  id: string,
  parser: Parser<V>,
  build: (value: V) => { verb: string; args: Record<string, IrArg>; duration?: IrDuration },
): Parser<Clauses> {
  return map(
    node<V, IrClause>(id, parser, (value) => ({
      kind: 'clause',
      optional: false,
      ...build(value),
    })),
    (c) => [c],
  );
}
