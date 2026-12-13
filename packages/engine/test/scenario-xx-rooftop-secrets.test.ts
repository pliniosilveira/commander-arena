// "You may pay {0} rather than pay the mana cost for Zombie creature spells you cast." (Rooftop Storm shape: `grantEnergyAlternative` with 0 energy and a creature type, no once-a-turn
// limit) and "Whenever you cast a spell from your graveyard, draw a card." (Secrets of the Dead shape: a `castSpell` trigger on `castFromOwnGraveyard`).
// Pins: CR 118.9 (an alternative cost replaces the mana cost; the spell keeps its mana cost and mana value), CR 601.2b (the alternative cost is chosen as the spell is cast), CR 613.1f
// (a static ability of a permanent gives it to spells), CR 601.2i and 603.2 (the trigger fires as the spell becomes cast, so it resolves before the spell), CR 404.1 (a graveyard is
// its owner's). Four seats are used to show an opponent's Zombie spell and graveyard are not the controller's. Cards are SYNTHETIC; rulings of the real cards are from the issue's card
// data and were not re-checked against Scryfall here.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const STORM = 'SYNTHETIC Zero Zombie Storm';
const SECRETS = 'SYNTHETIC Graveyard Secrets';
const ZOMBIE = 'SYNTHETIC Costly Zombie'; // {5}{B} Zombie creature
const OTHER = 'SYNTHETIC Costly Beast'; // {5}{G} Beast creature
const ECHO = 'SYNTHETIC Echo Rite'; // {5}{B} sorcery with flashback {B}

const storm = singleFaceCard({
  name: STORM,
  manaCost: ['5', 'U'],
  types: ['enchantment'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'You may pay {0} rather than pay the mana cost for Zombie creature spells you cast.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantEnergyAlternative',
        what: { controller: 'you', types: ['creature'], subtypes: ['Zombie'] },
        energy: 0,
      },
    },
  ],
});
const secrets = singleFaceCard({
  name: SECRETS,
  manaCost: ['2', 'U'],
  types: ['enchantment'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Whenever you cast a spell from your graveyard, draw a card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: { stackKind: 'spell', castFromOwnGraveyard: true },
        by: 'you',
      },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});
const creature = (name: string, subtype: string, color: 'B' | 'G', extra = {}) =>
  singleFaceCard({
    name,
    manaCost: ['5', color],
    types: ['creature'],
    subtypes: [subtype],
    colors: [color],
    colorIdentity: [color],
    power: 2,
    toughness: 2,
    oracleText: '',
    ...extra,
  });
const zombie = creature(ZOMBIE, 'Zombie', 'B');
const beast = creature(OTHER, 'Beast', 'G');
const echo = singleFaceCard({
  name: ECHO,
  manaCost: ['5', 'B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'You gain 3 life. Flashback {B}',
  spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 } },
  abilities: [
    { kind: 'keyword', keyword: { kind: 'flashback', cost: [{ kind: 'mana', symbols: ['B'] }] } },
  ],
});

test('the synthetic enchantments are valid', () => {
  expect(validateCard(storm)).toEqual([]);
  expect(validateCard(secrets)).toEqual([]);
});

describe('"You may pay {0} rather than pay the mana cost for Zombie creature spells you cast"', () => {
  const game = () =>
    scenario({ seats: 4 })
      .define(storm)
      .define(zombie)
      .define(beast)
      .seat(0)
      .battlefield(STORM)
      .hand(ZOMBIE, ZOMBIE, OTHER)
      .seat(1)
      .hand(ZOMBIE)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('a Zombie creature spell is cast with no mana, as often as there are Zombies', () => {
    const g = game();
    g.act(0).cast('SYNTHETIC Costly Zombie[1]', { alternative: 'energyGrant' });
    g.passAll();
    g.expect.zone(ZOMBIE, 'battlefield', { seat: 0 });
    // No once-a-turn limit: the second Zombie is offered the same way.
    g.act(0).cast(ZOMBIE, { alternative: 'energyGrant' });
    g.passAll();
    g.expect.noObject(ZOMBIE, { zone: 'hand', seat: 0 });
  });

  test('another creature type is not offered it', () => {
    const g = game();
    g.expect.illegal(0, { cast: OTHER, alternative: 'energyGrant' });
  });

  test('the Zombie spell of another player is not offered it: "you cast"', () => {
    const g = game();
    g.expect.illegal(1, { cast: ZOMBIE, alternative: 'energyGrant' });
  });
});

describe('"{0} rather than the mana cost for Zombie creature spells you cast" with a graveyard permission (Gisa and Geralf)', () => {
  const GISA = 'SYNTHETIC Graveyard Necromancer';
  const necromancer = singleFaceCard({
    name: GISA,
    manaCost: ['2', 'U', 'B'],
    types: ['creature'],
    colors: ['U', 'B'],
    colorIdentity: ['U', 'B'],
    power: 4,
    toughness: 4,
    oracleText:
      'Once during each of your turns, you may cast a Zombie creature spell from your graveyard.',
    abilities: [
      {
        kind: 'static',
        static: {
          kind: 'playFromGraveyardOnceEachTurn',
          cast: { types: ['creature'], subtypes: ['Zombie'] },
        },
      },
    ],
  });
  const game = (withStorm: boolean) => {
    let b = scenario({ seats: 2 }).define(storm).define(necromancer).define(zombie).seat(0);
    b = withStorm ? b.battlefield(STORM, GISA) : b.battlefield(GISA);
    return b.graveyard(ZOMBIE, ZOMBIE).seat(1).at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('a Zombie in the graveyard is cast for {0}, once during the turn (CR 118.9, 601.2a)', () => {
    const g = game(true);
    g.act(0).cast('SYNTHETIC Costly Zombie[1]', { alternative: 'energyGrant' });
    g.passAll();
    g.expect.zone(ZOMBIE, 'battlefield', { seat: 0 });
    // The permission is used up: the second Zombie in the graveyard cannot be cast.
    g.expect.illegal(0, { cast: ZOMBIE, alternative: 'energyGrant' });
  });

  test('without the {0} permanent the graveyard Zombie is not cast for free', () => {
    const g = game(false);
    g.expect.illegal(0, { cast: 'SYNTHETIC Costly Zombie[1]', alternative: 'energyGrant' });
  });
});

describe('"Whenever you cast a spell from your graveyard, draw a card"', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(secrets)
      .define(echo)
      .define(zombie)
      .seat(0)
      .battlefield(SECRETS)
      .battlefield('Swamp', { count: 6 })
      .graveyard(ECHO)
      .hand(ZOMBIE)
      .library('Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Plains', 'Plains', 'Plains')
      .seat(2)
      .library('Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('casting from the graveyard draws a card, and the trigger resolves before the spell', () => {
    const g = game();
    g.expect.handSize(0, 1);
    g.act(0).cast(ECHO, { alternative: 'flashback', pay: true });
    g.expect.stack([`${SECRETS} (ability)`, ECHO]);
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.life(0, 43);
    g.expect.zone(ECHO, 'exile');
  });

  test('casting from the hand draws nothing', () => {
    const g = game();
    g.act(0).cast(ZOMBIE, { pay: true });
    g.expect.stack([ZOMBIE]);
    g.expect.handSize(0, 0);
  });
});
