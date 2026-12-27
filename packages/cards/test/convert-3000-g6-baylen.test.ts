// Ranks 2,500 to 3,000, group 6: Baylen, the Haymaker. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { made, real, settle, spell, table } from './convert-2500-g2-helpers';

const BAYLEN = real('Baylen, the Haymaker');
const TOKENS = spell('Recruits', 'Create four 1/1 green Saproling creature tokens.');
const NOT_TOKEN = made({
  name: 'SYNTHETIC Card Bear',
  manaCost: '{0}',
  typeLine: 'Creature — Bear',
  power: '2',
  toughness: '2',
  oracleText: '',
});

/** A table where seat 0 has Baylen and has just made four tokens. */
function board() {
  const g = table([BAYLEN, TOKENS, NOT_TOKEN], (s) =>
    s.seat(0).hand(TOKENS.name).battlefield(BAYLEN.name, NOT_TOKEN.name),
  );
  g.act(0).cast(TOKENS.name, { pay: true });
  settle(g);
  return g;
}

const tokensTapped = (g: ReturnType<typeof board>) =>
  g.state.battlefield.filter((id) => g.state.objects[id]?.tapped === true).length;

const options = (g: ReturnType<typeof board>) => {
  const d = g.state.pending;
  return d?.kind === 'priority' ? d.options : [];
};

describe('Baylen, the Haymaker', () => {
  test('two tokens, summoning sick or not, make one mana of any color', () => {
    const g = board();
    const mana = options(g).find((o) => o.kind === 'activateAbility' && o.color === 'U');
    if (mana?.kind !== 'activateAbility') throw new Error('no mana option');
    g.act(0).choose({
      kind: 'activateAbility',
      source: mana.source,
      abilityIndex: mana.abilityIndex,
      color: 'U',
      ...(mana.tappedMany === undefined ? {} : { tappedMany: mana.tappedMany }),
    });
    g.expect.pool(0, 'U');
    expect(tokensTapped(g)).toBe(2);
    g.expect.tapped(NOT_TOKEN.name, false);
  });

  test('three tokens draw a card; four put three +1/+1 counters and trample', () => {
    const g = board();
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).activate(BAYLEN.name, { ability: 1 });
    for (let i = 0; i < 4; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'choosePermanent') g.act(0).choosePermanents(...d.legal.slice(0, 3));
    }
    settle(g);
    expect(g.state.seats[0]?.hand.length).toBe(before + 1);
    expect(tokensTapped(g)).toBe(3);
    g.expect.invariants();

    const h = board();
    h.act(0).activate(BAYLEN.name, { ability: 2 });
    for (let i = 0; i < 4; i += 1) {
      const d = h.state.pending;
      if (d?.kind === 'choosePermanent') h.act(0).choosePermanents(...d.legal.slice(0, 4));
    }
    settle(h);
    expect(tokensTapped(h)).toBe(4);
    h.expect.counters(BAYLEN.name, { '+1/+1': 3 });
    h.expect.derived(BAYLEN.name, { keywords: ['trample'] });
    h.expect.invariants();
  });
});
