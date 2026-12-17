// The Merciless Rage deck (issue 203), group A+E: the wordings read, with the engine nodes they lower to, and the near misses they must not read. The engine runs the real
// cards in convert-grammar-engine-merciless-ae.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('Bone Miser: "Whenever you discard a noncreature, nonland card" (CR 701.9a, 205.2)', () => {
  test('two excluded card types are a filter of both', () => {
    const parsed = readAll(
      'Whenever you discard a noncreature, nonland card, draw a card.',
      'creature',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: {
          kind: 'discarded',
          who: 'you',
          filter: { notTypes: ['creature', 'land'] },
        },
        effect: { kind: 'draw', count: 1, player: { kind: 'you' } },
      },
    ]);
  });

  test('other players and batches (SYNTHETIC)', () => {
    const opp = readAll(
      'Whenever an opponent discards a noncreature, nonland card, you gain 1 life.',
      'creature',
    );
    expect(opp.abilities[0]).toMatchObject({
      trigger: { who: 'opponent', filter: { notTypes: ['creature', 'land'] } },
    });
    const batch = readAll(
      'Whenever you discard one or more noncreature, nonland cards, you gain 1 life.',
      'creature',
    );
    expect(batch.abilities[0]).toMatchObject({
      trigger: { batch: true, filter: { notTypes: ['creature', 'land'] } },
    });
  });

  test.each([
    'Whenever you discard a noncreature nonland card, draw a card.',
    'Whenever you discard a noncreature, land card, draw a card.',
    'Whenever you discard a noncreature, nonland, nonartifact card, draw a card.',
    'Whenever you discard an noncreature, nonland card, draw a card.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('Call to the Netherworld: "target black creature card from your graveyard" (CR 105.1, 404.1)', () => {
  test("the real line: a black creature card of the controller's graveyard returns to the hand", () => {
    const parsed = readAll(
      'Return target black creature card from your graveyard to your hand.',
      'sorcery',
    );
    expect(parsed.spell).toEqual({
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', types: ['creature'], colors: ['B'], controller: 'you' },
          },
        },
      ],
      effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
    });
  });

  test('another color and another type (SYNTHETIC)', () => {
    const red = readAll('Return target red card from your graveyard to your hand.', 'sorcery');
    expect(red.spell).toMatchObject({
      targets: [{ what: { filter: { colors: ['R'], zone: 'graveyard' } } }],
    });
    const green = readAll(
      'Return target green artifact card from your graveyard to your hand.',
      'sorcery',
    );
    expect(green.spell).toMatchObject({
      targets: [{ what: { filter: { colors: ['G'], types: ['artifact'] } } }],
    });
  });

  test.each([
    'Return target black or red creature card from your graveyard to your hand.',
    'Return target black and red creature card from your graveyard to your hand.',
    'Return target blackcreature card from your graveyard to your hand.',
    'Return target black black creature card from your graveyard to your hand.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'sorcery')).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('Sanctum of Eternity: "Return target commander you own from the battlefield to your hand" (CR 108.3, 903.3)', () => {
  test("the real ability: a commander of the controller, to the controller's (the owner's) hand", () => {
    const parsed = readAll(
      '{2}, {T}: Return target commander you own from the battlefield to your hand. Activate only during your turn.',
      'land',
    );
    expect(parsed.abilities).toMatchObject([
      {
        kind: 'activated',
        targets: [{ what: { kind: 'object', filter: { commander: 'yours' } } }],
        effect: { kind: 'moveToZone', to: 'hand' },
        activateOnlyIf: { kind: 'yourTurn' },
      },
    ]);
  });

  test('without the zone, and a creature commander (SYNTHETIC)', () => {
    const plain = readAll('{T}: Return target commander you own to your hand.', 'land');
    expect(plain.abilities[0]).toMatchObject({
      targets: [{ what: { filter: { commander: 'yours' } } }],
    });
    const creature = readAll('{T}: Return target creature commander you own to your hand.', 'land');
    expect(creature.abilities[0]).toMatchObject({
      targets: [{ what: { filter: { commander: 'yours', types: ['creature'] } } }],
    });
  });

  test.each([
    '{T}: Return target commander to your hand.',
    '{T}: Return target commander from the battlefield to your hand.',
    '{T}: Return target commander you control to your hand.',
    '{T}: Return target commander you own from your graveyard to your hand.',
    '{T}: Return target commander you own from the battlefield to its owner’s library.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'land')).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('Skyfire Phoenix: "When you cast your commander" (CR 903.3, 601.2i)', () => {
  const effect = 'draw a card.';

  test('your commander is a commander its owner designated, cast by you', () => {
    const parsed = readAll(`When you cast your commander, ${effect}`, 'creature');
    expect(parsed.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          by: 'you',
          filter: { stackKind: 'spell', commander: 'yours' },
        },
      },
    ]);
  });

  test('a commander spell is any commander (SYNTHETIC)', () => {
    const you = readAll(`Whenever you cast a commander spell, ${effect}`, 'creature');
    expect(you.abilities[0]).toMatchObject({
      trigger: { by: 'you', filter: { stackKind: 'spell', commander: true } },
    });
    const opp = readAll(`Whenever an opponent casts a commander spell, ${effect}`, 'creature');
    expect(opp.abilities[0]).toMatchObject({
      trigger: { by: 'opponent', filter: { stackKind: 'spell', commander: true } },
    });
  });

  test.each([
    `When you cast your commander spell, ${effect}`,
    `When an opponent casts your commander, ${effect}`,
    `When you cast your commander that targets a creature, ${effect}`,
    `When you cast your commanders, ${effect}`,
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});

describe('Greven, Predator Captain: "gets +X/+0, where X is the amount of life you\'ve lost this turn" (CR 119.3, 613.4c)', () => {
  test('a static +X/+0 that follows the life lost', () => {
    const parsed = readAll(
      "~ gets +X/+0, where X is the amount of life you've lost this turn.",
      'creature',
    );
    expect(parsed.abilities).toMatchObject([
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          power: { kind: 'controllerLifeLostThisTurn' },
          toughness: 0,
        },
      },
    ]);
  });

  test('the curly apostrophe and the older wording', () => {
    expect(
      readAll('~ gets +X/+0, where X is the amount of life you’ve lost this turn.', 'creature')
        .abilities,
    ).toHaveLength(1);
    expect(
      readAll('~ gets +X/+0, where X is the amount of life you lost this turn.', 'creature')
        .abilities[0],
    ).toMatchObject({ static: { power: { kind: 'controllerLifeLostThisTurn' } } });
  });

  test.each([
    "~ gets +X/+0, where X is the amount of life you've lost.",
    '~ gets +X/+0, where X is the amount of life your opponents have lost this turn.',
    "~ gets +X/+0, where X is the amount of life you've gained this turn.",
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'creature')).toMatchObject({ reason: expect.any(String) });
  });
});

describe('Hedonist\'s Trove: "You may play lands / cast spells from among cards exiled with ~" (CR 607.2a, 601.2a, 305.1)', () => {
  // The cards are the ones the permanent exiled with its linked ability: a face with no ability that exiles is refused as a whole.
  const EXILE = 'When ~ enters, exile target opponent’s graveyard.\n';

  test('the lands, and the spells with the once-a-turn sentence', () => {
    const lands = readAll(
      `${EXILE}You may play lands from among cards exiled with ~.`,
      'enchantment',
    );
    expect(lands.abilities[1]).toEqual({
      kind: 'static',
      static: { kind: 'playFromLinkedExile', what: 'lands' },
    });
    const spells = readAll(
      `${EXILE}You may cast spells from among cards exiled with ~. You can’t cast more than one spell this way each turn.`,
      'enchantment',
    );
    expect(spells.abilities[1]).toEqual({
      kind: 'static',
      static: { kind: 'playFromLinkedExile', what: 'spells', onceEachTurn: true },
    });
  });

  test('the spells with no limit are a permission of their own', () => {
    const spells = readAll(
      `${EXILE}You may cast spells from among cards exiled with ~.`,
      'enchantment',
    );
    expect(spells.abilities[1]).toEqual({
      kind: 'static',
      static: { kind: 'playFromLinkedExile', what: 'spells' },
    });
  });

  test("the enters trigger's exile is linked to the permissions", () => {
    const parsed = readAll(
      `${EXILE}You may play lands from among cards exiled with ~.`,
      'enchantment',
    );
    expect(parsed.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: { kind: 'exile', linked: true },
    });
  });

  test.each([
    'You may play lands from among cards exiled with ~. You can’t cast more than one spell this way each turn.',
    'You may cast spells from among cards exiled with ~. You can’t cast more than two spells this way each turn.',
    'You may cast spells from among cards exiled with ~. You can’t cast more than one spell this way.',
    'You may play cards from among cards exiled with ~.',
    'You may cast a spell from among cards exiled with ~.',
  ])('is not read: %s', (text) => {
    expect(dropped(text, 'enchantment')).toMatchObject({ reason: expect.any(String) });
  });
});
