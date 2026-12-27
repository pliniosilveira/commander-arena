/**
 * CasualAgent's answer to "As this enters, choose a creature type / a color" (D-100). It picks what its
 * own cards share most, so a lord or a cost reducer of that type works for it: the creature type found on
 * most of the cards in its hand and the creatures it controls, the color found on most of its hand and
 * its permanents. With nothing to count it falls back on its commander (the command zone and the
 * battlefield are public), and with no commander either on the first option. Ties go to the option listed
 * first, so the answer is deterministic and uses no randomness. The view shows an agent its hand, never a
 * library, so (unlike the library) only what the view shows is counted; that is a deliberate limit.
 */

import type { Action, ChooseOptionDecision, GameView, ObjectView } from '@commander-arena/engine';
import { chooseCardType } from './casual-card-type';
import {
  chooseCardNameOption,
  choosePlayerOption,
  chooseResolvingCardName,
} from './casual-chosen-subject';
import { chooseCommanderColor } from './casual-commander-color';
import { chooseCounterChangeOption } from './casual-counter-change';
import { chooseCounterKindOption } from './casual-counter-kind';
import { chooseCounterPick } from './casual-counter-pick';
import { chooseDirection } from './casual-direction';
import { chooseBouncedColor, chooseDiscardColor } from './casual-draconic';
import { chooseNamedOption } from './casual-dragons';
import { chooseDungeon, chooseDungeonRoom } from './casual-dungeon';
import { chooseRiot, chooseUnleash } from './casual-keywords';
import { chooseBasicLandType } from './casual-land-type';
import { chooseLifePaid } from './casual-life-paid';
import { choosePile } from './casual-piles';
import { chooseProtectionCardType, chooseProtectionColor } from './casual-protection';
import { choosePumpChange } from './casual-pump-choice';
import { chooseResolvingCardType } from './casual-resolving-type';
import { chooseReturnUnlessDraw } from './casual-return-unless-draw';
import { chooseSuccessionDirection } from './casual-succession';
import { chooseTwoColors } from './casual-two-colors';
import { chooseTwoPlayers, drainsOtherChosenPlayer } from './casual-two-players';
import { isLand, ownCommandZone, ownHand } from './casual-view';
import { chooseVillainous } from './casual-villainous';
import { chooseColorWord, chooseVote } from './casual-vote';
import { chooseWalkerType } from './casual-walker-type';
import { chooseDrawOrder } from './draw-order';

/** The creature type or color names the object has, as the decision spells them. */
function namesOf(
  d: ChooseOptionDecision,
  o: ObjectView,
  spelled: ReadonlyMap<string, string>,
): string[] {
  if (d.purpose === 'color' || d.purpose === 'resolvingColor') {
    return o.colors.filter((c) => d.options.includes(c));
  }
  // A creature type is a subtype of a creature or kindred card; the rules spell two of them with a
  // typographic apostrophe, which a card's text may write plainly.
  if (!o.types.includes('creature') && !o.types.includes('kindred')) return [];
  return o.subtypes.flatMap((s) => {
    const option = spelled.get(s.replaceAll('’', "'"));
    return option === undefined ? [] : [option];
  });
}

/** The option that most of `objects` share, ties to the earlier option; null when none shares any. */
function mostCommon(
  d: ChooseOptionDecision,
  objects: readonly ObjectView[],
  spelled: ReadonlyMap<string, string>,
): string | null {
  const counts = new Map<string, number>();
  for (const o of objects) {
    for (const name of new Set(namesOf(d, o, spelled)))
      counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const option of d.options) {
    const n = counts.get(option) ?? 0;
    if (n > bestCount) {
      best = option;
      bestCount = n;
    }
  }
  return best;
}

/**
 * "Reselect which player or permanent an attacking creature is attacking" (`attackTarget`, D-139, CR 508.7). When the creature is the
 * agent's own, it attacks the opponent with the least life (a player over a planeswalker); when it is an opponent's, the agent sends it
 * at something that is not its own: another player, or a permanent of another player, and when everything is its own it keeps the
 * current target (the first option the engine lists is any, so the choice is deterministic).
 */
function chooseAttackTargetAnswer(view: GameView, d: ChooseOptionDecision): Action {
  const targets = d.attackTargets ?? [];
  const attacker = view.battlefield.find((o) => o.id === d.attacker);
  const mine = attacker?.controller === view.viewer;
  const lifeOf = (seat: number): number => view.seats[seat]?.life ?? Number.POSITIVE_INFINITY;
  const owner = (t: (typeof targets)[number]): number | undefined =>
    t.kind === 'player' ? t.seat : view.battlefield.find((o) => o.id === t.object)?.controller;
  const ranked = targets
    .map((t, index) => {
      const who = owner(t);
      const own = who === view.viewer;
      return {
        option: d.options[index],
        index,
        // Redirecting a creature of mine: players first, the lowest life first. Redirecting another's: away from me.
        score: mine
          ? (t.kind === 'player' ? 0 : 1000) + lifeOf(who ?? 0)
          : (own ? 1_000_000 : 0) + (t.kind === 'player' ? 0 : 1000),
      };
    })
    .sort((a, b) => a.score - b.score || a.index - b.index);
  const option = ranked[0]?.option ?? d.options[0];
  if (option === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option };
}

/**
 * The words of the instructions an effect offers that the agent likes best, in order (D-175, CR 608.2d: "create a Food token or a Treasure
 * token", `purpose` 'effect'). The decision carries only the words of each instruction, so the agent reads those: mana it can spend this turn
 * (a Treasure), then a card (draw), else the first option listed. Deterministic, no randomness.
 */
const LIKED_INSTRUCTIONS: readonly RegExp[] = [/\btreasure\b/i, /\bdraw\b/i];

function chooseOfferedInstruction(d: ChooseOptionDecision): Action {
  for (const liked of LIKED_INSTRUCTIONS) {
    const option = d.options.find((o) => liked.test(o));
    if (option !== undefined) return { kind: 'chooseOption', option };
  }
  const first = d.options[0];
  if (first === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: first };
}

/**
 * Which prevention effect to apply first to a damage event (CR 616.1, D-191, `purpose` 'replacement'): the first option, which the engine lists in
 * its default order, the effects that prevent all damage and then the numeric shields oldest first: "prevent first", the owner's stated default.
 * Always legal and deterministic. The HeuristicAgent reads what each choice leads to instead (`heuristic-replacement.ts`).
 */
function chooseFirstReplacement(d: ChooseOptionDecision): Action {
  // CR 616.1: the order of the replacement effects of a draw is read from what the draw becomes (the choice that does not lose the game and draws the most cards).
  const drawOrder = chooseDrawOrder(d);
  if (drawOrder !== null) return drawOrder;
  const first = d.options[0];
  if (first === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: first };
}

/** Reverse the Sands: the options are `life:<total>`; take the highest for the agent's own seat and the lowest for another player. */
function chooseLifeTotal(view: GameView, d: ChooseOptionDecision): Action {
  const total = (option: string) => Number(option.slice('life:'.length));
  const sign = d.lifeFor === view.viewer ? -1 : 1;
  const best = [...d.options].sort((a, b) => sign * (total(a) - total(b)))[0];
  if (best === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option: best };
}

export function chooseOptionAnswer(view: GameView, d: ChooseOptionDecision): Action {
  if (d.purpose === 'replacement') return chooseFirstReplacement(d);
  // Talion (CR 607.2d, 614.12a): a number for "mana value, power, or toughness equal to the chosen number": 2, the most common of them.
  if (d.options.join() === '1,2,3,4,5,6,7,8,9,10') return { kind: 'chooseOption', option: '2' };
  // CR 712.21a, 712.21b (D-279): the order of the two cards a melded permanent became. Nothing in the game reads it for the agent's plans, so the first
  // option, deterministic and always legal.
  if (d.purpose === 'meldOrder') return chooseFirstReplacement(d);
  // CR 700.3 (D-303): which of two piles of revealed cards goes to the hand (casual-piles.ts).
  if (d.purpose === 'pile') return choosePile(view, d);
  // Crosis (CR 105.1): the color an opponent's hand is discarded of (casual-draconic.ts).
  const discardColor = chooseDiscardColor(view, d) ?? chooseBouncedColor(view, d);
  if (discardColor !== null) return discardColor;
  // The Toymaker's Trap: a number that changes with the turn, so it is not the same one every upkeep; the guess is the lowest number not revealed yet, the cheapest one to be wrong with.
  if (d.purpose === 'secretNumber') {
    return { kind: 'chooseOption', option: d.options[view.turn % d.options.length] ?? '' };
  }
  if (d.purpose === 'numberGuess') {
    const used = view.battlefield.find((p) => p.name === d.sourceName)?.numbersChosen ?? [];
    const option = d.options.find((o) => !used.includes(Number(o))) ?? d.options[0] ?? '';
    return { kind: 'chooseOption', option };
  }
  // CR 701.38a (D-194): a vote, from the words and the votes so far.
  if (d.purpose === 'vote') return chooseColorWord(view, d) ?? chooseVote(d);
  // Issue 81 (Dack Fayden): which opponent gains control of a permanent. Nothing in the agent's plans reads it, so the first opponent left, deterministic and always legal.
  if (d.purpose === 'assignOpponent') return chooseFirstReplacement(d);
  // Reverse the Sands (CR 119.5): the highest total for the agent, the lowest for every other player, the order the question comes in (the agent first) keeping both possible.
  if (d.purpose === 'redistributeLife') return chooseLifeTotal(view, d);
  // CR 701.30b: "clash with an opponent": which opponent. Nothing in the agent's plans reads it, so the first, deterministic and always legal.
  if (d.purpose === 'clashOpponent') return chooseFirstReplacement(d);
  // CR 101.4, 608.2d (Decoy Gambit): "you draw a card" or the return of the agent's creature (casual-return-unless-draw.ts).
  if (d.purpose === 'returnUnlessDraw') return chooseReturnUnlessDraw(view, d);
  // CR 608.2d, 801.5b: "an opponent separates / chooses / copies ...": which opponent. Nothing in the agent's plans reads it yet, so the first opponent left, deterministic and always legal.
  if (d.purpose === 'chooseOpponent') return chooseFirstReplacement(d);
  // CR 800.4g: which player makes the choice of a player who has left the game. Every one offered is an opponent, and nothing in the agent's plans tells them apart, so the first,
  // deterministic and always legal.
  if (d.purpose === 'standIn') return chooseFirstReplacement(d);
  // CR 310.9a: the protector of a battle that enters. Nothing in the agent's plans reads it yet, so the first opponent left, deterministic and always legal.
  if (d.purpose === 'protector') return chooseFirstReplacement(d);
  // CR 608.2d (The Black Gate): "choose a player with the most life or tied for most life": an opponent if one is among them (the effect is a bar on their creatures), else the first.
  // CR 102.2 (Slithermuse): "choose an opponent" when it has more cards in hand than you means the opponent with the largest hand, so the opponent with the most cards in hand
  // (ties go to the first listed, so the answer is deterministic); that is also a sound pick for the bar of The Black Gate.
  if (d.purpose === 'playerChoice') {
    const handOf = (option: string): number =>
      view.seats.find((s) => `seat:${s.id}` === option)?.handCount ?? 0;
    let best: string | undefined;
    for (const option of d.options) {
      if (option === `seat:${d.seat}`) continue;
      if (best === undefined || handOf(option) > handOf(best)) best = option;
    }
    return { kind: 'chooseOption', option: best ?? d.options[0] ?? '' };
  }
  // CR 122.1, 608.2d (Aven Courier, Contractual Safeguard): the kind of counter to put on the agent's own permanents (casual-counter-kind.ts).
  if (d.purpose === 'resolvingCounterKind') return chooseCounterKindOption(d);
  // CR 122.1, 608.2d (Clockspinning): remove a counter or put another (casual-counter-change.ts).
  if (d.purpose === 'resolvingCounterChange') return chooseCounterChangeOption(view, d);
  // CR 903.3, 608.2d (Stinging Study): draw X and lose X, so the greatest mana value that leaves the agent with more than 5 life, else the least.
  if (d.purpose === 'resolvingValue') {
    const life = view.seats.find((s) => s.id === d.seat)?.life ?? 0;
    const values = d.options.map(Number).sort((a, b) => a - b);
    const safe = values.filter((v) => life - v > 5);
    const pick = safe.at(-1) ?? values[0];
    return { kind: 'chooseOption', option: String(pick ?? d.options[0] ?? '') };
  }
  // CR 614.12a (Guardian Archon): the opponent chosen secretly. Nothing in the agent's plans reads it, so the first opponent left, deterministic and always legal.
  if (d.purpose === 'secretOpponent' || d.purpose === 'opponentControl')
    return chooseFirstReplacement(d);
  // CR 614.12a, 101.4 (Pramikon, Sky Rampart): "choose left or right", toward the opponent with the least life (casual-direction.ts).
  if (d.purpose === 'direction') return chooseDirection(view, d);
  // CR 614.12a, 607.2d (Sower of Discord): when one chosen player's damage drains the other, two opponents when it can (casual-two-players.ts).
  if (d.purpose === 'twoPlayers' && drainsOtherChosenPlayer(d)) return chooseTwoPlayers(view, d);
  // CR 614.12a (Bitter Feud): "choose two players": itself and the opponent with the least life, so the damage between them is what is doubled; else the first pair.
  if (d.purpose === 'twoPlayers') {
    const lifeOf = (seat: string): number =>
      view.seats.find((s) => `seat:${s.id}` === seat)?.life ?? Number.POSITIVE_INFINITY;
    let best: string | undefined;
    for (const option of d.options) {
      const seats = option.split('+');
      const other = seats.find((s) => s !== `seat:${d.seat}`);
      if (other === undefined || seats.length !== 2 || !seats.includes(`seat:${d.seat}`)) continue;
      if (best === undefined) {
        best = option;
        continue;
      }
      const bestOther = best.split('+').find((s) => s !== `seat:${d.seat}`) ?? '';
      if (lifeOf(other) < lifeOf(bestOther)) best = option;
    }
    return { kind: 'chooseOption', option: best ?? d.options[0] ?? '' };
  }
  // CR 105.2, 614.12a (Seal of the Guildpact): the two colors its own cards have most of (casual-two-colors.ts).
  if (d.purpose === 'twoColors') return chooseTwoColors(view, d);
  // CR 903.4b: the color of its commander, before the game begins: the one most cards of its deck have among those offered (casual-commander-color.ts).
  if (d.purpose === 'commanderColor') return chooseCommanderColor(d);
  // CR 106.1b (Spectral Searchlight): the color of the one mana the agent gets; any of the five does.
  if (d.purpose === 'manaColor') return chooseFirstReplacement(d);
  // CR 701.49b, 309.5a: the room to move a venture marker into (casual-dungeon.ts).
  if (d.purpose === 'dungeonRoom') return chooseDungeonRoom(view, d);
  // CR 701.49a, 701.49c: the dungeon to enter (casual-dungeon.ts).
  if (d.purpose === 'dungeon') return chooseDungeon(d);
  if (d.purpose === 'attackTarget') return chooseAttackTargetAnswer(view, d);
  // CR 701.55a: the two options of a villainous choice (casual-villainous.ts).
  if (d.purpose === 'villainousChoice') return chooseVillainous(view, d);
  // CR 608.2d: "+2/-2 or -2/+2" (casual-pump-choice.ts).
  if (d.purpose === 'effect')
    return (
      chooseSuccessionDirection(view, d) ?? // Order of Succession (casual-succession.ts)
      choosePumpChange(view, d) ??
      chooseOfferedInstruction(d)
    );
  // CR 122.1, 122.5, 608.2d: the counter to remove or move next (casual-counter-pick.ts).
  if (d.purpose === 'counterPick') return chooseCounterPick(view, d);
  // CR 702.136a (D-185): the counter or haste of riot.
  if (d.purpose === 'riot') return chooseRiot(view, d);
  // CR 702.98a: the counter or none of unleash.
  if (d.purpose === 'unleash') return chooseUnleash(view, d);
  // CR 614.1a (Abundance): "choose land or nonland" for the draw it replaces: a land while the agent has fewer than five lands, a spell after that.
  if (d.purpose === 'drawRevealKind') {
    const lands = view.battlefield.filter((o) => o.controller === view.viewer && isLand(o)).length;
    return { kind: 'chooseOption', option: lands < 5 ? 'land' : 'nonland' };
  }
  // D-151: a name from a list the card gives, the chapter of a Saga with read ahead (casual-dragons.ts).
  // "Each player chooses war or peace" (CR 101.4): the first name, as for any list the card gives; what the other players chose is not weighed.
  if (d.purpose === 'option' || d.purpose === 'eachPlayerOption') return chooseNamedOption(d);
  // CR 119.4, 614.12: "As this artifact enters, pay any amount of life", a quarter of the life total while staying safe (casual-life-paid.ts).
  if (d.purpose === 'lifePaid') return chooseLifePaid(view, d);
  // D-376 (CR 614.12a): "choose a card type", the type the opponents' permanents have most of (casual-card-type.ts).
  if (d.purpose === 'cardType') return chooseCardType(view, d);
  // CR 110.4, 608.2d: "Choose a permanent type" as a spell resolves, the type its own graveyard holds most of (casual-resolving-type.ts).
  if (d.purpose === 'resolvingCardType') return chooseResolvingCardType(view, d);
  // CR 614.12a, 305.6: "choose a basic land type", the mana its own cards ask for (casual-land-type.ts).
  if (d.purpose === 'basicLandType') return chooseBasicLandType(view, d);
  // CR 614.12a, 205.3j: "choose a planeswalker type", the type of the planeswalkers it controls (casual-walker-type.ts).
  if (d.purpose === 'planeswalkerType') return chooseWalkerType(view, d);
  // CR 614.12a, 607.2d: "choose a player" and "choose a nonland card name" as it enters (casual-chosen-subject.ts).
  if (d.purpose === 'player') return choosePlayerOption(view, d);
  if (d.purpose === 'cardName') return chooseCardNameOption(view, d);
  // CR 201.4 (Predict, Conundrum Sphinx): "choose a card name" as an effect resolves, the name most of its own cards have (casual-chosen-subject.ts).
  if (d.purpose === 'resolvingCardName') return chooseResolvingCardName(view, d);
  // D-451 (CR 702.16, 608.2d): "gains protection from the color of your choice", the color that threatens the protected permanents (casual-protection.ts).
  if (d.purpose === 'protectionColor') return chooseProtectionColor(view, d);
  // Skrelv: "Choose a color" before "hexproof from that color" and "can't be blocked by creatures of that color": the same question, the color that threatens most.
  if (d.purpose === 'resolvingColor' && /hexproof from that color/i.test(d.sourceOracleText)) {
    return chooseProtectionColor(view, d);
  }
  // D-514 (CR 702.16a, 608.2d): "gains protection from the card type of your choice", the card type that threatens the protected permanents (casual-protection.ts).
  if (d.purpose === 'protectionCardType') return chooseProtectionCardType(view, d);
  const spelled = new Map(d.options.map((o) => [o.replaceAll('’', "'"), o] as const));
  // Patriarch's Bidding and the like (CR 101.4): the chosen type comes back from each graveyard, so the type its own graveyard holds most of.
  if (d.purpose === 'creatureType' && /from (?:their|your) graveyard/i.test(d.sourceOracleText)) {
    const buried = view.seats.find((s) => s.id === d.seat)?.graveyard ?? [];
    const type = mostCommon(d, buried, spelled);
    if (type !== null) return { kind: 'chooseOption', option: type };
  }
  const mine = view.battlefield.filter((o) => o.controller === view.viewer);
  const commanders = [...ownCommandZone(view), ...mine].filter((o) => o.isCommander);
  const option =
    mostCommon(d, [...ownHand(view), ...mine], spelled) ??
    mostCommon(d, commanders, spelled) ??
    d.options[0];
  if (option === undefined) throw new Error('a choice with no options');
  return { kind: 'chooseOption', option };
}
