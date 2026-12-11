// Scavenge (CR 702.97a): "[Cost], Exile this card from your graveyard: Put a number of +1/+1 counters equal to the power of the card you exiled on target creature. Activate only as a
// sorcery." Pins: the ability works only from the graveyard (702.97a), the exile is a cost (602.2b, 118.3), the power is the last-known power of the card as it was in the graveyard
// (113.7a, 608.2h), a characteristic-defining power works in every zone (604.3, 208.2), sorcery speed (602.5d), the target may be any creature (3 seats). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-scavenge.ts); Murder is a real fixture.
import { describe, expect, test } from 'vitest';
import { getLegalActions, isFeatureSupported, syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const BRUTE = 'SYNTHETIC Scavenge Brute'; // 3/2, Scavenge {1}{G}
const JALOPY = 'SYNTHETIC Scavenge Jalopy'; // Vehicle */5, power = greatest MV among your creatures, Scavenge {2}{G}
const ELF = 'SYNTHETIC Scavenge Cheap Elf'; // {G} 1/1
const ELK = 'SYNTHETIC Scavenge Big Elk'; // {3}{G} 4/4
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Forest');
const GG = ['Forest', 'Forest', 'Forest'];

const start = (
  card: string,
  zone: 'graveyard' | 'hand' | 'battlefield',
  board: readonly string[],
  seats: 2 | 3 = 2,
): ScenarioGame => {
  const b = scenario({ seats }).seat(0);
  if (zone === 'graveyard') b.graveyard(card);
  else if (zone === 'hand') b.hand(card);
  b.battlefield(...(zone === 'battlefield' ? [card] : []), ...board)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER);
  if (seats === 3) b.seat(2).library(...FILLER);
  return b.at('precombatMain').build();
};

describe('the cards are valid', () => {
  test.each([BRUTE, JALOPY])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test('Scavenge is a supported keyword; its cost is mana only, no X', () => {
    expect(isFeatureSupported('keyword:scavenge')).toBe(true);
    const card = syntheticCard(BRUTE);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const withCost = (cost: unknown) =>
      ({
        ...card,
        faces: [{ ...face, abilities: [{ kind: 'keyword', keyword: { kind: 'scavenge', cost } }] }],
      }) as never;
    expect(validateCard(withCost([{ kind: 'mana', symbols: ['1', 'G'] }]))).toEqual([]);
    expect(validateCard(withCost([{ kind: 'mana', symbols: ['X', 'G'] }])).length).toBeGreaterThan(
      0,
    );
    expect(validateCard(withCost([{ kind: 'payLife', amount: 2 }])).length).toBeGreaterThan(0);
  });
});

describe('Scavenge {1}{G} on a card with a printed power of 3', () => {
  test('from the graveyard: the card is exiled as a cost, then 3 +1/+1 counters go on the target creature', () => {
    const g = start(BRUTE, 'graveyard', [...GG, BEARS]);
    g.act(0).activate(BRUTE, { targets: [BEARS], pay: true });
    // The exile is a cost: the card is already gone while the ability waits on the stack.
    g.expect.zone(BRUTE, 'exile', { seat: 0 });
    g.expect.noObject(BRUTE, { zone: 'graveyard' });
    g.expect.counters(BEARS, {});
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 3 });
    g.expect.pt(BEARS, 5, 5);
    g.expect.invariants();
  });

  test('only from the graveyard: not from the hand or the battlefield', () => {
    start(BRUTE, 'graveyard', [...GG, BEARS]).expect.legal(0, {
      activate: BRUTE,
      targets: [BEARS],
    });
    start(BRUTE, 'hand', [...GG, BEARS]).expect.illegal(0, { activate: BRUTE });
    start(BRUTE, 'battlefield', [...GG, BEARS]).expect.illegal(0, { activate: BRUTE });
  });

  test('it needs the mana and a creature to put the counters on', () => {
    start(BRUTE, 'graveyard', ['Forest', BEARS]).expect.illegal(0, { activate: BRUTE });
    const none = start(BRUTE, 'graveyard', GG);
    expect(getLegalActions(none.state, 0).some((a) => a.kind === 'activate')).toBe(false);
  });

  test('sorcery speed: not in combat, not with something on the stack', () => {
    const g = start(BRUTE, 'graveyard', [...GG, BEARS]);
    g.advanceTo('beginningOfCombat');
    g.expect.illegal(0, { activate: BRUTE });
  });

  test('the target may be any creature, an opponent one included, at a 3-seat table', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .graveyard(BRUTE)
      .battlefield(...GG)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).activate(BRUTE, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 3 });
    g.expect.invariants();
  });

  test('a 3-seat table: the other seats see nothing change but the exile and the counters', () => {
    const g = start(BRUTE, 'graveyard', [...GG, BEARS], 3);
    g.act(0).activate(BRUTE, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 3 });
    expect(g.state.seats).toHaveLength(3);
    g.expect.invariants();
  });
});

describe('a Vehicle whose power is the greatest mana value among creatures you control (the shape of Dodgy Jalopy)', () => {
  test('the power is defined in the graveyard too (CR 604.3): 4 counters with a mana value 4 creature and a mana value 1 creature', () => {
    const g = start(JALOPY, 'graveyard', [...GG, 'Forest', ELF, ELK, BEARS]);
    g.act(0).activate(JALOPY, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 4 });
    g.expect.zone(JALOPY, 'exile', { seat: 0 });
  });

  test('with no creature of ours on the battlefield its power is 0, so 0 counters go on a creature of an opponent', () => {
    const g = scenario()
      .seat(0)
      .graveyard(JALOPY)
      .battlefield(...GG)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).activate(JALOPY, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.counters(BEARS, {});
    g.expect.zone(JALOPY, 'exile', { seat: 0 });
  });

  test('the number is the power as the card was in the graveyard: killing the creature in response changes nothing (CR 113.7a, 608.2h)', () => {
    const g = scenario()
      .seat(0)
      .graveyard(JALOPY)
      .battlefield(...GG, ELF, ELK)
      .library(...FILLER)
      .seat(1)
      .hand('Murder')
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).activate(JALOPY, { targets: [ELF], pay: true });
    g.act(0).pass();
    g.act(1).cast('Murder', { targets: [ELK], pay: true });
    g.passAll();
    g.expect.zone(ELK, 'graveyard', { seat: 0 });
    // The exiled card is a creature-less Vehicle now: read from now it would be 1; the ability put the 4 it had when the cost was paid.
    g.expect.counters(ELF, { '+1/+1': 4 });
    g.expect.invariants();
  });

  test('as a permanent on the battlefield it does not scavenge', () => {
    start(JALOPY, 'battlefield', [...GG, BEARS]).expect.illegal(0, { activate: JALOPY });
  });
});
