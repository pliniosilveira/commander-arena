/**
 * The abilities a token has in quotes (stage P35, D-176, CR 111.4, 113.1): `create a 1/1 black and green Pest creature token with "When ~ dies,
 * you gain 1 life."`. The text in the quotes was read as an ability of its own (`rules/static/quoted.ts`) and is lowered like the abilities
 * of a card, as the ability of the token: `~` is the token, a mana ability, an activated one and a triggered one are the kinds read, and a
 * quote inside the quote is another token's ability, lowered the same way when that token is lowered.
 */
import type { Ability } from '@commander-arena/engine';
import { bind } from '../ir/bind';
import type { IrQuotedAbility } from '../ir/types';
import type { FeatureRef } from './features';
import { lateLowerers } from './late';
import { type LowerContext, type LowerFailure, type LowerResult, newContext } from './types';

const failure = (quoted: IrQuotedAbility, needs: readonly FeatureRef[] = []): LowerFailure => ({
  ok: false,
  needs,
  at: quoted.span,
  rule: quoted.rule,
});

/**
 * The rules text of a token that has abilities in quotes (CR 111.4): its keywords as one line ("Flying, haste"), then each quoted ability as
 * the card writes it, one to a line. The card face prints `oracleText`, and a keyword shows as a chip anyway, but an ability in quotes
 * (the death trigger of Smaug) showed nowhere. A token with no quoted ability keeps `''`: its keywords are the chips.
 *
 * The quote was read with `~` for the token ("When ~ dies"); the words say what the card prints: the name the card gives the token
 * (`named`), or else "this creature". A `~` inside a quote of the quote is another token's and stays.
 */
export function tokenRulesText(
  keywords: readonly string[],
  quoted: readonly IrQuotedAbility[],
  named: string | undefined,
): string {
  const self = named ?? 'this creature';
  const own = quoted.flatMap((q) =>
    q.text === undefined || q.text === ''
      ? []
      : [
          q.text
            .split('"')
            .map((part, i) => (i % 2 === 0 ? part.split('~').join(self) : part))
            .join('"')
            // As printed: "{R}: This creature gets +1/+0", "Sacrifice this creature: Add {C}."
            .replace(/(^|[:.] )this creature/gu, '$1This creature'),
        ],
  );
  if (own.length === 0) return '';
  const lines: string[] = [];
  if (keywords.length > 0) {
    const joined = keywords.join(', ');
    lines.push(`${joined.charAt(0).toUpperCase()}${joined.slice(1)}`);
  }
  return [...lines, ...own].join('\n');
}

/** The ability of a token, in the engine's AST; the token's types and creature types are the face the ability is read on. */
export function lowerTokenAbility(
  quoted: IrQuotedAbility,
  types: readonly string[],
  subtypes: readonly string[],
  ctx: LowerContext,
  /** An Aura or Equipment token's own static ability about what it is attached to (Preston Garvey: an ability it gives, CR 303.4, 613.1f; Moira Brown: +N/+N, CR 301.5, 613.4c). */
  attachedStatics = false,
): LowerResult<Ability> {
  const lowered = lowerTokenAbilities(quoted, types, subtypes, ctx, attachedStatics);
  if (!lowered.ok) return lowered;
  const [only, ...more] = lowered.value;
  if (only === undefined || more.length > 0) return failure(quoted);
  return { ok: true, value: only, rule: quoted.rule };
}

/**
 * The abilities one quoted text makes for a token. More than one only for an attached static of an Equipment token that says two things ("Equipped creature gets +5/+5 and has double
 * strike", Nahiri, the Lithomancer): each is one static ability about the creature it is attached to.
 */
export function lowerTokenAbilities(
  quoted: IrQuotedAbility,
  types: readonly string[],
  subtypes: readonly string[],
  ctx: LowerContext,
  attachedStatics = false,
): LowerResult<readonly Ability[]> {
  const inner = quoted.ability;
  if (
    inner.kind !== 'activated' &&
    inner.kind !== 'triggered' &&
    inner.kind !== 'static' &&
    inner.kind !== 'replacement'
  ) {
    return failure(quoted);
  }
  const bound = bind(inner, {});
  if (!bound.ok) return failure(quoted);
  const late = lateLowerers();
  if (late === null) return failure(quoted);
  const own = newContext('ability', types, subtypes, ctx.cardName);
  // Rekindling Phoenix (CR 201.2): a "named ~" inside the quotes is still the card's whole name when the text of the card says so.
  own.namedWholeName = ctx.namedWholeName;
  const lowered =
    bound.ability.kind === 'triggered'
      ? late.triggered(bound.ability, own)
      : bound.ability.kind === 'activated'
        ? late.activated(bound.ability, own)
        : bound.ability.kind === 'static'
          ? late.static(bound.ability, own)
          : bound.ability.kind === 'replacement'
            ? late.replacement(bound.ability)
            : null;
  if (lowered === null) return failure(quoted);
  if (!lowered.ok) return failure(quoted, lowered.needs);
  const [only, ...more] = lowered.value;
  if (only === undefined) return failure(quoted);
  if (more.length > 0) {
    const attached = (a: Ability): boolean =>
      a.kind === 'static' &&
      (a.static.kind === 'modifyPt' ||
        a.static.kind === 'grantKeyword' ||
        // CR 701.15a (The Rani): "gets +2/+2 and is goaded".
        a.static.kind === 'goaded') &&
      a.static.subject.kind === 'attached';
    return attachedStatics && lowered.value.every(attached)
      ? { ok: true, value: lowered.value, rule: quoted.rule }
      : failure(quoted);
  }
  // D-543 (CR 208.2a, 604.3): the static abilities a token reads are its own characteristic-defining ability of power and toughness; and (Galadriel group 3, CR 702.122a)
  // the bonus to the power it counts for a crew cost.
  if (only.kind === 'static') {
    if (
      attachedStatics &&
      (only.static.kind === 'grantAbility' || only.static.kind === 'modifyPt') &&
      only.static.subject.kind === 'attached'
    ) {
      return { ok: true, value: [only], rule: quoted.rule };
    }
    return only.static.kind === 'characteristicPt' ||
      // CR 601.2f, 113.6 (The Eleventh Hour): "Doctor spells you cast cost {1} less to cast."
      only.static.kind === 'costReduction' ||
      // CR 615.1 (The Girl in the Fireplace): "Prevent all damage that would be dealt to this token."
      only.static.kind === 'preventDamageToThis' ||
      // CR 611.3a, 613.1f (The Girl in the Fireplace): "Doctors you control have horsemanship."
      (only.static.kind === 'grantKeyword' && only.static.subject.kind === 'filter') ||
      only.static.kind === 'crewSaddleBonus' ||
      // CR 611.3a, 613.4c (Digsite Engineer, Minn, Wily Illusionist): "This token gets +1/+1 for each artifact you control.", a bonus of the token to itself.
      (only.static.kind === 'modifyPt' && only.static.subject.kind === 'this') ||
      (only.static.kind === 'restriction' &&
        (only.static.restriction === 'cantBlock' ||
          // CR 509.1b (Exotic Pets): the token's "~ can't be blocked."
          only.static.restriction === 'cantBeBlocked' ||
          // CR 508.1d (Goblin Spymaster, Pursued Whale): the token's "Creatures you control attack each combat if able."
          only.static.restriction === 'attacksEachCombat'))
      ? { ok: true, value: [only], rule: quoted.rule }
      : failure(quoted);
  }
  // CR 614.1c, 122.6: the only replacement a token reads is the one that makes it enter with counters.
  if (only.kind === 'replacement') {
    return only.replacement.kind === 'entersWithCounters'
      ? { ok: true, value: [only], rule: quoted.rule }
      : failure(quoted);
  }
  if (only.kind !== 'activated' && only.kind !== 'triggered' && only.kind !== 'mana') {
    return failure(quoted);
  }
  return { ok: true, value: [only], rule: quoted.rule };
}
