// Ranks 2,500 to 3,000, group 5: Lich-Knights' Conquest. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const CONQUEST = real("Lich-Knights' Conquest");
const ROBOT = made({
  name: 'SYNTHETIC Robot',
  manaCost: '{0}',
  typeLine: 'Artifact Creature — Construct',
  oracleText: '',
  power: '1',
  toughness: '1',
});
const ROCK = made({
  name: 'SYNTHETIC Rock',
  manaCost: '{0}',
  typeLine: 'Artifact',
  oracleText: '',
});
const BEAR = creature('Bear', '', 2, 2);
const OGRE = creature('Ogre', '', 3, 3);
const MINT = spell('Mint', 'Create a 1/1 white Soldier creature token.');

const names = (g: ReturnType<typeof table>, zone: 'battlefield' | 'graveyard') =>
  Object.values(g.state.objects)
    .filter((o) => o.zone === zone && o.owner === 0)
    .map((o) => zoneNames(g, [o.id])[0])
    .filter((n) => n !== 'Swamp' && n !== 'Plains')
    .sort();

const board = () =>
  table([CONQUEST, ROBOT, ROCK, BEAR, OGRE, MINT], (s) =>
    s
      .seat(0)
      .hand(CONQUEST.name, MINT.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', ROBOT.name, ROCK.name, BEAR.name)
      .graveyard(OGRE.name),
  );

describe("Lich-Knights' Conquest", () => {
  test('sacrifices artifacts and tokens only and returns that many creature cards, including one just sacrificed', () => {
    const g = board();
    g.act(0).cast(MINT.name, { pay: true });
    settle(g);
    g.act(0).cast(CONQUEST.name, { pay: true });
    settle(g);
    const d = g.state.pending;
    expect(d?.kind).toBe('choosePermanent');
    if (d?.kind !== 'choosePermanent') return;
    const offered = d.legal.map((id) => zoneNames(g, [id])[0]);
    expect(offered).not.toContain(BEAR.name);
    expect(offered).toHaveLength(3);
    g.act(0).choosePermanents(...d.legal);
    settle(g);
    const after = g.state.pending;
    // Two creature cards are in the graveyard for three permanents sacrificed: all of them return.
    expect(after?.kind).toBe('priority');
    expect(names(g, 'battlefield')).toEqual([BEAR.name, OGRE.name, ROBOT.name].sort());
    g.expect.invariants();
  });

  test('sacrificing nothing returns nothing', () => {
    const g = board();
    g.act(0).cast(CONQUEST.name, { pay: true });
    settle(g);
    g.act(0).choosePermanents();
    settle(g);
    g.expect.zone(OGRE.name, 'graveyard');
  });
});
