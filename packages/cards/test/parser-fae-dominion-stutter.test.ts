// Fae Dominion (issue 138): "counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control" (CR 118.12a, 608.2c). SYNTHETIC names, real wording.
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  'Counter target spell unless its controller pays {2} plus an additional {1} for each Faerie you control.';

describe('counter unless its controller pays a fixed cost plus a counted amount', () => {
  test('the engine node holds the fixed generic cost and the count', () => {
    const def = parsed('SYNTHETIC Stutter', 'Instant', TEXT, { manaCost: '{U}' });
    expect(def.faces[0]?.spell?.effect).toEqual({
      kind: 'counterUnlessPays',
      objects: { kind: 'target', id: 't1' },
      cost: [{ kind: 'mana', symbols: ['2'] }],
      genericAmount: {
        kind: 'countOf',
        filter: { subtypes: ['Faerie'], controller: 'you' },
      },
    });
  });

  test.each([
    TEXT.replace('{2} plus', '{U} plus'),
    TEXT.replace('additional {1}', 'additional {2}'),
    TEXT.replace(' for each Faerie you control', ''),
    TEXT.replace('its controller', 'that player'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Stutter',
        manaCost: '{U}',
        typeLine: 'Instant',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('sacrifice it unless you return another creature you control to its owner’s hand (Quickling)', () => {
  const QUICK =
    "Flash\nFlying\nWhen ~ enters, sacrifice it unless you return another creature you control to its owner's hand.";

  test('the offer is a choice that leaves the source out, then the sacrifice if it was not taken', () => {
    const def = parsed('SYNTHETIC Springer', 'Creature — Faerie', QUICK, {
      manaCost: '{3}{U}',
      power: '2',
      toughness: '2',
    });
    const trigger = def.faces[0]?.abilities?.find((a) => a.kind === 'triggered');
    expect(trigger?.kind === 'triggered' ? trigger.effect : null).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'may',
          effect: {
            kind: 'moveToZone',
            objects: {
              kind: 'choose',
              filter: { types: ['creature'], other: true, controller: 'you' },
            },
            to: 'hand',
          },
        },
        {
          kind: 'conditional',
          condition: { kind: 'not', term: { kind: 'didPrevious' } },
          effect: { kind: 'sacrifice', objects: { kind: 'this' } },
        },
      ],
    });
  });

  test("another creature of an opponent is not read ('you control' is required)", () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Springer',
        manaCost: '{3}{U}',
        typeLine: 'Creature — Faerie',
        power: '2',
        toughness: '2',
        oracleText: QUICK.replace(' you control', ''),
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('a land that becomes a colored creature with keywords until end of turn (Faerie Conclave)', () => {
  const MANLAND =
    "{1}{U}: ~ becomes a 2/1 blue Faerie creature with flying until end of turn. It's still a land.";

  test('the land is a blue Faerie creature of 2/1 with flying, its land type kept (CR 613.1d, 613.1e, 613.1f)', () => {
    const def = parsed('SYNTHETIC Conclave', 'Land', MANLAND);
    const ability = def.faces[0]?.abilities?.find((a) => a.kind === 'activated');
    expect(ability?.kind === 'activated' ? ability.effect : null).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'setTypes',
          objects: { kind: 'this' },
          types: ['creature'],
          subtypes: ['Faerie'],
          additive: true,
          duration: 'untilEndOfTurn',
        },
        { kind: 'setColors', objects: { kind: 'this' }, colors: ['U'], duration: 'untilEndOfTurn' },
        {
          kind: 'setPt',
          objects: { kind: 'this' },
          power: 2,
          toughness: 1,
          duration: 'untilEndOfTurn',
        },
        {
          kind: 'grantKeyword',
          objects: { kind: 'this' },
          keyword: { kind: 'flying' },
          duration: 'untilEndOfTurn',
        },
      ],
    });
  });

  test.each([
    MANLAND.replace('2/1 ', ''),
    MANLAND.replace('until end of turn', 'until your next turn'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({ name: 'SYNTHETIC Conclave', typeLine: 'Land', oracleText: text }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('exile each creature with power greater (less) than the number of cards in your hand (Nightmare Unmaking)', () => {
  const SWEEP =
    'Choose one —\n• Exile each creature with power greater than the number of cards in your hand.\n• Exile each creature with power less than the number of cards in your hand.';

  test('each mode exiles an `each` selector with the comparison (CR 208.1, 402.1, 608.2c)', () => {
    const def = parsed('SYNTHETIC Sweep', 'Sorcery', SWEEP, { manaCost: '{3}{B}{B}' });
    const modes = def.faces[0]?.spell?.modes ?? [];
    expect(modes.map((m) => m.effect)).toEqual(
      (['greater', 'less'] as const).map((than) => ({
        kind: 'exile',
        objects: {
          kind: 'each',
          filter: { zone: 'battlefield', types: ['creature'], powerComparedToHandSize: than },
        },
      })),
    );
  });

  test.each([
    SWEEP.replaceAll('your hand', 'their hand'),
    SWEEP.replaceAll('power greater than', 'power greater than or equal to'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Sweep',
        manaCost: '{3}{B}{B}',
        typeLine: 'Sorcery',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('look at the top two cards, one into your hand and the other into your graveyard (Nymris)', () => {
  const LOOK =
    'look at the top two cards of your library. Put one of those cards into your hand and the other into your graveyard.';

  test('the engine takes exactly one card, hidden, and the rest go to the graveyard (CR 401.2)', () => {
    const def = parsed(
      'SYNTHETIC Looker',
      'Sorcery',
      `Look at the top two cards of your library. Put one of those cards into your hand and the other into your graveyard.`,
      {
        manaCost: '{1}{U}',
      },
    );
    expect(def.faces[0]?.spell?.effect).toEqual({
      kind: 'lookAtTop',
      count: 2,
      take: { filter: {}, max: 1, min: 1, hidden: true },
      rest: 'graveyard',
    });
  });

  test.each([
    LOOK.replace('top two', 'top three'),
    LOOK.replace('into your hand', 'onto the battlefield'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Looker',
        manaCost: '{1}{U}',
        typeLine: 'Sorcery',
        oracleText: text.charAt(0).toUpperCase() + text.slice(1),
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('choose two target creatures controlled by different players, return those creatures (Run Away Together)', () => {
  const TEXT =
    "Choose two target creatures controlled by different players. Return those creatures to their owners' hands.";

  test('one slot of exactly two targets with different controllers, then the return of that slot (CR 115.1, 601.2c, 400.3)', () => {
    const def = parsed('SYNTHETIC Apart', 'Instant', TEXT, { manaCost: '{1}{U}' });
    expect(def.faces[0]?.spell).toEqual({
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          min: 2,
          max: 2,
          differentControllers: true,
        },
      ],
      effect: { kind: 'moveToZone', objects: { kind: 'target', id: 't1' }, to: 'hand' },
    });
  });

  test('without "controlled by different players" any two creatures may be chosen', () => {
    const def = parsed(
      'SYNTHETIC Apart',
      'Instant',
      TEXT.replace(' controlled by different players', ''),
      { manaCost: '{1}{U}' },
    );
    const [slot] = def.faces[0]?.spell?.targets ?? [];
    expect(slot).toMatchObject({ min: 2, max: 2 });
    expect(slot).not.toHaveProperty('differentControllers');
  });

  test.each([
    TEXT.replace('different players', 'different opponents'),
    TEXT.replace('Choose two', 'Choose up to two'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Apart',
        manaCost: '{1}{U}',
        typeLine: 'Instant',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('you may have it become a red Dragon in addition to its other colors and types (Shadow Puppeteers)', () => {
  const TRIGGER =
    'Whenever a creature you control with flying attacks, you may have it become a red Dragon with base power and toughness 4/4 in addition to its other colors and types until end of turn.';

  test('the colors and the creature type are added, the base power and toughness set, and the trigger is optional (CR 613.1d, 613.1e, 613.4b, 608.2d)', () => {
    const def = parsed('SYNTHETIC Puppets', 'Creature — Faerie Wizard', TRIGGER, {
      manaCost: '{6}{U}',
      power: '4',
      toughness: '4',
    });
    const trigger = def.faces[0]?.abilities?.find((a) => a.kind === 'triggered');
    expect(trigger).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'attacks',
        what: { types: ['creature'], keywords: ['flying'], controller: 'you' },
      },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'setTypes',
            objects: { kind: 'triggerSubject' },
            subtypes: ['Dragon'],
            additive: true,
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'setColors',
            objects: { kind: 'triggerSubject' },
            colors: ['R'],
            duration: 'untilEndOfTurn',
            additive: true,
          },
          {
            kind: 'setPt',
            objects: { kind: 'triggerSubject' },
            power: 4,
            toughness: 4,
            duration: 'untilEndOfTurn',
          },
        ],
      },
      optional: true,
    });
  });

  test.each([
    TRIGGER.replace('colors and types', 'types'),
    TRIGGER.replace(' with base power and toughness 4/4', ''),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Puppets',
        manaCost: '{6}{U}',
        typeLine: 'Creature — Faerie Wizard',
        power: '4',
        toughness: '4',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('whenever you cast a Faerie or Wizard permanent spell, copy it (Archmage of Echoes)', () => {
  const HALL = 'Whenever you cast a Faerie or Wizard permanent spell, copy it.';

  test('a permanent spell is one that is no instant and no sorcery (CR 110.4b)', () => {
    const def = parsed('SYNTHETIC Hall', 'Enchantment', HALL, { manaCost: '{3}{U}' });
    expect(def.faces[0]?.abilities?.find((a) => a.kind === 'triggered')).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: {
          notTypes: ['instant', 'sorcery'],
          stackKind: 'spell',
          anyOf: [{ subtypes: ['Faerie'] }, { subtypes: ['Wizard'] }],
        },
        by: 'you',
      },
      effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'no' },
    });
  });

  test.each([
    HALL.replace('Faerie or Wizard', 'instant or sorcery'),
    HALL.replace('Faerie or Wizard permanent', 'Faerie or Wizard noncreature permanent'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Hall',
        manaCost: '{3}{U}',
        typeLine: 'Enchantment',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('put onto the battlefield under your control all creature cards in all graveyards that were put there from the battlefield this turn (Thrilling Encore)', () => {
  const TEXT =
    'Put onto the battlefield under your control all creature cards in all graveyards that were put there from the battlefield this turn.';

  test('every creature card of any graveyard that died this turn enters under your control (CR 404.1, 700.4, 110.2a)', () => {
    const def = parsed('SYNTHETIC Encore', 'Instant', TEXT, { manaCost: '{4}{B}' });
    expect(def.faces[0]?.spell?.effect).toEqual({
      kind: 'moveToZone',
      objects: {
        kind: 'each',
        filter: { zone: 'graveyard', types: ['creature'], putFromBattlefieldThisTurn: true },
      },
      to: 'battlefield',
      controller: 'you',
    });
  });

  test.each([
    TEXT.replace(' under your control', ''),
    TEXT.replace('all creature cards', 'target creature card'),
    TEXT.replace(
      ' that were put there from the battlefield this turn',
      ' that were put there this turn',
    ),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Encore',
        manaCost: '{4}{B}',
        typeLine: 'Instant',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('a token with a quoted ability, then "the token is goaded for the rest of the game" (Nettling Nuisance)', () => {
  const TRIGGER =
    'Whenever one or more Faeries you control deal combat damage to a player, that player creates a 4/2 red Pirate creature token with "This token can\'t block." The token is goaded for the rest of the game.';

  test('the damaged player creates the token, which is goaded with no end (CR 701.15a, 611.2b)', () => {
    const def = parsed('SYNTHETIC Nuis', 'Creature — Faerie Rogue', TRIGGER, {
      manaCost: '{2}{B}',
      power: '3',
      toughness: '1',
    });
    const trigger = def.faces[0]?.abilities?.find((a) => a.kind === 'triggered');
    const effect = trigger?.kind === 'triggered' ? trigger.effect : null;
    expect(effect?.kind === 'sequence' ? effect.effects.map((e) => e.kind) : null).toEqual([
      'createToken',
      'goad',
    ]);
    expect(effect?.kind === 'sequence' ? effect.effects[1] : null).toEqual({
      kind: 'goad',
      objects: { kind: 'moved' },
      forever: true,
    });
  });

  test('a quoted token followed by another sentence stays one sentence, as before', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Nuis',
        manaCost: '{2}{B}',
        typeLine: 'Creature — Faerie Rogue',
        power: '3',
        toughness: '1',
        oracleText: TRIGGER.replace(
          'The token is goaded for the rest of the game',
          'The token is goaded',
        ),
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('you may pay {X}; when you do, you may cast target instant or sorcery card with mana value X from a graveyard (Halo Forager)', () => {
  const TRIGGER =
    'When ~ enters, you may pay {X}. When you do, you may cast target instant or sorcery card with mana value X from a graveyard without paying its mana cost. If that spell would be put into a graveyard, exile it instead.';

  test('the number paid is the mana value of the target, cast free and exiled instead of going to a graveyard (CR 107.3f, 603.12, 118.9, 614.1a)', () => {
    const def = parsed('SYNTHETIC Forager', 'Creature — Faerie Rogue', `Flying\n${TRIGGER}`, {
      manaCost: '{1}{U}{B}',
      power: '2',
      toughness: '1',
    });
    const trigger = def.faces[0]?.abilities?.find((a) => a.kind === 'triggered');
    expect(trigger?.kind === 'triggered' ? trigger.effect : null).toEqual({
      kind: 'payAnyAmount',
      symbol: '1',
      reflexive: {
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: {
                zone: 'graveyard',
                manaValueTriggerAmount: true,
                anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
              },
            },
          },
        ],
        effect: {
          kind: 'castCard',
          object: { kind: 'target', id: 't1' },
          exileInstead: true,
          free: true,
        },
      },
    });
  });

  test('without the exile rider the mana value X is still read, and a fixed number is not the paid amount', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Forager',
        manaCost: '{1}{U}{B}',
        typeLine: 'Creature — Faerie Rogue',
        power: '2',
        toughness: '1',
        oracleText: TRIGGER.replace('with mana value X', 'with mana value 3'),
      }),
    );
    expect(JSON.stringify(imported.definition.faces[0]?.abilities)).not.toContain(
      'manaValueTriggerAmount',
    );
  });
});

describe('{X}{U/B}: choose a color, exile the top X cards, a token for each card of the chosen color (Oona, Queen of the Fae)', () => {
  const ABILITY =
    '{X}{U/B}: Choose a color. Target opponent exiles the top X cards of their library. For each card of the chosen color exiled this way, create a 1/1 blue and black Faerie Rogue creature token with flying.';

  test('the color is chosen as the ability resolves, and the tokens are counted among the cards exiled (CR 105.1, 608.2c, 608.2d)', () => {
    const def = parsed(
      'SYNTHETIC Queen',
      'Legendary Creature — Faerie Wizard',
      `Flying\n${ABILITY}`,
      {
        manaCost: '{3}{U/B}{U/B}{U/B}',
        power: '5',
        toughness: '5',
      },
    );
    const activated = def.faces[0]?.abilities?.find((a) => a.kind === 'activated');
    expect(activated?.kind === 'activated' ? activated.cost : null).toEqual([
      { kind: 'mana', symbols: ['X', 'U/B'] },
    ]);
    const effect = activated?.kind === 'activated' ? activated.effect : null;
    const steps = effect?.kind === 'sequence' ? effect.effects : [];
    expect(steps.map((e) => e.kind)).toEqual(['chooseColor', 'exileTop', 'createToken']);
    expect(steps[2]?.kind === 'createToken' ? steps[2].count : null).toEqual({
      kind: 'movedCount',
      filter: { chosenColor: true },
    });
  });

  test('a hybrid symbol beside X is an ordinary cost', () => {
    const def = parsed('SYNTHETIC Rotator', 'Artifact', '{X}{R/G}, {T}: Draw X cards.', {
      manaCost: '{2}',
    });
    const activated = def.faces[0]?.abilities?.find((a) => a.kind === 'activated');
    expect(activated?.kind === 'activated' ? activated.cost : null).toEqual([
      { kind: 'mana', symbols: ['X', 'R/G'] },
      { kind: 'tap' },
    ]);
  });

  test.each([
    ABILITY.replace('of the chosen color', 'of that color'),
    ABILITY.replace('Choose a color. ', ''),
    ABILITY.replace('exiled this way', 'put into a graveyard this way'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Queen',
        manaCost: '{3}{U/B}{U/B}{U/B}',
        typeLine: 'Legendary Creature — Faerie Wizard',
        power: '5',
        toughness: '5',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('you may cast this spell as though it had flash by tapping three untapped creatures you control with flying (Tegwyll’s Scouring)', () => {
  const PERMISSION =
    'You may cast ~ as though it had flash by tapping three untapped creatures you control with flying in addition to paying its other costs.';
  const SPELL = `${PERMISSION}\nDestroy all creatures. Create three 1/1 black Faerie Rogue creature tokens with flying.`;

  test('the spell’s own permission costs the tapping of the creatures (CR 601.3b, 601.2h, 118.8)', () => {
    const def = parsed('SYNTHETIC Scouring', 'Sorcery', SPELL, { manaCost: '{4}{B}{B}' });
    const statics = (def.faces[0]?.abilities ?? []).filter((a) => a.kind === 'static');
    expect(statics).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'castAsThoughFlash',
          spells: { kind: 'this' },
          instantSpeedTap: {
            filter: { types: ['creature'], keywords: ['flying'], controller: 'you' },
            count: 3,
          },
        },
      },
    ]);
    expect(def.faces[0]?.spell?.effect?.kind).toBe('sequence');
  });

  test.each([
    SPELL.replace(' by tapping three untapped creatures you control with flying', ''),
    SPELL.replace('untapped ', ''),
    SPELL.replace('by tapping', 'by sacrificing'),
    SPELL.replace('you control with flying', 'an opponent controls'),
    SPELL.replace(' in addition to paying its other costs', ''),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Scouring',
        manaCost: '{4}{B}{B}',
        typeLine: 'Sorcery',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
