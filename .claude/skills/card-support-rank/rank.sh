#!/usr/bin/env bash
# Rank the unsupported cards that repeat across open `deck-support:ready` issues
# (most decks first), leaving out cards already supported on main. Read-only: reads the public GitHub API and fetches main into this clone, changes nothing else.
# Usage: rank.sh [owner/repo] [top-N]   (top-N default 40, 0 = all)
set -euo pipefail
repo="${1:-pliniosilveira/commander-arena}"
top="${2:-40}"
page=1
all='[]'
while :; do
  chunk=$(curl -sf "https://api.github.com/repos/$repo/issues?state=open&labels=deck-support:ready&per_page=100&page=$page")
  [ "$(jq length <<<"$chunk")" -eq 0 ] && break
  all=$(jq -s 'add' <(echo "$all") <(echo "$chunk"))
  page=$((page + 1))
done
# Cards the engine supports today (golden corpus on main, one file per card, read from a fetch of main
# into this clone). The issue text is a snapshot from the day it was written, so a card supported since then must not count as unsupported.
git fetch -q "https://github.com/$repo.git" main
supported=$(git archive FETCH_HEAD packages/cards/test/fixtures/corpus/golden | tar -xO \
  | jq -sc '[.[] | select(.status == "supported") | .name]')
jq -r --argjson top "$top" --argjson sup "$supported" '
  map(select(.pull_request | not))
  | map(. as $i
      | ($i.body // "") as $b
      | ($b | capture("Unsupported cards \\([0-9]+\\): (?<l>[^\n]*)").l? // "") as $line
      | {n: $i.number, deck: ($i.title | sub("^deck support "; "") | split(" - ")[0] | ascii_downcase), cards: ($line | split("; ") | map(select(length > 0)))})
  | (map(.n) | length) as $issues
  | map(. as $r | $r.cards[] | select(. as $c | $sup | index($c) | not) | {card: ., n: $r.n, deck: $r.deck})
  | group_by(.card)
  | map({card: .[0].card, decks: (map(.deck) | unique | length), issues: (map("#\(.n)") | join(" "))})
  | sort_by(-.decks, .card)
  | (if $top > 0 then .[:$top] else . end) as $rows
  | "# \($issues) ready issues, \(length) distinct unsupported cards (decks = distinct deck names, so a precon and its reprint count once)",
    "decks\tcard\tissues",
    ($rows[] | "\(.decks)\t\(.card)\t\(.issues)")' <<<"$all"
