/**
 * Static ability rule of deck support issue 144 (Conspicuous Snoop): the permanent has the activated abilities of the card on top of its controller's library (CR 613.1f, 401.5).
 */
import { choice, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { CARD_TYPES, typeWords } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, quietly, spanned } from '../registry';

/**
 * `static.top-card-abilities`: "As long as the top card of your library is a Goblin card, ~ has all activated abilities of that card." (CR 613.1f: the abilities are given in layer 6;
 * CR 401.5: the top card of a library is a card in a library, which is known only through other abilities; CR 113.6: the ability of the permanent works as long as it is on the
 * battlefield). The card is a creature type ("a Goblin card") or a card type ("a creature card"). The engine's `grantActivatedAbilitiesOfTopCard`; the words "as long as" are the
 * ability itself, not a condition. Not read: another library ("an opponent's"), another number of cards, triggered or all abilities ("has all abilities of that card"), another subject
 * than `~`, "that card's" for the top card, a second condition.
 */
export const STATIC_TOP_CARD_ABILITIES = defineRule<IrStatic>({
  id: 'static.top-card-abilities',
  family: 'static',
  leading: ['as'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 401.5 (Library)',
    'CR 113.6 (Abilities)',
    'CR 602.1 (Activating Activated Abilities)',
  ],
  examples: [
    'As long as the top card of your library is a Goblin card, ~ has all activated abilities of that card.',
    'As long as the top card of your library is a creature card, ~ has all activated abilities of that card.',
    'As long as the top card of your library is an Elf card, ~ has all activated abilities of that card.',
  ],
  rejects: [
    "As long as the top card of an opponent's library is a Goblin card, ~ has all activated abilities of that card.",
    'As long as the top card of your library is a Goblin card, ~ has all abilities of that card.',
    'As long as the top card of your library is a Goblin card, ~ has all triggered abilities of that card.',
    'As long as the top card of your library is a Goblin card, ~ has all activated abilities of that card',
    'As long as the top card of your library is a Goblin card, target creature has all activated abilities of that card.',
    'As long as the top card of your library is a Goblin card, ~ has all activated abilities of that card and flying.',
    'As long as the top card of your library is a Goblin, ~ has all activated abilities of that card.',
    'As long as the top two cards of your library are Goblin cards, ~ has all activated abilities of that card.',
    'As long as the top card of your library is a Goblin card, ~ has the activated abilities of that card.',
    'As long as the top card of your graveyard is a Goblin card, ~ has all activated abilities of that card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.top-card-abilities';
    const tail = literal(' card, ~ has all activated abilities of that card.');
    // A card type ("a creature card") or a creature type ("a Goblin card").
    const kind = choice(
      map(sequence(typeWords(CARD_TYPES, false), tail), ([types]) => ({
        types,
        subtypes: [] as string[],
      })),
      map(
        sequence(
          satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true),
          tail,
        ),
        ([w]) => ({ types: [] as string[], subtypes: [w.subtype] }),
      ),
    );
    const r = sequence(
      literal('as long as the top card of your library is '),
      pattern(/an? /iu),
      kind,
    )(ctx, pos);
    if (!r.ok) return r;
    const { types, subtypes } = r.value[2];
    const at = ctx.text.indexOf('~', pos);
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: { start: at, end: at + 1 },
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfTopCard',
            card: {
              ...(types.length > 0 ? { types } : {}),
              ...(subtypes.length > 0 ? { subtypes } : {}),
              raw: 'card',
            },
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.linked-exile-abilities`: "Creatures you control have all activated abilities of all land cards exiled with ~." (issue 102, Steward of the Harvest; CR 613.1f, 607.2a: the abilities
 * of the cards the permanent exiled with its linked ability are given in layer 6; CR 113.6: the ability works as long as the permanent is on the battlefield) and "Foods you control have
 * all activated abilities of all creature cards exiled with ~." (Hazel's Brewmaster). The engine's `grantActivatedAbilitiesOfLinkedExile`. Not read: another subject, "all abilities", another
 * kind of card than "land cards", "creature cards" or "cards", "that card", another permanent than `~`.
 */
export const STATIC_LINKED_EXILE_ABILITIES = defineRule<IrStatic>({
  id: 'static.linked-exile-abilities',
  family: 'static',
  leading: ['creatures', 'foods'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 607.2a (Linked Abilities)',
    'CR 113.6 (Abilities)',
  ],
  examples: [
    'Creatures you control have all activated abilities of all land cards exiled with ~.',
    'Creatures you control have all activated abilities of all cards exiled with ~.',
    // Hazel's Brewmaster: the Foods of the controller, the creature cards the permanent exiled.
    'Foods you control have all activated abilities of all creature cards exiled with ~.',
    'Creatures you control have all activated abilities of all creature cards exiled with ~.',
    // Agatha's Soul Cauldron (CR 122.1): only the creatures with a +1/+1 counter.
    'Creatures you control with +1/+1 counters on them have all activated abilities of all creature cards exiled with ~.',
  ],
  rejects: [
    'Creatures you control have all activated abilities of all land cards exiled with ~',
    'Creatures you control have all abilities of all land cards exiled with ~.',
    'Creatures you control have all activated abilities of all land cards exiled with this creature and flying.',
    'Creatures you control have all activated abilities of that card.',
    'Lands you control have all activated abilities of all land cards exiled with ~.',
    'Creatures you control have the activated abilities of all land cards exiled with ~.',
    'Foods you control have all activated abilities of all creature cards exiled with ~',
    'Foods you control have all abilities of all creature cards exiled with ~.',
    'Foods you control have all activated abilities of all artifact cards exiled with ~.',
    'Foods have all activated abilities of all creature cards exiled with ~.',
    'Foods you control have all activated abilities of all creature cards exiled with this creature and flying.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.linked-exile-abilities';
    const r = sequence(
      spanned(
        choice(
          literal('creatures you control with +1/+1 counters on them'),
          literal('creatures you control'),
          literal('Foods you control'),
        ),
      ),
      pattern(/ have all activated abilities of all (land |creature )?cards exiled with ~\./u),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who, tail] = r.value;
    const foods = who.value.toLowerCase().startsWith('foods');
    const countered = who.value.toLowerCase().includes('+1/+1');
    const subject: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: foods
        ? { subtypes: ['Food'], controller: 'you', raw: 'Foods you control' }
        : {
            types: ['creature'],
            controller: 'you',
            ...(countered ? { hasCounter: '+1/+1' } : {}),
            raw: who.value,
          },
      upTo: false,
      plural: true,
      other: false,
      span: who.span,
      rule: id,
    };
    const kind = tail[1]?.trim();
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: { ...(kind === undefined ? {} : { types: [kind] }), raw: 'cards' },
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-exiled-card-abilities-and-bonus`: "~ has all activated and triggered abilities of the exiled card and gets +X/+X, where X is the exiled card's mana value." (Idris,
 * Soul of the TARDIS; CR 613.1f, 613.4c, 607.2a, 202.3). Not read: only one half, another amount, another card.
 */
export const STATIC_SELF_EXILED_CARD_ABILITIES_AND_BONUS = defineRule<IrStatic>({
  id: 'static.self-exiled-card-abilities-and-bonus',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 613.4c (Interaction of Continuous Effects)',
    'CR 607.2a (Linked Abilities)',
  ],
  examples: [
    "~ has all activated and triggered abilities of the exiled card and gets +X/+X, where X is the exiled card's mana value.",
  ],
  rejects: [
    "~ has all activated abilities of the exiled card and gets +X/+X, where X is the exiled card's mana value.",
    '~ has all activated and triggered abilities of the exiled card.',
    "~ has all activated and triggered abilities of the exiled card and gets +X/+X, where X is the exiled card's power.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-exiled-card-abilities-and-bonus';
    const r = sequence(
      spanned(literal('~')),
      spanned(
        pattern(
          / has all activated and triggered abilities of the exiled card and gets \+X\/\+X, where X is the exiled card['’]s mana value\./iu,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who, tail] = r.value;
    const noun = (det: 'self' | 'linkedExile', raw: string, span: typeof who.span): IrNoun => ({
      kind: 'noun',
      det,
      filter: { raw },
      upTo: false,
      plural: false,
      other: false,
      span,
      rule: id,
    });
    return {
      ok: true,
      value: {
        kind: 'static',
        subject: noun('self', '~', who.span),
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: { raw: 'cards' },
            triggered: true,
          },
          {
            kind: 'ptCount',
            power: 1,
            toughness: 1,
            count: {
              kind: 'manaValueOf',
              of: noun('linkedExile', 'the exiled card', tail.span),
              span: tail.span,
            },
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-linked-exile-abilities`: "~ has all activated abilities of all creature cards exiled with it." (Dark Impostor; CR 613.1f, 607.2a: the abilities of the cards the permanent
 * exiled with its linked ability are given to it in layer 6; CR 113.6: the ability works as long as the permanent is on the battlefield). The engine's
 * `grantActivatedAbilitiesOfLinkedExile` with the permanent itself as the subject. Not read: another subject, "all abilities", another kind of card than "land cards", "creature cards" or
 * "cards", "that card", "exiled with" another permanent than "it" or `~`, a rider after it.
 */
export const STATIC_SELF_LINKED_EXILE_ABILITIES = defineRule<IrStatic>({
  id: 'static.self-linked-exile-abilities',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 607.2a (Linked Abilities)',
    'CR 113.6 (Abilities)',
  ],
  examples: [
    '~ has all activated abilities of all creature cards exiled with it.',
    '~ has all activated abilities of all land cards exiled with it.',
    '~ has all activated abilities of all cards exiled with ~.',
  ],
  rejects: [
    '~ has all activated abilities of all creature cards exiled with it',
    '~ has all abilities of all creature cards exiled with it.',
    '~ has all activated abilities of all artifact cards exiled with it.',
    '~ has all activated abilities of that card.',
    '~ has the activated abilities of all creature cards exiled with it.',
    '~ has all activated abilities of all creature cards exiled with it and flying.',
    '~ has all activated abilities of all creature cards exiled with them.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-linked-exile-abilities';
    const r = sequence(
      spanned(literal('~')),
      pattern(
        / has all activated abilities of all (land |creature )?cards exiled with (?:it|~)\./u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who, tail] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: id,
    };
    const kind = tail[1]?.trim();
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: { ...(kind === undefined ? {} : { types: [kind] }), raw: 'cards' },
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-graveyard-abilities`: "As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in your graveyard." (Trazyn the Infinite; CR 613.1f, 404.1,
 * 113.6: the activated and mana abilities of the cards of its controller's graveyard are given to it in layer 6; the words "on the battlefield" only say where a static ability works). The
 * engine's `grantActivatedAbilitiesOfLinkedExile` with `yourGraveyard`. Not read: another subject, "all abilities", another graveyard than "your graveyard" or "all graveyards", another kind of card than "artifact cards" or
 * "creature cards", "that card", a rider after it, no "as long as ~ is on the battlefield".
 */
export const STATIC_SELF_GRAVEYARD_ABILITIES = defineRule<IrStatic>({
  id: 'static.self-graveyard-abilities',
  family: 'static',
  leading: ['as'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 404.1 (Graveyard)',
    'CR 113.6 (Abilities)',
  ],
  examples: [
    'As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in your graveyard.',
    'As long as ~ is on the battlefield, it has all activated abilities of all creature cards in your graveyard.',
    'As long as ~ is on the battlefield, it has all activated abilities of all creature cards in all graveyards.',
  ],
  rejects: [
    'As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in your graveyard',
    'As long as ~ is on the battlefield, it has all abilities of all artifact cards in your graveyard.',
    'As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in all graveyards',
    'As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in each graveyard.',
    'As long as ~ is on the battlefield, it has all activated abilities of all artifact cards in your graveyard and flying.',
    'As long as ~ is on the battlefield, it has all activated abilities of that card.',
    'As long as ~ is on the battlefield, it has all activated abilities of all land cards in your graveyard.',
    'It has all activated abilities of all artifact cards in your graveyard.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-graveyard-abilities';
    const r = sequence(
      literal('As long as '),
      spanned(literal('~')),
      pattern(
        / is on the battlefield, it has all activated abilities of all (artifact|creature) cards in (your graveyard|all graveyards)\./u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, who, tail] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: { types: [tail[1] as string], raw: 'cards' },
            ...(tail[2] === 'all graveyards'
              ? { allGraveyards: true as const }
              : { yourGraveyard: true as const }),
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-counter-exile-abilities`: "~ has all activated abilities of all cards in exile with brain counters on them." (Rex, Cyber-Hound; CR 613.1f, 122.1, 113.6: the activated and
 * mana abilities of every card in exile that has a counter of that kind on it, whoever owns it, are given to the permanent in layer 6; the counters are put on the cards by another ability).
 * The engine's `grantActivatedAbilitiesOfLinkedExile` with `withCounter`. Not read: another subject, "all abilities", another zone, "exiled with ~", a counter named with a number or a sign,
 * "that card", a rider after it.
 */
export const STATIC_SELF_COUNTER_EXILE_ABILITIES = defineRule<IrStatic>({
  id: 'static.self-counter-exile-abilities',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 122.1 (Counters)',
    'CR 113.6 (Abilities)',
  ],
  examples: [
    '~ has all activated abilities of all cards in exile with brain counters on them.',
    '~ has all activated abilities of all cards in exile with void counters on them.',
  ],
  rejects: [
    '~ has all activated abilities of all cards in exile with brain counters on them',
    '~ has all abilities of all cards in exile with brain counters on them.',
    '~ has all activated abilities of all cards in exile with a brain counter on it.',
    '~ has all activated abilities of all cards in exile with +1/+1 counters on them.',
    '~ has all activated abilities of all cards in exile with two brain counters on them.',
    '~ has all activated abilities of all cards in your graveyard with brain counters on them.',
    '~ has all activated abilities of all cards in exile with brain counters on them and flying.',
    'Creatures you control have all activated abilities of all cards in exile with brain counters on them.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-counter-exile-abilities';
    const r = sequence(
      spanned(literal('~')),
      pattern(
        / has all activated abilities of all cards in exile with ([a-z]+) counters on them\./u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who, tail] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: { raw: 'cards' },
            withCounter: tail[1] ?? '',
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-owned-counter-exile-abilities`: "~ has all activated abilities of all cards you own in exile with cage counters on them. You may activate each of those abilities only
 * once each turn." (Mairsil, the Pretender; CR 613.1f, 108.3, 122.1, 602.5b). The engine's `grantActivatedAbilitiesOfLinkedExile` with `withCounter`, `youOwn` and
 * `oncePerTurnEach`. Not read: either sentence alone, another subject, "all cards in exile" without "you own" (that is `static.self-counter-exile-abilities`), another limit.
 */
export const STATIC_SELF_OWNED_COUNTER_EXILE_ABILITIES = defineRule<IrStatic>({
  id: 'static.self-owned-counter-exile-abilities',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 108.3 (General)',
    'CR 122.1 (Counters)',
    'CR 602.5b (Activating Activated Abilities)',
  ],
  examples: [
    '~ has all activated abilities of all cards you own in exile with cage counters on them. You may activate each of those abilities only once each turn.',
  ],
  rejects: [
    '~ has all activated abilities of all cards you own in exile with cage counters on them.',
    '~ has all activated abilities of all cards you own in exile with cage counters on them. You may activate each of those abilities only twice each turn.',
    '~ has all activated abilities of all cards in exile with cage counters on them. You may activate each of those abilities only once each turn.',
    '~ has all abilities of all cards you own in exile with cage counters on them. You may activate each of those abilities only once each turn.',
    'Creatures you control have all activated abilities of all cards you own in exile with cage counters on them. You may activate each of those abilities only once each turn.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-owned-counter-exile-abilities';
    const r = sequence(
      spanned(literal('~')),
      pattern(
        / has all activated abilities of all cards you own in exile with ([a-z]+) counters on them\. You may activate each of those abilities only once each turn\./u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who, tail] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: { raw: 'cards' },
            withCounter: tail[1] ?? '',
            youOwn: true,
            oncePerTurnEach: true,
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-battlefield-abilities`: "~ has all activated abilities of all lands on the battlefield." (Manascape Refractor; CR 613.1f, 305.6, 113.6: the activated and mana abilities of
 * the lands on the battlefield, the intrinsic mana ability of a basic land type among them, are given to the permanent in layer 6). The engine's `grantActivatedAbilitiesOfLinkedExile`
 * with `onBattlefield`. Not read: another subject, "all abilities", another kind of permanent than "lands", another zone, "lands you control", "that land", a rider after it.
 */
export const STATIC_SELF_BATTLEFIELD_ABILITIES = defineRule<IrStatic>({
  id: 'static.self-battlefield-abilities',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 305.6 (Lands)',
    'CR 113.6 (Abilities)',
  ],
  examples: ['~ has all activated abilities of all lands on the battlefield.'],
  rejects: [
    '~ has all activated abilities of all lands on the battlefield',
    '~ has all abilities of all lands on the battlefield.',
    '~ has all activated abilities of all lands you control.',
    '~ has all activated abilities of all creatures on the battlefield.',
    '~ has all activated abilities of all lands in your graveyard.',
    '~ has all activated abilities of all lands on the battlefield and flying.',
    '~ has all activated abilities of that land.',
    'Creatures you control have all activated abilities of all lands on the battlefield.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-battlefield-abilities';
    const r = sequence(
      spanned(literal('~')),
      literal(' has all activated abilities of all lands on the battlefield.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: { types: ['land'], raw: 'lands' },
            onBattlefield: true,
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-differently-named-creature-abilities`: "~ has all activated abilities of creatures you control that don't have the same name as ~." (Marvin, Murderous Mimic;
 * CR 613.1f, 201.2). The engine's `grantActivatedAbilitiesOfLinkedExile` with `onBattlefield` and `differentName`. Not read: another subject, another group, "all abilities".
 */
export const STATIC_SELF_DIFFERENTLY_NAMED_CREATURE_ABILITIES = defineRule<IrStatic>({
  id: 'static.self-differently-named-creature-abilities',
  family: 'static',
  leading: ['~'],
  cites: ['CR 613.1f (Interaction of Continuous Effects)', 'CR 201.2 (Name)'],
  examples: [
    "~ has all activated abilities of creatures you control that don't have the same name as ~.",
  ],
  rejects: [
    '~ has all activated abilities of creatures you control.',
    "~ has all abilities of creatures you control that don't have the same name as ~.",
    "~ has all activated abilities of creatures that don't have the same name as ~.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-differently-named-creature-abilities';
    const r = sequence(
      spanned(literal('~')),
      pattern(
        / has all activated abilities of creatures you control that don['’]t have the same name as ~\./u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: { types: ['creature'], controller: 'you', raw: 'creatures you control' },
            onBattlefield: true,
            differentName: true,
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-opponents-creature-abilities`: "~ has all activated abilities of all creatures your opponents control. You may spend mana as though it were mana of any color to
 * activate those abilities." (Drana and Linvala; CR 613.1f, 609.4b). The engine's `grantActivatedAbilitiesOfLinkedExile` with `onBattlefield` and `spendAnyColor`. Not read: another
 * subject, another group, "all abilities", "any type", the second sentence alone.
 */
export const STATIC_SELF_OPPONENTS_CREATURE_ABILITIES = defineRule<IrStatic>({
  id: 'static.self-opponents-creature-abilities',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 609.4b (Effects That Modify Costs and Payment)',
  ],
  examples: [
    '~ has all activated abilities of all creatures your opponents control. You may spend mana as though it were mana of any color to activate those abilities.',
  ],
  rejects: [
    '~ has all activated abilities of all creatures your opponents control. You may spend mana as though it were mana of any type to activate those abilities.',
    '~ has all abilities of all creatures your opponents control. You may spend mana as though it were mana of any color to activate those abilities.',
    '~ has all activated abilities of all creatures your opponents control. You may spend blue mana as though it were mana of any color to activate those abilities.',
    'Creatures you control have all activated abilities of all creatures your opponents control. You may spend mana as though it were mana of any color to activate those abilities.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-opponents-creature-abilities';
    const r = sequence(
      spanned(literal('~')),
      pattern(
        / has all activated abilities of all creatures your opponents control\. You may spend mana as though it were mana of any color to activate those abilities\./u,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [who] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [
          {
            kind: 'grantActivatedAbilitiesOfLinkedExile',
            from: {
              types: ['creature'],
              controller: 'opponent',
              raw: 'creatures your opponents control',
            },
            onBattlefield: true,
            spendAnyColor: true,
          },
        ],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

/**
 * `static.self-abilities-any-color`: "You may spend mana as though it were mana of any color to pay the activation costs of ~'s abilities." (Manascape Refractor; CR 609.4b: mana of any
 * color pays a colored symbol, 602.2b: the cost of an activated ability is paid as a cost is, 113.6: the permission works while the permanent is on the battlefield). The engine's
 * `abilitiesPayAsAnyColor`. Not read: another permanent than `~`, "any type" (CR 609.4b names colorless mana too), another group of abilities ("abilities of lands"), casting spells,
 * a rider after it.
 */
export const STATIC_SELF_ABILITIES_ANY_COLOR = defineRule<IrStatic>({
  id: 'static.self-abilities-any-color',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 609.4b (Effects That Modify Costs and Payment)',
    'CR 602.2b (Activating Activated Abilities)',
    'CR 113.6 (Abilities)',
  ],
  examples: [
    "You may spend mana as though it were mana of any color to pay the activation costs of ~'s abilities.",
  ],
  rejects: [
    "You may spend mana as though it were mana of any color to pay the activation costs of ~'s abilities",
    "You may spend mana as though it were mana of any type to pay the activation costs of ~'s abilities.",
    "You may spend mana as though it were mana of any color to pay the activation costs of lands' abilities.",
    'You may spend mana as though it were mana of any color to pay the activation costs of your abilities.',
    "You may spend mana as though it were mana of any color to pay the activation costs of ~'s abilities and cast spells.",
    "You may spend blue mana as though it were mana of any color to pay the activation costs of ~'s abilities.",
    "You may spend mana as though it were mana of any color to cast ~'s spells.",
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-abilities-any-color';
    const r = sequence(
      literal(
        'You may spend mana as though it were mana of any color to pay the activation costs of ',
      ),
      spanned(literal('~')),
      literal("'s abilities."),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, who] = r.value;
    const subject: IrNoun = {
      kind: 'noun',
      det: 'self',
      filter: { raw: '~' },
      upTo: false,
      plural: false,
      other: false,
      span: who.span,
      rule: id,
    };
    return {
      ok: true,
      value: {
        kind: 'static',
        subject,
        effects: [{ kind: 'abilitiesPayAsAnyColor' }],
        span: { start: pos, end: r.pos },
        rule: id,
      },
      pos: r.pos,
    };
  },
});

export const F144_STATIC_RULES = [
  STATIC_TOP_CARD_ABILITIES,
  STATIC_LINKED_EXILE_ABILITIES,
  STATIC_SELF_LINKED_EXILE_ABILITIES,
  STATIC_SELF_EXILED_CARD_ABILITIES_AND_BONUS,
  STATIC_SELF_GRAVEYARD_ABILITIES,
  STATIC_SELF_COUNTER_EXILE_ABILITIES,
  STATIC_SELF_OWNED_COUNTER_EXILE_ABILITIES,
  STATIC_SELF_BATTLEFIELD_ABILITIES,
  STATIC_SELF_DIFFERENTLY_NAMED_CREATURE_ABILITIES,
  STATIC_SELF_OPPONENTS_CREATURE_ABILITIES,
  STATIC_SELF_ABILITIES_ANY_COLOR,
].map(quietly);
