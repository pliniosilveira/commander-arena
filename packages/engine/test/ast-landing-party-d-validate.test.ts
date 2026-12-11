// The Landing Party deck, group D: what `validateCard` allows of the delayed abilities that move objects into a library or back from a graveyard (U.S.S. Farragut, Bold Explorer: CR 603.7c,
// 603.12, 401.3; The Guardian of Forever: CR 400.7j, 602.2b, 110.2a).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type Effect, validateCard } from '../src/index';

const base = {
  manaCost: ['1'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Test.',
} as const;

const artifact = (abilities: readonly Ability[]) =>
  singleFace({ ...base, name: 'SYNTHETIC Test Artifact', types: ['artifact'], abilities });

const messages = (card: Parameters<typeof validateCard>[0]) =>
  validateCard(card).map((i) => i.message);

const landfall = (effect: Effect): Ability => ({
  kind: 'triggered',
  trigger: { kind: 'landfall' },
  effect,
});

const putCreature: Effect = {
  kind: 'moveToZone',
  objects: { kind: 'choose', filter: { zone: 'hand', types: ['creature'], controller: 'you' } },
  to: 'battlefield',
};

const delayed = (effect: Effect): Effect => ({
  kind: 'delayedTrigger',
  at: { step: 'endStep', whose: 'each' },
  effect,
});

const toLibrary = (position: unknown): Effect =>
  ({ kind: 'moveToZone', objects: { kind: 'moved' }, to: 'library', position }) as Effect;

const reflexiveDraw = (extra: Record<string, unknown> = {}): Effect =>
  ({
    kind: 'reflexive',
    effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    ifMoved: true,
    carriesMoved: true,
    ...extra,
  }) as Effect;

describe('a delayed put of what an effect put onto the battlefield into a library (Farragut)', () => {
  const card = (inner: Effect) =>
    artifact([landfall({ kind: 'sequence', effects: [putCreature, delayed(inner)] })]);

  test('on the bottom, alone', () => {
    expect(messages(card(toLibrary('bottom')))).toEqual([]);
  });

  test('on the top, alone', () => {
    expect(messages(card(toLibrary('top')))).toEqual([]);
  });

  test('on the bottom, then a reflexive ability that draws a card', () => {
    expect(
      messages(card({ kind: 'sequence', effects: [toLibrary('bottom'), reflexiveDraw()] })),
    ).toEqual([]);
  });

  test('not from a position of a number, and not for anything but the objects an effect before it moved', () => {
    expect(messages(card(toLibrary(3))).length).toBeGreaterThan(0);
    expect(
      messages(
        artifact([
          landfall(
            delayed({
              kind: 'moveToZone',
              objects: { kind: 'this' },
              to: 'library',
              position: 'bottom',
            }),
          ),
        ]),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('the reflexive ability draws one fixed count for the controller, needs ifMoved and has no targets', () => {
    const seq = (extra: Record<string, unknown>) =>
      card({ kind: 'sequence', effects: [toLibrary('bottom'), reflexiveDraw(extra)] });
    expect(messages(seq({ ifMoved: undefined })).length).toBeGreaterThan(0);
    expect(
      messages(seq({ targets: [{ id: 't1', kind: 'object', filter: { types: ['creature'] } }] }))
        .length,
    ).toBeGreaterThan(0);
    expect(
      messages(seq({ effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } })).length,
    ).toBeGreaterThan(0);
  });
});

describe('a delayed return of the card a cost sacrificed (The Guardian of Forever)', () => {
  const returnIt: Effect = delayed({
    kind: 'moveToZone',
    objects: { kind: 'sacrificedCostCard' },
    to: 'battlefield',
    controller: 'owner',
  } as Effect);

  const activated = (cost: readonly unknown[]): Ability =>
    ({ kind: 'activated', cost, effect: returnIt }) as unknown as Ability;

  test('in an ability whose cost sacrifices another creature', () => {
    expect(
      messages(
        artifact([
          activated([
            { kind: 'mana', symbols: ['4'] } as never,
            { kind: 'sacrifice', what: { types: ['creature'], other: true, nontoken: true } },
          ] as never),
        ]),
      ),
    ).toEqual([]);
  });

  test('not in an ability whose cost sacrifices nothing', () => {
    const found = messages(artifact([activated([{ kind: 'mana', symbols: ['4'] } as never])]));
    expect(found.some((m) => m.includes('sacrificedCostCard'))).toBe(true);
  });

  test('not in a triggered ability', () => {
    const found = messages(artifact([landfall(returnIt)]));
    expect(found.some((m) => m.includes('sacrificedCostCard'))).toBe(true);
  });

  test('only onto the battlefield under its owner’s control', () => {
    const wrong = (extra: Record<string, unknown>) =>
      artifact([
        {
          kind: 'activated',
          cost: [{ kind: 'sacrifice', what: { types: ['creature'], other: true } }],
          effect: delayed({
            kind: 'moveToZone',
            objects: { kind: 'sacrificedCostCard' },
            to: 'battlefield',
            controller: 'owner',
            ...extra,
          } as Effect),
        } as unknown as Ability,
      ]);
    expect(messages(wrong({}))).toEqual([]);
    expect(messages(wrong({ controller: 'you' })).length).toBeGreaterThan(0);
    expect(messages(wrong({ to: 'hand' })).length).toBeGreaterThan(0);
    expect(messages(wrong({ tapped: true })).length).toBeGreaterThan(0);
  });
});

describe('graveyard cards exiled with a permanent (S.S. Botany Bay: CR 607.2a, 108.3, 701.13)', () => {
  const exiler = (extra: Record<string, unknown> = {}): Effect =>
    ({ kind: 'exileOwnGraveyardCard', players: { kind: 'eachOpponent' }, ...extra }) as Effect;
  const returner = (owner: unknown): Effect =>
    ({
      kind: 'moveToZone',
      objects: { kind: 'linkedExile', filter: { types: ['creature'], owner } },
      to: 'battlefield',
      controller: 'owner',
    }) as Effect;
  const tapper = (effect: Effect): Ability => ({
    kind: 'activated',
    cost: [{ kind: 'tap' }],
    effect,
  });
  const reader = (owner: unknown): Ability => landfall(returner(owner));

  test('a linked exile of each opponent, read by the cards you own', () => {
    const found = messages(artifact([tapper(exiler({ linked: true })), reader({ kind: 'you' })]));
    expect(found).toEqual([]);
  });

  test('another owner than you is not read', () => {
    const found = messages(
      artifact([tapper(exiler({ linked: true })), reader({ kind: 'eachOpponent' })]),
    );
    expect(found.length).toBeGreaterThan(0);
  });

  test('a spell has no permanent to remember the cards', () => {
    const card = singleFace({
      ...base,
      name: 'SYNTHETIC Test Sorcery',
      types: ['sorcery'],
      abilities: [],
      spell: { effect: exiler({ linked: true }) },
    } as never);
    expect(messages(card).some((m) => m.includes('exiled with this permanent'))).toBe(true);
  });

  test('a reader with nothing that exiles is refused, not guessed', () => {
    expect(messages(artifact([reader({ kind: 'you' })])).length).toBeGreaterThan(0);
  });
});
