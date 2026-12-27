/**
 * Effect rule of the Abzan Armor deck, group A (combat): what a creature or a group of creatures can do and assigns in combat for the turn.
 *
 * - `effect.combat-rule-change`: "Target creature with defender can attack this turn as though it didn't have defender." (Assault Formation), "Creatures you control with defender can attack this
 *   turn as though they didn't have defender." (Wakestone Gargoyle) and "Until end of turn, target creature with defender gains haste, can attack as though it didn't have defender, and assigns
 *   combat damage equal to its toughness rather than its power." (Walking Bulwark), and, beside the rule changes, the pump and the ability in quotes of "Until end of turn, target creature you
 *   control gets +1/+0, gains \"Whenever this creature deals combat damage to a player, draw cards equal to its toughness,\" and can attack as though it didn't have defender." (The Pride of
 *   Hull Clade, issue 1126).
 */
import {
  choice,
  fail,
  literal,
  map,
  type Parser,
  pattern,
  satisfy,
  separatedBy1,
  sequence,
} from '../../combinators';
import type {
  IrArg,
  IrClause,
  IrDuration,
  IrNoun,
  IrPtChange,
  IrQuotedAbility,
  IrRestrictionKind,
  Span,
} from '../../ir/types';
import { KEYWORD_WORDS } from '../keyword/list';
import { defineRule, family, spanned } from '../registry';
import { readQuotedAbility } from '../static/quoted';
import { type Clauses, makeClause } from './operands';
import { ptChange } from './pump';

const RULE = 'effect.combat-rule-change';
const END = '(?![\\p{L}\\p{N}])';

/** One thing the sentence says the subject does or has for the turn, with where it was read. */
type Item =
  | { readonly kind: 'gains'; readonly keywords: readonly string[]; readonly span: Span }
  | {
      readonly kind: 'rule';
      readonly restriction: IrRestrictionKind;
      readonly thisTurn: boolean;
      readonly span: Span;
    }
  // The Pride of Hull Clade (CR 611.2a, 613.4c): "gets +1/+0" for the turn, beside a rule change.
  | { readonly kind: 'pump'; readonly pt: IrPtChange; readonly span: Span }
  // The Pride of Hull Clade (CR 611.2a, 613.1f): "gains \"Whenever this creature deals combat damage to a player, ...,\"": a triggered ability for the turn, beside a rule change.
  | { readonly kind: 'grant'; readonly quoted: IrQuotedAbility; readonly span: Span };

/** The items of one sentence: the keywords the subject gains, "can attack as though it didn't have defender" and "assigns combat damage equal to its toughness rather than its power". */
function itemParser(plural: boolean): Parser<Item> {
  const it = plural ? 'they' : 'it';
  const its = plural ? 'their' : 'its';
  const gains = map(
    spanned(
      map(
        sequence(pattern(plural ? /gain /iu : /gains /iu), KEYWORD_WORDS),
        ([, words]): readonly string[] => words,
      ),
    ),
    ({ value, span }): Item => ({ kind: 'gains', keywords: value, span }),
  );
  const attack = map(
    spanned(
      pattern(
        new RegExp(`can attack( this turn)? as though ${it} didn['’]t have defender${END}`, 'iu'),
      ),
    ),
    ({ value, span }): Item => ({
      kind: 'rule',
      restriction: 'canAttackAsThoughNoDefender',
      thisTurn: value[1] !== undefined,
      span,
    }),
  );
  const assign = map(
    spanned(
      pattern(
        new RegExp(
          `${plural ? 'assign' : 'assigns'} combat damage equal to ${its} toughness rather than ${its} power${END}`,
          'iu',
        ),
      ),
    ),
    ({ value: _value, span }): Item => ({
      kind: 'rule',
      restriction: 'assignsDamageByToughness',
      thisTurn: false,
      span,
    }),
  );
  // Only one creature gets the pump and the ability in quotes: a group's are not read here.
  if (plural) return choice(gains, attack, assign);
  // CR 510.1a (Ophidian): "~ assigns no combat damage this turn": the creature itself, for the turn.
  const none = map(
    spanned(pattern(new RegExp(`assigns no combat damage( this turn)?${END}`, 'iu'))),
    ({ value, span }): Item => ({
      kind: 'rule',
      restriction: 'assignsNoCombatDamage',
      thisTurn: value[1] !== undefined,
      span,
    }),
  );
  const pump = map(
    sequence(pattern(/gets /iu), ptChange(RULE)),
    ([, pt]): Item => ({ kind: 'pump', pt, span: pt.span }),
  );
  const grant: Parser<Item> = (ctx, pos) => {
    const verb = pattern(/gains (?=["“])/iu)(ctx, pos);
    if (!verb.ok) return verb;
    const quoted = readQuotedAbility(ctx, verb.pos, { mana: false });
    if (!quoted.ok) return quoted;
    if (quoted.value.ability.kind !== 'triggered') return fail(ctx, verb.pos);
    return {
      ok: true,
      value: { kind: 'grant', quoted: quoted.value, span: quoted.value.span },
      pos: quoted.pos,
    };
  };
  return choice(gains, grant, pump, attack, assign, none);
}

/** Between the items of one sentence: "gains haste, can attack ..., and assigns ...". */
const ITEM_JOIN = choice(literal(', and '), literal(', '), literal(' and '));

/** The subject: one target creature (any quality the noun rules read: "with defender", "you control"), or a group of creatures ("creatures you control with defender"). */
const isCreatureOnly = (noun: IrNoun): boolean =>
  noun.filter.anyOf === undefined &&
  noun.filter.types?.length === 1 &&
  noun.filter.types[0] === 'creature';

const targetCreature: Parser<IrNoun> = satisfy(
  family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
  (n) =>
    n.det === 'target' &&
    !n.plural &&
    !n.upTo &&
    n.minTargets === undefined &&
    n.upToThatMany !== true &&
    isCreatureOnly(n),
);

const creatureGroup: Parser<IrNoun> = satisfy(
  family<IrNoun>('noun', { only: ['noun.plain-permanents'] }),
  (n) => n.det === 'each' && n.plural && !n.other && isCreatureOnly(n),
);

/** "~ can attack this turn as though it didn't have defender" (CR 609.4): the permanent itself, or "it" of an earlier sentence about it. */
const selfSubject: Parser<IrNoun> = family<IrNoun>('noun', { only: ['noun.self', 'noun.it'] });

function clausesOf(
  subject: IrNoun,
  items: readonly Item[],
  duration: (item: Item) => IrDuration,
): Clauses {
  const clauses: IrClause[] = [];
  const total = items.reduce((n, i) => n + (i.kind === 'gains' ? i.keywords.length : 1), 0);
  let made = 0;
  const push = (clause: IrClause, item: Item) => {
    made += 1;
    clauses.push({
      ...clause,
      duration: duration(item),
      ...(made < total ? { connector: 'and' } : {}),
    });
  };
  for (const item of items) {
    if (item.kind === 'gains') {
      for (const name of item.keywords) {
        const keyword = { kind: 'keywordName' as const, name, span: item.span, rule: RULE };
        push(makeClause(RULE, 'grantKeyword', { objects: subject, keyword }, item.span), item);
      }
    } else if (item.kind === 'pump') {
      push(makeClause(RULE, 'modifyPt', { objects: subject, pt: item.pt }, item.span), item);
    } else if (item.kind === 'grant') {
      push(
        makeClause(RULE, 'grantAbility', { objects: subject, ability: item.quoted }, item.span),
        item,
      );
    } else {
      const restriction: IrArg = {
        kind: 'restrictionKind',
        restriction: item.restriction,
        span: item.span,
        rule: RULE,
      };
      push(makeClause(RULE, 'restrict', { objects: subject, restriction }, item.span), item);
    }
  }
  return clauses;
}

/** The words of the two rule changes, looked for before anything is read, so that a sentence without them fails here and the diagnostic of another rule is not moved. */
const RULE_WORDS =
  /(?:can attack(?: this turn)? as though|assigns? combat damage equal to|assigns no combat damage)/iu;

const parseSentence: Parser<Clauses> = (ctx, pos) => {
  if (!RULE_WORDS.test(ctx.text.slice(pos))) return fail(ctx, pos);
  const lead = spanned(pattern(/until end of turn, /iu))(ctx, pos);
  const start = lead.ok ? lead.pos : pos;
  for (const [plural, subjectParser] of [
    [false, targetCreature],
    [true, creatureGroup],
    [false, selfSubject],
  ] as const) {
    const subject = subjectParser(ctx, start);
    if (!subject.ok) continue;
    const space = literal(' ')(ctx, subject.pos);
    if (!space.ok) continue;
    const list = separatedBy1(itemParser(plural), ITEM_JOIN)(ctx, space.pos);
    if (!list.ok) continue;
    const items = list.value;
    // A sentence that only gives keywords is `effect.lead-gain`'s: this rule is for the two rule changes.
    if (!items.some((i) => i.kind === 'rule')) continue;
    const hasThisTurn = items.some((i) => i.kind === 'rule' && i.thisTurn);
    // The duration is either the leading "Until end of turn," for every item, or the "this turn" inside "can attack this turn as though ..." of a sentence that says only that.
    if (lead.ok ? hasThisTurn : !(items.length === 1 && hasThisTurn)) continue;
    const scope = lead.ok ? ('untilEndOfTurn' as const) : ('thisTurn' as const);
    const duration = (item: Item): IrDuration => ({
      kind: 'duration',
      scope,
      span: item.span,
      rule: RULE,
    });
    return { ok: true, value: clausesOf(subject.value, items, duration), pos: list.pos };
  }
  return fail(ctx, pos);
};

export const EFFECT_COMBAT_RULE_CHANGE = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['until', 'target', '~', 'it', ...['creatures', 'artifact', 'legendary', 'nonland']],
  cites: [
    'CR 609.4 (Effects)',
    'CR 702.3b (Defender)',
    'CR 508.1a (Declare Attackers Step)',
    'CR 510.1a (Combat Damage Step)',
    'CR 611.2a (Continuous Effects)',
    'CR 611.2c (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    "target creature with defender can attack this turn as though it didn't have defender",
    "target creature can attack this turn as though it didn't have defender",
    "creatures you control with defender can attack this turn as though they didn't have defender",
    "creatures you control can attack this turn as though they didn't have defender",
    "until end of turn, target creature with defender gains haste, can attack as though it didn't have defender, and assigns combat damage equal to its toughness rather than its power",
    "Until end of turn, target creature with defender gains haste, can attack as though it didn't have defender, and assigns combat damage equal to its toughness rather than its power",
    'until end of turn, target creature assigns combat damage equal to its toughness rather than its power',
    'until end of turn, creatures you control assign combat damage equal to their toughness rather than their power',
    "until end of turn, target creature you control can attack as though it didn't have defender",
    // CR 609.4, 702.3b: the permanent itself ("~", Rustic Clachan's creature-type cousins) and "it" of an earlier sentence about it.
    "~ can attack this turn as though it didn't have defender",
    "it can attack this turn as though it didn't have defender",
    "until end of turn, ~ gains haste and can attack as though it didn't have defender",
    // CR 510.1a (Ophidian, Laccolith Whelp, Farrel's Zealot): the creature itself assigns no combat damage this turn (the rest of the card is an optional effect and "if you do").
    '~ assigns no combat damage this turn',
    'it assigns no combat damage this turn',
    'target creature assigns no combat damage this turn',
    'until end of turn, ~ assigns no combat damage',
    // Issue 1126 (The Pride of Hull Clade, CR 611.2a, 613.1f, 613.4c): a pump and a triggered ability in quotes beside the rule change.
    'Until end of turn, target creature you control gets +1/+0, gains "Whenever ~ deals combat damage to a player, draw cards equal to its toughness," and can attack as though it didn\'t have defender',
  ],
  rejects: [
    "target creature with defender can attack as though it didn't have defender",
    "target creature can attack this turn as though they didn't have defender",
    "target creature can attack this turn as though it didn't have defender and draw a card",
    "target creatures can attack this turn as though they didn't have defender",
    "creatures you control can attack this turn as though it didn't have defender",
    "~ can attack this turn as though they didn't have defender",
    "~ can attack as though it didn't have defender",
    "~ can attack this turn as though it didn't have defender and draw a card",
    "creature you control can attack this turn as though it didn't have defender",
    "other creatures you control can attack this turn as though they didn't have defender",
    "until end of turn, target creature can attack this turn as though it didn't have defender",
    'until end of turn, target creature assigns combat damage equal to its power rather than its toughness',
    'until end of turn, target creature assign combat damage equal to its toughness rather than its power',
    'until end of turn, target creature assigns combat damage equal to its toughness rather than its power and draw a card',
    "until end of turn, target creature can attack as though it didn't have flying",
    'target creature assigns combat damage equal to its toughness rather than its power',
    "until your next turn, target creature can attack as though it didn't have defender",
    "until end of turn, up to two target creatures can attack as though they didn't have defender",
    'until end of turn, target creature you control gets +1/+0 and gains "Whenever ~ deals combat damage to a player, draw a card."',
    'until end of turn, target creature you control gets +1/+0, gains "{T}: Draw a card," and can attack as though it didn\'t have defender',
    "until end of turn, creatures you control get +1/+0 and can attack as though they didn't have defender",
    '~ assigns no combat damage',
    '~ assigns no combat damage this turn and draw a card',
    'creatures you control assign no combat damage this turn',
    '~ assigns no combat damage until your next turn',
    'until end of turn, ~ assigns no combat damage this turn',
  ],
  parse: parseSentence,
});

export const COMBAT_RULE_EFFECT_RULES = [EFFECT_COMBAT_RULE_CHANGE];
