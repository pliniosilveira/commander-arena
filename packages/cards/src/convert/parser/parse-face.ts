import type {
  Ability,
  AlternativeCost,
  Amount,
  Cost,
  Effect,
  SpellText,
} from '@commander-arena/engine';
import type { UnparsedAbility } from '../../types';
import { variableAnnihilatorText } from './annihilator-label';
import { caseLine, solvedAbility, toSolveTrigger } from './case-labels';
import { type CompileOptions, compileLine } from './compile';
import { unparsedAbility } from './diagnostics';
import { infinityAbilities, infinityText } from './infinity-label';
import { linkCreatedTokens } from './link-created-tokens';
import { linkPutWith } from './link-put-with';
import { expandAllAbove } from './lower/do-all-above';
import { missingFeatures } from './lower/features';
import { finishSpell, type SpellParts } from './lower/index';
import { atMaxSpeedAll, withoutMaxSpeedLabel } from './max-speed';
import {
  escapeRegExp,
  type NormalizeOptions,
  namesItselfInQuotes,
  normalizeOracleText,
  selfNames,
  splitAbilities,
  stripFlavorWord,
} from './normalize';
import { DEFAULT_RULES } from './rules/index';
import { buildRuleSet } from './rules/registry';
import type { GrammarRule, SpellRule } from './types';

export interface FaceParse {
  /** The abilities that parsed completely, in text order. */
  readonly abilities: readonly Ability[];
  /**
   * What the face's instant or sorcery text does, or null: no spell rules were given, or no line
   * was spell text that parsed completely.
   */
  readonly spell: SpellText | null;
  /**
   * "As an additional cost to cast this spell, ..." lines (CR 118.8), in text order: the face's
   * `additionalCosts`. Empty when the face has none.
   */
  readonly additionalCosts: readonly Cost[];
  /** "You may cast this spell without paying its mana cost" lines (CR 118.9): `alternativeCosts`. */
  readonly alternativeCosts: readonly AlternativeCost[];
  /** "..., sacrifice an artifact or creature or pay {4}" (stage P38, D-182, CR 118.8): the face's `additionalCostChoice`, or null. */
  readonly additionalCostChoice: readonly (readonly Cost[])[] | null;
  /** Life substituted for each previous command-zone cast tax instance, if printed. */
  readonly commanderTaxLife: number | null;
  /** The abilities that did not; they are dropped from the definition, never half-executed. */
  readonly unparsed: readonly UnparsedAbility[];
  /** The normalized text, one entry per ability line (what `ability` indexes into). */
  readonly lines: readonly string[];
}

/**
 * The short name a token "named ~'s X" is given back (D-266), or '' when the text does not say which name it used. Normalization writes the whole name of the
 * card and its short name both as `~`, so a token named with the whole name ("named Ajani, Strength of the Pride's Pridemate", CR 111.4) cannot be told from one
 * named with the short name afterwards: the text as written is checked here, and such a name is refused instead of being given the short one.
 */
function tokenSelfName(oracleText: string, options: NormalizeOptions): string {
  const names = selfNames(options);
  const short = names.at(-1) ?? '';
  const whole = names[0] ?? '';
  if (short === whole || !oracleText.includes(whole)) return short;
  // Issue 81 (Kher Keep, CR 111.4): "named Kobolds of Kher Keep" ends with the whole name of the card, which a short given name ("Kher") would cut.
  const endsWithWhole = new RegExp(
    `\\bnamed (?:[\\p{Lu}][\\p{L}'’-]* )+of ${escapeRegExp(whole)}(?![\\p{L}\\p{N}])`,
    'u',
  );
  if (endsWithWhole.test(oracleText)) return whole;
  const wholeInName = new RegExp(`\\bnamed ${escapeRegExp(whole)}(?![\\p{L}\\p{N}])`, 'u');
  return wholeInName.test(oracleText) ? '' : short;
}

/** The text says "named" and then the whole name of the card ("a creature named Gollum, Obsessed Stalker"): the `~` after "named" is that name, not a shorter one. */
function namesWholeName(oracleText: string, options: NormalizeOptions): boolean {
  const whole = selfNames(options)[0] ?? '';
  if (whole === '' || !oracleText.includes(whole)) return false;
  return new RegExp(`\\bnamed ${escapeRegExp(whole)}(?![\\p{L}\\p{N}])`, 'u').test(oracleText);
}

/**
 * Parses one face's Oracle text. `ability` in an UnparsedAbility is the 0-based index of the
 * line among the normalized ability lines (reminder text removed, bullets joined).
 *
 * `rules` is the grammar. `spellRules` is given only for an instant or sorcery face: a line no
 * ability reading claims is then read as spell text, and the spell lines that parse are joined in
 * order into `spell`, with one numbering of targets across them.
 */
export function parseFaceText(
  oracleText: string,
  options: NormalizeOptions,
  faceIndex: number,
  rules: readonly GrammarRule[] = DEFAULT_RULES,
  spellRules: readonly SpellRule[] = [],
  faceTypes: readonly string[] = [],
  faceSubtypes: readonly string[] = [],
): FaceParse {
  const face = spellRules.length > 0 ? 'spell' : 'permanent';
  const split = splitAbilities(normalizeOracleText(oracleText, options));
  const lines =
    face === 'spell'
      ? joinDieTableLines(joinUntapLines(joinReferenceLines(joinInsteadLines(split))))
      : joinDieTableLines(split, ACTIVATED_ROLL_LINE);
  const ruleSet = buildRuleSet(rules);
  // CR 702.103a: a card with bestow is an Aura while it is attached, so its abilities may speak of "enchanted creature". CR 303.4, 205.1b (Cloudform): so may an enchantment whose
  // enters ability makes it an Aura with an enchant ability ("When ~ enters, it becomes an Aura with enchant creature"), the only way it is ever attached.
  const becomesAura = (l: string): boolean =>
    faceTypes.includes('enchantment') &&
    /^when ~ enters, it becomes an Aura with enchant /iu.test(l);
  const hostSubtypes =
    faceSubtypes.includes('Aura') || !lines.some((l) => /^bestow \{/iu.test(l) || becomesAura(l))
      ? faceSubtypes
      : [...faceSubtypes, 'Aura'];
  const namedInQuotes = namesItselfInQuotes(oracleText, options);
  const selfName = tokenSelfName(oracleText, options);
  const namedWholeName = namesWholeName(oracleText, options);
  const scope = { targetCount: 0 };
  const abilities: Ability[] = [];
  const spellParts: { parts: SpellParts; index: number; text: string; ruleId: string }[] = [];
  const unparsed: UnparsedAbility[] = [];
  const additionalCosts: Cost[] = [];
  const alternativeCosts: AlternativeCost[] = [];
  let additionalCostChoice: readonly (readonly Cost[])[] | null = null;
  let commanderTaxLife: number | null = null;
  let xAtMost: Amount | null = null;
  let xAtMostLine: { index: number; text: string } | null = null;
  // The line each ability came from, for a refusal that is found only once every line is read (a linked exile, stage P31).
  const lineOf: { index: number; text: string; ruleId: string }[] = [];
  // CR 721.2, 721.3 (Station): the abilities printed in the striation of a station symbol are part of its static ability. The text gives the symbol once, at the head of the
  // striation ("6+ | Flying"), and the striations run to the bottom of the text box (the abilities a station card has at every count come before them, CR 721.4), so a line after a
  // symbol that carries no symbol of its own is in the striation of the symbol before it and is read at that threshold.
  let striation: number | null = null;
  // CR 711.2 (Leveler): the lines after a level symbol ("LEVEL 2-5", then its power and toughness box) are in its striation, as the abilities of that symbol's static ability, up to the next
  // symbol. `open` is the index of the symbol's ability among `abilities`; `refused` is a symbol that was not read, whose lines are refused with it, never read as the abilities of the card.
  let band: { readonly open: number } | { readonly refused: true } | null = null;
  let boxNext = false;
  for (const [index, text] of lines.entries()) {
    const levelSymbol = LEVEL_SYMBOL.exec(text);
    if (levelSymbol !== null && face === 'permanent') {
      const box = PT_BOX.exec(lines[index + 1] ?? '');
      const min = Number(levelSymbol[1]);
      const max = levelSymbol[2] === undefined ? undefined : Number(levelSymbol[2]);
      const lastBand = abilities.findLast((a) => a.kind === 'levelBand');
      const readable =
        box !== null &&
        faceTypes.includes('creature') &&
        min >= 1 &&
        (max === undefined || max >= min) &&
        (lastBand === undefined || (lastBand.max !== undefined && min > lastBand.max)) &&
        missingFeatures(['ability:levelBand']).length === 0;
      if (!readable) {
        unparsed.push(unparsedAbility(faceIndex, index, text, NOT_RUNNABLE_LINE(text)));
        band = { refused: true };
        boxNext = false;
        continue;
      }
      abilities.push({
        kind: 'levelBand',
        min,
        ...(max === undefined ? {} : { max }),
        abilities: [
          {
            kind: 'static',
            static: {
              kind: 'setPt',
              subject: { kind: 'this' },
              power: Number(box[1]),
              toughness: Number(box[2]),
            },
          },
        ],
      });
      lineOf.push({ index, text, ruleId: 'face.level-symbol' });
      band = { open: abilities.length - 1 };
      boxNext = true;
      continue;
    }
    if (boxNext) {
      // The power and toughness box of the symbol, read with it.
      boxNext = false;
      continue;
    }
    if (band !== null && 'refused' in band) {
      unparsed.push(unparsedAbility(faceIndex, index, text, NOT_RUNNABLE_LINE(text)));
      continue;
    }
    const symbol = STATION_SYMBOL.exec(text);
    if (
      /^Rather than pay \{2\} for each previous time you've cast ~ from the command zone this game, pay 2 life that many times\.$/u.test(
        text,
      ) &&
      commanderTaxLife === null
    ) {
      commanderTaxLife = 2;
      continue;
    }
    // CR 107.3a, 601.2b (D-2 group, Open the Way): "X can't be greater than the number of players in the game." limits the X announced for the spell: the opponents
    // still in the game and the player (`SpellText.xAtMost`). It is applied to the spell the other lines make, below.
    if (face === 'spell' && X_AT_MOST_PLAYERS.test(text) && xAtMost === null) {
      xAtMost = { kind: 'sum', of: [{ kind: 'opponentCount' }, 1] };
      xAtMostLine = { index, text };
      continue;
    }
    const lineOptions: CompileOptions = {
      rules: ruleSet,
      face,
      faceTypes,
      faceSubtypes: hostSubtypes,
      scope,
      name: options.name,
      namedInQuotes,
      selfName,
      namedWholeName,
    };
    const threshold: number | null = symbol === null ? striation : Number(symbol[1]);
    const labelled = symbol === null ? text : (symbol[2] ?? '');
    // CR 702.178a (issue 144): "Max speed — [ability]" is the ability as long as the player's speed is 4; the label is read here, not dropped as a flavor word.
    const unlabelled = withoutMaxSpeedLabel(labelled);
    const maxSpeedLine = unlabelled !== null;
    const body = unlabelled ?? labelled;
    striation = threshold;
    // CR 702.177a (issue 345, Redshift): "Exhaust — [Cost]: [Effect]" means "[Cost]: [Effect]. Activate only once." The word is not a flavor word: the ability that follows it
    // is read without it and is marked `exhaust` below, so that it can be activated once, never read as an unlimited one.
    const exhaustWord = /^Exhaust\s+[—–-]\s+(?=[{\p{Lu}])/u.exec(body)?.[0];
    const exhaust = exhaustWord !== undefined;
    // CR 719.3, 702.169 (Case): "To solve — [condition]" and "Solved — [ability]" are read as what they stand for; a line with either word on a card that is not a Case is read as written.
    const caseText = faceSubtypes.includes('Case') && !maxSpeedLine ? caseLine(body) : null;
    // CR 702.186a: "∞ — [ability]" is the ability as long as the permanent is harnessed; the label is read here.
    const infinity = maxSpeedLine ? null : infinityText(body);
    // CR 702.86a: "~ has annihilator X, where X is ..." is read as the triggered ability annihilator stands for.
    const annihilator = faceTypes.includes('creature') ? variableAnnihilatorText(body) : null;
    const reading =
      annihilator ??
      infinity ??
      (caseText !== null ? caseText.text : exhaust ? body.slice(exhaustWord.length) : body);
    const asWritten = compileLine(reading, lineOptions);
    // CR 207.2d (D-204): a flavor word has no rules meaning, but no list names them, so the label is taken off only when the line did not
    // read as written, and the line is read again without it. A line that reads today never changes; a wrong strip can only turn an unread
    // line into a read one. If the line still does not read, the diagnostic is the one of the line without its label (it says what is
    // really unread), under the text as written.
    const bare =
      asWritten.ok || asWritten.failure.reason !== 'unrecognised'
        ? reading
        : stripFlavorWord(reading);
    const result = bare === reading ? asWritten : compileLine(bare, lineOptions);
    if (!result.ok) {
      unparsed.push(unparsedAbility(faceIndex, index, text, result.failure));
    } else if (band !== null && 'open' in band) {
      // CR 711.2: an ability line in the striation of a level symbol is one of its abilities; anything else is refused whole, and the symbol with it (the card stays unsupported).
      const held = abilities[band.open];
      if (
        held?.kind !== 'levelBand' ||
        result.kind !== 'abilities' ||
        result.abilities.length === 0
      ) {
        unparsed.push(unparsedAbility(faceIndex, index, text, NOT_RUNNABLE_LINE(text)));
      } else {
        abilities[band.open] = { ...held, abilities: [...held.abilities, ...result.abilities] };
      }
    } else if (infinity !== null) {
      // CR 702.186b: anything that is not an ability a static ability can give refuses the line as a whole.
      const built =
        result.kind === 'abilities' && threshold === null
          ? infinityAbilities(result.abilities)
          : null;
      const blocked = missingFeatures(['static:grantAbility', 'condition:thisHarnessed']);
      if (built === null || blocked.length > 0) {
        unparsed.push(
          unparsedAbility(faceIndex, index, text, {
            reason: 'notRunnable',
            stoppedAt: text,
            closestRule: result.ruleId,
            recognised: [],
            ...(blocked.length > 0 ? { needs: blocked } : {}),
          }),
        );
        continue;
      }
      abilities.push(...built);
      for (const _ of built) lineOf.push({ index, text, ruleId: result.ruleId });
    } else if (caseText !== null) {
      // CR 719.3a: the trigger of "To solve" with "and this Case is not solved"; CR 702.169: the abilities of "Solved" are gated on the designation. Anything else is refused whole.
      const built =
        result.kind !== 'abilities' || result.abilities.length === 0
          ? null
          : caseText.kind === 'toSolve'
            ? toSolveTrigger(result.abilities)
            : solvedAbility(result.abilities);
      const blocked = missingFeatures(
        caseText.kind === 'toSolve' ? ['ability:triggered'] : ['ability:solved'],
      );
      if (built === null || blocked.length > 0) {
        unparsed.push(
          unparsedAbility(faceIndex, index, text, {
            reason: 'notRunnable',
            stoppedAt: text,
            closestRule: result.ruleId,
            recognised: [],
            ...(blocked.length > 0 ? { needs: blocked } : {}),
          }),
        );
        continue;
      }
      abilities.push(built);
      lineOf.push({ index, text, ruleId: result.ruleId });
    } else if (maxSpeedLine) {
      // The engine has the condition for an activated, a mana and a static ability only; any other line with the label is refused as a whole, never half run.
      const gated =
        result.kind === 'abilities' && threshold === null ? atMaxSpeedAll(result.abilities) : null;
      const blocked = missingFeatures(['condition:maxSpeed']);
      if (gated === null || blocked.length > 0) {
        unparsed.push(
          unparsedAbility(faceIndex, index, text, {
            reason: 'notRunnable',
            stoppedAt: text,
            closestRule: result.ruleId,
            recognised: [],
            ...(blocked.length > 0 ? { needs: blocked } : {}),
          }),
        );
        continue;
      }
      abilities.push(...gated);
      for (const _ of gated) lineOf.push({ index, text, ruleId: result.ruleId });
    } else if (threshold !== null) {
      // CR 721.2a (Station): "N+ | [abilities]" is "as long as this permanent has N or more charge counters on it, it has [abilities]". A symbol on a face that is not a station
      // card, a threshold of 0, a line that is not an ability and one with a power and toughness box (CR 721.2b: not built) are refused as a whole.
      const stationCard = faceSubtypes.includes('Spacecraft') || faceSubtypes.includes('Planet');
      if (result.kind !== 'abilities' || threshold < 1 || !stationCard) {
        unparsed.push(
          unparsedAbility(faceIndex, index, text, {
            reason: 'notRunnable',
            stoppedAt: text,
            closestRule: 'none',
            recognised: [],
          }),
        );
        continue;
      }
      // A second line of the same striation joins the abilities of its symbol (CR 721.2: one static ability for the striation).
      const last = abilities[abilities.length - 1];
      if (symbol === null && last?.kind === 'stationLevel' && last.threshold === threshold) {
        abilities[abilities.length - 1] = {
          ...last,
          abilities: [...last.abilities, ...result.abilities],
        };
      } else {
        abilities.push({ kind: 'stationLevel', threshold, abilities: [...result.abilities] });
        lineOf.push({ index, text, ruleId: result.ruleId });
      }
    } else if (
      exhaust &&
      (missingFeatures(['ability:exhaust']).length > 0 ||
        result.kind !== 'abilities' ||
        !result.abilities.every((a) => a.kind === 'activated'))
    ) {
      // Only an ordinary activated ability can be activated once: a mana ability or any other line after the word is refused as a whole.
      unparsed.push(
        unparsedAbility(faceIndex, index, text, {
          reason: 'notRunnable',
          stoppedAt: text,
          closestRule: 'none',
          recognised: [],
        }),
      );
    } else if (result.kind === 'abilities') {
      abilities.push(
        ...(exhaust
          ? result.abilities.map((a) =>
              a.kind === 'activated' ? { ...a, exhaust: true as const } : a,
            )
          : result.abilities),
      );
      for (const _ of result.abilities) lineOf.push({ index, text, ruleId: result.ruleId });
    } else if (result.kind === 'faceCosts') {
      // The engine runs one choice between two additional costs: a second one is dropped, never half run.
      if (result.costs.additionalCostChoice !== undefined && additionalCostChoice !== null) {
        unparsed.push(
          unparsedAbility(faceIndex, index, text, {
            reason: 'notRunnable',
            stoppedAt: text,
            closestRule: result.ruleId,
            recognised: [],
          }),
        );
        continue;
      }
      additionalCosts.push(...result.costs.additionalCosts);
      alternativeCosts.push(...result.costs.alternativeCosts);
      // D-492: a line that is a cost and an ability of the card ("When you do, copy ~ for each creature sacrificed this way").
      for (const ability of result.costs.abilities ?? []) {
        abilities.push(ability);
        lineOf.push({ index, text, ruleId: result.ruleId });
      }
      if (result.costs.additionalCostChoice !== undefined) {
        additionalCostChoice = result.costs.additionalCostChoice;
      }
    } else {
      spellParts.push({ parts: result.parts, index, text, ruleId: result.ruleId });
    }
  }
  // A modal spell is the whole text of its spell (stage P19, CR 700.2): the engine's `SpellText` has
  // `modes` or an `effect`, not both, and two modal lines are two spells. A face that has another
  // spell line beside a modal one reads neither as a whole: the modal line is refused, never merged.
  const modal = spellParts.filter((p) => p.parts.modal !== undefined);
  const refused = spellParts.length > 1 ? modal : [];
  for (const part of refused) {
    const failure = {
      reason: 'notRunnable' as const,
      stoppedAt: part.text,
      closestRule: part.ruleId,
    };
    unparsed.push(
      unparsedAbility(faceIndex, part.index, part.text, { ...failure, recognised: [] }),
    );
  }
  // "If X is 4 or more, do all of the above." (CR 608.2c): the line gets the instructions of the lines before it, or is refused as a whole.
  const expanded = expandAllAbove(
    spellParts.filter((p) => !refused.includes(p)).map((p) => p.parts),
  );
  for (const part of spellParts.filter((p) => expanded.refused.includes(p.parts))) {
    unparsed.push(
      unparsedAbility(faceIndex, part.index, part.text, {
        reason: 'notRunnable' as const,
        stoppedAt: part.text,
        closestRule: part.ruleId,
        recognised: [],
      }),
    );
  }
  const kept = expanded.kept;
  const finished = kept.length > 0 ? finishSpell(kept) : null;
  // The limit on X belongs to a spell that announces an X, and only when the engine runs it; otherwise the line is unread as a whole.
  const limitOk =
    xAtMost !== null &&
    finished?.x === true &&
    missingFeatures(['ability:spellXAtMost']).length === 0;
  const spell =
    limitOk && finished !== null && xAtMost !== null ? { ...finished, xAtMost } : finished;
  if (xAtMost !== null && xAtMostLine !== null && !limitOk) {
    unparsed.push(
      unparsedAbility(faceIndex, xAtMostLine.index, xAtMostLine.text, {
        reason: 'notRunnable',
        stoppedAt: xAtMostLine.text,
        closestRule: 'spell.x-at-most',
        recognised: [],
      }),
    );
  }
  // CR 607.1, 607.2: abilities that read what another ability of the face put onto the battlefield are linked to it (or refused), after the exile link.
  // Arcane Artisan (CR 607.2a): "exile all tokens created with it" reads the tokens the one ability that creates them made, which are marked `linked` (or the reader is refused).
  const created = linkCreatedTokens(abilities);
  const createdAt = abilities.map((_, i) => i).filter((i) => !created.refused.includes(i));
  const putWith = linkPutWith(withChosenCardType(created.abilities));
  const keptAt = created.abilities.map((_, i) => i).filter((i) => !putWith.refused.includes(i));
  // Gorex, the Tombshell (CR 607.2a): the cards a spell's additional cost exiled and linked to the permanent are what its abilities read; no ability of the face has to exile them.
  const costExiles = additionalCosts.some(
    (c) => c.kind === 'exileAnyFromGraveyard' && c.linked === true,
  );
  // Ethereal Forager (CR 607.2a, 702.66a): the cards the Delve ability exiled as the spell was cast are exiled with the permanent, which its abilities read.
  const delves = abilities.some(
    (a) => a.kind === 'keyword' && JSON.stringify(a).includes('"delve"'),
  );
  const grouped = groupLevels(linkExile(putWith.abilities, costExiles || delves));
  const linked = {
    abilities: grouped.abilities,
    // The passes count the abilities `linkPutWith` kept: their indexes are mapped back to the lines of the face.
    refused: [
      ...created.refused,
      ...putWith.refused.map((i) => createdAt[i] ?? i),
      ...grouped.refused.map((i) => createdAt[keptAt[i] ?? i] ?? i),
    ],
  };
  for (const at of linked.refused) {
    const line = lineOf[at];
    if (line === undefined) continue;
    const failure = {
      reason: 'notRunnable' as const,
      stoppedAt: line.text,
      closestRule: line.ruleId,
    };
    unparsed.push(
      unparsedAbility(faceIndex, line.index, line.text, { ...failure, recognised: [] }),
    );
  }
  return {
    abilities: linked.abilities,
    spell,
    additionalCosts,
    alternativeCosts,
    additionalCostChoice,
    commanderTaxLife,
    unparsed,
    lines,
  };
}

/** "LEVEL 2-5" and "LEVEL 6+" (CR 711.2, 711.2a, 711.2b): the level symbol of a leveler card, as Scryfall writes it on a line of its own. */
const LEVEL_SYMBOL = /^LEVEL (\d+)(?:-(\d+)|\+)$/u;

/** The power and toughness box of a level symbol (CR 711.2), on the line after it. */
const PT_BOX = /^(\d+)\/(\d+)$/u;

/** A line the face parser refuses as a whole, without a rule having read any of it. */
const NOT_RUNNABLE_LINE = (text: string) => ({
  reason: 'notRunnable' as const,
  stoppedAt: text,
  closestRule: 'none',
  recognised: [],
});

/** "12+ | {G}, {T}: Add {G}" (CR 721.2): the station symbol Scryfall writes as the number, a plus sign and a bar, before the ability it gates. */
const STATION_SYMBOL = /^(\d+)\+ \| (.+)$/su;

/**
 * A line of a spell that starts "If <test>, instead ..." or ends "... instead." (stage P36, D-178, CR 608.2c, 614.1a): "Threshold — If there are
 * seven or more cards in your graveyard, instead search your library for up to three basic land cards, ..." says what replaces the line before it,
 * as "..., instead" does at the end of a sentence in one line. The two lines are one text for the reading, which is what the replacement needs (it replaces one instruction of the
 * same spell); a pair that does not read as one is unread as a whole, as the instead line was alone.
 */
/** "X can't be greater than the number of players in the game." (CR 107.3a, 601.2b): a limit on the X of the spell, read as the line of its own it is. */
const X_AT_MOST_PLAYERS = /^X can['’]t be greater than the number of players in the game\.$/u;

/**
 * Nissa's Pilgrimage (issue 895): "Spell mastery — If there are two or more instant and/or sorcery cards in your graveyard, search your library for up to three basic Forest cards instead of two."
 * says only the new number of the search before it (`effect.search-instead`).
 * Unholy Heat (CR 207.2c, 608.2c, 614.1a): "Delirium — ~ deals 6 damage instead if there are four or more card types among cards in your graveyard." is, without its ability word, a line
 * that says what replaces the damage of the line before it, as the "If ..., ~ deals 6 damage instead." of one line does. Cabal Ritual (CR 106.1, 608.2c, 614.1a): "Threshold — Add {B}{B}{B}{B}{B}
 * instead if there are seven or more cards in your graveyard." replaces the mana of the line before it in the same way.
 */
const INSTEAD_LINE =
  /^(?:If [^\n]+?(?:, instead (?!of\b)|[^\n]* instead\.$|[^\n]+, search your library for up to \S+ [^\n.,]+ instead of \S+\.$)|~ deals [^\n.]+? damage instead if [^\n.]+\.$|Add [^\n.]+? instead if [^\n.]+\.$)/u;

/**
 * Nexus of Fate (CR 614.1a, 614.6): "If ~ would be put into a graveyard from anywhere, ... instead." is the card's own replacement effect, which works in every zone; it replaces
 * nothing of the line before it.
 */
const OWN_GRAVEYARD_LINE = /^If ~ would be put into a graveyard from anywhere, /u;

function joinInsteadLines(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const last = out.length - 1;
    // The line before is a sentence of its own, ending in a period: a keyword line ("Kicker {2}") is not what the test replaces.
    if (
      last >= 0 &&
      INSTEAD_LINE.test(line) &&
      !OWN_GRAVEYARD_LINE.test(line) &&
      /\.$/u.test(out[last] ?? '')
    ) {
      out[last] = `${out[last]} ${line}`;
    } else out.push(line);
  }
  return out;
}

/**
 * A line of a spell that is a test and an instruction about the object the line before it chose (stage P63, D-216, CR 608.2c): "Tap target creature." and
 * "Metalcraft — If you control three or more artifacts, exile that creature." (Dispatch) are two paragraphs of one spell, and "that creature" is the one
 * the first targeted. Each line is read alone, so the second one has nothing to refer to; the pair is read as one text, as the same two sentences
 * of one line are, and only when the second line says "it" or "that <thing>" after the verb of an instruction on an object. A pair that does not read as one
 * is unread as a whole, as the line was alone. Hunting Wilds (CR 608.2c): "If this spell was kicked, untap all Forests put onto the battlefield this way. They become 3/3 green creatures ..." is the
 * second paragraph of a search whose Forests it names. Unbreakable Formation (CR 207.2c, 608.2c): "Addendum — If you cast this spell during your main phase, put a +1/+1 counter on each of those
 * creatures ..." is the second paragraph of a spell whose first paragraph named the creatures ("Creatures you control gain indestructible until end of turn.").
 */
const REFERENCE_LINE =
  /^(?:If you cast ~ during your main phase, [^\n]*?\bthose creatures\b[^\n]*\.|If [^\n]+?, untap those lands\.|If [^\n]+?, untap all [A-Za-z]+ put onto the battlefield this way\. They become [^\n.]+\.|If [^\n]+?, (?:exile|destroy|return|sacrifice|tap|untap|put) (?:it|that (?:creature|permanent|artifact|land|enchantment|planeswalker))\.|That creature gets [^\n]+ instead if [^\n]+\.|Return that card from your graveyard to the battlefield instead if [^\n]+\.|Destroy that creature if it has mana value [^\n]+ instead if [^\n]+\.)$/u;

function joinReferenceLines(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const last = out.length - 1;
    if (last >= 0 && REFERENCE_LINE.test(line) && /\.$/u.test(out[last] ?? '')) {
      out[last] = `${out[last]} ${line}`;
    } else out.push(line);
  }
  return out;
}

/**
 * A line of a spell that is a test and the "doesn't untap" of the creatures the line before it chose (Hylda deck, group 2, D-517, CR 608.2c, 502.3): "Tap X target creatures." and
 * "Ferocious — If you control a creature with power 4 or greater, those creatures don't untap during their controllers' next untap steps." (Icy Blast) are two paragraphs of one spell,
 * and "those creatures" are the ones the first targeted. As for `REFERENCE_LINE`, the pair is read as one text, and only when the second line says "it", "that creature" or "those
 * creatures" before "doesn't untap" or "don't untap"; a pair that does not read as one is unread as a whole, as the line was alone.
 */
const UNTAP_LINE =
  /^If [^\n]+?, (?:it|that creature|those creatures) (?:doesn't|don't) untap during [^\n]*? next untap steps?\.$/u;
/**
 * Full Throttle (CR 603.7, 608.2c): "At the beginning of each combat this turn, untap all creatures that attacked this turn." is a second paragraph of the spell's own instructions (a
 * delayed triggered ability the spell creates as it resolves), not a triggered ability of the card, so it is read as one text with the line before it.
 */
const EACH_COMBAT_THIS_TURN_LINE = /^At the beginning of each combat this turn, [^\n]+\.$/u;

function joinUntapLines(lines: readonly string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const last = out.length - 1;
    if (
      last >= 0 &&
      (UNTAP_LINE.test(line) || EACH_COMBAT_THIS_TURN_LINE.test(line)) &&
      /\.$/u.test(out[last] ?? '')
    ) {
      out[last] = `${out[last]} ${line}`;
    } else out.push(line);
  }
  return out;
}

/**
 * The rows of the results table of a die roll (Hylda deck, group 2, D-525, CR 706.3a, 706.3b): "Roll a d20." and the lines "1—9 | Tap all creatures your opponents control." that
 * follow it are one ability, so they are read as one text, the roll and then each row (`IrSentence.dieRow`). A row line that does not follow the roll line is not joined (and is not read).
 */
// Danse Macabre: the roll may follow another sentence of its line and add an amount ("Each player sacrifices ... Roll a d20 and add the toughness of the creature you sacrificed this way.").
const DIE_ROLL_LINE =
  /(?:^|\. )Roll (?:a d\d+(?: and add [^.]*)?|two d\d+ and ignore the lower roll)\.(?: |$)/u;
// Wand of Wonder: on a permanent, the roll that starts the effect of an activated ability, with more of the effect after it. (A line that ends with the roll is joined by
// `splitAbilities`.)
const ACTIVATED_ROLL_LINE = /^[^":]+: Roll a d\d+\. [^"]*$/u;
const DIE_ROW_LINE = /^\d+(?:[—–-]\d+|\+)? \| /u;

function joinDieTableLines(lines: readonly string[], roll: RegExp = DIE_ROLL_LINE): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const last = out.length - 1;
    if (last >= 0 && DIE_ROW_LINE.test(line) && roll.test(out[last] ?? '')) {
      out[last] = `${out[last]} ${line}`;
    } else out.push(line);
  }
  return out;
}

/** The `exile` effects of an effect, nested ones included. */
function exilesIn(effect: Effect): number {
  switch (effect.kind) {
    case 'exile':
      return 1;
    // CR 607.2a (Valakut Exploration): "exile the top card of your library" whose card another ability reads as "exiled with ~" (one card, a face-up exile of the controller's own library).
    case 'exileTop':
      // Journey to the Lost City: or several cards ("exile the top four cards of your library"): every card is remembered as it is exiled.
      // Share the Spoils (CR 607.2a, 701.13): "exile the top card of each player's library" or "of their library" (the player of the event) is one instruction too.
      // Wall of Mourning (CR 406.3, 607.2a): the same, face down, from the controller's own library.
      return (effect.faceDown !== true &&
        (effect.from === undefined ||
          effect.from.kind === 'eachPlayer' ||
          effect.from.kind === 'triggerPlayer')) ||
        (effect.faceDown === true &&
          effect.unseen === true &&
          effect.from === undefined &&
          effect.randomOpponent === undefined)
        ? 1
        : 0;
    // CR 607.2a, 610.3 (Foreboding Steamboat): "each player chooses two creatures they control. Exile them until ~ leaves the battlefield": the creatures the players chose are what
    // "a card exiled with it" names.
    case 'moveToZone':
      return effect.to === 'exile' &&
        effect.objects.kind === 'choose' &&
        ((effect.objects.players !== undefined && effect.until !== undefined) ||
          // Idris: "exile another artifact you control until ~ leaves the battlefield", the chosen permanent.
          (effect.untilSourceLeaves === true && effect.objects.filter.zone === 'battlefield') ||
          // Azor's Gateway (CR 607.2a, 406.1): "exile a card from your hand", the card the player chose, which the same ability reads as "exiled with ~".
          (effect.objects.filter.zone === 'hand' && effect.objects.filter.controller === 'you'))
        ? 1
        : 0;
    // S.S. Botany Bay (CR 607.2a, 701.13): the card each player exiles from their own graveyard.
    case 'exileOwnGraveyardCard':
      return 1;
    // "you may exile that card from your graveyard" (stage P50, D-207).
    case 'may':
      return exilesIn(effect.effect);
    case 'sequence':
      return effect.effects.reduce((n, e) => n + exilesIn(e), 0);
    case 'conditional':
      return exilesIn(effect.effect) + (effect.else === undefined ? 0 : exilesIn(effect.else));
    default:
      return 0;
  }
}

/**
 * Expert-Level Safe (CR 607.2a, 406.3): the face-down exiles of the controller's own library that the lowering marked `linked` already ("exile the top two cards of your library face down" in an
 * ability of a permanent), counted at any depth of the effect. They remember their cards as they are exiled, so this pass has nothing to link in them; it only leaves the reader of the
 * cards ("put all cards exiled with ~ ...") with them instead of refusing it for want of an exile it could link.
 */
function linkedFaceDownExilesIn(effect: Effect): number {
  switch (effect.kind) {
    case 'exileTop':
      return effect.faceDown === true && effect.linked === true && effect.from === undefined
        ? 1
        : 0;
    case 'may':
      return linkedFaceDownExilesIn(effect.effect);
    case 'sequence':
      return effect.effects.reduce((n, e) => n + linkedFaceDownExilesIn(e), 0);
    case 'conditional':
      return (
        linkedFaceDownExilesIn(effect.effect) +
        (effect.else === undefined ? 0 : linkedFaceDownExilesIn(effect.else))
      );
    default:
      return 0;
  }
}

/**
 * S.S. Botany Bay (CR 607.2a): an ability whose every exile is a player exiling a card from their own graveyard ("Each opponent exiles a card from their graveyard. You may exile a card
 * from your graveyard."): the cards of all of them are exiled with the permanent, so more than one is not a reason to refuse the link.
 */
function exilesOnlyOwnGraveyardCards(effect: Effect): boolean {
  switch (effect.kind) {
    case 'exileOwnGraveyardCard':
      return true;
    case 'may':
      return exilesOnlyOwnGraveyardCards(effect.effect);
    case 'sequence':
      return effect.effects.every((e) => exilesIn(e) === 0 || exilesOnlyOwnGraveyardCards(e));
    default:
      return false;
  }
}

/**
 * The class level bars of a Class (stage P75, D-235, CR 716.2, 716.2a): an activated ability whose effect is `gainLevel` is the bar of that level ("{1}{R}: Level 2"): it is
 * activated only as a sorcery and only when the Class is at the level before; the abilities that follow it, up to the next bar, are what the Class has from that level on (the
 * engine's `level` ability). The bars go 2, 3, ... in order; a card whose bars do not is refused as a whole, never half grouped.
 */
function groupLevels(input: { abilities: Ability[]; refused: number[] }): {
  abilities: Ability[];
  refused: number[];
} {
  const bars = input.abilities.flatMap((a, i) =>
    a.kind === 'activated' && a.effect.kind === 'gainLevel'
      ? [{ at: i, level: a.effect.level }]
      : [],
  );
  if (bars.length === 0) return input;
  if (bars.some((b, n) => b.level !== n + 2)) {
    return { abilities: input.abilities, refused: [...input.refused, ...bars.map((b) => b.at)] };
  }
  const out: Ability[] = [];
  let group: Ability[] | null = null;
  let level = 1;
  const flush = () => {
    if (group !== null && group.length > 0) out.push({ kind: 'level', level, abilities: group });
    group = null;
  };
  for (const a of input.abilities) {
    if (a.kind === 'activated' && a.effect.kind === 'gainLevel') {
      flush();
      out.push({
        ...a,
        timing: 'sorcery',
        activateOnlyIf: { kind: 'classLevelIs', level: a.effect.level - 1 },
      });
      level = a.effect.level;
      group = [];
    } else if (group !== null) {
      group.push(a);
    } else {
      out.push(a);
    }
  }
  flush();
  return { abilities: out, refused: input.refused };
}

/** Whether the effect moves the cards of the permanent's linked exile (the engine's `linkedExile`, "return the exiled card"; stage P68, D-230), at its own level (not inside a token's ability). */
function movesLinkedExile(effect: Effect, castReads = true): boolean {
  switch (effect.kind) {
    case 'moveToZone':
      // Journey to the Lost City: or every permanent card the permanent exiled (`each` with `exiledWithSource`).
      return (
        effect.objects.kind === 'linkedExile' ||
        (effect.objects.kind === 'each' && effect.objects.filter.exiledWithSource === true)
      );
    case 'createToken':
      // D-231 (CR 607.2a): "the exiled card's owner creates an X/X token, where X is its mana value" reads the card.
      return (
        // Phantom Steed (CR 607.2a, 707.2): "create a token that's a copy of the exiled card" reads the card.
        (effect.token.kind === 'copyOf' && effect.token.object.kind === 'linkedExile') ||
        JSON.stringify(effect.controller ?? null).includes('"kind":"linkedExile"') ||
        (effect.token.kind === 'custom' &&
          JSON.stringify(effect.token.ptAmount ?? null).includes('"kind":"linkedExile"'))
      );
    // Izzet Chemister (CR 607.2a): "Cast any number of cards exiled with ~ without paying their mana costs" reads the cards the permanent exiled.
    // The cast reads the cards the permanent exiled; `castReads` false leaves it out, to tell a face whose cast is the only reader (the link is made elsewhere: Hideaway, Forger's Foundry).
    case 'castFree':
      return castReads && effect.objects.kind === 'linkedExile';
    // Isochron Scepter (CR 607.2a, 707.12): "You may copy the exiled card" reads the card the permanent exiled; a copy and a cast like `castFree`.
    case 'copyCardAndCast':
      return castReads && effect.objects.kind === 'linkedExile';
    // Serpent's Soul-Jar (CR 607.2a): "Until end of turn, you may cast a creature spell from among cards exiled with ~" reads the cards the permanent exiled; a cast like `castFree`.
    case 'mayPlay':
      return castReads && effect.objects.kind === 'linkedExile';
    case 'may':
      return movesLinkedExile(effect.effect, castReads);
    // Assimilation Assessor (CR 607.2a): "assimilate a creature card exiled with ~" chooses among the cards the permanent exiled with its linked ability.
    case 'opponentChoosesCard':
      return effect.objects.kind === 'linkedExile';
    case 'sequence':
      return effect.effects.some((e) => movesLinkedExile(e, castReads));
    case 'conditional':
      return (
        movesLinkedExile(effect.effect, castReads) ||
        (effect.else !== undefined && movesLinkedExile(effect.else, castReads))
      );
    default:
      return false;
  }
}

/** Whether the effect moves a card chosen from the permanent's linked exile (the engine's `choose` selector with the zone `exile`). */
function choosesFromLinkedExile(effect: Effect, castReads = true): boolean {
  return choosesFromExile(effect) || movesLinkedExile(effect, castReads);
}

/**
 * Whether the node holds, at any depth, a `choose` selector of cards in exile that is not a choice among the cards the effect before it exiled (`fromMoved`: "put a permanent card from
 * among them onto the battlefield", Death Toll deck), which reads no linked exile.
 */
function choosesFromExile(node: unknown): boolean {
  if (Array.isArray(node)) return node.some(choosesFromExile);
  if (typeof node !== 'object' || node === null) return false;
  const o = node as {
    kind?: unknown;
    filter?: { zone?: unknown };
    fromMoved?: unknown;
    fromExileOf?: unknown;
  };
  // Oblivion Sower: "land cards that player owns from exile" are the cards of a player, whoever exiled them, not the permanent's linked exile.
  if (
    o.kind === 'choose' &&
    o.filter?.zone === 'exile' &&
    o.fromMoved !== true &&
    o.fromExileOf === undefined
  ) {
    return true;
  }
  return Object.values(node).some(choosesFromExile);
}

/** The effect with each of its `exile` effects marked `linked`. */
function linkedEffect(effect: Effect): Effect {
  switch (effect.kind) {
    case 'exile':
      return { ...effect, linked: true };
    case 'exileTop':
      return { ...effect, linked: true };
    case 'exileOwnGraveyardCard':
      return { ...effect, linked: true };
    case 'moveToZone':
      return exilesIn(effect) > 0 ? { ...effect, linked: true } : effect;
    case 'may':
      return { ...effect, effect: linkedEffect(effect.effect) };
    case 'sequence':
      return { ...effect, effects: effect.effects.map(linkedEffect) };
    case 'conditional':
      return {
        ...effect,
        effect: linkedEffect(effect.effect),
        ...(effect.else === undefined ? {} : { else: linkedEffect(effect.else) }),
      };
    default:
      return effect;
  }
}

/**
 * "As ~ enters, choose artifact, creature, enchantment, instant, or sorcery. Spells you cast of the chosen type cost {1} less to cast." (Cloud Key, CR 205.2a, 607.2d): "the chosen
 * type" of the cost reduction is the card type of the choice the face makes as it enters, not a creature type. The words of the line do not say which, so a face that chooses a card type
 * (and no creature type) reads them as the card type: the engine's `chosenCardType`. A face that chooses a creature type keeps `chosenType`.
 */
function withChosenCardType(abilities: readonly Ability[]): readonly Ability[] {
  const asks = (what: string) =>
    abilities.some(
      (a) =>
        a.kind === 'replacement' &&
        a.replacement.kind === 'asEntersChoose' &&
        a.replacement.what === what,
    );
  if (!asks('cardType') || asks('creatureType')) return abilities;
  return abilities.map((a) => {
    if (
      a.kind !== 'static' ||
      a.static.kind !== 'costReduction' ||
      'kind' in a.static.spells ||
      a.static.spells.chosenType !== true
    ) {
      return a;
    }
    const { chosenType: _chosen, ...rest } = a.static.spells;
    return { ...a, static: { ...a.static, spells: { ...rest, chosenCardType: true as const } } };
  });
}

/**
 * "Imprint — When this creature enters, you may exile target nontoken creature." and "As long as a card exiled with this creature is a
 * creature card, ..." (stage P31, D-140, CR 607.2a): "exiled with ~" names the cards the other ability of the same permanent exiled, so
 * the two are linked. The static ability that reads the cards is kept only when exactly one triggered or activated ability of the face
 * exiles, once; its exile is then marked `linked` (the engine remembers what it exiled). Otherwise the reader is refused (its index in
 * `refused`), never guessed.
 */
function linkExile(
  abilities: readonly Ability[],
  costExiles = false,
): {
  abilities: Ability[];
  refused: number[];
} {
  // The reader is a static ability that takes from the exile (Imprint) or, since stage P50 (D-207), an ability that chooses a card among those the permanent
  // exiled ("Put a card exiled with ~ into its owner's graveyard").
  const readers = abilities.flatMap((a, i) =>
    // S.S. Botany Bay (CR 607.2a, 721.2a): the ability that reads the cards is printed under a station symbol, so the symbol's abilities hold it; the symbol is the reader (refused whole when
    // the cards cannot be linked).
    (a.kind === 'stationLevel' &&
      a.abilities.some(
        (inner) =>
          (inner.kind === 'triggered' || inner.kind === 'activated') &&
          choosesFromLinkedExile(inner.effect),
      )) ||
    (a.kind === 'static' &&
      // Issue 102 (Steward of the Harvest): "all activated abilities of all land cards exiled with ~" reads the cards too.
      (a.static.kind === 'takeFromLinkedExile' ||
        // Semblance Anvil (CR 607.2a): "spells you cast that share a card type with the exiled card" reads the cards the permanent exiled.
        (a.static.kind === 'costReduction' &&
          JSON.stringify(a.static).includes('"sharesCardTypeWith":"linkedExile"')) ||
        // Drach'Nyen (CR 607.2a): "Equipped creature gets +X/+0, where X is the exiled card's power" reads the cards the permanent exiled.
        (a.static.kind === 'modifyPt' && JSON.stringify(a.static).includes('"linkedExilePower"')) ||
        // Idris (CR 607.2a): "gets +X/+X, where X is the exiled card's mana value" reads them too.
        (a.static.kind === 'modifyPt' &&
          JSON.stringify(a.static).includes('"linkedExileManaValue"')) ||
        // Evendo Brushrazer (CR 607.2a): "you may play cards exiled with ~" reads the cards the permanent exiled.
        a.static.kind === 'playFromLinkedExile' ||
        (a.static.kind === 'grantActivatedAbilitiesOfLinkedExile' &&
          a.static.yourGraveyard !== true &&
          a.static.allGraveyards !== true &&
          a.static.onBattlefield !== true &&
          a.static.withCounter === undefined))) ||
    // Chrome Mox (CR 607.2a): "{T}: Add one mana of any of the exiled card's colors" reads the colors of the cards the permanent exiled.
    (a.kind === 'mana' && JSON.stringify(a.production).includes('"exiledWithSource":true')) ||
    ((a.kind === 'triggered' || a.kind === 'activated') &&
      (choosesFromLinkedExile(a.effect) ||
        // Extraplanar Lens (CR 607.2a): the trigger names the exiled card's name.
        (a.kind === 'triggered' &&
          JSON.stringify(a.trigger).includes('"sameNameAsLinkedExile":true')) ||
        // Lorehold group 2 (CR 607.2a): "Choose target card exiled with ~": a target slot of the cards the permanent exiled.
        JSON.stringify(a.targets ?? null).includes('"exiledWithSource":true') ||
        // Azor's Gateway (CR 607.2a): "If cards with five or more different mana values are exiled with ~, ...": the ability that exiles reads the cards too.
        JSON.stringify(a.effect ?? null).includes('"exiledWithSource":true') ||
        // Shelob, Dread Weaver (CR 607.2a): "Put a creature card exiled with ~ into its owner's graveyard" as a cost reads the cards the permanent exiled.
        (a.kind === 'activated' &&
          JSON.stringify(a.cost ?? null).includes('"putLinkedExileInGraveyard"'))))
      ? [i]
      : [],
  );
  // Tibalt, Cosmic Impostor (CR 607.2a, 114.4): the emblem the face makes as it enters reads the cards the face exiled with its linked abilities, whichever of them exiled: every
  // triggered or activated ability of the face that exiles remembers what it exiles (`linkedEffect`), for the permanent and for its emblem.
  const emblemReaders = abilities.flatMap((a, i) =>
    a.kind === 'replacement' &&
    a.replacement.kind === 'asEntersEmblem' &&
    a.replacement.abilities.some(
      (inner) => inner.kind === 'static' && inner.static.kind === 'playFromLinkedExile',
    )
      ? [i]
      : [],
  );
  if (emblemReaders.length > 0) {
    const emblemExilers = abilities.flatMap((a, i) =>
      (a.kind === 'triggered' || a.kind === 'activated') && exilesIn(a.effect) > 0 ? [i] : [],
    );
    // An emblem that reads nothing is refused as a whole, never half read.
    if (emblemExilers.length === 0) {
      return {
        abilities: abilities.filter((_, i) => !emblemReaders.includes(i)),
        refused: emblemReaders,
      };
    }
    return {
      abilities: abilities.map((a, i) =>
        emblemExilers.includes(i) && (a.kind === 'triggered' || a.kind === 'activated')
          ? { ...a, effect: linkedEffect(a.effect) }
          : a,
      ),
      refused: [],
    };
  }
  if (readers.length === 0) return { abilities: [...abilities], refused: [] };
  // The additional cost exiles and links the cards, and no ability of the face exiles: the readers read what the cost exiled.
  if (
    costExiles &&
    !abilities.some(
      (a) => (a.kind === 'triggered' || a.kind === 'activated') && exilesIn(a.effect) > 0,
    ) &&
    !abilities.some((a) => a.kind === 'replacement' && a.replacement.kind === 'wouldDie')
  ) {
    return { abilities: [...abilities], refused: [] };
  }
  // Share the Spoils (CR 607.2a): "When they do, exile the top card of their library" of the permission itself is lowered already linked: it is the permission's own part, not another
  // ability that exiles with the permanent, so it does not count as an exiler to link or to tell apart.
  const exilers = abilities.flatMap((a, i) =>
    (a.kind === 'triggered' || a.kind === 'activated') &&
    exilesIn(a.effect) > 0 &&
    // Expert-Level Safe (CR 607.2a): a face-down exile lowered already linked remembers its cards itself: it is no exile left to link.
    linkedFaceDownExilesIn(a.effect) === 0 &&
    !(
      a.kind === 'triggered' &&
      a.trigger.kind === 'playsCard' &&
      a.trigger.fromLinkedExile === true
    )
      ? [i]
      : [],
  );
  // The Darkness Crystal (CR 607.2a): "If a nontoken creature an opponent controls would die, instead exile it ...": the replacement is what exiles, and the card it exiled is
  // what "exiled with ~" names. It is the one exiler of the face when no triggered or activated ability exiles.
  const replacers = abilities.flatMap((a, i) =>
    a.kind === 'replacement' && a.replacement.kind === 'wouldDie' ? [i] : [],
  );
  if (exilers.length === 0 && replacers.length === 1 && readers.length === 1) {
    return {
      abilities: abilities.map((a, i) =>
        i === replacers[0] && a.kind === 'replacement' && a.replacement.kind === 'wouldDie'
          ? { ...a, replacement: { ...a.replacement, linkExiled: true as const } }
          : a,
      ),
      refused: [],
    };
  }
  // Valgavoth (CR 607.2a): the replacement that exiles the cards "you didn't control" remembers them with the permanent itself, so the readers keep it when nothing else exiles.
  if (
    exilers.length === 0 &&
    abilities.some(
      (a) =>
        a.kind === 'replacement' && a.replacement.kind === 'exileLinkedInsteadOfOpponentGraveyard',
    )
  ) {
    return { abilities: [...abilities], refused: [] };
  }
  // Shared Fate (CR 607.2a): the draw replacement exiles the cards with the permanent itself (the engine remembers them), so the readers keep it.
  if (
    exilers.length === 0 &&
    replacers.length === 0 &&
    abilities.some(
      (a) => a.kind === 'replacement' && a.replacement.kind === 'drawExileFromOpponent',
    )
  ) {
    return { abilities: [...abilities], refused: [] };
  }
  // Expert-Level Safe (CR 607.2a): the abilities that exile face down are linked already; with no other exile to link, the readers keep them.
  if (
    exilers.length === 0 &&
    replacers.length === 0 &&
    abilities.some(
      (a) =>
        (a.kind === 'triggered' || a.kind === 'activated') && linkedFaceDownExilesIn(a.effect) > 0,
    )
  ) {
    return { abilities: [...abilities], refused: [] };
  }
  const [only] = exilers;
  const one = only !== undefined ? abilities[only] : undefined;
  // Hazel's Brewmaster (CR 603.2c, 607.2a): "Whenever this creature enters or attacks, exile up to one target card from a graveyard ...": one ability of the text, which the lowering makes an
  // ability of the engine for each event. The exilers are that one ability when they are triggered abilities that differ in their event only.
  const sameAbility = (a: Ability, b: Ability | undefined): boolean => {
    if (a.kind !== 'triggered' || b?.kind !== 'triggered') return false;
    const { trigger: _a, ...restA } = a;
    const { trigger: _b, ...restB } = b;
    void _a;
    void _b;
    return JSON.stringify(restA) === JSON.stringify(restB);
  };
  const oneText =
    one !== undefined &&
    exilers.every((i) => {
      const a = abilities[i];
      return a !== undefined && sameAbility(a, one);
    });
  // Shelob, Dread Weaver: several abilities may read the cards the one exile ability remembers.
  const linkable =
    readers.length >= 1 &&
    replacers.length === 0 &&
    exilers.length >= 1 &&
    (exilers.length === 1 || oneText) &&
    one !== undefined &&
    (one.kind === 'triggered' || one.kind === 'activated') &&
    (exilesIn(one.effect) === 1 || exilesOnlyOwnGraveyardCards(one.effect));
  if (!linkable) {
    // A cast of the exiled cards ("Cast any number of cards exiled with ~") is no reader when nothing else on the face is: Hideaway, Forger's Foundry and a Saga link their cards
    // elsewhere, and what this pass cannot link is left as it is, never refused for a read it did not make.
    const strong = readers.filter((i) => {
      const a = abilities[i];
      return !(
        (a?.kind === 'triggered' || a?.kind === 'activated') &&
        !choosesFromLinkedExile(a.effect, false) &&
        !JSON.stringify(a.targets ?? null).includes('"exiledWithSource":true') &&
        !JSON.stringify(a.kind === 'activated' ? (a.cost ?? null) : null).includes(
          '"putLinkedExileInGraveyard"',
        )
      );
    });
    if (strong.length === 0) return { abilities: [...abilities], refused: [] };
    return { abilities: abilities.filter((_, i) => !readers.includes(i)), refused: readers };
  }
  return {
    abilities: abilities.map((a, i) =>
      exilers.includes(i) && (a.kind === 'triggered' || a.kind === 'activated')
        ? { ...a, effect: linkedEffect(a.effect) }
        : a,
    ),
    refused: [],
  };
}
