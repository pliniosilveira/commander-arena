// Radioactive Spider (spidersssss deck, issue 1201), read by the grammar and run by the engine: "Search your library for a Spider Hero card": two creature types said one
// after the other are one card that has both (CR 205.3a, 205.3m (Subtypes)). The other cards are SYNTHETIC. Pins: CR 701.23a and 701.23b (Search: a card of a stated
// quality may be left unfound), CR 602.5d (Activating Activated Abilities: "Activate only as a sorcery").
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const spider = parsed(
  'Radioactive Spider',
  'Creature — Spider',
  'Reach, deathtouch\nFateful Bite — {2}, Sacrifice ~: Search your library for a Spider Hero card, reveal it, put it into your hand, then shuffle. Activate only as a sorcery.',
  { manaCost: '{G}', power: '1', toughness: '1', colors: ['G'] },
);
const spiderHero = parsed('SYNTHETIC Web Hero', 'Creature — Spider Human Hero', 'Reach', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const plainSpider = parsed('SYNTHETIC Plain Spider', 'Creature — Spider', 'Reach', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const plainHero = parsed('SYNTHETIC Plain Hero', 'Creature — Human Hero', 'Vigilance', {
  manaCost: '{1}{W}',
  power: '2',
  toughness: '2',
  colors: ['W'],
});

const build = (library: string[]) =>
  scenario({ seats: 2 })
    .define(spider)
    .define(spiderHero)
    .define(plainSpider)
    .define(plainHero)
    .seat(0)
    .battlefield(spider.name, 'Forest', 'Forest')
    .library(...library)
    .seat(1)
    .library('Island', 'Island')
    .at('precombatMain', { active: 0 })
    .build();

describe('"Search your library for a Spider Hero card"', () => {
  test('the ability reads both creature types as one card that has them all', () => {
    const ability = spider.faces[0]?.abilities[2];
    expect(ability).toMatchObject({
      kind: 'activated',
      timing: 'sorcery',
      cost: [{ kind: 'mana' }, { kind: 'sacrifice', what: { kind: 'this' } }],
      effect: { kind: 'search', filter: { subtypes: ['Spider', 'Hero'] }, max: 1, reveal: true },
    });
  });

  test('only a card with both types is offered; the one found goes to the hand', () => {
    const g = build([plainSpider.name, plainHero.name, spiderHero.name, 'Forest']);
    g.act(0).activate(spider.name, { pay: true });
    g.expect.zone(spider.name, 'graveyard');
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the search');
    // Of the Spider, the Hero, the Spider Hero and the Forest, one card only is offered.
    expect(d.legal.length).toBe(1);
    g.act(0).chooseCards(spiderHero.name);
    g.expect.zone(spiderHero.name, 'hand');
    g.expect.invariants();
  });

  test('a library with no Spider Hero may find nothing (CR 701.23b)', () => {
    const g = build([plainSpider.name, plainHero.name, 'Forest']);
    g.act(0).activate(spider.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') {
      expect(d.legal).toEqual([]);
      g.act(0).chooseCards();
    }
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('a run of words that are not all creature types is not read as subtypes', () => {
    const card = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Odd Search',
        typeLine: 'Sorcery',
        manaCost: '{G}',
        oracleText:
          'Search your library for a Spider Regna card, reveal it, put it into your hand, then shuffle.',
      }),
    );
    expect(card.support.status).toBe('unsupported');
  });
});
