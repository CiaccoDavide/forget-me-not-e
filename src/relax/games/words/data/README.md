# Word lists (Letterbloom)

- `answers.en.json` — 570 common five-letter English words, written by hand for this project (no third-party list). Daily and practice answers come only from here.
- `allowed.en.json` — every guess the game accepts, as one string of five-letter words back to back, sorted (binary-searched at runtime). Built from:
  - five-letter lowercase entries of `web2` (Webster's Second International, 1934; its copyright has lapsed — see `/usr/share/dict/README` on macOS / FreeBSD),
  - simple inflections of its three- and four-letter entries (`+s`, `+d`, `+ed`, `+er`, `+es`) so everyday plurals and past tenses are accepted; a few of these are not real words, which only makes guessing more lenient,
  - all answers,
  - minus a small blocklist of offensive words.

Other languages need their own openly licensed list before they can be added.
