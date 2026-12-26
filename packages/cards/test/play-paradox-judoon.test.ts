// Fugitive of the Judoon (the real card of the golden corpus): "I — Create a 1/1 white Human creature token with ward {2} and a 4/4 white Alien Rhino creature token. II — Investigate.
// III — You may exile a Human you control and an artifact you control. If you do, search your library for a Doctor card, put it onto the battlefield, then shuffle." Pins CR 714.2, 608.2d.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const SAGA = real('Fugitive of the Judoon');
const HUMAN = synthetic('SYNTHETIC Guard', { subtypes: ['Human'], power: 1, toughness: 1 });
const DOCTOR = synthetic('SYNTHETIC Healer', { subtypes: ['Doctor'], power: 2, toughness: 2 });
const TRINKET = synthetic('SYNTHETIC Trinket', {
  types: ['artifact'],
  power: null,
  toughness: null,
});

function game(lore: number, battlefield: string[]) {
  let b = scenario({ seats: 3 });
  for (const c of [SAGA, HUMAN, DOCTOR, TRINKET]) b = b.define(c);
  b = b
    .seat(0)
    .battlefield(SAGA.name, { counters: { lore } })
    .battlefield(...battlefield)
    .library('Forest', DOCTOR.name, 'Forest');
  b = b.seat(1).library('Forest');
  b = b.seat(2).library('Forest');
  const g = b.at('upkeep', { active: 0 }).build();
  g.advanceTo('precombatMain');
  g.passAll();
  return g;
}

const names = (g: ReturnType<typeof game>) =>
  getView(g.state, 0).battlefield.map((p) => `${p.name} ${p.power ?? ''}`.trim());

describe('Fugitive of the Judoon', () => {
  test('chapter I makes a Human with ward and an Alien Rhino', () => {
    const g = game(0, ['Forest']);
    expect(names(g)).toEqual(expect.arrayContaining(['Human 1', 'Alien Rhino 4']));
    const human = getView(g.state, 0).battlefield.find((p) => p.name === 'Human');
    expect(JSON.stringify(human?.keywords)).toContain('ward');
  });

  test('chapter III exiles a Human and an artifact and fetches a Doctor', () => {
    const g = game(2, [HUMAN.name, TRINKET.name]);
    g.act(0).accept();
    g.passAll();
    g.act(0).choosePermanents(HUMAN.name);
    g.passAll();
    g.act(0).choosePermanents(TRINKET.name);
    g.passAll();
    g.act(0).chooseCards({ name: DOCTOR.name, zone: 'library' });
    g.passAll();
    g.expect.zone(HUMAN.name, 'exile');
    g.expect.zone(TRINKET.name, 'exile');
    g.expect.zone(DOCTOR.name, 'battlefield');
    g.expect.invariants();
  });

  test('nothing happens without an artifact', () => {
    const g = game(2, [HUMAN.name]);
    g.act(0).accept();
    g.passAll();
    g.expect.zone(HUMAN.name, 'battlefield');
    g.expect.zone(DOCTOR.name, 'library');
  });
});
