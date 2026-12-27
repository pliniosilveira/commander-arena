// Ranks 2,500 to 3,000, group 5: Appa, Steadfast Guardian. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, table, zoneNames } from './convert-2500-g2-helpers';

const APPA = real('Appa, Steadfast Guardian');
const BEAR = creature('Bear', '', 2, 2, '{3}{G}');
const ROCK = made({
  name: 'SYNTHETIC Rock',
  manaCost: '{4}',
  typeLine: 'Artifact',
  oracleText: '',
});
const OGRE = creature('Ogre', '', 3, 3);

const count = (g: ReturnType<typeof table>, name: string, zone: 'battlefield' | 'exile') =>
  Object.values(g.state.objects).filter((o) => o.zone === zone && zoneNames(g, [o.id])[0] === name)
    .length;

const board = () =>
  table([APPA, BEAR, ROCK, OGRE], (s) =>
    s
      .seat(0)
      .hand(APPA.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', BEAR.name, ROCK.name)
      .seat(1)
      .battlefield(OGRE.name),
  );

describe('Appa, Steadfast Guardian', () => {
  test('airbends any number of your other nonland permanents; recasting one for {2} makes an Ally token', () => {
    const g = board();
    g.act(0).cast(APPA.name, { pay: true });
    for (let i = 0; i < 6 && g.state.pending?.kind === 'priority'; i += 1)
      g.act(g.state.pending.seat).pass();
    const d = g.state.pending;
    expect(d?.kind).toBe('targets');
    if (d?.kind !== 'targets') return;
    const offered = d.specs[0]?.legal.map((t) =>
      t.kind === 'object' ? zoneNames(g, [t.id])[0] : '?',
    );
    expect([...(offered ?? [])].sort()).toEqual([BEAR.name, ROCK.name].sort());
    g.act(0).chooseTargets(BEAR.name, ROCK.name);
    settle(g);
    expect(count(g, BEAR.name, 'exile')).toBe(1);
    expect(count(g, ROCK.name, 'exile')).toBe(1);
    g.act(0).cast(BEAR.name, { alternative: 'airbend', pay: true });
    settle(g);
    expect(count(g, BEAR.name, 'battlefield')).toBe(1);
    const tokens = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.card === null,
    );
    expect(tokens).toHaveLength(1);
    g.expect.invariants();
  });

  test('may airbend nothing', () => {
    const g = board();
    g.act(0).cast(APPA.name, { pay: true });
    for (let i = 0; i < 6 && g.state.pending?.kind === 'priority'; i += 1)
      g.act(g.state.pending.seat).pass();
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets();
    settle(g);
    expect(count(g, BEAR.name, 'battlefield')).toBe(1);
  });
});
