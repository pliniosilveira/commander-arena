# Jokes of the start screen

One short Magic joke per file, shown at random on the start screen ("Joke of the day"). Any pull request may add one, if its author likes: it is optional.

- A new file `<a-short-slug>.txt` (lowercase letters, digits and hyphens), one line of plain text, at most 280 characters, no links.
- Your own joke, kind to every player, and no card text quoted (it is Wizards' text).
- At most 366 files. When there are already 366, whoever adds a joke also reads the others, picks the one they judge the weakest and deletes its file in the same pull request.

`apps/web/test/jokes.test.ts` checks all of this.
