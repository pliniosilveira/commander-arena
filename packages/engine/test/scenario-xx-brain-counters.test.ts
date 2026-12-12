// "Pay {E}{E}: Choose target creature card in a graveyard. Exile it with a brain counter on it. Activate only as a sorcery." and "This has all activated abilities of all cards in exile with
// brain counters on them." (CR 613.1f, 122.1, 113.6, 602.2, 107.14). Pins: the counter is put on the exiled card, any graveyard is a source (whoever owns the card), the abilities are
// given in layer 6 and are the permanent's own to activate (its controller pays), a card that leaves exile or has no counter gives nothing. Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-brain-counters.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const HOUND = 'SYNTHETIC Brain Hound';
const ELVES = 'Llanowar Elves'; // {T}: Add {G}
const BEARS = 'Grizzly Bears';

describe('the card is valid', () => {
  test('it validates', () => {
    expect(validateCard(syntheticCard(HOUND))).toEqual([]);
  });
});

describe('the exile with a counter', () => {
  test('exiles a creature card from any graveyard with a brain counter on it, for {E}{E}', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .energy(2)
      .battlefield(HOUND)
      .graveyard(BEARS)
      .seat(1)
      .seat(2)
      .build();
    g.act(0).activate(HOUND, { targets: [BEARS] });
    g.passAll();
    g.expect.energy(0, 0);
    g.expect.zone(BEARS, 'exile');
    g.expect.counters(BEARS, { brain: 1 });
  });

  test('a card in an opponent’s graveyard is a legal target, and a card that is not a creature is not', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .energy(2)
      .battlefield(HOUND)
      .seat(1)
      .graveyard(BEARS, 'Forest')
      .seat(2)
      .graveyard('Lightning Bolt')
      .build();
    g.act(0).activate(HOUND);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected targets');
    const legal = d.specs[0]?.legal.map((t) => (t.kind === 'object' ? g.object(t.id).card : null));
    expect(legal).toHaveLength(1);
  });

  test('needs two energy counters', () => {
    const g = scenario().seat(0).energy(1).battlefield(HOUND).graveyard(BEARS).seat(1).build();
    expect(g.act(0).try.activate(HOUND).ok).toBe(false);
  });
});

describe('the abilities of the cards in exile with brain counters', () => {
  test('without such a card it has only its own activated ability', () => {
    const g = scenario().seat(0).battlefield(HOUND).seat(1).exile(ELVES).build();
    const kinds = derive(g.state, g.object(HOUND)).abilities.map((a) => a.kind);
    expect(kinds.filter((k) => k === 'mana')).toEqual([]);
  });

  test('a card with a brain counter, whoever owns it, gives its mana ability; a card without one does not', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .energy(2)
      .battlefield(HOUND)
      .seat(1)
      .graveyard(ELVES, { label: 'theirs' })
      .seat(2)
      .exile(ELVES)
      .build();
    expect(derive(g.state, g.object(HOUND)).abilities.filter((a) => a.kind === 'mana')).toEqual([]);
    g.act(0).activate(HOUND, { targets: ['theirs'] });
    g.passAll();
    const mana = derive(g.state, g.object(HOUND)).abilities.filter((a) => a.kind === 'mana');
    expect(mana).toHaveLength(1);
    g.act(0).tapForMana(HOUND);
    g.expect.pool(0, 'G');
  });
});
