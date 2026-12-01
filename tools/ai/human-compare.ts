// Where does the AI play worse than a person? Replays the games a player submitted with "Submit my games" (the file attached to a
// `game-history` issue) and, at each decision of the human seat, asks the HeuristicAgent what it would have done from the human's own
// view. Prints the disagreement rate overall and by decision kind, then the disagreements.
//
//   node tools/ai/human-compare.ts --file <commander-arena-games.json.gz> [--playout <samples>] [--horizon <turns>] [--list <n>]
//
// --file     the downloaded file. Fetch it from the issue first (a separate step: the attachment's link in the issue, for example
//            `curl -L -o games.json.gz <link>`); the tool itself is offline
// --playout  play the human's move and the AI's move of each listed disagreement on this many redrawn copies (`determinize` from the
//            human seat, seeds 1..n, HeuristicAgent in every seat), so a human move is judged, not assumed right (default 0: none)
// --horizon  turns each play-out runs after the move, or to the end of the game (default 6)
// --list     disagreements listed at most (default 100)
//
// A game played with another engine or card parser than this tree's is skipped and reported with the commit to replay it at. The
// workspace hooks are installed first, then the command is loaded (see tools/corpus/register.ts).

import '../corpus/register.ts';

const { main } = await import('./human-compare-main.ts');

process.exitCode = await main(process.argv.slice(2), {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
});
