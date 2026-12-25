/**
 * Player nouns beyond "you", "target player" and "each opponent" (stage P28, D-131): the players an effect names
 * together or by their relation to the game. They are the subjects of the player verbs ("you and target opponent each
 * draw two cards", "each other player sacrifices a creature of their choice", "defending player sacrifices ...")
 * and share one selector family in the engine (`PlayerSelector`): every effect that takes a player takes them.
 */
import { fail, map, type Parser, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, node, spanned } from '../registry';
import { possessedNoun } from './controller';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

const END = '(?![\\p{L}\\p{N}])';

function bare(det: IrNoun['det'], raw: string, extra: Partial<Bare> = {}): Bare {
  return { kind: 'noun', det, filter: { raw }, upTo: false, plural: false, other: false, ...extra };
}

/**
 * `noun.you-and-player`: "you and target opponent each", "you and target player each" (CR 102.1, 115.1): you and one
 * chosen player, each doing what the verb says, in the order of CR 101.4 (the active player first). The "each" is part
 * of the phrase: it is how the sentence says that both act ("each draw", with no "s"). Only a target player or
 * opponent is the second player; "you and each opponent" is "each player" in other words, and is not read. Since
 * D-269 the second player may also be "that player" ("you and that player each gain that much life"), the player a trigger or an earlier
 * target names; the binding pass points it at that player (and refuses a text that names none), and the lowering at what the engine can
 * name (`triggerPlayer` or the target). Or "defending player" (CR 508.5, Eumidian Wastewaker: "you and defending player each discard a card or sacrifice a permanent").
 */
export const NOUN_YOU_AND_PLAYER = defineRule<IrNoun>({
  id: 'noun.you-and-player',
  family: 'noun',
  leading: ['you'],
  cites: ['CR 102.1 (Players)', 'CR 115.1 (Targets)', 'CR 101.4 (Handling Simultaneous Decisions)'],
  examples: [
    'you and target opponent each',
    'you and target player each',
    'you and that player each',
    'you and defending player each',
    'you and the attacking player each',
  ],
  rejects: [
    'you and the attacking player',
    'you and the attacking players each',
    'you and that attacking player each',
    'you and the defending player each',
    'you and defending players each',
    'you and that player',
    'you and that players each',
    'you and those players each',
    'you and that creature each',
    'you and it each',
    'you and they each',
    'that player and you each',
    'you and that player each other',
    'you and target opponent',
    'you and target creature each',
    'you and each opponent each',
    'you each',
    'target player and you each',
    'you and target opponents each',
    'you and target opponent each other',
    'you and up to one target opponent each',
  ],
  parse: (ctx, pos) => {
    const you = spanned(pattern(/you and /i))(ctx, pos);
    if (!you.ok) return you;
    // Karazikar (CR 508.1, 603.2c): "you and the attacking player each draw a card": the player who declared the attackers of the trigger, as "that attacking player" is.
    const attacking = pattern(new RegExp(`the attacking player(?= each${END})`, 'iu'))(
      ctx,
      you.pos,
    );
    const other: ReturnType<Parser<IrNoun>> = attacking.ok
      ? {
          ok: true,
          value: {
            ...bare('triggerActor', 'the attacking player', { ref: 'trigActor' }),
            span: { start: you.pos, end: attacking.pos },
            rule: 'noun.you-and-player',
          },
          pos: attacking.pos,
        }
      : family<IrNoun>('noun', {
          only: ['noun.player', 'noun.that-player', 'noun.defending-player'],
        })(ctx, you.pos);
    if (!other.ok) return other;
    // The second player is chosen as a target or is the player the text already names ("that player"); "each opponent" and "you" are other readings.
    const named = other.value.det === 'anaphor' && /^that player$/iu.test(other.value.filter.raw);
    if (
      other.value.det !== 'target' &&
      other.value.det !== 'defendingPlayer' &&
      other.value.det !== 'triggerActor' &&
      !named
    ) {
      return fail(ctx, you.pos);
    }
    const each = pattern(new RegExp(` each${END}`, 'iu'))(ctx, other.pos);
    if (!each.ok) return each;
    const youNoun: IrNoun = {
      ...bare('you', 'you'),
      span: { start: pos, end: pos + 3 },
      rule: 'noun.you-and-player',
    };
    const noun: IrNoun = {
      ...bare('players', ctx.text.slice(pos, each.pos), { members: [youNoun, other.value] }),
      span: { start: pos, end: each.pos },
      rule: 'noun.you-and-player',
    };
    return { ok: true, value: noun, pos: each.pos };
  },
});

/**
 * `noun.you-and-those-players`: "you and those players each" (Zurzoth, Chaos Rider; CR 508.6, 603.2c, 101.4): you and the players the creatures of an "attack one or more players"
 * trigger attack, each doing what the verb says in the order of CR 101.4. The engine's `triggerAttackedPlayers`, which the lowering reads only in the body of such a trigger. Not read:
 * a single player ("that player"), another group of players, a missing "each".
 */
export const NOUN_YOU_AND_THOSE_PLAYERS = defineRule<IrNoun>({
  id: 'noun.you-and-those-players',
  family: 'noun',
  leading: ['you'],
  cites: [
    'CR 508.6 (Declare Attackers Step)',
    'CR 603.2c (Handling Triggered Abilities)',
    'CR 101.4 (Handling Simultaneous Decisions)',
  ],
  examples: ['you and those players each'],
  rejects: [
    'you and those players',
    'you and those opponents each',
    'you and that player each',
    'you and those player each',
    'those players and you each',
    'you and those players each other',
    'you and these players each',
  ],
  parse: (ctx, pos) => {
    const r = spanned(pattern(new RegExp(`you and those players each${END}`, 'iu')))(ctx, pos);
    if (!r.ok) return r;
    const those = { start: pos + 8, end: pos + 19 };
    const noun: IrNoun = {
      ...bare('players', r.value.value[0] ?? '', {
        members: [
          {
            ...bare('you', 'you'),
            span: { start: pos, end: pos + 3 },
            rule: 'noun.you-and-those-players',
          },
          {
            ...bare('triggerAttackedPlayers', 'those players'),
            span: those,
            rule: 'noun.you-and-those-players',
          },
        ],
      }),
      span: r.value.span,
      rule: 'noun.you-and-those-players',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

function phrase(id: string, re: RegExp, make: (raw: string) => Bare): Parser<IrNoun> {
  return node<string, IrNoun>(
    id,
    map(pattern(re), (m) => m[0]),
    make,
  );
}

/**
 * `noun.each-other-player`: "each other player" (CR 102.2: in a game of free-for-all players, every player but you is
 * an opponent): the engine's `eachOpponent`, which every effect that names players reads.
 */
export const NOUN_EACH_OTHER_PLAYER = defineRule<IrNoun>({
  id: 'noun.each-other-player',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 102.2 (Players)', 'CR 101.4 (Handling Simultaneous Decisions)'],
  examples: ['each other player', 'Each other player'],
  rejects: [
    'each player',
    'each other',
    'each other players',
    'another player',
    'each other creature',
  ],
  parse: phrase('noun.each-other-player', new RegExp(`each other player${END}`, 'iu'), (raw) =>
    bare('eachOpponent', raw),
  ),
});

/**
 * `noun.defending-player`: "defending player" (CR 508.5: the player a creature is attacking, or who controls the
 * planeswalker or protects the battle it is attacking). Only meaningful in an ability of an attacking creature, which
 * the engine checks.
 */
export const NOUN_DEFENDING_PLAYER = defineRule<IrNoun>({
  id: 'noun.defending-player',
  family: 'noun',
  leading: ['defending'],
  cites: ['CR 508.5 (Declare Attackers Step)', 'CR 702.86a (Annihilator)'],
  examples: ['defending player', 'Defending player'],
  rejects: ['defending players', 'the defending player', 'defending', 'defending creature'],
  parse: phrase('noun.defending-player', new RegExp(`defending player${END}`, 'iu'), (raw) =>
    bare('defendingPlayer', raw),
  ),
});

/**
 * `noun.entered-chosen-player`: "the chosen player" (CR 614.12a, 607.2d; Stuffy Doll): the player the permanent chose as it entered, by the linked "As ~ enters, choose a
 * player". The engine's `PlayerSelector` `enteredChosenPlayer`; a face without that choice refuses it (`validateCard`). Not read: "the chosen creature type" or any other
 * chosen thing, "chosen player" without "the", the plural.
 */
export const NOUN_ENTERED_CHOSEN_PLAYER = defineRule<IrNoun>({
  id: 'noun.entered-chosen-player',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 614.12a (Replacement Effects)', 'CR 607.2d (Linked Abilities)'],
  examples: ['the chosen player', 'The chosen player'],
  rejects: ['the chosen players', 'chosen player', 'the chosen player’s', 'the chosen color'],
  parse: phrase(
    'noun.entered-chosen-player',
    new RegExp(`the chosen player(?!['’]|s)${END}`, 'iu'),
    (raw) => bare('enteredChosenPlayer', raw),
  ),
});

/**
 * `noun.other-entered-chosen-player`: "the other chosen player" (Sower of Discord; CR 614.12a, 607.2d): of the two players the permanent chose as it entered, by the linked "As ~
 * enters, choose two players", the one the trigger is not about. The engine's `PlayerSelector` `otherEnteredChosenPlayer`; a face without that choice, or an ability whose event is
 * about no player, refuses it (`validateCard`). Not read: "the other chosen players", "another chosen player", the possessive.
 */
export const NOUN_OTHER_ENTERED_CHOSEN_PLAYER = defineRule<IrNoun>({
  id: 'noun.other-entered-chosen-player',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 614.12a (Replacement Effects)', 'CR 607.2d (Linked Abilities)'],
  examples: ['the other chosen player', 'The other chosen player'],
  rejects: [
    'the other chosen players',
    'other chosen player',
    'the other chosen player’s',
    'another chosen player',
  ],
  parse: phrase(
    'noun.other-entered-chosen-player',
    new RegExp(`the other chosen player(?!['’]|s)${END}`, 'iu'),
    (raw) => bare('otherEnteredChosenPlayer', raw),
  ),
});

/**
 * `noun.enchanted-player`: "enchanted player" (Fraying Sanity; CR 303.4m, 113.7a): the player the Aura with the ability is attached to. The engine's `PlayerSelector`
 * `enchantedPlayer`; a face that is no Aura refuses it (the lowering). Not read: "enchanted players", "the enchanted player", "enchanted opponent", "enchanted creature".
 */
export const NOUN_ENCHANTED_PLAYER = defineRule<IrNoun>({
  id: 'noun.enchanted-player',
  family: 'noun',
  leading: ['enchanted'],
  cites: ['CR 303.4m (Aura)', 'CR 113.7a (Abilities)'],
  examples: ['enchanted player', 'Enchanted player'],
  rejects: [
    'enchanted players',
    'the enchanted player',
    'enchanted opponent',
    'enchanted creature',
    'enchanted player’s',
    'enchanted',
  ],
  parse: phrase(
    'noun.enchanted-player',
    new RegExp(`enchanted player(?!['’]|s)${END}`, 'iu'),
    (raw) => bare('enchantedPlayer', raw),
  ),
});

/**
 * `noun.enchanted-opponent`: "enchanted opponent" (Overencumbered, Tenuous Truce; CR 303.4m, 113.7a, 102.2): the player the Aura with the ability is attached to, an opponent of its controller
 * because the Aura enchants an opponent. The same engine `PlayerSelector` `enchantedPlayer` as "enchanted player"; a face that is no Aura refuses it (the lowering). Not read: "enchanted opponents",
 * "the enchanted opponent", "enchanted player", "enchanted creature", the possessive.
 */
export const NOUN_ENCHANTED_OPPONENT = defineRule<IrNoun>({
  id: 'noun.enchanted-opponent',
  family: 'noun',
  leading: ['enchanted'],
  cites: ['CR 303.4m (Aura)', 'CR 113.7a (Abilities)', 'CR 102.2 (Players)'],
  examples: ['enchanted opponent', 'Enchanted opponent'],
  rejects: [
    'enchanted opponents',
    'the enchanted opponent',
    'enchanted player',
    'enchanted creature',
    'enchanted opponent’s',
    'enchanted',
  ],
  parse: phrase(
    'noun.enchanted-opponent',
    new RegExp(`enchanted opponent(?!['’]|s)${END}`, 'iu'),
    (raw) => bare('enchantedPlayer', raw),
  ),
});

/**
 * `noun.player-to-your-right`: "the player to your right" (Hithlain Rope): the player before you in turn order among the players still in the game, the
 * opponent in a two-player game. The engine's `PlayerSelector` `playerToYourRight`. Not read: "the player to your left", "players to your right", a
 * player "on your right".
 */
export const NOUN_PLAYER_TO_YOUR_RIGHT = defineRule<IrNoun>({
  id: 'noun.player-to-your-right',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 102.1 (Players)', 'CR 101.4 (Handling Simultaneous Decisions)'],
  examples: ['the player to your right', 'The player to your right'],
  rejects: [
    'the player to your left',
    'players to your right',
    'player to your right',
    'the player to your right of',
  ],
  parse: phrase(
    'noun.player-to-your-right',
    new RegExp(`the player to your right${END}`, 'iu'),
    (raw) => bare('playerToRight', raw),
  ),
});

/**
 * `noun.that-player`: "that player" (stage P29, D-133): the player an earlier word of the text names or the event of the
 * trigger is about (the player who drew the card, who was dealt the damage, whose spell targeted). Like every pronoun it is left
 * to the binding pass, which makes it the last player the text names, and a text with none is an unbound reference; what
 * the engine can point at is the lowering's business (`PlayerSelector` `triggerPlayer`).
 */
export const NOUN_THAT_PLAYER = defineRule<IrNoun>({
  id: 'noun.that-player',
  family: 'noun',
  leading: ['that'],
  cites: ['CR 102.1 (Players)', 'CR 603.2 (Handling Triggered Abilities)'],
  // D-643 (Tomik, Wielder of Law): "that opponent" is the same pronoun for a player the text has named an opponent.
  examples: ['that player', 'That player', 'that opponent'],
  rejects: [
    'that opponents',
    'that players',
    'that creature',
    'that',
    'those players',
    "that player's",
    'the player',
  ],
  // The words are kept as written: the binding pass and the lowering know the pronoun by them ("that opponent" of an attack trigger is the player attacked, D-648).
  parse: phrase(
    'noun.that-player',
    new RegExp(`that (?:player|opponent)${END}(?!['’])`, 'iu'),
    (raw) => bare('anaphor', raw.toLowerCase()),
  ),
});

/**
 * `noun.they`: "they" as the subject of a player verb (stage P33, D-150, CR 102.1: the singular "they" of the Oracle text, for the player the
 * text has just named): "Whenever another player attacks with two or more creatures, they draw a card ...". Like "that player" it is left to the
 * binding pass, which makes it the last player the text names; a text with none is an unbound reference.
 */
export const NOUN_THEY = defineRule<IrNoun>({
  id: 'noun.they',
  family: 'noun',
  leading: ['they'],
  cites: ['CR 102.1 (Players)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['they', 'They'],
  rejects: ['them', 'their', 'theyre', 'they’re', 'that player', 'the'],
  parse: phrase('noun.they', new RegExp(`they${END}(?!['’])`, 'iu'), (raw) => bare('anaphor', raw)),
});

/**
 * `noun.those-opponents`: "those opponents" (Call the Coppercoats, CR 102.2, 115.1, 608.2c): the players the "any number of target opponents" an earlier sentence chose, which the binding pass
 * finds. Read where a count names whose permanents it counts ("the number of creatures those opponents control").
 */
export const NOUN_THOSE_OPPONENTS = defineRule<IrNoun>({
  id: 'noun.those-opponents',
  family: 'noun',
  leading: ['those'],
  cites: ['CR 102.2 (Players)', 'CR 115.1 (Targets)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['those opponents', 'Those opponents'],
  rejects: ['those opponent', 'those players', 'those', 'the opponents', 'them'],
  parse: phrase('noun.those-opponents', new RegExp(`those opponents${END}(?!['’])`, 'iu'), (raw) =>
    bare('anaphor', raw),
  ),
});

/**
 * `noun.that-attacking-player`: "that attacking player" (CR 508.1, 603.2c, D-648): the player who declared the attackers of a trigger about a player attacking one of your opponents. It names
 * the player the event is about, as "that player" does, so it is bound to the player of the trigger and lowered to it; a text with no such trigger has no player to point at.
 */
export const NOUN_THAT_ATTACKING_PLAYER = defineRule<IrNoun>({
  id: 'noun.that-attacking-player',
  family: 'noun',
  leading: ['that'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 603.2c (Handling Triggered Abilities)'],
  examples: ['that attacking player', 'That attacking player'],
  rejects: ['that attacking players', 'that attacking', 'the attacking player', 'that player'],
  parse: phrase(
    'noun.that-attacking-player',
    new RegExp(`that attacking player${END}(?!['’])`, 'iu'),
    (raw) => bare('triggerActor', raw.toLowerCase(), { ref: 'trigActor' }),
  ),
});

/**
 * `noun.the-attacking-player`: "the attacking player" (Norn's Decree: "Whenever a player attacks, ..., the attacking player draws a card."; CR 508.1, 603.2c): the player who declared the
 * attackers of the trigger, as "that attacking player" is, bound to the player of the trigger and lowered to it; a text with no such trigger has no player to point at. Not read: the plural,
 * "that attacking player" (its own rule), "the attacking player each" (the two-player noun of `noun.players-you-and`).
 */
export const NOUN_THE_ATTACKING_PLAYER = defineRule<IrNoun>({
  id: 'noun.the-attacking-player',
  family: 'noun',
  leading: ['the'],
  cites: ['CR 508.1 (Declare Attackers Step)', 'CR 603.2c (Handling Triggered Abilities)'],
  examples: ['the attacking player', 'The attacking player'],
  rejects: [
    'the attacking players',
    'the attacking',
    'that attacking player',
    'the attacking player each',
    'the defending player',
  ],
  parse: phrase(
    'noun.the-attacking-player',
    new RegExp(`the attacking player${END}(?!['’])(?! each${END})`, 'iu'),
    (raw) => bare('triggerActor', raw.toLowerCase(), { ref: 'trigActor' }),
  ),
});

/**
 * `noun.each-player-other-than-its-controller`: "each player other than its controller" (Fractured Identity: "Exile target nonland permanent. Each player other than its controller creates a
 * token that's a copy of it."; CR 102.1, 109.4, 101.4): every player in the game but the controller of an object an earlier part of the text named, read from its last-known information
 * when it has left (CR 608.2h). The object is a pronoun like any other, left to the binding pass; the lowering names the players the engine's `eachPlayerExcept` of that controller. Not read:
 * "each other player" (another rule), "each player other than you", "each player other than its owner", "each player other than target player" (its own rule), "each players", a missing "its".
 */
export const NOUN_EACH_PLAYER_OTHER_THAN_ITS_CONTROLLER = defineRule<IrNoun>({
  id: 'noun.each-player-other-than-its-controller',
  family: 'noun',
  leading: ['each'],
  cites: [
    'CR 102.1 (Players)',
    'CR 109.4 (Objects)',
    'CR 101.4 (Handling Simultaneous Decisions)',
    'CR 608.2h (Resolving Spells and Abilities)',
  ],
  examples: ['each player other than its controller', 'Each player other than its controller'],
  rejects: [
    'each player',
    'each other player',
    'each player other than you',
    'each player other than its owner',
    'each player other than its controllers',
    'each players other than its controller',
    'each player other than it',
    'each player other than that creature’s controller',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/each player other than its controller(?![\p{L}\p{N}'’])/iu)(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const text = ctx.text.slice(pos, r.pos);
    const itsStart = pos + 'each player other than '.length;
    const controller: IrNoun = {
      ...bare('controllerOf', 'its controller', {
        of: possessedNoun('noun.each-player-other-than-its-controller', 'its', itsStart),
      }),
      span: { start: itsStart, end: r.pos },
      rule: 'noun.each-player-other-than-its-controller',
    };
    const noun: IrNoun = {
      ...bare('eachPlayer', text, { of: controller }),
      span: { start: pos, end: r.pos },
      rule: 'noun.each-player-other-than-its-controller',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.each-player-other-than-target-player`: "each player other than target player" (Death by Dragons; CR 102.1, 115.1): every player but the target, the engine's
 * `eachPlayerExcept` of a target player. Not read: "target opponent", "target players", "each other player", "each player other than another target player".
 */
export const NOUN_EACH_PLAYER_OTHER_THAN_TARGET_PLAYER = defineRule<IrNoun>({
  id: 'noun.each-player-other-than-target-player',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 102.1 (Players)', 'CR 115.1 (Targets)'],
  examples: ['each player other than target player', 'Each player other than target player'],
  rejects: [
    'each player',
    'each other player',
    'each player other than you',
    'each player other than target opponent',
    'each player other than target players',
    'each player other than another target player',
    'each player other than its controller',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/each player other than target player(?![\p{L}\p{N}'’])/iu)(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const start = pos + 'each player other than '.length;
    const target: IrNoun = {
      ...bare('target', 'target player'),
      filter: { raw: 'target player', player: 'any' },
      span: { start, end: r.pos },
      rule: 'noun.each-player-other-than-target-player',
    };
    const noun: IrNoun = {
      ...bare('eachPlayer', ctx.text.slice(pos, r.pos), { of: target }),
      span: { start: pos, end: r.pos },
      rule: 'noun.each-player-other-than-target-player',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.each-of-its-controllers-opponents`: "each of its controller's opponents" (Bounty Board: "Whenever a creature with a bounty counter on it dies, each of its controller's opponents draws a
 * card and gains 2 life."; CR 102.2, 109.4, 608.2h): the opponents of the controller of an object an earlier part of the text named, read from its last-known information when it has left. In a
 * game of free-for-all Commander every player but that controller is their opponent, so the lowering names the engine's `eachPlayerExcept` of that controller, as it does for "each player
 * other than its controller". Not read: "each of your opponents" (`you`), "each of its owner's opponents", "each of its controllers' opponents", "each of its controller's opponent", "each of
 * that creature's controller's opponents", a missing "of".
 */
export const NOUN_EACH_OF_ITS_CONTROLLERS_OPPONENTS = defineRule<IrNoun>({
  id: 'noun.each-of-its-controllers-opponents',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 102.2 (Players)', 'CR 109.4 (Objects)', 'CR 608.2h (Resolving Spells and Abilities)'],
  examples: ["each of its controller's opponents", 'Each of its controller’s opponents'],
  rejects: [
    'each of your opponents',
    "each of its owner's opponents",
    "each of its controllers' opponents",
    "each of its controller's opponent",
    "each of that creature's controller's opponents",
    "its controller's opponents",
    "each of its controller's",
  ],
  parse: (ctx, pos) => {
    const r = pattern(/each of its controller['’]s opponents(?![\p{L}\p{N}'’])/iu)(ctx, pos);
    if (!r.ok) return fail(ctx, pos);
    const text = ctx.text.slice(pos, r.pos);
    const itsStart = pos + 'each of '.length;
    const controller: IrNoun = {
      ...bare('controllerOf', "its controller's", {
        of: possessedNoun('noun.each-of-its-controllers-opponents', 'its', itsStart),
      }),
      span: { start: itsStart, end: r.pos },
      rule: 'noun.each-of-its-controllers-opponents',
    };
    const noun: IrNoun = {
      ...bare('eachPlayer', text, { of: controller }),
      span: { start: pos, end: r.pos },
      rule: 'noun.each-of-its-controllers-opponents',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.each-of-your-opponents`: "each of your opponents" (Everything Pizza: "Each of your opponents discards a card."; CR 102.2, 101.4): the same players "each opponent" names, the
 * engine's `eachOpponent`, which every effect that names players reads. Not read: "each of its controller's opponents" (`noun.each-of-its-controllers-opponents`), "each of your
 * opponent", "each of you", "each of target opponents", "each of those opponents", "each of two opponents".
 */
export const NOUN_EACH_OF_YOUR_OPPONENTS = defineRule<IrNoun>({
  id: 'noun.each-of-your-opponents',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 102.2 (Players)', 'CR 101.4 (Handling Simultaneous Decisions)'],
  examples: ['each of your opponents', 'Each of your opponents'],
  rejects: [
    'each of your opponent',
    'each of you',
    'each of your opponents’',
    'each of its controller’s opponents',
    'each of those opponents',
    'each of target opponents',
    'each of two opponents',
    'each opponent',
    'each of your',
  ],
  parse: phrase(
    'noun.each-of-your-opponents',
    new RegExp(`each of your opponents${END}(?!['’])`, 'iu'),
    (raw) => bare('eachOpponent', raw),
  ),
});

/**
 * `noun.each-of-those-players`: "each of those players" (Court of Cunning, CR 115.1, 102.1, 608.2c, 101.4): the players the "any number of target players" an earlier sentence chose, each doing
 * what the verb says (singular, as the words of "each" are). The binding pass points it at that target slot. Not read: "those players" alone, "each of those opponents", "each of them",
 * "each of those player", a possessive.
 */
export const NOUN_EACH_OF_THOSE_PLAYERS = defineRule<IrNoun>({
  id: 'noun.each-of-those-players',
  family: 'noun',
  leading: ['each'],
  cites: ['CR 115.1 (Targets)', 'CR 102.1 (Players)', 'CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['each of those players', 'Each of those players'],
  rejects: [
    'those players',
    'each of those opponents',
    'each of those player',
    'each of them',
    'each of those players’',
    'each of those',
    'each player',
  ],
  parse: phrase(
    'noun.each-of-those-players',
    new RegExp(`each of those players${END}(?!['’])`, 'iu'),
    (raw) => bare('anaphor', raw, { plural: true }),
  ),
});

export const PLAYER_NOUN_RULES = [
  NOUN_YOU_AND_PLAYER,
  NOUN_YOU_AND_THOSE_PLAYERS,
  NOUN_EACH_OTHER_PLAYER,
  NOUN_EACH_OF_YOUR_OPPONENTS,
  NOUN_EACH_PLAYER_OTHER_THAN_ITS_CONTROLLER,
  NOUN_EACH_PLAYER_OTHER_THAN_TARGET_PLAYER,
  NOUN_EACH_OF_ITS_CONTROLLERS_OPPONENTS,
  NOUN_DEFENDING_PLAYER,
  NOUN_PLAYER_TO_YOUR_RIGHT,
  NOUN_ENTERED_CHOSEN_PLAYER,
  NOUN_OTHER_ENTERED_CHOSEN_PLAYER,
  NOUN_ENCHANTED_PLAYER,
  NOUN_ENCHANTED_OPPONENT,
  NOUN_THAT_PLAYER,
  NOUN_THAT_ATTACKING_PLAYER,
  NOUN_THE_ATTACKING_PLAYER,
  NOUN_THEY,
  NOUN_THOSE_OPPONENTS,
  NOUN_EACH_OF_THOSE_PLAYERS,
];
