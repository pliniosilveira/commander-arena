/**
 * "Return a land you control to its owner's hand" and "You may put an artifact card from your hand onto the battlefield" as
 * instructions of a resolving effect (CR 608.2d): the controller chooses among the permanents they control that match, or (D-139)
 * among the cards they own in their hand or graveyard, with a `choosePermanent` or a `chooseCards` decision, unless no more
 * qualify than are needed. The choice then runs as ordinary move instructions, so a commander asks its owner (CR 903.9b) like any
 * other move to the hand or library.
 */
import type { ObjectFilter } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { objectsInZone, seatsInOrder, zoneList } from '../state/ops';
import type { ChosenTarget, GameState, Instruction, ResolutionContext } from '../state/types';
import { amountOf } from './amounts';
import { withAttachQuestions } from './attach-as-choose';
import { entryAttachment, withAuraEntries, withNamedHost } from './aura-entry';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { manaValueOfCost } from './mana-value';
import { successorsOf } from './melded';
import { controlledCandidates } from './sacrifice';
import { greatestAmong } from './sacrifice-choice';
import { matchesFilter, type SelectContext } from './select';
import { recordTogether } from './simultaneous';
import { done, type StepOutcome } from './step-outcome';

type ChooseMoveInstruction = Extract<Instruction, { kind: 'chooseMove' }>;

/** A choice among the cards the player owns in their hand or graveyard (D-139), not among their permanents. */
export function isCardZoneChoice(filter: ObjectFilter): boolean {
  return (
    filter.zone === 'hand' ||
    filter.zone === 'graveyard' ||
    filter.zone === 'exile' ||
    // Issue 103 (Hellkite Courser): "a commander you own from the command zone".
    filter.zone === 'command'
  );
}

/**
 * "A permanent card with equal or lesser mana value" in the ability of a trigger about a permanent (Kodama of the East Tree, CR 202.3, 603.2c): the limit is the mana value of the
 * permanent that entered, worked out as the effect starts, because the cards are asked about after this effect has ended; and the same for "with mana value less than or equal to that
 * creature's power" (Minn, Wily Illusionist). Any other filter is returned as it is.
 */
export function fixedLimit(
  state: GameState,
  filter: ObjectFilter,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): ObjectFilter {
  // CR 202.3, 603.10a, 608.2h (Next of Kin): "with lesser mana value" than the creature that died, as it last was: the limit is fixed as the effect starts, as the cards are asked about after it.
  const below = filter.manaValueBelow;
  if (
    typeof below === 'object' &&
    below.kind === 'manaValueOf' &&
    below.of.kind === 'triggerSubject'
  ) {
    return { ...filter, manaValueBelow: Math.max(0, amountOf(state, below, ctx, targets)) };
  }
  const limit = filter.manaValueAtMost;
  if (typeof limit !== 'object') return filter;
  // CR 208.1, 608.2h (Minn, Wily Illusionist): "with mana value less than or equal to that creature's power": the power of the permanent the trigger is about, as it is on the
  // battlefield or, once it has left (it died), as it last existed there.
  if (limit.kind === 'powerOf' && limit.of.kind === 'triggerSubject') {
    const id = ctx.triggerSubject;
    const live = id === undefined ? undefined : state.objects[id];
    const power =
      id === undefined
        ? null
        : live?.zone === 'battlefield'
          ? derive(state, live).power
          : (state.lki[id]?.power ?? null);
    return { ...filter, manaValueAtMost: Math.max(0, power ?? 0) };
  }
  if (limit.kind !== 'manaValueOf') return filter;
  if (limit.of.kind !== 'triggerSubject') return filter;
  return { ...filter, manaValueAtMost: Math.max(0, amountOf(state, limit, ctx, targets)) };
}

/** The cards `seat` owns in the zone the filter names that match it (`source` is what "another" excludes). */
export function cardCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId | null,
  filter: ObjectFilter,
  alsoGraveyard = false,
  triggerDamage?: number,
  among?: readonly ObjectId[],
  handOf?: SeatId,
  /** CR 608.2d, 205.3m: the creature type chosen as the spell resolves, for a filter of "the chosen type" ("cards of that type from your graveyard"). */
  chosenCreatureType?: string,
  /** CR 903.8, 408.1 (Next of Kin): "from your hand or from the command zone": the cards of the command zone too. */
  alsoCommand = false,
  /** CR 113.7a, 603.10a (Cass, Hand of Vengeance): "Aura cards that were attached to it": the permanent the trigger is about, for `attachedTo` `triggerSubject`. */
  triggerSubject?: ObjectId,
): ObjectId[] {
  // Issue 103: "mana value less than or equal to that damage" reads the damage of the event that caused the trigger.
  const ctx = {
    controller: seat,
    source,
    ...(triggerSubject === undefined ? {} : { triggerSubject }),
    ...(triggerDamage === undefined ? {} : { triggerDamage }),
    ...(chosenCreatureType === undefined
      ? {}
      : { sourceChosen: { creatureType: chosenCreatureType } }),
  };
  // CR 607.2a (D-207): "a card exiled with this artifact": the cards the permanent exiled with its linked ability that are still in exile.
  if (filter.zone === 'exile') {
    const { controller: _you, ...described } = filter;
    // `among` ("put a permanent card from among them onto the battlefield" after an exile): the cards the effect before it exiled, not the cards linked to the source.
    const linked =
      among !== undefined
        ? among
        : source === null
          ? []
          : // CR 607.2a, 603.10a, 113.7a (Bag of Devouring: "Sacrifice ~: ... Return up to X cards from among cards exiled with ~"): an ability of a permanent that left the battlefield as its cost
            // reads the link the permanent had (last-known information), as the `linkedExile` reference does.
            ((state.objects[source] ?? state.lki[source]?.object)?.linkedExile ?? []);
    return linked.filter((id) => {
      const obj = state.objects[id];
      return (
        obj?.zone === 'exile' && matchesFilter(state, obj, { ...described, zone: 'exile' }, ctx)
      );
    });
  }
  const zone =
    filter.zone === 'graveyard' ? 'graveyard' : filter.zone === 'command' ? 'command' : 'hand';
  // The zone belongs to the player ("your hand"), so whose the card is does not need saying again.
  const { controller: _you, ...described } = filter;
  // D-544: "from your hand or graveyard": the hand first, then the graveyard (the order of the words).
  const zones: readonly ('hand' | 'graveyard' | 'command')[] =
    alsoGraveyard && zone === 'hand'
      ? ['hand', 'graveyard']
      : alsoCommand && zone === 'hand'
        ? ['hand', 'command']
        : [zone];
  return zones.flatMap((z) =>
    // CR 402.3 (hands): "from defending player's hand" names the zone of another player (`handOf`); the chooser is still `seat`.
    zoneList(state, z, z === 'hand' && handOf !== undefined ? handOf : seat).filter((id) => {
      const obj = state.objects[id];
      return obj !== undefined && matchesFilter(state, obj, { ...described, zone: z }, ctx);
    }),
  );
}

/**
 * "Return a nonland permanent you own to your hand" (CR 108.3, 608.2d): the choice is among the permanents the chooser owns, whoever controls them, when the filter says
 * `ownedByYou` and names no controller.
 */
export function ownedChoice(filter: ObjectFilter): boolean {
  return filter.ownedByYou === true && filter.controller === undefined && !isCardZoneChoice(filter);
}

/** The permanents on the battlefield `seat` owns that the filter matches (CR 108.3: the owner, not the controller; `ownedByYou` reads the owner against `seat`). */
function ownedCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId | null,
  filter: ObjectFilter,
): ObjectId[] {
  const scoped: ObjectFilter = { ...filter, zone: 'battlefield' };
  return objectsInZone(state, 'battlefield').filter((id) => {
    const obj = state.objects[id];
    return obj !== undefined && matchesFilter(state, obj, scoped, { controller: seat, source });
  });
}

const WHERE: Readonly<Record<ChooseMoveInstruction['to'], string>> = {
  exile: 'into exile',
  hand: 'into your hand',
  graveyard: 'into your graveyard',
  library: 'into your library',
  battlefield: 'onto the battlefield',
  command: 'into the command zone',
};

/**
 * With no candidate nothing happens; with no more candidates than needed the engine chooses (and says so); otherwise the
 * controller chooses among them (a "may" choice always asks when there is a candidate). What moved is what a later `moved`
 * reference means (CR 400.7j), so `lastMoved` starts empty.
 */
export function runChooseMove(
  state: GameState,
  res: ResolutionContext,
  instruction: ChooseMoveInstruction,
): StepOutcome {
  // D-231: "each player exiles a card from their graveyard": the player the instruction names chooses among their own cards.
  const chooser = instruction.seat ?? res.controller;
  // Issue 102 (Tasigur): "of an opponent's choice": the cards are the chooser's, an opponent is the one asked.
  const decider = instruction.decider ?? chooser;
  // D-411 (CR 608.2c): "You may put a land card from among them into your hand" is the offer itself, so what "if you do" and "if you don't" read starts again
  // at 0 as it is made, as a `may` effect does (D-135); the card moved, if one is, is what it counts.
  // CR 608.2c: an offer ("you may exile a creature card from your graveyard. If you do, ...") starts what "if you do" reads again, as a `may` does.
  const restart =
    instruction.among === undefined &&
    instruction.optional !== true &&
    instruction.startsDid !== true
      ? {}
      : { resetPerformed: true as const };
  // CR 101.4, 701.13 (`together`): the cards a player chose are held until the last player has chosen; then each player's cards move, in the order they chose.
  const group = instruction.together;
  const hold = (objects: readonly ObjectId[], automatic: boolean): StepOutcome => {
    if (group === undefined) throw new Error('A choice with no group cannot be held');
    const held = [...group.held, { seat: chooser, cards: objects, automatic }];
    // CR 101.4 (Tempt with Immortality, ruling 2013-10-17): a choice from a graveyard is public, so the players asked later know it.
    const announced: GameEvent[] =
      group.recordBy === true && instruction.filter.zone === 'graveyard' && objects.length > 0
        ? [
            {
              kind: 'permanentsChosen',
              seat: chooser,
              source: res.object,
              objects,
              purpose: 'effect',
              automatic,
            },
          ]
        : [];
    const next = group.later[0];
    // CR 608.2d (Ghouls' Night Out): the same player chooses from the next graveyard, whose cards the choice offers.
    const nextGraveyard = group.laterGraveyards?.[0];
    if (next !== undefined || nextGraveyard !== undefined) {
      return done(state, announced, [
        {
          ...instruction,
          ...(next === undefined ? {} : { seat: next }),
          ...(nextGraveyard === undefined ? {} : { graveyardOf: nextGraveyard }),
          chosen: null,
          together: {
            ...(group.distinct === true ? { distinct: true as const } : {}),
            ...(group.recordBy === true ? { recordBy: true as const } : {}),
            ...(group.laterGraveyards === undefined
              ? {}
              : { laterGraveyards: group.laterGraveyards.slice(1) }),
            later: group.later.slice(1),
            held,
          },
        },
      ]);
    }
    const { together: _held, ...single } = instruction;
    // CR 603.6a (`distinct`): the cards every opponent chose enter the battlefield at the same moment, as one move.
    if (group.distinct === true) {
      const all = held.flatMap((h) => h.cards);
      if (all.length === 0) return { ...done(state), lastMoved: [] };
      // CR 608.2c (`recordBy`, Kynaios and Tiro of Meletis): the players whose cards enter are what "each opponent who didn't" is told from.
      const putBy = held.filter((h) => h.cards.length > 0).map((h) => h.seat);
      return {
        ...done(state, announced, [{ ...single, seat: held[0]?.seat ?? chooser, chosen: all }]),
        lastMoved: [],
        ...(group.recordBy === true ? { thisWay: { putBy, playersPut: putBy.length } } : {}),
      };
    }
    return {
      ...done(
        state,
        [],
        held
          .filter((h) => h.cards.length > 0)
          .map((h, at) => ({
            ...single,
            seat: h.seat,
            chosen: h.cards,
            // CR 608.2c, 400.7j: the cards every player chose are what "this way" counts, so only the first of the moves starts `lastMoved` again.
            ...(at === 0 ? {} : { keepMoved: true as const }),
            ...(h.automatic ? { automatic: true as const } : {}),
          })),
      ),
      lastMoved: [],
    };
  };
  const run = (objects: readonly ObjectId[], automatic: boolean): StepOutcome => {
    if (group !== undefined) return hold(objects, automatic);
    const event: GameEvent = {
      kind: 'permanentsChosen',
      seat: decider,
      source: res.object,
      objects,
      purpose: 'effect',
      automatic,
    };
    // Issue 102 (Dauthi Voidwalker): the card chosen stays where it is, and the controller may play it this turn (`mayPlay` of what was chosen).
    if (instruction.permit !== undefined) {
      return {
        ...done(
          state,
          [event],
          [
            {
              kind: 'effect' as const,
              effect:
                instruction.permit.cast !== undefined
                  ? {
                      // CR 601.2, 611.2a (Mission Briefing): the card stays in the graveyard, and may be cast from there this turn.
                      kind: 'mayCast' as const,
                      objects: { kind: 'moved' as const },
                      duration: 'untilEndOfTurn' as const,
                      ...(instruction.permit.cast.exileInstead === true
                        ? { exileInstead: true as const }
                        : {}),
                    }
                  : {
                      kind: 'mayPlay' as const,
                      objects: { kind: 'moved' as const },
                      lasts: 'endOfTurn' as const,
                      ...(instruction.permit.free === true ? { free: true as const } : {}),
                    },
            },
          ],
        ),
        lastMoved: objects,
        ...restart,
      };
    }
    // CR 701.9, 608.2d (Duress): "You choose a nonland card from it. That player discards that card": the owner of the hand discards the card chosen, as the `discard` instruction does
    // (madness exiles it, the discard is logged for "whenever a player discards" and "discarded this way").
    if (instruction.discard === true && instruction.handOf !== undefined) {
      return {
        ...done(
          state,
          [event],
          objects.length === 0
            ? []
            : [
                {
                  kind: 'discard' as const,
                  seat: instruction.handOf,
                  count: objects.length,
                  chosen: objects,
                  ...(instruction.shown === true ? { shown: true as const } : {}),
                },
              ],
        ),
        lastMoved: [],
        ...restart,
      };
    }
    // D-283 (CR 603.10a): permanents put into a graveyard (or elsewhere) together keep the last-known information recorded before the first leaves.
    // CR 303.4f (issue 103): an Aura card put onto the battlefield this way chooses what it enchants as it enters.
    const together = recordTogether(
      state,
      moveInstructions(
        objects,
        instruction.to,
        instruction.position,
        instruction.tapped ?? false,
        instruction.controller,
        instruction.withCounters,
      ).map((i) => {
        if (i.kind !== 'move') return i;
        // CR 406.3 (Kheru Mind-Eater): a card exiled face down from a choice; its linked permanent may let its controller look.
        if (instruction.faceDown === true && instruction.to === 'exile') {
          return {
            ...i,
            faceDown: true as const,
            ...(instruction.linkTo === undefined
              ? {}
              : { linkTo: instruction.linkTo, linkedLook: true as const }),
          };
        }
        // CR 400.7: "put onto the battlefield with this ability": the permanent remembers the source.
        if (instruction.putWith !== undefined) return { ...i, putWith: instruction.putWith };
        // CR 607.2a: "exiled with this Saga": the permanent remembers the card.
        if (instruction.linkTo !== undefined || instruction.untilLeaves !== undefined) {
          return {
            ...i,
            ...(instruction.linkTo === undefined ? {} : { linkTo: instruction.linkTo }),
            // CR 610.3 (Foreboding Steamboat): "until this Vehicle leaves the battlefield".
            ...(instruction.untilLeaves === undefined
              ? {}
              : { untilLeaves: instruction.untilLeaves }),
          };
        }
        // CR 608.2c: a card put from a graveyard onto the battlefield by this choice is what "returned this way" counts.
        const returns = instruction.to === 'battlefield' && instruction.filter.zone === 'graveyard';
        return {
          ...i,
          // CR 701.40a (Scroll of Fate): "Manifest a card from your hand": the card enters face down.
          ...(instruction.entersFaceDown === undefined
            ? {}
            : { entersFaceDown: instruction.entersFaceDown }),
          ...(instruction.countsNonland === true ? { countsNonland: true as const } : {}),
          ...(returns ? { countsReturned: true as const } : {}),
        };
      }),
    );
    // CR 303.4f, 303.4g (Liberated Livestock): "... onto the battlefield attached to it": the host is named, so the Aura does not choose. CR 301.5e, 303.4i: a host that is gone
    // (`attachGone`, or one that left since) leaves an Aura where it is and lets any other card enter unattached.
    const named = instruction.attachTo !== undefined || instruction.attachGone === true;
    const namedHost =
      instruction.attachTo === undefined ? undefined : together.state.objects[instruction.attachTo];
    const entries =
      instruction.to === 'battlefield'
        ? named
          ? // CR 614.12a (Psychic Paper): a card that chooses as it becomes attached is asked before it enters.
            withAttachQuestions(
              together.state,
              withNamedHost(together.state, together.instructions, namedHost, chooser),
              chooser,
            )
          : withAuraEntries(together.state, together.instructions)
        : together.instructions;
    return {
      ...done(together.state, [event], entries),
      ...(instruction.keepMoved === true ? {} : { lastMoved: [] }),
      ...restart,
    };
  };
  if (instruction.chosen !== null) return run(instruction.chosen, instruction.automatic === true);
  const fromCards = isCardZoneChoice(instruction.filter);
  // CR 608.2d (`distinct`): "a creature card that hasn't been chosen": the cards the players before chose are not offered again.
  const chosenBefore =
    group?.distinct === true ? group.held.flatMap((h) => h.cards) : ([] as ObjectId[]);
  // Dredge the Mire (`ownGraveyard`): the graveyard of whoever chooses now.
  const graveyardOf = instruction.ownGraveyard === true ? chooser : instruction.graveyardOf;
  const legalAll =
    fromCards && graveyardOf !== undefined
      ? // King Narfi's Betrayal (CR 404.1): the cards in one player's graveyard that match the filter, whoever chooses.
        zoneList(state, 'graveyard', graveyardOf).filter((id) => {
          const obj = state.objects[id];
          const { controller: _you, ...described } = instruction.filter;
          return (
            obj !== undefined &&
            matchesFilter(
              state,
              obj,
              { ...described, zone: 'graveyard' },
              { controller: chooser, source: res.source },
            )
          );
        })
      : fromCards && instruction.anyOwner === true
        ? // Issue 159: "a creature card put into a graveyard this way": the cards the effect before it moved that are in any graveyard and match the filter. Without `among`
          // (Extract from Darkness, CR 404.1: "a creature card from a graveyard") every card of every graveyard.
          (
            instruction.among ??
            seatsInOrder(state, chooser).flatMap((seat) => zoneList(state, 'graveyard', seat))
          ).filter((id) => {
            const obj = state.objects[id];
            const { controller: _owner, ...described } = instruction.filter;
            return (
              obj !== undefined &&
              obj.zone === 'graveyard' &&
              matchesFilter(
                state,
                obj,
                { ...described, zone: 'graveyard' },
                {
                  controller: chooser,
                  source: res.source,
                },
              )
            );
          })
        : fromCards
          ? cardCandidates(
              state,
              chooser,
              res.source,
              instruction.filter,
              instruction.alsoGraveyard === true,
              res.triggerDamage,
              instruction.among,
              instruction.handOf,
              // CR 101.4 (`ownChosenType`): the type this player chose, not the last one any player chose.
              instruction.ownChosenType === true
                ? res.chosenCreatureTypeBySeat?.[chooser]
                : res.chosenCreatureType,
              instruction.alsoCommand === true,
              res.triggerSubject,
            ).filter(
              // D-411: only the cards the effect before it moved.
              (id) => instruction.among === undefined || instruction.among.includes(id),
            )
          : (ownedChoice(instruction.filter)
              ? ownedCandidates(state, chooser, res.source, instruction.filter)
              : // CR 608.2d (Cloudstone Curio): a filter may read the permanent the trigger is about.
                controlledCandidates(
                  state,
                  chooser,
                  res.source,
                  instruction.filter,
                  undefined,
                  undefined,
                  res.triggerSubject,
                )
            ).filter(
              // CR 603.2c (Kaito, Dancing Shadow): "one of them": only the creatures of the batch trigger.
              (id) =>
                instruction.amongPermanents === undefined ||
                instruction.amongPermanents.includes(id),
            );
  // "A creature with the greatest mana value among creatures they control" (`moveToZone.player`, CR 608.2d): only the candidates tied for the extreme value of the stat can be chosen.
  const extreme =
    instruction.greatest !== undefined
      ? ({ stat: instruction.greatest, which: 'greatest' } as const)
      : instruction.least !== undefined
        ? ({ stat: instruction.least, which: 'least' } as const)
        : undefined;
  // CR 400.7, 603.10a (Moorland Rescuer): "other creature cards" from the graveyard in the ability of a permanent that just died: "other" leaves out the card that permanent became.
  const becameSource =
    fromCards && instruction.filter.other === true && res.source !== null
      ? successorsOf(state, res.source, () => true)
      : [];
  const legal =
    // CR 208.1: a choice among graveyard cards (Desecrator Hag) or permanents is of the tied ones only.
    (
      extreme === undefined ||
      (fromCards && instruction.filter.zone !== 'graveyard') ||
      legalAll.length === 0
        ? legalAll
        : greatestAmong(state, legalAll, extreme.stat, extreme.which)
    )
      .filter((id) => !chosenBefore.includes(id) && !becameSource.includes(id))
      .filter((id) => {
        // CR 208.1 (Moorland Rescuer): a card with more power than the whole limit can never be among the cards chosen.
        if (instruction.totalPowerAtMost === undefined) return true;
        const obj = state.objects[id];
        return obj === undefined || (derive(state, obj).power ?? 0) <= instruction.totalPowerAtMost;
      })
      .filter((id) => {
        // CR 303.4f, 303.4g (Liberated Livestock): an Aura that cannot be attached to the permanent the card enters attached to is not offered ("it stays where it is"); CR 303.4i:
        // nor when that permanent is gone (`attachGone`).
        if (instruction.attachTo === undefined && instruction.attachGone !== true) return true;
        const host =
          instruction.attachTo === undefined ? undefined : state.objects[instruction.attachTo];
        const card = state.objects[id];
        return card === undefined || entryAttachment(state, card, host, chooser) !== 'stay';
      });
  // CR 402.3 (hands): "look at defending player's hand ... you may put a creature card from it": the whole hand is looked at, so with cards in it the controller is
  // shown it even when none can be chosen; an empty hand shows nothing.
  const looked =
    instruction.handOf === undefined ? [] : zoneList(state, 'hand', instruction.handOf);
  if (legal.length === 0 && looked.length === 0) {
    // CR 101.4: a player with nothing to choose still lets the next player choose.
    if (group !== undefined) return hold([], true);
    return { ...done(state), lastMoved: [], ...restart };
  }
  const optional = instruction.optional === true;
  // CR 205.2a: "any number of cards ... with four or more card types among them": with no way to reach that many card types among the candidates nothing can be chosen,
  // so nothing is asked (and "if you do" reads that nothing was done).
  const typesOf: Record<ObjectId, readonly string[]> = {};
  if (instruction.minCardTypes !== undefined || instruction.onePerCardType === true) {
    const seen = new Set<string>();
    for (const id of legal) {
      const obj = state.objects[id];
      const types = obj === undefined ? [] : derive(state, obj).types;
      typesOf[id] = types;
      for (const t of types) seen.add(t);
    }
    if (instruction.minCardTypes !== undefined && seen.size < instruction.minCardTypes) {
      return { ...done(state), lastMoved: [], ...restart };
    }
  }
  const anyNumber = instruction.anyNumber === true;
  if (!anyNumber && !optional && legal.length <= instruction.count) return run(legal, true);
  const max = anyNumber ? legal.length : Math.min(instruction.count, legal.length);
  const min = optional || anyNumber ? 0 : max;
  if (fromCards) {
    const zone =
      instruction.filter.zone === 'graveyard'
        ? 'graveyard'
        : instruction.filter.zone === 'exile'
          ? 'exile'
          : instruction.filter.zone === 'command'
            ? 'command'
            : 'hand';
    // CR 400.3 (Foreboding Steamboat): a card exiled by another player goes to its owner's graveyard, not the chooser's.
    const where =
      zone === 'exile' && instruction.to === 'graveyard'
        ? "into its owner's graveyard"
        : WHERE[instruction.to];
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseCards',
        seat: decider,
        source: res.object,
        purpose: 'move',
        zone,
        ...(instruction.alsoGraveyard === true ? { alsoGraveyard: true as const } : {}),
        ...(instruction.alsoCommand === true ? { alsoCommand: true as const } : {}),
        legal,
        // CR 402.3: every card of the hand looked at (`looked`), which only `seat` may see; `legal` are the ones that may be chosen.
        ...(looked.length === 0 ? {} : { looked }),
        min,
        max,
        reveal: zone !== 'hand',
        ...(instruction.minCardTypes === undefined
          ? {}
          : { minCardTypes: { count: instruction.minCardTypes, types: typesOf } }),
        // CR 205.2a (Grime Gorger): "up to one card of each card type": the card types the answer may not repeat.
        ...(instruction.onePerCardType === true ? { onePerCardType: typesOf } : {}),
        // CR 202.3 (Technomancer): "with total mana value 6 or less": the mana value of each candidate, whose total the answer may not pass.
        ...(instruction.totalManaValueAtMost === undefined
          ? {}
          : {
              maxTotalManaValue: {
                limit: instruction.totalManaValueAtMost,
                values: Object.fromEntries(
                  legal.map((id) => {
                    const obj = state.objects[id];
                    return [
                      id,
                      obj === undefined ? 0 : manaValueOfCost(derive(state, obj).manaCost, obj),
                    ];
                  }),
                ),
              },
            }),
        // CR 208.1 (Moorland Rescuer): "with total power X or less": the power of each candidate as it is in the graveyard, whose total the answer may not pass.
        ...(instruction.totalPowerAtMost === undefined
          ? {}
          : {
              maxTotalPower: {
                limit: instruction.totalPowerAtMost,
                values: Object.fromEntries(
                  legal.map((id) => {
                    const obj = state.objects[id];
                    return [id, obj === undefined ? 0 : (derive(state, obj).power ?? 0)];
                  }),
                ),
              },
            }),
        // CR 201.2b (Eerie Ultimatum): "with different names": the names the answer may not repeat.
        ...(instruction.differentNames === true
          ? {
              distinctNames: Object.fromEntries(
                legal.map((id) => {
                  const obj = state.objects[id];
                  return [id, obj === undefined ? '' : derive(state, obj).name];
                }),
              ),
            }
          : {}),
        prompt:
          instruction.entersFaceDown === 'manifest'
            ? // CR 701.40a (Scroll of Fate): the card is put onto the battlefield face down, not revealed.
              `Choose ${max === 1 ? 'a card' : `${max} cards`} from your hand to manifest`
            : instruction.permit !== undefined
              ? instruction.permit.cast !== undefined
                ? 'Choose a card from your graveyard to cast this turn'
                : 'Choose an exiled card to play this turn'
              : // Issue 102 (Tasigur): an opponent chooses a card of the controller's graveyard for the controller's hand.
                decider !== chooser
                ? `Choose ${max} card${max === 1 ? '' : 's'} from your opponent's ${zone} to put ${WHERE[
                    instruction.to
                  ].replace('your', 'their')}`
                : legal.length === 0
                  ? // CR 402.3: nothing in the hand can be chosen; the controller looks at it and goes on.
                    `Look at their hand: no card in it can be put ${WHERE[instruction.to]}`
                  : `Choose ${
                      instruction.minCardTypes !== undefined
                        ? `any number of cards with ${instruction.minCardTypes} or more card types among them`
                        : instruction.totalManaValueAtMost !== undefined
                          ? `any number of cards with total mana value ${instruction.totalManaValueAtMost} or less`
                          : instruction.totalPowerAtMost !== undefined
                            ? `any number of cards with total power ${instruction.totalPowerAtMost} or less`
                            : instruction.differentNames === true
                              ? 'any number of cards with different names'
                              : instruction.onePerCardType === true
                                ? 'up to one card of each card type'
                                : `${optional ? 'up to ' : ''}${max} card${max === 1 ? '' : 's'}`
                    } ${
                      instruction.among !== undefined && zone === 'exile'
                        ? 'from among the cards exiled this way'
                        : instruction.among !== undefined
                          ? 'from among the cards put into your graveyard'
                          : instruction.anyOwner === true
                            ? 'from a graveyard'
                            : zone === 'exile'
                              ? 'exiled with this permanent'
                              : graveyardOf !== undefined
                                ? graveyardOf === chooser
                                  ? 'from your graveyard'
                                  : "from an opponent's graveyard"
                                : instruction.alsoGraveyard === true
                                  ? 'from your hand or graveyard'
                                  : instruction.alsoCommand === true
                                    ? 'from your hand or command zone'
                                    : zone === 'command'
                                      ? 'from your command zone'
                                      : instruction.handOf !== undefined
                                        ? 'from their hand'
                                        : `from your ${zone}`
                    } to put ${where}`.replace(
                      'from among the cards put into your graveyard',
                      instruction.anyOwner === true
                        ? 'from among the cards put into a graveyard'
                        : 'from among the cards put into your graveyard',
                    ),
      },
    };
  }
  return {
    state,
    events: [],
    front: [],
    needs: {
      kind: 'choosePermanent',
      seat: decider,
      source: res.object,
      purpose: 'effect',
      min,
      max,
      legal,
    },
  };
}
