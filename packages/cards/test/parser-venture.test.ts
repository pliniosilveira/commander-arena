// Venture into the dungeon (CR 701.49a-c, 309) and "Room abilities of dungeons you own trigger an additional time" (CR 603.2d): the real lines of Dungeon Map, Radiant Solar, Sefris of
// the Hidden Ways, Thorough Investigation and Hama Pashar, Ruin Seeker, and the venture abilities of Immovable Rod and Midnight Pathlighter. The SYNTHETIC lines are near misses.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const VENTURE = { kind: 'venture', player: { kind: 'you' }, dungeon: 'any' } as const;

describe('"venture into the dungeon"', () => {
  test('Dungeon Map: "{3}, {T}: Venture into the dungeon. Activate only as a sorcery."', () => {
    const [ability] = readAll(
      '{3}, {T}: Venture into the dungeon. Activate only as a sorcery.',
      'artifact',
    ).abilities;
    expect(ability).toEqual({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['3'] }, { kind: 'tap' }],
      effect: VENTURE,
      timing: 'sorcery',
    });
  });

  test('Radiant Solar: the enter trigger, and "{W}, Discard this card: Venture into the dungeon and you gain 3 life." from the hand', () => {
    const abilities = readAll(
      'Whenever this creature or another nontoken creature you control enters, venture into the dungeon.\n{W}, Discard this card: Venture into the dungeon and you gain 3 life.',
      'creature',
      ['Angel'],
    ).abilities;
    expect(abilities.filter((a) => a.kind === 'triggered').map((a) => a.effect)).toEqual([
      VENTURE,
      VENTURE,
    ]);
    expect(abilities.at(-1)).toEqual({
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['W'] }, { kind: 'discardThis' }],
      effect: {
        kind: 'sequence',
        effects: [VENTURE, { kind: 'gainLife', player: { kind: 'you' }, amount: 3 }],
      },
      functionsIn: 'hand',
    });
  });

  test('Sefris of the Hidden Ways: once each turn, and "Create Undead — Whenever you complete a dungeon, return target creature card ..."', () => {
    const abilities = readAll(
      'Whenever one or more creature cards are put into your graveyard from anywhere, venture into the dungeon. This ability triggers only once each turn.\nCreate Undead — Whenever you complete a dungeon, return target creature card from your graveyard to the battlefield.',
      'creature',
      ['Human', 'Wizard'],
    ).abilities;
    expect(abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'putIntoGraveyard', who: 'you', from: 'anywhere', batch: true },
      effect: VENTURE,
      oncePerTurn: true,
    });
    expect(abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dungeonCompleted' },
      effect: { kind: 'moveToZone', to: 'battlefield' },
    });
  });

  test('Thorough Investigation: "Whenever you sacrifice a Clue, venture into the dungeon."', () => {
    const [ability] = readAll(
      'Whenever you sacrifice a Clue, venture into the dungeon.',
      'enchantment',
    ).abilities;
    expect(ability).toEqual({
      kind: 'triggered',
      trigger: { kind: 'permanentSacrificed', by: 'you', filter: { subtypes: ['Clue'] } },
      effect: VENTURE,
    });
  });

  test('Immovable Rod and Midnight Pathlighter: the venture abilities', () => {
    expect(
      readAll('Whenever this artifact becomes untapped, venture into the dungeon.', 'artifact')
        .abilities[0],
    ).toEqual({
      kind: 'triggered',
      trigger: { kind: 'becomesUntapped', what: { kind: 'this' } },
      effect: VENTURE,
    });
    expect(
      readAll(
        'Whenever one or more creatures you control deal combat damage to a player, venture into the dungeon.',
        'creature',
        ['Human', 'Scout'],
      ).abilities[0],
    ).toMatchObject({ kind: 'triggered', effect: VENTURE });
  });

  test.each([
    'Whenever you sacrifice a Clue, venture into the dungeon twice.',
    'Whenever you sacrifice a Clue, venture into Undercity.',
    'Whenever you sacrifice a Clue, each player ventures into the dungeon.',
    'Whenever you sacrifice a Clue, venture into a dungeon.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'enchantment').text).toBe(text);
  });
});

describe('"Room abilities of dungeons you own trigger an additional time."', () => {
  test('Hama Pashar, Ruin Seeker: the engine static', () => {
    expect(
      readAll('Room abilities of dungeons you own trigger an additional time.', 'creature', [
        'Human',
        'Wizard',
      ]).abilities,
    ).toEqual([{ kind: 'static', static: { kind: 'roomAbilitiesTriggerAgain' } }]);
  });

  test.each([
    'Room abilities of dungeons you own trigger two additional times.',
    'Room abilities of dungeons your opponents own trigger an additional time.',
    'Room abilities of dungeons you own trigger an additional time and you draw a card.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'creature', ['Human']).text).toBe(text);
  });
});
