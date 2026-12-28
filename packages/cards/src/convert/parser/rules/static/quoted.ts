/**
 * A granted ability in quotes, read as an ability of its own (stage P34, D-152, CR 613.1f, 604.1): `has "Whenever ~ attacks, it deals 7 damage
 * to target creature defending player controls."`, `"{R}: Dragons you control get +1/+0 until end of turn."`. The text inside the quotes is a
 * whole ability, so it is segmented and read by the same phrase rules as the ability of a card (the nested IR is bound and lowered with the
 * static ability that grants it). Only an activated or a triggered ability is read here; a mana ability is `QUOTED_MANA`, and any other quoted text
 * stays text that is not read (`grantQuoted`).
 */
import { fail, type ParseContext, type ParseResult, type Parser, pattern } from '../../combinators';
import type { IrQuotedAbility, IrStaticEffect } from '../../ir/types';
import { parseAbility } from '../../parse-ability';
import { segment } from '../../segment';

/**
 * A quote inside the quote ("... create a 2/2 red Dragon creature token with flying and '{R}: ~ gets +1/+0 until end of turn.'"), stage P35 (D-176): the
 * single quotes that open and close an ability are read as double quotes, one for one, so the text keeps its length and its offsets. The opening one
 * follows a space and starts an ability ("and '{R}: ...'"), the closing one follows the period of its ability and ends the text; an apostrophe
 * anywhere else is left as it is.
 */
function nestedQuotes(inner: string): string {
  if (!/\.['’]$/u.test(inner)) return inner;
  const open = /(^|\s)(['‘])(?=\S)/u.exec(inner);
  if (open === null) return inner;
  const at = open.index + (open[1] ?? '').length;
  return `${inner.slice(0, at)}"${inner.slice(at + 1, -1)}"`;
}

export interface QuotedOptions {
  /** A mana ability is read too (the ability of a token: "Sacrifice ~: Add {C}."); a granted one is `QUOTED_MANA`'s. */
  readonly mana: boolean;
  /**
   * The name of the token the ability belongs to when it has one of its own ("Smaug ... \"When Smaug dies, ...\"", stage P45, D-197): the name inside
   * the quotes is the token itself, as `~` is for the card, so it is read as `~`.
   */
  readonly self?: string;
  /**
   * A static ability is read too (stage P47, D-201): the ability of an emblem, `"Creatures you control get +2/+2 and have flying."`; a granted ability
   * and a token's are activated or triggered.
   */
  readonly statics?: boolean;
  /**
   * The ability's text in the quotes carries no period ("with \"{T}, Sacrifice this artifact: Add one mana of any color\" and loses ..."): the period is added before the
   * text is read as an ability of its own.
   */
  readonly unpunctuated?: boolean;
  /**
   * The quotes may be single ones ("You get an emblem with 'You may activate ... cast an instant.'", the emblem of an ability granted in double quotes): the opening one is read at
   * `pos`, the closing one is the first that follows a period and no letter follows, so an apostrophe inside the ability is left as it is.
   */
  readonly singleQuotes?: boolean;
  /**
   * A replacement ability is read too (Printlifter Ooze, CR 614.1c, 122.6, 111.4): the token's own "~ enters with X +1/+1 counters on it, where X is ...", which the lowering
   * of a token accepts only as that replacement.
   */
  readonly replacements?: boolean;
}

/**
 * An ability in quotes at `pos`, read with the phrase rules as an ability of its own: `"When ~ dies, you gain 1 life."`. The text inside ends with
 * its period, or with the quote of an ability inside it. Only an activated or a triggered ability is read, a mana ability when `mana`. The IR is
 * left for the binding pass and the lowering, as for a granted ability.
 */
export function readQuotedAbility(
  ctx: ParseContext,
  pos: number,
  options: QuotedOptions,
): ParseResult<IrQuotedAbility> {
  const open = pattern(options.singleQuotes === true ? /["“'‘]/u : /["“]/u)(ctx, pos);
  if (!open.ok) return open;
  const rest = ctx.text.slice(open.pos);
  // A single quote closes only after the period of its ability, with no letter after it ("'... on any player's turn ... cast an instant.'"): an apostrophe inside a word is not a quote.
  const single = /['‘]/u.test(ctx.text.charAt(pos));
  const close = single ? /\.(['’])(?!\p{L})/u.exec(rest) : /["”]/u.exec(rest);
  if (close === null) return fail(ctx, pos);
  const closeAt = single ? close.index + 1 : close.index;
  const named = rest.slice(0, closeAt);
  const written = nestedQuotes(
    options.self === undefined ? named : named.split(options.self).join('~'),
  );
  // American punctuation (stage P49, D-206): a quoted ability that is not the end of the sentence ends with the comma that follows it, inside the
  // quotes: `has "Whenever ~ attacks, you gain 1 life," and is a Cleric` (White Mage's Staff). The ability is the text with its period.
  const punctuated = /[^,],$/u.test(written) ? `${written.slice(0, -1)}.` : written;
  const inner =
    options.unpunctuated === true && !/\.["”]?$/u.test(punctuated) ? `${punctuated}.` : punctuated;
  // An ability ends with its period, inside the quotes (or inside the quote of the ability it ends with).
  if (!/\.["”]?$/u.test(inner) || inner.includes('\n')) return fail(ctx, pos);
  const outcome = parseAbility(segment(inner, 'permanent'), ctx.rules);
  if (!outcome.ok) return fail(ctx, pos);
  const [ability, ...more] = outcome.abilities;
  if (ability === undefined || more.length > 0) return fail(ctx, pos);
  if (
    ability.kind !== 'activated' &&
    ability.kind !== 'triggered' &&
    !(options.statics === true && ability.kind === 'static') &&
    !(options.replacements === true && ability.kind === 'replacement')
  ) {
    return fail(ctx, pos);
  }
  // A granted mana ability is `QUOTED_MANA`'s, and the ones it does not read (a rider, a restriction) stay text the engine is not asked to give.
  const makesMana =
    ability.kind === 'activated' &&
    ability.body.sentences.some((sentence) => sentence.clauses.some((c) => c.verb === 'addMana'));
  if (makesMana && !options.mana) return fail(ctx, pos);
  const end = open.pos + closeAt;
  const quoted: IrQuotedAbility = {
    kind: 'quoted',
    ability,
    span: { start: open.pos, end },
    rule: 'static.quoted-ability',
    text: named,
  };
  return { ok: true, value: quoted, pos: end + 1 };
}

export const QUOTED_ABILITY: Parser<readonly IrStaticEffect[]> = (ctx, pos) => {
  const plain = readQuotedAbility(ctx, pos, { mana: false });
  // Ichormoon Gauntlet: the first of two quoted abilities joined with "and" has no period of its own (`"[0]: Proliferate" and "[−12]: ..."`).
  const first = plain.ok ? plain : readQuotedAbility(ctx, pos, { mana: false, unpunctuated: true });
  const read =
    !plain.ok && first.ok && !/^ and ["“]/u.test(ctx.text.slice(first.pos)) ? plain : first;
  if (!read.ok) return read;
  return { ok: true, value: [{ kind: 'grantAbility', ability: read.value }], pos: read.pos };
};

/**
 * "... and \"Prevent all damage that would be dealt to this creature.\"" (Caduceus, Staff of Hermes; CR 613.1f, 615.1): the permanent given the ability has a static ability of its own
 * that prevents the damage, so it is gone if that creature loses all abilities. Only that prevention, with no condition, is read as a granted static ability.
 */
export const QUOTED_PREVENTION: Parser<readonly IrStaticEffect[]> = (ctx, pos) => {
  const read = readQuotedAbility(ctx, pos, { mana: false, statics: true });
  if (!read.ok) return read;
  const inner = read.value.ability;
  if (inner.kind !== 'static' || inner.statement.condition !== undefined) return fail(ctx, pos);
  const [effect, ...more] = inner.statement.effects;
  if (effect?.kind !== 'preventDamageToThis' || more.length > 0) return fail(ctx, pos);
  return { ok: true, value: [{ kind: 'grantAbility', ability: read.value }], pos: read.pos };
};

/**
 * An ability in quotes that a token has (stage P35, D-176, CR 111.4): an activated, a mana or a triggered ability, the quote inside a quote
 * included. Read for the description of a token ("with \"...\"") and for the sentence after it ("It has \"...\"").
 */
export const TOKEN_QUOTED_ABILITY: Parser<IrQuotedAbility> = (ctx, pos) =>
  readQuotedAbility(ctx, pos, { mana: true, replacements: true });

/**
 * The ability of a token in quotes for a token with no name of its own, or a supported static token ability: the crew bonus, "~ can't block", "Creatures you control attack each combat if able." (CR 508.1d),
 * or a bonus counted for the token itself ("~ gets +1/+0 for each other Illusion you control.", CR 611.3a).
 */
export const TOKEN_QUOTED_ABILITY_OR_CREW_BONUS: Parser<IrQuotedAbility> = (ctx, pos) => {
  const plain = TOKEN_QUOTED_ABILITY(ctx, pos);
  if (plain.ok) return plain;
  const withStatics = readQuotedAbility(ctx, pos, { mana: true, statics: true });
  const read = withStatics.ok
    ? withStatics
    : // Pursued Whale: the first of two quoted abilities has no period ("~ can't block" and "Creatures ... if able."); only a restriction is read that way.
      readQuotedAbility(ctx, pos, { mana: true, statics: true, unpunctuated: true });
  if (!read.ok) return read;
  const { ability } = read.value;
  if (
    ability.kind !== 'static' ||
    ability.statement.effects.length === 0 ||
    !ability.statement.effects.every(
      (e) =>
        e.kind === 'crewSaddleBonus' ||
        // CR 601.2f, 113.6 (The Eleventh Hour): "Doctor spells you cast cost {1} less to cast."
        (e.kind === 'costReduction' && withStatics.ok) ||
        // CR 615.1, 611.3a (The Girl in the Fireplace): "Prevent all damage that would be dealt to this token."
        (e.kind === 'preventDamageToThis' && withStatics.ok) ||
        // CR 611.3a, 613.1f (The Girl in the Fireplace): "Doctors you control have horsemanship.": a keyword for other permanents.
        (e.kind === 'grantKeyword' && withStatics.ok && ability.statement.subject.det !== 'self') ||
        // CR 611.3a, 613.4c (Digsite Engineer, Minn, Wily Illusionist): "~ gets +1/+1 for each artifact you control.": a bonus of the token to itself that follows the board.
        (e.kind === 'ptCount' && withStatics.ok && ability.statement.subject.det === 'self') ||
        // CR 611.3a, 613.4c (The Prydwen, Steel Flagship): "~ gets +2/+2 as long as an artifact entered the battlefield under your control this turn.": a bonus of the token to itself while a condition holds.
        (e.kind === 'pt' &&
          withStatics.ok &&
          ability.statement.subject.det === 'self' &&
          ability.statement.condition !== undefined) ||
        (e.kind === 'restriction' &&
          // Issue 171 (Exotic Pets, CR 509.1b): the token's "~ can't be blocked."
          (e.restriction === 'cantBlock' ||
            e.restriction === 'cantBeBlocked' ||
            e.restriction === 'attacksEachCombat')),
    )
  ) {
    return fail(ctx, pos);
  }
  return read;
};

/** The same for a token with a name of its own: the name inside the quotes is the token (stage P45, D-197). */
export const namedTokenQuotedAbility =
  (self: string, statics = false): Parser<IrQuotedAbility> =>
  (ctx, pos) =>
    readQuotedAbility(ctx, pos, { mana: true, self, ...(statics ? { statics: true } : {}) });
