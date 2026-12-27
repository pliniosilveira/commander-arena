// The Unagi of Kyoshi Island: its REAL Oracle text through the grammar with no override, played through applyAction. Ward—Waterbend {4} (CR 702.21a, 701.67a): the payer may tap
// artifacts and creatures for the generic mana.
import { applyAction, getLegalActions } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const UNAGI = real('The Unagi of Kyoshi Island');
const ZAP = spell('Zap', 'Destroy target creature.');
const BEAR = creature('Bear', '');
const OTTER = creature('Otter', '');
const CARDS = [UNAGI, ZAP, BEAR, OTTER];

const start = (lands: number) =>
  table(CARDS, (b) =>
    b
      .seat(0)
      .hand(ZAP.name)
      .battlefield(BEAR.name, OTTER.name, ...Array<string>(lands).fill('Plains'))
      .seat(2)
      .battlefield(UNAGI.name),
  );
type Game = ReturnType<typeof start>;
const alive = (g: Game) => zoneNames(g, g.state.battlefield).includes(UNAGI.name);
const tapped = (g: Game) => g.state.battlefield.filter((i) => g.state.objects[i]?.tapped).length;

/** Casts Zap at the Unagi and passes until the ward question (or until nothing is asked). */
function zap(g: Game) {
  g.act(0).cast(ZAP.name, { targets: [UNAGI.name], pay: true });
  for (let i = 0; i < 10 && g.state.pending?.kind === 'priority'; i += 1) {
    g.act(g.state.pending.seat).pass();
  }
}

describe('The Unagi of Kyoshi Island', () => {
  test('two taps and two mana pay the ward', () => {
    const g = start(2);
    zap(g);
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    expect(g.state.pending?.kind).toBe('choosePermanent');
    g.act(0).choosePermanents(BEAR.name, OTTER.name);
    expect(tapped(g)).toBe(0);
    g.act(0).payAuto();
    expect(tapped(g)).toBe(4);
    settle(g);
    expect(alive(g)).toBe(false);
  });

  test('every listed answer of the taps is legal', () => {
    const g = start(3);
    zap(g);
    g.act(0).accept();
    const answers = getLegalActions(g.state, 0).filter((a) => a.kind !== 'concede');
    expect(answers.length).toBeGreaterThan(0);
    for (const a of answers) expect(applyAction(g.state, 0, a).ok).toBe(true);
  });

  test('backing out at the mana leaves nothing tapped and counters the spell', () => {
    const g = start(2);
    zap(g);
    g.act(0).accept();
    g.act(0).choosePermanents(BEAR.name, OTTER.name);
    g.act(0).cancel();
    settle(g);
    expect(alive(g)).toBe(true);
    expect(tapped(g)).toBe(0);
  });

  test('without the four, nobody is asked', () => {
    const g = start(1);
    zap(g);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    settle(g);
    expect(alive(g)).toBe(true);
  });
});
