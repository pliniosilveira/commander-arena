import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "When ~ enters, reveal the top N cards of your library. Put all <kind> cards [with mana value M or less] from among them into your hand / onto the battlefield and the rest on the bottom of
// your library in a random order" and the "any number of" form (Marina Vendrell, Muxus, Goblin Grandee, Torsten, Founder of Benalia; CR 701.20a, 608.2c, 608.2d, 401.4): every card of
// the kind among the revealed ones goes (no choice), or as many as the player picks; the rest go to the bottom in a random order.
describe('reads the wordings', () => {
  it.each([
    'When SYNTHETIC Reader enters, reveal the top seven cards of your library. Put all enchantment cards from among them into your hand and the rest on the bottom of your library in a random order.',
    'When SYNTHETIC Reader enters, reveal the top six cards of your library. Put all Goblin creature cards with mana value 5 or less from among them onto the battlefield and the rest on the bottom of your library in a random order.',
    'When SYNTHETIC Reader enters, reveal the top seven cards of your library. Put any number of creature and/or land cards from among them into your hand and the rest on the bottom of your library in a random order.',
  ])('%s', (text) => {
    const card = parsed('SYNTHETIC Reader', 'Artifact', text.replaceAll('SYNTHETIC Reader', '~'), {
      manaCost: '{3}',
    });
    expect(JSON.stringify(card)).toContain('"revealAll":true');
  });
});

const TOP = ['Island', 'Island', 'Grizzly Bears', 'Forest', 'Island', 'Island', 'Island', 'Island'];

const ENCHANT = parsed(
  'SYNTHETIC Archivist',
  'Artifact',
  'When ~ enters, reveal the top four cards of your library. Put all land cards from among them into your hand and the rest on the bottom of your library in a random order.',
  { manaCost: '{1}' },
);

describe('runs it', () => {
  it('puts every card of the kind into the hand and the rest on the bottom', () => {
    const g = scenario()
      .define(ENCHANT)
      .seat(0)
      .hand('SYNTHETIC Archivist')
      .battlefield('Plains')
      .library(...TOP)
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Archivist', { pay: true });
    g.passAll();
    // Top four: Island, Island, Grizzly Bears, Forest. Both Islands and the Forest are lands.
    g.expect.zone('Forest', 'hand', { seat: 0, count: 1 });
    g.expect.zone('Island', 'hand', { seat: 0, count: 2 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0, count: 0 });
    g.expect.zone('Grizzly Bears', 'library', { seat: 0, count: 1 });
    g.expect.invariants();
  });
});

const GRANDEE = parsed(
  'SYNTHETIC Goblin Grandee',
  'Creature — Goblin',
  'When ~ enters, reveal the top six cards of your library. Put all Goblin creature cards with mana value 5 or less from among them onto the battlefield and the rest on the bottom of your library in a random order.',
  { manaCost: '{1}', power: '1', toughness: '1' },
);
const SMALL = parsed('SYNTHETIC Small Goblin', 'Creature — Goblin', '', {
  manaCost: '{R}',
  power: '1',
  toughness: '1',
});
const BIG = parsed('SYNTHETIC Big Goblin', 'Creature — Goblin', '', {
  manaCost: '{5}{R}',
  power: '6',
  toughness: '6',
});

describe('a subtype with a mana value bound, onto the battlefield', () => {
  it('puts the small Goblin onto the battlefield and leaves the big one and the Bears in the library', () => {
    const g = scenario()
      .define(GRANDEE)
      .define(SMALL)
      .define(BIG)
      .seat(0)
      .hand(GRANDEE.name)
      .battlefield('Plains')
      .library(
        SMALL.name,
        BIG.name,
        'Grizzly Bears',
        'Island',
        'Island',
        'Island',
        'Island',
        'Island',
      )
      .seat(1)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(GRANDEE.name, { pay: true });
    g.passAll();
    g.expect.zone(SMALL.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(BIG.name, 'library', { seat: 0, count: 1 });
    g.expect.zone('Grizzly Bears', 'library', { seat: 0, count: 1 });
    g.expect.invariants();
  });
});
