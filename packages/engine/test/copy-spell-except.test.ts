// "Whenever you cast a nonlegendary creature spell with flying, you may copy it, except the copy is a 1/1 Spirit in addition to its other types. Do this only once each turn."
// (deck support issue 178, Donal, Herald of Wings; CR 707.10, 707.10f, 707.9b, 603.2h, 601.2i): the copy of the creature spell is a spell with the exceptions in its copiable values, so the
// token it becomes is a 1/1 with the creature types of the original and Spirit. Cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const HERALD = singleFaceCard({
  name: 'SYNTHETIC Copy Herald',
  manaCost: ['2', 'U', 'U'],
  types: ['creature'],
  supertypes: ['legendary'],
  subtypes: ['Human', 'Wizard'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 3,
  toughness: 3,
  oracleText: 'SYNTHETIC: describes what the AST does.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: {
          types: ['creature'],
          notSupertypes: ['legendary'],
          keywords: ['flying'],
          stackKind: 'spell',
        },
        by: 'you',
      },
      optional: true,
      doOnlyOnceEachTurn: true,
      effect: {
        kind: 'copySpell',
        spell: { kind: 'triggerSubject' },
        newTargets: 'no',
        except: { setPt: { power: 1, toughness: 1 }, addSubtypes: ['Spirit'] },
      },
    },
  ],
});

const flyer = (name: string, extra: { supertypes?: ['legendary'] } = {}) =>
  singleFaceCard({
    name,
    manaCost: ['U'],
    types: ['creature'],
    subtypes: ['Bird'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 4,
    toughness: 4,
    oracleText: 'Flying',
    abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
    ...extra,
  });
const BIRD_A = flyer('SYNTHETIC Sky Bird A');
const BIRD_B = flyer('SYNTHETIC Sky Bird B');
const KING = flyer('SYNTHETIC Sky King', { supertypes: ['legendary'] });
const BEAR = singleFaceCard({
  name: 'SYNTHETIC Ground Bear',
  manaCost: ['U'],
  types: ['creature'],
  subtypes: ['Bear'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC: a vanilla body.',
});

const FILLER = Array.from({ length: 12 }, () => 'Island');

function table(seats: 3 | 4): ScenarioGame {
  let b = scenario({ seats })
    .define(HERALD)
    .define(BIRD_A)
    .define(BIRD_B)
    .define(KING)
    .define(BEAR);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...FILLER);
    if (seat === 0) {
      b = b
        .hand(BIRD_A.name, BIRD_B.name, KING.name, BEAR.name)
        .battlefield(HERALD.name)
        .battlefield('Island', { count: 6 });
    }
  }
  return b.at('precombatMain', { active: 0 }).build();
}

const tokens = (g: ScenarioGame) =>
  Object.values(g.state.objects).filter((o) => o.token !== null && o.zone === 'battlefield');

describe('a copy of a spell with exceptions', () => {
  test('the card is valid', () => expect(validateCard(HERALD)).toEqual([]));

  test('the copy token is a 1/1 Spirit besides its other types (3 seats)', () => {
    const g = table(3);
    g.act(0).cast(BIRD_A.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const made = tokens(g);
    expect(made).toHaveLength(1);
    const token = made[0];
    if (token === undefined) throw new Error('no token');
    const d = derive(g.state, token);
    expect(d.power).toBe(1);
    expect(d.toughness).toBe(1);
    expect(d.subtypes).toEqual(expect.arrayContaining(['Bird', 'Spirit']));
    expect(d.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'flying')).toBe(true);
    g.expect.zone(BIRD_A.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the original keeps its own 4/4 (4 seats)', () => {
    const g = table(4);
    g.act(0).cast(BIRD_A.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const original = Object.values(g.state.objects).find(
      (o) => o.card !== null && o.zone === 'battlefield' && o.token === null && o.owner === 0,
    );
    const bird = Object.values(g.state.objects).find(
      (o) =>
        o.zone === 'battlefield' && o.token === null && derive(g.state, o).name === BIRD_A.name,
    );
    expect(original).toBeDefined();
    if (bird === undefined) throw new Error('no bird');
    expect(derive(g.state, bird).power).toBe(4);
    expect(derive(g.state, bird).subtypes).not.toContain('Spirit');
  });

  test('only once each turn: the second flyer is not copied', () => {
    const g = table(3);
    g.act(0).cast(BIRD_A.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.act(0).cast(BIRD_B.name, { pay: true });
    g.passAll();
    g.expect.pending('priority');
    expect(tokens(g)).toHaveLength(1);
  });

  test('a declined copy does not use the turn', () => {
    const g = table(3);
    g.act(0).cast(BIRD_A.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(tokens(g)).toHaveLength(0);
    g.act(0).cast(BIRD_B.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    expect(tokens(g)).toHaveLength(1);
  });

  test('a legendary flyer and a creature without flying are not copied', () => {
    const g = table(3);
    g.act(0).cast(KING.name, { pay: true });
    g.passAll();
    g.expect.pending('priority');
    g.act(0).cast(BEAR.name, { pay: true });
    g.passAll();
    g.expect.pending('priority');
    expect(tokens(g)).toHaveLength(0);
  });
});
