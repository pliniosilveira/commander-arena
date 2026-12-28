/**
 * A token that asks a question as it is created: "As this enters, choose a creature type / a color" (CR 614.12: "An effect creates a token that's
 * a copy of Voice of All. As that token is created, the token's controller chooses a color for it", D-100), and, as D-185 adds, the questions of
 * devour (CR 702.82a) and riot (CR 702.136a), which a permanent applies as it enters. Such a token is made by one `enterToken` instruction each,
 * so that the resolution can stop for the question and go on with the answer, like a permanent that enters from a card (`zones.ts`). A token that
 * asks nothing is created at once (`tokens.ts`). A copy that Encore makes (CR 702.141a) is made the same way, and is then bound to the opponent it
 * was made for (`rules/encore.ts`).
 */

import type { TokenDefinition } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getSeat, loseLifeBy } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { attachEntered, canEnterAttached } from './attach';
import { optionsFor } from './chosen';
import { asOneEvent } from './counter-together';
import { type OrderFlow, quietFlow } from './damage-order';
import { nextPlayerToChoose } from './each-player-choice';
import { bindEncoreToken } from './encore';
import {
  entersChoice,
  entersColorExcept,
  entersCopyOf,
  entersOptions,
  entersPayment,
  entersReveal,
  entersTapped,
  lifeOf,
} from './enters';
import { becomeChosenAsItEnters, becomeGroupCreatureAsItEnters } from './enters-become';
import { becomeCopyAsItEnters, copyCandidates } from './enters-copy';
import {
  devourCandidates,
  devourDecision,
  devourOf,
  devourQualityOf,
  entryQuestion,
  entryQuestionCount,
  keywordEntryCounters,
  riotGivesHaste,
  withGrantedReadAhead,
} from './enters-keywords';
import {
  entersRemoveCountersOf,
  removeAllCountersAsEntering,
  removeCountersCandidates,
  removeCountersDecision,
} from './enters-remove-counters';
import { canReveal, revealChoices, revealEvents, revealQuestion } from './enters-reveal';
import { entersTurnFaceDownOf, turnDownCandidates } from './enters-turn-face-down';
import { lifeLossIsLocked } from './player-lock';
import { matchesFilter } from './select';
import { done, type StepOutcome } from './step-outcome';
import { tokenControllerOf } from './token-control';
import { settleTokens } from './token-replacement';
import { hypotheticalToken, makeTokens } from './tokens';
import { turnFaceDownAll } from './turn-face-down';
import { sacrificeForDevour } from './zones';

type EnterToken = Extract<Instruction, { kind: 'enterToken' }>;

/** The abilities a token is read with as it enters: its own, with read ahead when a permanent gives it (CR 702.155a, 614.12). */
function tokenEntryAbilities(state: GameState, seat: SeatId, definition: TokenDefinition) {
  return withGrantedReadAhead(state, definition.abilities, hypotheticalToken(seat, definition));
}

/**
 * Whether a token with `definition`, created for `seat`, asks a question as it enters: a choice, riot (its own or a permanent's on the battlefield
 * gives it) or devour with a creature to sacrifice.
 */
export function tokenAsks(state: GameState, seat: SeatId, definition: TokenDefinition): boolean {
  return (
    auraEnchantFilter(definition) !== null ||
    entersChoice(tokenEntryAbilities(state, seat, definition)) !== null ||
    // D-225 (CR 614.12, 707.9): a token that is a copy of a permanent that may enter as a copy of a creature asks which, when there is one.
    tokenCopyCandidates(state, seat, definition, null).length > 0 ||
    // D-211 (CR 614.12): a token that is a copy of a shock land or of a land that asks for a card to reveal asks as a permanent does.
    entersPayment(definition.abilities) !== null ||
    entersReveal(definition.abilities) !== null ||
    entryQuestionCount(state, definition.abilities, hypotheticalToken(seat, definition)) > 0 ||
    (devourOf(definition.abilities) > 0 &&
      devourCandidates(state, seat, devourQualityOf(definition.abilities)).length > 0) ||
    removesCounters(state, seat, definition) ||
    // Ixidron (CR 614.12, 708.2a): a token with "As this enters, turn all other nontoken creatures face down" asks nothing, but goes the same way: they are turned down as the token is made.
    entersTurnFaceDownOf(definition.abilities) !== null
  );
}

/** Sin, Unending Cataclysm (CR 614.12): the token's definition removes counters as it enters, and there is a permanent to remove them from (or it removes them from all). */
function removesCounters(state: GameState, seat: SeatId, definition: TokenDefinition): boolean {
  const rule = entersRemoveCountersOf(definition.abilities);
  return (
    rule !== null &&
    // "Remove all counters from all permanents" (Thief of Blood) asks nothing, but goes the same way: the counters come off as the token is made.
    (rule.all ||
      removeCountersCandidates(state, seat, rule.filter, hypotheticalToken(seat, definition).id)
        .length > 0)
  );
}

/** CR 303.4a, 702.5a (D-668): the enchant filter of a token that is an Aura (a copy of one), or null. */
function auraEnchantFilter(definition: TokenDefinition) {
  if (!definition.subtypes.includes('Aura')) return null;
  for (const a of definition.abilities) {
    if (a.kind === 'keyword' && a.keyword.kind === 'enchant') return a.keyword.filter;
  }
  return null;
}

/**
 * CR 303.4f, 303.4g, 303.4i (issue 89): whether the Aura token with `definition` created for `seat` can enter attached to `host`, the object the effect names: one it could
 * legally be attached to as that token (`canEnterAttached`: its enchant ability and protection count, hexproof and shroud do not, CR 303.4c).
 */
export function auraTokenCanEnterAttached(
  state: GameState,
  seat: SeatId,
  definition: TokenDefinition,
  host: ObjectId,
): boolean {
  const obj = state.objects[host];
  return (
    auraEnchantFilter(definition) !== null &&
    obj !== undefined &&
    canEnterAttached(state, hypotheticalToken(seat, definition), obj, seat)
  );
}

/** The permanents a token with `definition` may become a copy of as it is created (CR 614.12, 707.9: "As this enters, you may have it become a copy of ..."); none when it has no such ability. */
function tokenCopyCandidates(
  state: GameState,
  seat: SeatId,
  definition: TokenDefinition,
  source: ObjectId | null,
): readonly ObjectId[] {
  const rule = entersCopyOf(definition.abilities);
  // The Mimeoplasm's two cards exiled from graveyards are asked of a card as it enters, not of a token (`docs/ROADMAP.md`): a token that is a copy of it enters as itself.
  return rule === null || rule.exileTwoFromGraveyards !== undefined
    ? []
    : copyCandidates(state, seat, rule, source, true);
}

/** The instructions that create `count` tokens for `seat`, when the definition asks a question. */
export function enterTokenInstructions(
  seat: SeatId,
  definition: TokenDefinition,
  count: number,
  tapped = false,
  settled = false,
  /** Crafty Cutpurse (CR 111.2): the player who creates the token and owns it when `seat`, who controls it, is another. */
  owner: SeatId = seat,
): EnterToken[] {
  return Array.from({ length: Math.max(count, 0) }, () => ({
    kind: 'enterToken' as const,
    seat,
    ...(owner === seat ? {} : { owner }),
    definition,
    chosen: null,
    ...(tapped ? { tapped: true as const } : {}),
    ...(settled ? { settled: true as const } : {}),
  }));
}

/** Asks the question, or creates the token with the answer (CR 614.12a: the choice comes first). */
export function runEnterToken(
  state: GameState,
  res: ResolutionContext,
  instruction: EnterToken,
  flow: OrderFlow = quietFlow(),
): StepOutcome {
  const { chosen } = instruction;
  const creator = instruction.seat;
  // CR 614.1a, 111.2 (Crafty Cutpurse): a token whose event nothing settled yet is created for the player an effect of the game makes its controller; a settled one is already theirs.
  const seat = instruction.settled === true ? creator : tokenControllerOf(state, creator);
  // D-221 (CR 616.1, 616.1g): a token whose event nothing settled yet (Encore's copy) first has the replacement effects of its creation applied, the player
  // choosing their order; the tokens that come out are then made by one settled instruction each, in place of this one.
  if (instruction.settled !== true) {
    const settled = settleTokens(
      state,
      seat,
      res.source,
      [{ definition: instruction.definition, count: 1, original: true }],
      flow,
    );
    if (settled.kind === 'asked') return { state, events: [], front: [], needs: settled.decision };
    const made = settled.parts.flatMap((part) =>
      enterTokenInstructions(
        seat,
        part.definition,
        part.count,
        part.original && instruction.tapped === true,
        true,
        creator,
      ).map((one) =>
        part.original && instruction.encoreFor !== undefined
          ? { ...one, encoreFor: instruction.encoreFor }
          : one,
      ),
    );
    return done(state, [], made);
  }
  const { definition } = instruction;
  // CR 614.12, 616.1c, 707.9 (D-225): "As this enters, you may have it become a copy of any creature on the battlefield": the first question a token asks,
  // answered with `entersCopy` of the resolution (none is a legal answer: "you may"). The token is made a copy once it exists.
  const copyRule = entersCopyOf(definition.abilities);
  const copyLegal = tokenCopyCandidates(state, seat, definition, res.object);
  if (copyRule !== null && copyLegal.length > 0 && res.entersCopy === undefined) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat,
        source: res.object,
        subject: res.object,
        purpose: 'entersCopy',
        ...(copyRule.exchangeTextBox === true ? { exchangeText: true as const } : {}),
        min: copyRule.optional === true ? 0 : 1,
        max: 1,
        legal: [...copyLegal],
      },
    };
  }
  const entryAbilities = tokenEntryAbilities(state, seat, definition);
  const what = entersChoice(entryAbilities);
  const asked = (decision: NewDecision): StepOutcome => ({
    state,
    events: [],
    front: [],
    needs: decision,
  });
  // "Each player chooses war or peace": asked until every player has answered.
  const chooser = what === 'eachPlayerOption' ? nextPlayerToChoose(state, chosen) : undefined;
  if (what !== null && (what === 'eachPlayerOption' ? chooser !== undefined : chosen === null)) {
    return asked({
      kind: 'chooseOption',
      seat: chooser ?? seat,
      purpose: what,
      options: optionsFor(
        what,
        entersOptions(entryAbilities),
        entersColorExcept(definition.abilities),
        lifeLossIsLocked(state, seat) ? 0 : getSeat(state, seat).life,
        { state, seat: chooser ?? seat },
      ),
      // Nothing exists yet: the question is about the token that the resolving spell or ability makes.
      source: res.object,
      sourceName: definition.name,
      sourceOracleText: definition.oracleText,
    });
  }
  // CR 614.12, 614.1c (D-211): "As this enters, you may pay 2 life. If you don't, it enters tapped" and "you may reveal a Mountain or Plains card from your hand":
  // the question of a land a token copies, asked of the player who creates it before the token exists; the answer is `entersPaid` of the resolution.
  const payment = entersPayment(definition.abilities);
  const reveal = revealQuestion(state, seat, entersReveal(definition.abilities), res.object);
  const alreadyTapped =
    instruction.tapped === true ||
    entersTapped(state, definition.abilities, { controller: seat, source: res.object });
  const answered = res.entersPaid ?? null;
  if (!alreadyTapped && answered === null) {
    if (reveal !== null && canReveal(state, seat, reveal, res.object)) {
      return asked({
        kind: 'confirmOptional',
        seat,
        source: res.object,
        sourceName: definition.name,
        sourceOracleText: definition.oracleText,
        reveal: {
          words: reveal.words,
          ...(reveal.fromBattlefield === true ? { behold: true as const } : {}),
        },
      });
    }
    if (
      payment !== null &&
      (lifeOf(payment) <= 0 ||
        (!lifeLossIsLocked(state, seat) && getSeat(state, seat).life >= lifeOf(payment)))
    ) {
      return asked({
        kind: 'confirmOptional',
        seat,
        source: res.object,
        sourceName: definition.name,
        sourceOracleText: definition.oracleText,
        cost: payment,
      });
    }
  }
  let afterPay = state;
  const payEvents: GameEvent[] = [];
  let tappedByQuestion = false;
  if (!alreadyTapped && (reveal !== null || payment !== null)) {
    const askedReveal = reveal !== null && canReveal(state, seat, reveal, res.object);
    const askedPay =
      payment !== null &&
      (lifeOf(payment) <= 0 ||
        (!lifeLossIsLocked(state, seat) && getSeat(state, seat).life >= lifeOf(payment))) &&
      !askedReveal;
    if (answered === true && askedReveal && reveal !== null) {
      // D-225 (CR 701.20a): with more than one card to reveal the player chooses which.
      if (
        revealChoices(state, seat, reveal, res.object).length > 1 &&
        instruction.revealed === undefined
      ) {
        return asked({
          kind: 'chooseCards',
          seat,
          source: res.object,
          purpose: 'reveal',
          zone: 'hand',
          legal: [...revealChoices(state, seat, reveal, res.object)],
          min: 1,
          max: 1,
          reveal: true,
          prompt: `Reveal ${reveal.words} from your hand for ${definition.name}.`,
        });
      }
      payEvents.push(...revealEvents(state, seat, reveal, res.object, instruction.revealed));
    } else if (answered === true && askedPay && payment !== null) {
      const had = getSeat(state, seat).life;
      afterPay = loseLifeBy(state, seat, lifeOf(payment));
      payEvents.push({ kind: 'lifeChanged', seat, from: had, to: had - lifeOf(payment) });
    } else {
      // "If you don't, it enters tapped": also when nothing could be revealed or paid.
      tappedByQuestion = true;
    }
  }
  // CR 702.136a, 702.136b (D-185), CR 702.98a: riot and unleash ask once for each instance.
  const riotAnswers = instruction.riot ?? [];
  const entryAsk = entryQuestion(
    state,
    definition.abilities,
    hypotheticalToken(seat, definition),
    { seat, source: res.object, name: definition.name, text: definition.oracleText },
    riotAnswers,
  );
  if (entryAsk !== null) return asked(entryAsk);
  // CR 303.4f, 303.4g (D-668): a token that is an Aura enters under no spell, so its controller chooses what it enchants as it enters, among the permanents its enchant ability
  // allows; with none it does not enter (a token cannot stay in a zone it was never in). The one chosen is attached once the token exists.
  const enchant = auraEnchantFilter(definition);
  let host = instruction.host ?? null;
  if (enchant !== null && host === null) {
    const hosts = state.battlefield.filter((id) => {
      const obj = state.objects[id];
      return (
        obj !== undefined &&
        matchesFilter(
          state,
          obj,
          { ...enchant, zone: 'battlefield' },
          { controller: seat, source: res.object },
        )
      );
    });
    if (hosts.length === 0) return done(state);
    const only = hosts.length === 1 ? hosts[0] : undefined;
    if (only === undefined) {
      return asked({
        kind: 'choosePermanent',
        seat,
        source: res.object,
        purpose: 'auraHost',
        subject: res.object,
        min: 1,
        max: 1,
        legal: hosts,
      });
    }
    host = only;
  }
  // CR 702.82a (D-185): "you may sacrifice any number of creatures", the last question; none is asked when there is nothing to sacrifice.
  let devoured = instruction.devoured ?? null;
  if (devourOf(definition.abilities) > 0 && devoured === null) {
    const quality = devourQualityOf(definition.abilities);
    const legal = devourCandidates(state, seat, quality);
    if (legal.length > 0) return asked(devourDecision(seat, res.object, legal, quality));
    devoured = [];
  }
  // Sin, Unending Cataclysm (CR 614.12, 122.1): "As this enters, remove all counters from any number of ...", the last question, asked only when a permanent has a counter to lose.
  let removed = instruction.removed ?? null;
  const removeRule = entersRemoveCountersOf(definition.abilities);
  if (removeRule !== null && removed === null) {
    const legal = removeCountersCandidates(
      state,
      seat,
      removeRule.filter,
      hypotheticalToken(seat, definition).id,
    );
    // Thief of Blood (CR 614.12): "remove all counters from all permanents" asks nothing.
    if (removeRule.all) removed = legal;
    else if (legal.length > 0) return asked(removeCountersDecision(seat, res.object, legal));
    else removed = [];
  }
  // CR 119.4, 614.12 (pay any amount of life): the life the token's controller chose to pay is lost as the token enters.
  if (what === 'lifePaid' && (chosen?.lifePaid ?? 0) > 0) {
    const had = getSeat(afterPay, seat).life;
    const paid = chosen?.lifePaid ?? 0;
    afterPay = loseLifeBy(afterPay, seat, paid);
    payEvents.push({ kind: 'lifeChanged', seat, from: had, to: had - paid });
  }
  const sacrificed = sacrificeForDevour(afterPay, devoured ?? [], seat);
  const stripped = removeAllCountersAsEntering(sacrificed.state, removed ?? []);
  payEvents.push(...stripped.events);
  // Ixidron (CR 614.12, 708.2a): "As this enters, turn all other nontoken creatures face down", before the token is on the battlefield.
  const turnDown = entersTurnFaceDownOf(definition.abilities);
  const turnedDown =
    turnDown === null
      ? null
      : turnFaceDownAll(
          stripped.state,
          turnDownCandidates(
            stripped.state,
            seat,
            turnDown,
            hypotheticalToken(seat, definition).id,
          ),
        );
  if (turnedDown !== null) payEvents.push(...turnedDown.events);
  const made = makeTokens(
    turnedDown?.state ?? stripped.state,
    seat,
    definition,
    1,
    chosen ?? undefined,
    instruction.tapped === true || tappedByQuestion,
    {
      counters: keywordEntryCounters(definition.abilities, riotAnswers, sacrificed.count),
      haste: riotGivesHaste(riotAnswers),
      removed: stripped.count,
    },
    instruction.owner ?? seat,
  );
  // D-139: a token that asked is one more of what `moved` names after a `createToken` effect.
  const created = made.events.flatMap((e) => (e.kind === 'tokenCreated' ? [e.object] : []));
  // CR 707.9 (D-225): the token enters as a copy of the permanent chosen, so what triggers as it enters sees the copy.
  let copied = made.state;
  const copyEvents: GameEvent[] = [];
  const copiedFrom = res.entersCopy ?? null;
  const [token] = created;
  if (copyRule !== null && copiedFrom !== null && token !== undefined) {
    const became = becomeCopyAsItEnters(
      copied,
      token,
      copyRule,
      copiedFrom,
      seat,
      instruction.embalmed === true,
    );
    copied = became.state;
    copyEvents.push(...became.events, ...became.counterEvents);
  }
  // CR 614.12a, 613.2a, 707.2 (Corrupted Shapeshifter): the token becomes what was chosen as it entered, after the copy effect it may enter with.
  if (token !== undefined) copied = becomeChosenAsItEnters(copied, token);
  // CR 614.12, 613.2a (Displaced Dinosaurs): a token that is a historic permanent enters as the creature too.
  if (token !== undefined) copied = becomeGroupCreatureAsItEnters(copied, token);
  // CR 303.4f (D-668): the Aura token enters attached to the permanent chosen.
  let hostEvents: GameEvent[] = [];
  if (host !== null && token !== undefined) {
    const attached = attachEntered(copied, token, host);
    copied = attached.state;
    hostEvents = attached.events;
  }
  // CR 702.141a (D-185): a copy Encore made is required to attack its opponent, has haste and is sacrificed at the next end step.
  const bound =
    instruction.encoreFor === undefined
      ? copied
      : created.reduce(
          (s, id) => bindEncoreToken(s, id, seat, instruction.encoreFor as SeatId),
          copied,
        );
  return {
    ...done(bound, [
      ...payEvents,
      ...sacrificed.events,
      // CR 614.1c, 603.2c: the counters it enters with, those of the copy it enters as included, are put at once.
      ...asOneEvent([...made.events, ...copyEvents]),
      ...hostEvents,
    ]),
    lastMoved: [...(res.lastMoved ?? []), ...created],
    performed: created.length,
  };
}
