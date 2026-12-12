// The Buckle Up deck, group "misc" (issue 176): the real Oracle text of Weatherlight (the one line the engine did not read), with the name
// replaced by ~, and SYNTHETIC siblings and near misses. Same expectations as convert-grammar-corpus.test.ts.
import { type Line, OK, runCorpus } from './convert-grammar-corpus-helpers';

const REAL: readonly Line[] = [
  {
    kind: 'vehicle',
    text: 'Flying\nWhenever ~ deals combat damage to a player, look at the top five cards of your library. You may reveal a historic card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.\nCrew 3',
    expect: OK,
    note: 'Weatherlight (historic: CR 700.6)',
    stats: ['4', '5'],
  },
  {
    kind: 'creature',
    text: 'When ~ enters, look at the top four cards of your library. You may reveal a historic card from among them and put it into your hand. Put the rest into your graveyard.',
    expect: OK,
    note: 'SYNTHETIC sibling: the rest go to the graveyard',
  },
];

runCorpus('the template corpus (Buckle Up misc)', REAL);
