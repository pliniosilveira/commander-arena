// "Unattach ~" as the cost of an activated ability (Sunforger, CR 701.3d, 118.3, 602.2b): the engine's `unattachThis`. Every line is a SYNTHETIC template (no real card text beyond
// the cost's own words); the kinds of expectation are those of convert-grammar-corpus.test.ts.
import { type Line, no, OK, runCorpus } from './convert-grammar-corpus-helpers';

const READ: readonly Line[] = [
  {
    kind: 'equipment',
    text: 'Equipped creature gets +2/+0.\n{R}, Unattach this Equipment: You gain 3 life.\nEquip {1}',
    expect: OK,
    note: 'the cost after a mana symbol, "this Equipment" for the card itself',
  },
  {
    kind: 'equipment',
    text: '{R}{W}, Unattach ~: You gain 3 life.',
    expect: OK,
    note: 'two colored symbols',
  },
  {
    kind: 'equipment',
    text: 'Unattach ~: You gain 1 life.',
    expect: OK,
    note: 'alone, with no symbol before it',
  },
  {
    kind: 'equipment',
    text: '{T}, Unattach ~: Draw a card.',
    expect: OK,
    note: 'with the tap symbol',
  },
  {
    kind: 'equipment',
    text: '{R}, Unattach ~: ~ deals 1 damage to each opponent.',
    expect: OK,
    note: 'an effect that names the Equipment, at any number of opponents',
  },
];

const UNREAD: readonly Line[] = [
  {
    kind: 'equipment',
    text: '{R}, Unattach target Equipment: You gain 3 life.',
    expect: no('Unattach target Equipment: You gain 3 life.', 'ability.activated'),
    note: 'another permanent is not the cost the engine reads',
  },
  {
    kind: 'equipment',
    text: '{R}, Unattach ~ from target creature: You gain 3 life.',
    expect: no('Unattach ~ from target creature: You gain 3 life.', 'ability.activated'),
    note: 'words after the object',
  },
];

runCorpus('"Unattach ~" as a cost: what is read', READ);
runCorpus('"Unattach ~" as a cost: what stays unread', UNREAD);
