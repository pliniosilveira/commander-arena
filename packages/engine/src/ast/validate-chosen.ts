/**
 * Validation of the choice a permanent makes as it enters and of what reads it (D-100): "As this enters,
 * choose a creature type / a color" (`asEntersChoose`, CR 614.12, 614.12a) and the references to "the
 * chosen type" and "the chosen color" (`chosenType`, `chosenColor`, a static `setTypes`). Entry-time
 * choices are linked (CR 607.2d): a reference reads only a choice made by the same object's own ability.
 * A resolving creature-type choice instead belongs to that spell's effect sequence (D-566). This file
 * only imports types, so `validate-parts.ts` can call it.
 */

import { CARD_TYPES } from '../characteristics';
import { CREATURE_TYPES } from '../data/creature-types';
import { GRANTABLE_KEYWORDS } from './features';
import type { Ability } from './types';
import type { AstIssue } from './validate-base';

type Choice =
  | 'creatureType'
  | 'color'
  | 'option'
  | 'cardType'
  | 'planeswalkerType'
  | 'basicLandType'
  | 'lifePaid'
  | 'player'
  | 'cardName'
  | 'twoPlayers'
  | 'twoColors'
  | 'eachPlayerOption'
  // Psychic Paper: the name and creature type chosen as an Equipment becomes attached.
  | 'attachedNameAndType'
  // Stalking Leonin: the player a `choosePlayer` with `secret` chose (not an entry-time choice: `GameObject.secretChoice`).
  | 'secretPlayer';

/**
 * Every choice the value refers to: an object with `chosenType: true` refers to the creature type, one with
 * `chosenColor: true` to the color. A custom token's definition is its own owner (the token has its own
 * abilities, checked on their own), so the scan does not go into it.
 */
function referencedChoices(value: unknown, found: Set<Choice>): void {
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const v of value) referencedChoices(v, found);
    return;
  }
  const o = value as Record<string, unknown>;
  // CR 701.55a: inside a villainous choice "that player" is the player facing it, whom the choice itself sets (`rules/villainous.ts`), not one the permanent chose.
  if (o.kind === 'villainousChoice') {
    const facing = JSON.stringify([o.players, o.forEach, o.options], (key, v: unknown) =>
      key === 'controller' && v === 'chosenPlayer' ? undefined : v,
    );
    referencedChoices(JSON.parse(facing) as unknown, found);
    return;
  }
  // Stalking Leonin: "if it's controlled by the chosen player" in an `objectMatches`, and the cost "Reveal the player you chose", read the player the permanent chose secretly.
  if (o.kind === 'revealChosenPlayer') found.add('secretPlayer');
  if (
    o.kind === 'objectMatches' &&
    (o.filter as { controller?: unknown } | undefined)?.controller === 'chosenPlayer'
  ) {
    found.add('secretPlayer');
    for (const [key, v] of Object.entries(o)) {
      referencedChoices(
        key === 'filter' ? { ...(v as Record<string, unknown>), controller: undefined } : v,
        found,
      );
    }
    return;
  }
  if (o.chosenType === true) found.add(o.ofLandType === true ? 'basicLandType' : 'creatureType');
  // CR 607.2d (Psychic Paper): "the last chosen name and creature type".
  if (o.kind === 'nameAndTypeAsChosen') found.add('attachedNameAndType');
  // CR 607.2d: "players who chose war" reads what each player chose as the permanent entered.
  if (typeof o.controllerChose === 'string') found.add('eachPlayerOption');
  if (o.notChosenType === true) found.add('creatureType');
  // CR 613.1d: "Slivers you control ... are the chosen type" reads the creature type the permanent chose as it entered.
  if (o.kind === 'giveChosenCreatureType') found.add('creatureType');
  // CR 612.1 (New Blood): "replacing all instances of one creature type" reads the creature type the spell chose as it resolved.
  if (o.kind === 'changeText') found.add('creatureType');
  if (o.chosenColor === true) found.add('color');
  // Talion (CR 607.2d): "equal to the chosen number" reads the number the permanent chose as it entered.
  if (o.statIsChosenNumber === true) found.add('option');
  // CR 607.2d: "planeswalkers ... of the chosen type" reads the planeswalker type the permanent chose.
  if (o.chosenPlaneswalkerType === true) found.add('planeswalkerType');
  // CR 607.2d: "cards in the chosen player's graveyard" and "whenever the chosen player casts a spell" read the player the permanent chose.
  if (o.controller === 'chosenPlayer' || (o.kind === 'castSpell' && o.by === 'chosenPlayer')) {
    found.add('player');
  }
  // CR 607.2d: "sources with the chosen name" reads the card name the permanent chose.
  if (o.kind === 'cantActivateChosenName') found.add('cardName');
  // D-149: "Add one mana of the chosen color" reads the same choice.
  if (o.kind === 'chosenColor') found.add('color');
  // Issue 144 (Throne of Eldraine): "monocolored spells of that color" and "Spend only mana of the chosen color" read the same choice.
  if (o.monocoloredChosen === true || o.onlyChosenColor === true) found.add('color');
  // D-376: "protection from the chosen card type", on a keyword or a player's protection, reads the card type the permanent chose.
  if (o.from === 'chosenCardType') found.add('cardType');
  // CR 607.2d (Riders of Gavony): "protection from creatures of the chosen type" reads the creature type the permanent chose.
  if (o.from === 'chosenCreatureType') found.add('creatureType');
  // CR 205.2a, 607.2d (Cloud Key): "spells you cast of the chosen type" reads the card type the permanent chose.
  if (o.chosenCardType === true) found.add('cardType');
  // CR 702.16k (True-Name Nemesis): a static "protection from the chosen player" reads the player the permanent chose as it entered; Guardian Archon's effect reads its secret choice.
  const staticKeyword = o.kind === 'static' ? (o.static as { keyword?: { from?: unknown } }) : null;
  if (staticKeyword?.keyword?.from === 'chosenPlayer') found.add('player');
  // D-652: "protection from the chosen color" reads the color the permanent chose.
  if (o.from === 'chosenColor') found.add('color');
  // D-151: "Khans — ..." reads the option the permanent chose.
  if (o.kind === 'chosenOption') found.add('option');
  // CR 119.4: "the life paid as it entered" reads the amount the permanent paid.
  if (o.kind === 'lifePaidAsEntered') found.add('lifePaid');
  // CR 614.12a, 607.2d (Stuffy Doll): "the chosen player" reads the player the permanent chose.
  if (o.kind === 'enteredChosenPlayer') found.add('player');
  // CR 607.2d (Bitter Feud): damage between the chosen players reads the two players the permanent chose.
  if (o.kind === 'damageDouble' && o.recipients === 'betweenChosenPlayers') found.add('twoPlayers');
  // CR 614.12a, 607.2d (Sower of Discord): "one of the chosen players" and "the other chosen player" read the two players the permanent chose.
  if (o.kind === 'otherEnteredChosenPlayer') found.add('twoPlayers');
  if (o.kind === 'dealtDamageToPlayer' && o.who === 'enteredChosenPlayers') found.add('twoPlayers');
  // CR 105.2, 607.2d (Seal of the Guildpact): "each of the chosen colors" reads the two colors the permanent chose.
  if (o.kind === 'costReduction' && o.perChosenColor === true) found.add('twoColors');
  for (const [key, v] of Object.entries(o)) {
    if (key === 'definition' && o.kind === 'custom') continue;
    referencedChoices(v, found);
  }
}

/** Every name a `controllerChose` filter in the value reads. */
function referencedPlayerOptions(value: unknown, found: Set<string>): void {
  if (value === null || typeof value !== 'object') return;
  const o = value as Record<string, unknown>;
  if (typeof o.controllerChose === 'string') found.add(o.controllerChose);
  for (const v of Object.values(o)) referencedPlayerOptions(v, found);
}

/** Whether the value holds a `choosePlayer` of an opponent with `secret` (Stalking Leonin), or an `asEntersChoose` of `secretOpponent` (Guardian Archon), which a permanent's own ability makes as it enters. */
function asksSecretPlayer(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(asksSecretPlayer);
  const o = value as Record<string, unknown>;
  if (o.kind === 'choosePlayer' && o.secret === true) return true;
  // CR 614.12a (Guardian Archon): the opponent is chosen secretly as the permanent enters.
  if (o.kind === 'asEntersChoose' && o.what === 'secretOpponent') return true;
  return Object.entries(o).some(([key, child]) => key !== 'definition' && asksSecretPlayer(child));
}

function asksColorWhileResolving(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(asksColorWhileResolving);
  const o = value as Record<string, unknown>;
  if (o.kind === 'chooseColor') return true;
  return Object.entries(o).some(
    ([key, child]) => key !== 'definition' && asksColorWhileResolving(child),
  );
}

/** "Choose a permanent type" as an effect resolves (CR 110.4, 608.2d, Creeping Renaissance): a `chooseCreatureType` of `permanentType`. */
function asksPermanentTypeWhileResolving(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(asksPermanentTypeWhileResolving);
  const o = value as Record<string, unknown>;
  if (o.kind === 'chooseCreatureType' && o.permanentType === true) return true;
  return Object.entries(o).some(
    ([key, child]) => key !== 'definition' && asksPermanentTypeWhileResolving(child),
  );
}

function asksCreatureTypeWhileResolving(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(asksCreatureTypeWhileResolving);
  const o = value as Record<string, unknown>;
  if (o.kind === 'chooseCreatureType') return true;
  return Object.entries(o).some(
    ([key, child]) => key !== 'definition' && asksCreatureTypeWhileResolving(child),
  );
}

/** Every option name a `chosenOption` condition inside the value refers to (D-151). */
function referencedOptionNames(value: unknown, found: Set<string>): void {
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const v of value) referencedOptionNames(v, found);
    return;
  }
  const o = value as Record<string, unknown>;
  if (o.kind === 'chosenOption' && typeof o.option === 'string') found.add(o.option);
  for (const [key, v] of Object.entries(o)) {
    if (key === 'definition' && o.kind === 'custom') continue;
    referencedOptionNames(v, found);
  }
}

/**
 * The checks of one object's abilities: it asks at most one question as it enters, only a permanent asks
 * one, and every choice that `abilities` and `others` (spell text, costs) refer to is one it asks.
 * `path` is where the abilities are (`faces[0]`), `isPermanent` whether the object is a permanent.
 */
export function chosenIssues(
  abilities: readonly Ability[],
  others: readonly unknown[],
  path: string,
  isPermanent: boolean,
  out: AstIssue[],
): void {
  if (!Array.isArray(abilities)) return;
  const asked: Choice[] = [];
  let questions = 0;
  // D-208: "you may reveal a Dragon card" and "choose a color" are two questions a land asks one after the other (the reveal first); any other pair is refused.
  let reveals = 0;
  let choices = 0;
  // "Choose a basic land type. Then you may pay 2 life. If you don't, it enters tapped." (Multiversal Passage): the choice and the payment, one after the other.
  let landChoices = 0;
  let payments = 0;
  for (const a of abilities) {
    // CR 702.155b (D-151): a Saga with read ahead chooses its first chapter as it enters: one more question.
    if (a?.kind === 'keyword' && a.keyword?.kind === 'readAhead') questions += 1;
    if (a?.kind !== 'replacement') continue;
    if (a.replacement?.kind === 'asEntersChoose') {
      questions += 1;
      choices += 1;
      if (a.replacement.what === 'basicLandType') landChoices += 1;
      if (
        a.replacement.what === 'creatureType' ||
        a.replacement.what === 'color' ||
        a.replacement.what === 'option' ||
        a.replacement.what === 'cardType' ||
        a.replacement.what === 'planeswalkerType' ||
        a.replacement.what === 'basicLandType' ||
        a.replacement.what === 'lifePaid' ||
        a.replacement.what === 'player' ||
        a.replacement.what === 'cardName' ||
        a.replacement.what === 'twoPlayers' ||
        a.replacement.what === 'twoColors' ||
        a.replacement.what === 'eachPlayerOption'
      ) {
        asked.push(a.replacement.what);
      }
      // Issue 184: "choose a color other than blue": the excluded color is a color, and only a choice of a color has one.
      const except = (a.replacement as { except?: unknown }).except;
      if (
        except !== undefined &&
        (a.replacement.what !== 'color' || !['W', 'U', 'B', 'R', 'G'].includes(except as string))
      ) {
        out.push({
          path: `${path}.abilities`,
          message: 'only a choice of a color has a color it leaves out, and it is one of the five',
        });
      }
      // D-151: "choose Khans or Dragons": at least two different names, and only that kind of choice has them.
      const named = a.replacement.options;
      if (a.replacement.what === 'option' || a.replacement.what === 'eachPlayerOption') {
        if (
          !Array.isArray(named) ||
          named.length < 2 ||
          named.some((n) => typeof n !== 'string' || n === '') ||
          new Set(named).size !== named.length
        ) {
          out.push({
            path: `${path}.abilities`,
            message: 'a choice among options names at least two different options',
          });
        }
        // Corrupted Shapeshifter (CR 614.12a, 613.2a): what each option makes the permanent, one form for each option, in their order.
        const becomes = (a.replacement as { becomes?: unknown }).becomes;
        if (becomes !== undefined && !formsFit(becomes, Array.isArray(named) ? named.length : 0)) {
          out.push({
            path: `${path}.abilities`,
            message:
              'a choice of what the permanent becomes gives one form (power, toughness, keywords anyone may be granted) for each option',
          });
        }
      } else if (a.replacement.what === 'cardType' && named !== undefined) {
        // Cloud Key (CR 205.2a): "choose artifact, creature, enchantment, instant, or sorcery": the card types the controller may choose among, at least two different ones.
        if (
          !Array.isArray(named) ||
          named.length < 2 ||
          new Set(named).size !== named.length ||
          named.some((n) => !(CARD_TYPES as readonly string[]).includes(n))
        ) {
          out.push({
            path: `${path}.abilities`,
            message: 'a choice among some card types names at least two different card types',
          });
        }
      } else if (
        named !== undefined ||
        (a.replacement as { becomes?: unknown }).becomes !== undefined
      ) {
        out.push({
          path: `${path}.abilities`,
          message: 'only a choice among options (what: "option") or card types lists options',
        });
      }
    } else if (a.replacement?.kind === 'asAttachedChoose') {
      // CR 607.2d (Sanctuary Blade): the color is chosen as the Equipment becomes attached, not as it enters: it is not a question of the entry, and the reads of "the chosen color" are its own.
      if (a.replacement.what === 'color') asked.push('color');
      else asked.push('attachedNameAndType');
    } else if (a.replacement?.kind === 'entersTappedUnlessReveals') {
      questions += 1;
      reveals += 1;
    } else if (
      a.replacement?.kind === 'entersTappedUnlessPays' ||
      a.replacement?.kind === 'entersTappedMayGainRad' ||
      a.replacement?.kind === 'entersAsCopy' ||
      (a.replacement?.kind === 'asEntersRemoveCounters' && a.replacement.all !== true) ||
      a.replacement?.kind === 'asEntersExile' ||
      a.replacement?.kind === 'asEntersDiscard'
    ) {
      questions += 1;
      if (a.replacement.kind === 'entersTappedUnlessPays') payments += 1;
    }
  }
  const revealWithChoice = questions === 2 && reveals === 1 && choices === 1;
  const typeWithPayment = questions === 2 && landChoices === 1 && payments === 1;
  if (questions > 1 && !revealWithChoice && !typeWithPayment) {
    out.push({
      path: `${path}.abilities`,
      message:
        'at most one ability may ask a question as the permanent enters (a choice, or paying life to enter untapped)',
    });
  }
  if (asked.length > 0 && !isPermanent) {
    out.push({
      path: `${path}.abilities`,
      message: 'only a permanent can ask "As this enters, choose ..." (CR 614.12)',
    });
  }
  const used = new Set<Choice>();
  for (const a of abilities) {
    const own = new Set<Choice>();
    referencedChoices(a, own);
    // CR 607.2d, 608.2d: "Choose a creature type. You get an emblem with ... of the chosen type ...": an activated or triggered ability that chooses a creature type as
    // it resolves answers the references of its own effect (the emblem keeps what was chosen, `createEmblem`); another ability of the permanent does not read it.
    if (
      (a?.kind === 'activated' || a?.kind === 'triggered') &&
      asksCreatureTypeWhileResolving((a as { effect?: unknown }).effect)
    ) {
      own.delete('creatureType');
    }
    if (
      (a?.kind === 'activated' || a?.kind === 'triggered') &&
      asksPermanentTypeWhileResolving((a as { effect?: unknown }).effect)
    ) {
      own.delete('cardType');
    }
    for (const c of own) used.add(c);
  }
  referencedChoices(others, used);
  const resolutionTypeChoice = asksCreatureTypeWhileResolving(others);
  const resolutionCardTypeChoice = asksPermanentTypeWhileResolving(others);
  const resolutionColorChoice =
    asksColorWhileResolving(others) || asksColorWhileResolving(abilities);
  const secretPlayerChoice = asksSecretPlayer(abilities);
  // D-151: a `chosenOption` names one of the options the permanent chooses among.
  const names = new Set<string>();
  referencedOptionNames(abilities, names);
  referencedOptionNames(others, names);
  const offered = abilities.flatMap((a) =>
    a?.kind === 'replacement' &&
    a.replacement?.kind === 'asEntersChoose' &&
    a.replacement.what === 'option'
      ? (a.replacement.options ?? [])
      : [],
  );
  for (const name of names) {
    if (asked.includes('option') && !offered.includes(name)) {
      out.push({
        path,
        message: `it refers to the option "${name}", which it does not offer as it enters (CR 607.2d)`,
      });
    }
  }
  // CR 607.2d: a name read by `controllerChose` is one the players were offered.
  const chosenNames = new Set<string>();
  referencedPlayerOptions(abilities, chosenNames);
  referencedPlayerOptions(others, chosenNames);
  const offeredToPlayers = abilities.flatMap((a) =>
    a?.kind === 'replacement' &&
    a.replacement?.kind === 'asEntersChoose' &&
    a.replacement.what === 'eachPlayerOption'
      ? (a.replacement.options ?? [])
      : [],
  );
  for (const name of chosenNames) {
    if (asked.includes('eachPlayerOption') && !offeredToPlayers.includes(name)) {
      out.push({
        path,
        message: `it refers to the players who chose "${name}", which is not offered to them as it enters (CR 607.2d)`,
      });
    }
  }
  // Eclipsed Realms (CR 205.3m, 607.2d): a choice among named creature types chooses a creature type.
  const namedCreatureTypes =
    offered.length > 0 && offered.every((n) => (CREATURE_TYPES as readonly string[]).includes(n));
  for (const choice of used) {
    if (
      !asked.includes(choice) &&
      !(choice === 'creatureType' && namedCreatureTypes) &&
      !(choice === 'creatureType' && resolutionTypeChoice) &&
      !(choice === 'cardType' && resolutionCardTypeChoice) &&
      !(choice === 'color' && resolutionColorChoice) &&
      !(choice === 'secretPlayer' && secretPlayerChoice)
    ) {
      out.push({
        path,
        message:
          choice === 'creatureType'
            ? 'it refers to the chosen creature type but does not choose one as it enters (CR 607.2d)'
            : choice === 'lifePaid'
              ? 'it refers to the life paid as it entered but does not pay any as it enters (CR 614.12)'
              : choice === 'cardType'
                ? 'it refers to the chosen card type but does not choose one as it enters (CR 607.2d)'
                : choice === 'basicLandType'
                  ? 'it refers to the chosen basic land type but does not choose one as it enters (CR 607.2d)'
                  : choice === 'planeswalkerType'
                    ? 'it refers to the chosen planeswalker type but does not choose one as it enters (CR 607.2d)'
                    : choice === 'secretPlayer'
                      ? 'it refers to the player it chose secretly but does not choose one when it enters'
                      : choice === 'player'
                        ? 'it refers to the chosen player but does not choose one as it enters (CR 607.2d)'
                        : choice === 'twoPlayers'
                          ? 'it refers to the two chosen players but does not choose them as it enters (CR 607.2d)'
                          : choice === 'twoColors'
                            ? 'it refers to the two chosen colors but does not choose them as it enters (CR 607.2d)'
                            : choice === 'eachPlayerOption'
                              ? 'it refers to what each player chose but no player chooses as it enters (CR 607.2d)'
                              : choice === 'cardName'
                                ? 'it refers to the chosen name but does not choose one as it enters (CR 607.2d)'
                                : choice === 'option'
                                  ? 'it refers to the chosen option but does not choose one as it enters (CR 607.2d)'
                                  : 'it refers to the chosen color but does not choose one as it enters (CR 607.2d)',
      });
    }
  }
}

/** Whether `becomes` gives `count` forms, each a whole power and toughness of 0 or more and keywords that a permanent can be given (CR 702), none twice. */
function formsFit(becomes: unknown, count: number): boolean {
  if (!Array.isArray(becomes) || becomes.length !== count) return false;
  return becomes.every((form: unknown) => {
    if (form === null || typeof form !== 'object') return false;
    const f = form as { power?: unknown; toughness?: unknown; keywords?: unknown };
    const whole = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 0;
    if (!whole(f.power) || !whole(f.toughness) || !Array.isArray(f.keywords)) return false;
    const kinds = f.keywords.map((k: unknown) => (k as { kind?: unknown } | null)?.kind);
    return (
      new Set(kinds).size === kinds.length &&
      kinds.every((k) => (GRANTABLE_KEYWORDS as readonly unknown[]).includes(k))
    );
  });
}
