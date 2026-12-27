/**
 * Skeleton plus phrase rules in, IR out (D-063, proposal 3.1): the slots the segmenter found are
 * each read by the rules of their family. Everything here is structure; vocabulary lives in
 * `rules/`. A failure says where reading stopped, which rule and which family were being tried,
 * and which rules had matched before: the diagnostics v2 fields for "unrecognised".
 */
import { type Parser, type RuleLookup, type RunFailure, runDetailed } from './combinators';
import type {
  IrAbility,
  IrBody,
  IrCondition,
  IrCost,
  IrKeyword,
  IrModeHeader,
  IrModes,
  IrRestriction,
  IrSentence,
  IrStatic,
  IrTrigger,
  RuleFamily,
  Span,
} from './ir/types';
import { family } from './rules/registry';
import { type AbilitySkeleton, type FaceKind, segment, splitSentences } from './segment';
import {
  ACTIVATED_SENTENCE,
  LOYALTY_SENTENCE,
  SENTENCE,
  SPELL_SENTENCE,
  TRIGGER_SENTENCE,
} from './sentence';
import { NO_RULE } from './types';

export { NO_RULE };

export interface ParseFailure {
  /** Where reading stopped; 0 when no rule read anything, so the whole text is the leftover. */
  readonly progress: number;
  /** The deepest rule that was being tried, or `none`. */
  readonly closestRule: string;
  /** The family of phrase that was being read, when known. */
  readonly slot: RuleFamily | null;
  /** Rules that matched before the stop, in text order. */
  readonly recognised: readonly string[];
}

export type ParseOutcome =
  | {
      readonly ok: true;
      readonly abilities: readonly IrAbility[];
      /** Rules that matched while reading, in text order. */
      readonly recognised: readonly string[];
    }
  | { readonly ok: false; readonly failure: ParseFailure };

/** The static rules an instant or sorcery's own line can be (a permanent's line tries every one). */
const SPELL_STATICS = [
  'static.self',
  'static.self-cost-reduction',
  'static.self-cost-reduction-this-way',
  // D-641 (Prismari group 1): "Strive — ~ costs {2}{R} more to cast for each target beyond the first."
  'static.cost-per-extra-target',
  // D-492: "As an additional cost to cast ~, you may sacrifice one or more creatures. When you do, copy ~ for each creature sacrificed this way." is tried first (it starts like the next).
  'static.additional-cost-sacrifice-copies',
  // Hierophant Bio-Titan (CR 118.8, 601.2f): "As an additional cost to cast ~, you may remove any number of +1/+1 counters from among creatures you control. ~ costs {2} less ..." is tried first too.
  'static.additional-cost-remove-counters',
  'static.additional-cost',
  // Beseech the Mirror (CR 702.166a): "Bargain", an additional cost of the spell's own.
  'static.bargain',
  'static.free-cast',
  // Flare of Malice (CR 118.9, 701.21a): "You may sacrifice a nontoken black creature rather than pay this spell's mana cost."
  'static.sacrifice-alt-cost',
  // Daze (CR 118.9, 118.3): "You may return an Island you control to its owner's hand rather than pay this spell's mana cost."
  'static.return-alt-cost',
  // Snuff Out (CR 118.9, 118.4): "If you control a Swamp, you may pay 4 life rather than pay this spell's mana cost."
  'static.pay-life-alt-cost',
  // Invigorate (CR 118.9, 119.7): "If you control a Forest, rather than pay ~'s mana cost, you may have an opponent gain 3 life."
  'static.opponent-gains-life-alt-cost',
  // Force of Will, Force of Negation (CR 118.9, 118.3): "You may pay 1 life and exile a blue card from your hand rather than pay this spell's mana cost."
  'static.exile-hand-alt-cost',
  // Baleful Mastery (CR 118.9): "You may pay {1}{B} rather than pay this spell's mana cost."
  'static.pay-mana-alt-cost',
  // Fist of Suns (CR 118.9): "You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast."
  // Illusionist's Gambit (CR 101.2, 601.3): "Cast this spell only during the declare blockers step on an opponent's turn."
  'static.cast-only-during-step',
  // Tegwyll's Scouring (CR 601.3b, 601.2h): "You may cast ~ as though it had flash by tapping three untapped creatures you control with flying in addition to paying its other costs."
  'static.cast-self-flash-by-tapping',
  // Rout (CR 601.3b, 601.2f): "You may cast ~ as though it had flash if you pay {2} more to cast it."
  'static.cast-self-flash-if-pay-more',
] as const;

const FAMILIES: ReadonlySet<string> = new Set([
  'trigger',
  'cost',
  'effect',
  'noun',
  'amount',
  'duration',
  'condition',
  'keyword',
  'static',
  'token',
  'restriction',
  'replacement',
  'modal',
]);

function asFamily(slot: string | null): RuleFamily | null {
  return slot !== null && FAMILIES.has(slot) ? (slot as RuleFamily) : null;
}

function unique(ids: readonly string[]): string[] {
  return ids.filter((id, i) => ids.indexOf(id) === i);
}

/**
 * The failure of a run. `firstSlot` is where the first slot of the reading began (reading no
 * further than that is "read nothing", reported as the whole text); `defaultSlot` the family the
 * caller was filling when the run did not say; `fallback` the rule reported when none was named
 * at the stopping point; `before` the rules that matched in earlier slots.
 */
function failureOf(
  run: RunFailure,
  firstSlot: number,
  defaultSlot: RuleFamily | null,
  fallback: string,
  before: readonly string[],
): ParseFailure {
  const slot = asFamily(run.slot) ?? defaultSlot;
  const recognised = unique([...before, ...run.recognised]);
  // Reading no further than the first slot, with no rule matched before it, is "read nothing".
  if (run.progress <= firstSlot && before.length === 0) {
    return { progress: 0, closestRule: NO_RULE, slot, recognised };
  }
  return { progress: run.progress, closestRule: run.rule ?? fallback, slot, recognised };
}

type Read<T> =
  | { readonly ok: true; readonly value: T; readonly recognised: readonly string[] }
  | { readonly ok: false; readonly failure: ParseFailure };

const AND_PLAYER_MAY =
  / and (?=(?:each (?:other )?(?:player|opponent)|target (?:player|opponent)|that player) may )/u;

/**
 * A sentence that goes on with " and target opponent may ..." cut in two of the same length: the first ends in a period where the space before "and" was, the second starts at the
 * player noun, so that every span of the text still holds. Null when the sentence has no such join.
 */
function splitBeforePlayerMay(
  text: string,
  span: Span,
): { readonly text: string; readonly dot: number; readonly next: number } | null {
  const found = AND_PLAYER_MAY.exec(text.slice(span.start, span.end));
  if (found === null) return null;
  const dot = span.start + found.index;
  const next = dot + found[0].length;
  return {
    text: `${text.slice(0, dot)}.${' '.repeat(next - dot - 1)}${text.slice(next)}`,
    dot,
    next,
  };
}

/** The sentences of a body, each read by the sentence parser; the first failure stops. */
function readBody(
  sk: AbilitySkeleton,
  rules: RuleLookup,
  before: readonly string[],
  fallback: string,
  sentence: Parser<IrSentence> = SENTENCE,
): Read<IrBody> {
  return readSentences(sk.text, sk.sentences, rules, before, fallback, sentence);
}

/**
 * "Create a Food token, then you may exile three cards from your graveyard." (Squirreled Away deck, group 4, CR 608.2d): the instructions before a ", then you may" and the offer
 * after it are two sentences, as "Create a Food token. Then you may exile ..." is, so the lowering that reads an offer and what it buys ("If you do, ...") reads this one the same way. The
 * sentence parser makes only the last clause optional for this join (`THEN_YOU_MAY`); a sentence with a test, a "where", a delay or another shape of its own is left as read.
 */
function splitOffer(sentence: IrSentence): IrSentence[] {
  const clauses = sentence.clauses;
  const offer = clauses[clauses.length - 1];
  const before = clauses.slice(0, -1);
  const lastBefore = before[before.length - 1];
  if (
    offer === undefined ||
    lastBefore === undefined ||
    !offer.optional ||
    before.some((c) => c.optional) ||
    lastBefore.connector !== 'then' ||
    sentence.condition !== undefined ||
    sentence.where !== undefined ||
    sentence.instead === true ||
    sentence.otherwise === true ||
    sentence.reflexive === true ||
    sentence.delayed !== undefined ||
    sentence.mayBy !== undefined ||
    sentence.afterExile === true ||
    sentence.afterSacrifice !== undefined ||
    sentence.afterDiscard !== undefined
  ) {
    return [sentence];
  }
  const { connector: _then, ...head } = lastBefore;
  void _then;
  return [
    {
      ...sentence,
      clauses: [...before.slice(0, -1), head],
      span: { start: sentence.span.start, end: lastBefore.span.end },
    },
    { ...sentence, clauses: [offer], span: { start: offer.span.start, end: sentence.span.end } },
  ];
}

/** "That player faces a villainous choice — A, or B." (CR 701.55a): group 1 is option A, group 2 is option B (the text between the dash and the last ", or "). */
const VILLAINOUS_CHOICE = /^that player faces a villainous choice — (.+?), or ([^,]+?\.)$/isu;

/**
 * "That player faces a villainous choice — A, or B." (Damocles Base, CR 701.55a): the two options are read as sentences of their own (the first from after the dash up to ", or ",
 * the second after it) and make one sentence with `villainous`. Null when the span is not that sentence.
 */
const upper = (words: string): string => words.slice(0, 1).toUpperCase() + words.slice(1);

function readVillainous(
  text: string,
  span: Span,
  rules: RuleLookup,
  sentence: Parser<IrSentence>,
  seen: string[],
): Read<IrSentence> | null {
  const said = text.slice(span.start, span.end);
  const found = VILLAINOUS_CHOICE.exec(said);
  if (found === null) return null;
  const first = found[1] ?? '';
  const second = found[2] ?? '';
  const aStart = span.start + said.indexOf(first, said.indexOf('—'));
  const aEnd = aStart + first.length;
  const bStart = aEnd + ', or '.length;
  const bEnd = bStart + second.length;
  // Each option is a sentence and ends with a period: the comma that ends the first one is read as its period (the text keeps its length, so every span stays where it was).
  const firstText = `${text.slice(0, aEnd)}.${text.slice(aEnd + 1)}`;
  const runs = [
    runDetailed(sentence, firstText, aStart, aEnd + 1, rules),
    runDetailed(sentence, text, bStart, bEnd, rules),
  ] as const;
  const [a, b] = runs;
  if (!a.ok) return { ok: false, failure: failureOf(a, 0, 'effect', 'effect.villainous', seen) };
  if (!b.ok) return { ok: false, failure: failureOf(b, 0, 'effect', 'effect.villainous', seen) };
  return {
    ok: true,
    value: {
      kind: 'sentence',
      clauses: [],
      villainous: {
        options: [a.value, b.value],
        labels: [upper(first), upper(second.replace(/\.$/u, ''))],
      },
      span,
      rule: 'effect.villainous',
    },
    recognised: unique([...a.recognised, ...b.recognised]),
  };
}

function readSentences(
  text: string,
  spans: readonly Span[],
  rules: RuleLookup,
  before: readonly string[],
  fallback: string,
  sentence: Parser<IrSentence> = SENTENCE,
): Read<IrBody> {
  const sentences: IrSentence[] = [];
  const seen = [...before];
  for (const span of spans) {
    const villainous = readVillainous(text, span, rules, sentence, seen);
    if (villainous !== null) {
      if (!villainous.ok) return villainous;
      sentences.push(villainous.value);
      seen.push(...villainous.recognised);
      continue;
    }
    const run = runDetailed(sentence, text, span.start, span.end, rules);
    if (!run.ok) {
      // CR 608.2d, 101.4 (Tataru Taru): "You draw a card and target opponent may draw a card." is two instructions in order, the second asking a player; read as two sentences.
      const split = splitBeforePlayerMay(text, span);
      const halves =
        split === null
          ? null
          : [
              runDetailed(sentence, split.text, span.start, split.dot + 1, rules),
              runDetailed(sentence, split.text, split.next, span.end, rules),
            ];
      if (halves?.[0]?.ok !== true || halves[1]?.ok !== true) {
        return { ok: false, failure: failureOf(run, 0, 'effect', fallback, seen) };
      }
      sentences.push(halves[0].value, halves[1].value);
      seen.push(...halves[0].recognised, ...halves[1].recognised);
      continue;
    }
    sentences.push(...splitOffer(run.value));
    seen.push(...run.recognised);
  }
  const first = sentences[0];
  const last = sentences[sentences.length - 1];
  if (first === undefined || last === undefined) {
    // No sentence at all ("{T}:" and nothing after it): reading stopped at the end.
    const failure = { progress: text.length, closestRule: fallback, slot: 'effect' as const };
    return { ok: false, failure: { ...failure, recognised: unique(seen) } };
  }
  const span = { start: first.span.start, end: last.span.end };
  return {
    ok: true,
    value: { kind: 'body', sentences, span, rule: 'body' },
    recognised: unique(seen),
  };
}

/** Reads the farthest reading's failure: the one that got furthest, a known slot breaking ties. */
function best(failures: readonly ParseFailure[]): ParseFailure {
  let chosen: ParseFailure = { progress: 0, closestRule: NO_RULE, slot: null, recognised: [] };
  for (const failure of failures) {
    const farther = failure.progress > chosen.progress;
    const knowsSlot =
      failure.progress === chosen.progress && chosen.slot === null && failure.slot !== null;
    if (farther || knowsSlot) chosen = failure;
  }
  return chosen;
}

/** "Cure — {0} — ": the name of a mode of a Tiered spell and its cost before the effect (D-433, CR 702.183a, 700.2h); group 1 is the cost, in braces. */
const MODE_COST_LEAD = /^\p{Lu}[\p{L}'’ -]* — ((?:\{[^{}]+\})+) — (?=\S)/u;

/**
 * "Distract the Guard — Tap target creature.": the name a mode gives itself before an em dash, with no cost (Hylda group 3, CR 207.2d: a flavor word has no rules meaning). It is
 * taken off only when the bullet did not read as written, as the flavor word of a line is (D-204), so a bullet that reads today never changes and a wrong strip can only
 * turn an unread mode into a read one.
 */
const MODE_NAME_LEAD = /^(?:\p{Lu}[\p{L}'’ !?,-]*|~) — (?=\S)/u;

/** Spree (CR 702.172a): "{2}{R} — ", the cost of a mode with no name before it; group 1 is the cost, in braces. */
const SPREE_COST_LEAD = /^((?:\{[^{}]+\})+) — (?=\S)/u;

/** Pawprint modes (CR 700.2i): "{P}{P} — ", how much of the choice the mode takes. */
const PAWPRINT_LEAD = /^((?:\{P\})+) — (?=\S)/u;

/** The symbols of "{3}{W}" as written, without braces; the lowering checks that the engine runs each in a mode cost. */
function modeCostSymbols(braced: string): readonly string[] | null {
  const symbols = [...braced.matchAll(/\{([^{}]+)\}/gu)].map((m) => m[1] ?? '');
  return symbols.length === 0 ? null : symbols;
}

/**
 * The modes of a modal text (stage P19, CR 700.2): the header ("Choose one —") is read by the `modal`
 * rules and each bullet as a spell of its own, sentence by sentence, with the spell sentence reading
 * (an "If ~ was kicked" sentence is read, "you may" is not: a mode has no choice of its own in the
 * engine). The first bullet that does not read stops the whole text, and the failure says where in
 * that bullet (never earlier than its first word, so the diagnostic names the mode).
 */
function readModes(
  sk: AbilitySkeleton,
  rules: RuleLookup,
  before: readonly string[],
): Read<IrModes> {
  const headerSpan = sk.modalHeader ?? { start: 0, end: 0 };
  const header = runDetailed(
    family<IrModeHeader>('modal'),
    sk.text,
    headerSpan.start,
    headerSpan.end,
    rules,
  );
  if (!header.ok) {
    return { ok: false, failure: failureOf(header, 0, 'modal', 'modal.choose', before) };
  }
  // Issue 105: "Choose one" with no dash is the lead of a modal activated ability whose restriction follows it; anywhere else it is a lead line no rule reads.
  if (header.value.rule === 'modal.choose-commander-trigger' && sk.head !== 'triggered') {
    const failure = { progress: 0, closestRule: 'modal.choose', slot: 'modal' as const };
    return { ok: false, failure: { ...failure, recognised: before } };
  }
  if (header.value.rule === 'modal.choose-bare' && sk.head !== 'activated') {
    const failure = { progress: 0, closestRule: 'modal.choose', slot: 'modal' as const };
    return { ok: false, failure: { ...failure, recognised: before } };
  }
  const seen = unique([...before, ...header.recognised]);
  const bodies: IrBody[] = [];
  const texts: string[] = [];
  const costs: (readonly string[])[] = [];
  for (const mode of sk.modes) {
    // Tiered (D-433, CR 702.183a, 700.2h): "Cure — {0} — Target permanent ...": the name and the cost of the mode come off the bullet, the cost is kept.
    let from = mode.start;
    if (header.value.costed === true) {
      const pattern =
        header.value.choose.pawprints === true
          ? PAWPRINT_LEAD
          : header.value.rule === 'modal.spree'
            ? SPREE_COST_LEAD
            : MODE_COST_LEAD;
      const lead = pattern.exec(sk.text.slice(mode.start, mode.end));
      const symbols = lead === null ? null : modeCostSymbols(lead[1] ?? '');
      if (lead === null || symbols === null) {
        const failure = {
          progress: mode.start,
          closestRule: header.value.rule,
          slot: 'modal' as const,
        };
        return { ok: false, failure: { ...failure, recognised: seen } };
      }
      costs.push(symbols);
      from = mode.start + lead[0].length;
    }
    const sentences = splitSentences(sk.text, from, mode.end);
    let body = readSentences(sk.text, sentences, rules, seen, 'modal.choose', SPELL_SENTENCE);
    if (!body.ok && header.value.costed !== true) {
      const name = MODE_NAME_LEAD.exec(sk.text.slice(from, mode.end));
      if (name !== null) {
        const bare = splitSentences(sk.text, from + name[0].length, mode.end);
        const retry = readSentences(sk.text, bare, rules, seen, 'modal.choose', SPELL_SENTENCE);
        if (retry.ok) body = retry;
      }
    }
    if (!body.ok) return body;
    seen.push(...body.recognised);
    bodies.push(body.value);
    texts.push(sk.text.slice(mode.start, mode.end));
  }
  const last = sk.modes[sk.modes.length - 1] ?? headerSpan;
  const modes: IrModes = {
    choose: header.value.choose,
    modes: bodies,
    texts,
    ...(header.value.costed === true ? { costs } : {}),
    span: { start: headerSpan.start, end: last.end },
    rule: header.value.rule,
  };
  return { ok: true, value: modes, recognised: unique(seen) };
}

/** A modal spell, whole: "Choose one —" and its bullets. Only an instant or sorcery has one. */
function readModal(sk: AbilitySkeleton, rules: RuleLookup): ParseOutcome {
  const modes = readModes(sk, rules, []);
  if (!modes.ok) return modes;
  if (sk.face !== 'spell') {
    // A permanent's text has no spell to give modes to: read, and not run (the segmenter's modal head
    // for a permanent face is a line like "Choose one —" with nothing to cast).
    const failure = { progress: 0, closestRule: modes.value.rule, slot: 'modal' as const };
    return { ok: false, failure: { ...failure, recognised: modes.recognised } };
  }
  const ability: IrAbility = { ...modes.value, kind: 'modal' };
  return { ok: true, abilities: [ability], recognised: modes.recognised };
}

/** The body of a modal ability: no sentences, its effects are in the modes. */
function emptyBody(modes: IrModes, recognised: readonly string[]): Read<IrBody> {
  const value: IrBody = { kind: 'body', sentences: [], span: modes.span, rule: 'body' };
  return { ok: true, value, recognised };
}

function readOther(sk: AbilitySkeleton, rules: RuleLookup): ParseOutcome {
  const failures: ParseFailure[] = [];
  const end = sk.text.length;
  const keyword = runDetailed(family<readonly IrKeyword[]>('keyword'), sk.text, 0, end, rules);
  if (keyword.ok) return { ok: true, abilities: keyword.value, recognised: keyword.recognised };
  failures.push(failureOf(keyword, 0, keyword.progress > 0 ? 'keyword' : null, 'keyword.line', []));
  if (sk.face === 'spell') {
    // CR 113.6b (Their Number Is Legion): "You may cast this card from your graveyard." on an instant or sorcery is the card's own permission, not a clause of the spell: read as the
    // static ability it is before the spell text, which would take it for the effect of a triggered ability that works from the graveyard.
    if (/^you may cast this card from your graveyard/iu.test(sk.text)) {
      const permission = runDetailed(
        family<IrStatic>('static', { only: ['static.cast-from-graveyard'] }),
        sk.text,
        0,
        end,
        rules,
      );
      if (permission.ok) {
        const s = permission.value;
        const ability: IrAbility = { kind: 'static', statement: s, span: s.span, rule: s.rule };
        return { ok: true, abilities: [ability], recognised: permission.recognised };
      }
    }
    const body = readBody(sk, rules, [], 'spell.effect', SPELL_SENTENCE);
    if (body.ok) {
      const spell: IrAbility = {
        kind: 'spell',
        body: body.value,
        span: body.value.span,
        rule: 'spell.effect',
      };
      return { ok: true, abilities: [spell], recognised: body.recognised };
    }
    // The statements an instant or sorcery has about itself: "This spell can't be countered." (CR
    // 113.6g), "This spell costs {1} less to cast for each ..." (CR 113.6d), "As an additional cost to
    // cast this spell, ..." (CR 118.8) and "If you control a commander, you may cast this spell
    // without paying its mana cost." (CR 118.9). Tried after the spell text so that every other
    // line keeps the diagnostic it had.
    const own = runDetailed(
      family<IrStatic>('static', { only: SPELL_STATICS }),
      sk.text,
      0,
      end,
      rules,
    );
    const additional = readAdditionalThenReduction(
      sk,
      rules,
      family<IrStatic>('static', { only: SPELL_STATICS }),
    );
    if (additional !== undefined) return additional;
    if (own.ok) {
      const s = own.value;
      const ability: IrAbility = { kind: 'static', statement: s, span: s.span, rule: s.rule };
      return { ok: true, abilities: [ability], recognised: own.recognised };
    }
    failures.push(body.failure);
    if (!own.ok) failures.push(failureOf(own, 0, null, NO_RULE, []));
  } else {
    const statement = runDetailed(family<IrStatic>('static'), sk.text, 0, end, rules);
    // Gorex, the Tombshell: the same two sentences on a creature card.
    const additional = statement.ok
      ? undefined
      : readAdditionalThenReduction(sk, rules, family<IrStatic>('static'));
    if (additional !== undefined) return additional;
    if (statement.ok) {
      const s = statement.value;
      const ability: IrAbility = { kind: 'static', statement: s, span: s.span, rule: s.rule };
      return { ok: true, abilities: [ability], recognised: statement.recognised };
    }
    failures.push(failureOf(statement, 0, null, NO_RULE, []));
  }
  return { ok: false, failure: best(failures) };
}

/**
 * "As an additional cost to cast ~, you may exile any number of creature cards from your graveyard. ~ costs {2} less to cast for each card exiled this way." (CR 118.8,
 * 601.2b, 601.2f): two sentences of one line, each its own static ability; every one must read, else `undefined` and the line keeps the failure of the whole-line reading.
 */
function readAdditionalThenReduction(
  sk: AbilitySkeleton,
  rules: RuleLookup,
  statics: Parser<IrStatic>,
): ParseOutcome | undefined {
  const sentences = splitSentences(sk.text, 0, sk.text.length);
  if (
    sentences.length < 2 ||
    !sk.text.includes('for each card exiled this way') ||
    !/^as an additional cost to cast ~, you may exile any number of /iu.test(sk.text)
  ) {
    return undefined;
  }
  const abilities: IrAbility[] = [];
  const recognised: string[] = [];
  for (const span of sentences) {
    const part = runDetailed(statics, sk.text, span.start, span.end, rules);
    if (!part.ok) return undefined;
    abilities.push({
      kind: 'static',
      statement: part.value,
      span: part.value.span,
      rule: part.value.rule,
    });
    recognised.push(...part.recognised);
  }
  return { ok: true, abilities, recognised: unique(recognised) };
}

function readReplacement(sk: AbilitySkeleton, rules: RuleLookup): ParseOutcome {
  const run = runDetailed(family<IrAbility>('replacement'), sk.text, 0, sk.text.length, rules);
  if (run.ok) return { ok: true, abilities: [run.value], recognised: run.recognised };
  const failure = failureOf(run, 0, 'replacement', NO_RULE, []);
  // A line of two replacement effects, one sentence each ("~ enters tapped. As it enters, choose a
  // color.", stage P15): each sentence is read by the replacement rules, and every one must read. A
  // line that stops anywhere keeps the failure of the whole-line reading.
  const sentences = splitSentences(sk.text, 0, sk.text.length);
  if (sentences.length < 2) return { ok: false, failure };
  const abilities: IrAbility[] = [];
  const seen: string[] = [];
  for (const span of sentences) {
    const one = runDetailed(family<IrAbility>('replacement'), sk.text, span.start, span.end, rules);
    if (!one.ok) return readFirstAndRest(sk, rules, sentences, failure);
    abilities.push(one.value);
    seen.push(...one.recognised);
  }
  return { ok: true, abilities, recognised: unique(seen) };
}

/** Two replacement effects where the second takes several sentences ("As ~ enters, choose a basic land type. Then you may pay 2 life. If you don't, it enters tapped."). */
function readFirstAndRest(
  sk: AbilitySkeleton,
  rules: RuleLookup,
  sentences: readonly Span[],
  failure: ParseFailure,
): ParseOutcome {
  const head = sentences[0];
  const second = sentences[1];
  if (head === undefined || second === undefined || sentences.length < 3) {
    return { ok: false, failure };
  }
  const spans = [head, { start: second.start, end: sk.text.length }];
  const abilities: IrAbility[] = [];
  const seen: string[] = [];
  for (const span of spans) {
    const one = runDetailed(family<IrAbility>('replacement'), sk.text, span.start, span.end, rules);
    if (!one.ok) return { ok: false, failure };
    abilities.push(one.value);
    seen.push(...one.recognised);
  }
  return { ok: true, abilities, recognised: unique(seen) };
}

function readActivated(sk: AbilitySkeleton, rules: RuleLookup): ParseOutcome {
  const costs: IrCost[] = [];
  const seen: string[] = [];
  for (const span of sk.costs) {
    const run = runDetailed(family<IrCost>('cost'), sk.text, span.start, span.end, rules);
    if (!run.ok)
      return { ok: false, failure: failureOf(run, 0, 'cost', 'ability.activated', seen) };
    costs.push(run.value);
    seen.push(...run.recognised);
  }
  let modal: IrModes | undefined;
  let body: Read<IrBody>;
  if (sk.modes.length > 0) {
    // "{2}, {T}: Choose one —" and its bullets (CR 700.2a): the effects are in the modes.
    const modes = readModes(sk, rules, seen);
    if (!modes.ok) return modes;
    modal = modes.value;
    body = emptyBody(modes.value, modes.recognised);
  } else {
    // CR 606.2 (stage P47, D-202): the body of a loyalty ability reads the choices of a triggered ability's.
    const sentence = costs.some((c) => c.kind === 'loyalty')
      ? LOYALTY_SENTENCE
      : ACTIVATED_SENTENCE;
    body = readBody(sk, rules, seen, 'ability.activated', sentence);
  }
  if (!body.ok) return body;
  seen.push(...body.recognised);
  const restrictions: IrRestriction[] = [];
  for (const span of sk.restrictions) {
    const run = runDetailed(
      family<IrRestriction>('restriction'),
      sk.text,
      span.start,
      span.end,
      rules,
    );
    if (!run.ok) {
      const failure = failureOf(run, span.start, 'restriction', 'ability.activated', seen);
      return { ok: false, failure };
    }
    restrictions.push(run.value);
    seen.push(...run.recognised);
  }
  const first = sk.costs[0] ?? { start: 0, end: 0 };
  const ability: IrAbility = {
    kind: 'activated',
    costs,
    body: body.value,
    ...(modal === undefined ? {} : { modal }),
    restrictions,
    ...(sk.boast === true ? { boast: true as const } : {}),
    ...(sk.forecast === true ? { forecast: true as const } : {}),
    span: { start: first.start, end: body.value.span.end },
    rule: 'ability.activated',
  };
  return { ok: true, abilities: [ability], recognised: unique(seen) };
}

function readTriggered(sk: AbilitySkeleton, rules: RuleLookup): ParseOutcome {
  const slot = sk.trigger ?? { start: 0, end: sk.text.length };
  const trigger = runDetailed(family<IrTrigger>('trigger'), sk.text, slot.start, slot.end, rules);
  if (!trigger.ok) {
    return {
      ok: false,
      failure: failureOf(trigger, slot.start, 'trigger', 'ability.triggered', []),
    };
  }
  const seen = [...trigger.recognised];
  // "At" goes with the beginning of a step and nothing else does (CR 603.2b): "At ~ enters" and
  // "Whenever the beginning of your upkeep" are not Oracle text, and are not guessed at.
  const word =
    sk.triggerWord === undefined ? '' : sk.text.slice(sk.triggerWord.start, sk.triggerWord.end);
  const isStep = ['upkeep', 'endStep', 'step'].includes(trigger.value.event);
  if (/^at$/i.test(word) !== isStep) {
    const mismatch = {
      progress: slot.start,
      closestRule: trigger.value.rule,
      slot: 'trigger' as const,
      recognised: unique(seen),
    };
    return { ok: false, failure: mismatch };
  }
  let interveningIf: IrCondition | undefined;
  if (sk.interveningIf !== undefined) {
    // The segmenter's span starts at "if" (CR 603.4); the condition rules read what follows it.
    const { end } = sk.interveningIf;
    const start =
      sk.interveningIf.start +
      (/^if\s+/i.exec(sk.text.slice(sk.interveningIf.start))?.[0].length ?? 0);
    const cond = runDetailed(family<IrCondition>('condition'), sk.text, start, end, rules);
    if (!cond.ok) {
      return { ok: false, failure: failureOf(cond, 0, 'condition', 'ability.triggered', seen) };
    }
    interveningIf = cond.value;
    seen.push(...cond.recognised);
  }
  // CR 702.138c (Skyway Robber): `~ escapes with "Whenever ..."` is an ability the permanent has only if it escaped: the ability's intervening "if it escaped".
  if (sk.escapesWith === true && interveningIf === undefined) {
    interveningIf = {
      kind: 'condition',
      test: { kind: 'escaped' },
      span: { start: slot.start, end: slot.start },
      rule: 'ability.triggered',
    };
  }
  let modal: IrModes | undefined;
  let body: Read<IrBody>;
  if (sk.modes.length > 0) {
    // "When ~ enters, choose one —" and its bullets (CR 700.2b): the effects are in the modes.
    const modes = readModes(sk, rules, seen);
    if (!modes.ok) return modes;
    modal = modes.value;
    body = emptyBody(modes.value, modes.recognised);
  } else {
    body = readBody(sk, rules, seen, 'ability.triggered', TRIGGER_SENTENCE);
  }
  if (!body.ok) return body;
  // "..., you may pay {1}. When you do, choose one —" and its bullets (D-511, CR 603.12): the modes of the reflexive ability the payment creates.
  let reflexiveModal: IrModes | undefined;
  if (sk.reflexiveModalHeader !== undefined) {
    const modes = readModes(
      { ...sk, modalHeader: sk.reflexiveModalHeader, modes: sk.reflexiveModes ?? [] },
      rules,
      [...seen, ...body.recognised],
    );
    if (!modes.ok) return modes;
    reflexiveModal = modes.value;
    body = { ...body, recognised: modes.recognised };
  }
  const ability: IrAbility = {
    kind: 'triggered',
    trigger: trigger.value,
    ...(interveningIf === undefined ? {} : { interveningIf }),
    body: body.value,
    ...(modal === undefined ? {} : { modal }),
    ...(reflexiveModal === undefined ? {} : { reflexiveModal }),
    span: { start: slot.start, end: body.value.span.end },
    rule: 'ability.triggered',
  };
  return { ok: true, abilities: [ability], recognised: unique([...seen, ...body.recognised]) };
}

/**
 * "• Khans — At the beginning of your upkeep, ..." (stage P34, D-152, CR 607.2d): the ability is linked to the option the permanent chose,
 * which the engine reads for a triggered ability, a static ability that makes a trigger happen again and a static change of a group's power, toughness or keywords or a tax on spells; any other kind of ability under a name is read and not run.
 */
function withOption(outcome: ParseOutcome, option: string): ParseOutcome {
  if (!outcome.ok) return outcome;
  const abilities: IrAbility[] = [];
  for (const ability of outcome.abilities) {
    // Issue 81 (Windcrag Siege, "• Mardu — If a creature attacking causes ..."): a static ability that makes a trigger happen an additional time is linked to the option too.
    if (
      ability.kind === 'static' &&
      ability.statement.effects.length === 1 &&
      ability.statement.effects[0]?.kind === 'doubleTriggers'
    ) {
      abilities.push({ ...ability, statement: { ...ability.statement, option } });
      continue;
    }
    // Frostcliff Siege ("• Temur — Creatures you control get +1/+0 and have trample and haste."): a group's power and toughness change or keywords, linked to the option too.
    if (
      ability.kind === 'static' &&
      // Monastery Siege ("• Dragons — Spells your opponents cast ... cost {2} more to cast."): a tax on spells too.
      ability.statement.effects.every(
        (e) => e.kind === 'pt' || e.kind === 'grantKeyword' || e.kind === 'costIncrease',
      )
    ) {
      abilities.push({ ...ability, statement: { ...ability.statement, option } });
      continue;
    }
    if (ability.kind !== 'triggered') {
      const failure = { progress: 0, closestRule: ability.rule, slot: null, recognised: [] };
      return { ok: false, failure: { ...failure, recognised: outcome.recognised } };
    }
    abilities.push({ ...ability, option });
  }
  return { ok: true, abilities, recognised: outcome.recognised };
}

/** Reads one ability line's skeleton into IR with the rules of `rules`. */
export function parseAbility(sk: AbilitySkeleton, rules: RuleLookup): ParseOutcome {
  // Issue 81 (Windcrag Siege): a static ability under a bullet ("• Mardu — If a creature attacking causes ..."): the line is read from the words after the bullet, since the static and
  // keyword rules read from the start of the text they are given.
  if (sk.option !== undefined && sk.head === 'other') {
    return withOption(readHead(segment(sk.text.slice(sk.whole.start), sk.face), rules), sk.option);
  }
  const outcome = readHead(sk, rules);
  return sk.option === undefined ? outcome : withOption(outcome, sk.option);
}

function readHead(sk: AbilitySkeleton, rules: RuleLookup): ParseOutcome {
  switch (sk.head) {
    case 'replacement':
      return readReplacement(sk, rules);
    case 'activated':
      return readActivated(sk, rules);
    case 'triggered':
      return readTriggered(sk, rules);
    case 'modal':
      return readModal(sk, rules);
    case 'other':
      return readOther(sk, rules);
  }
}

/** Convenience: segment and read a normalized line. */
export function readLine(text: string, face: FaceKind, rules: RuleLookup): ParseOutcome {
  return parseAbility(segment(text, face), rules);
}
