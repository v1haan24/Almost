# ALMOST

A word game about meaning. `sea` is close to `ocean`. `chair` is not.

**Play it: https://v1haan24.github.io/Almost/**
<br>
It runs completely in your browser. No server, no account.

## Modes

**Daily word.** Find the secret word. Every guess gets a rank, and #1 is the closest. Everyone gets the same word each day, and you can start a new random one whenever you like.

**Bridge.** Get from one word to another. Each step has to be among the 300 closest words to the step before.

**Reverse.** You see the word and name 5 words close to it. The closer they are, the more you score.

**Friend’s challenge.** Set your own words for any of the three games above and send the link.

Every mode has hints and result sharing. The daily word also keeps your stats and streak. It works as a Discord Activity too.

## How it knows what words mean

It uses word vectors from [fastText](https://fasttext.cc/docs/en/english-vectors), made by Facebook’s AI research team.

A vector is just a list of numbers for a word. These numbers were learned by reading billions of words of text. Words that show up around the same kind of words get similar numbers, so `doctor` ends up near `nurse` and far from `banana`.

I didn’t train anything. I took the ready-made file (1 million words, 300 numbers each) and made it small enough for a browser:

1. Kept lowercase words with 3 or more letters, and dropped very common ones like `the`.
2. Took the first 100,000. The file lists common words first.
3. Cut 300 numbers down to 100 using PCA, which keeps the biggest differences between words.
4. Stored each number in one byte. That comes to about 10 MB.

When you play, your browser compares the numbers of one word with all the others and sorts them. Your rank is your word’s place in that list. The fastText library itself never runs in the game.

## Run it on your machine

```bash
git clone https://github.com/v1haan24/Almost.git
cd Almost
python -m http.server 8000
```

Then open http://localhost:8000. Double-clicking `index.html` won’t work, because the browser blocks file loading that way.

## Files

| Path | What it does |
| ---- | ------------ |
| `index.html`, `style.css` | the page and its look |
| `game.js` | the daily word, challenges, stats and sharing |
| `modes.js` | Bridge, Reverse and the menus |
| `assets/data/` | words, vectors and possible answers |
| `assets/discord/` | Discord Activity support |
| `scripts/make_data.py` | rebuilds `assets/data/` |

## Rebuilding the data

You only need this if you want to change the word list. The ready files are already in the repo.

```bash
pip install numpy
python scripts/make_data.py
```

It downloads the fastText file (a few hundred MB, only once) and writes the new data.

To change the possible answers, edit `assets/data/secrets.json`. Add new words only at the end, because the order decides which word comes up each day.

## Things to know

* Only words from the list are accepted.
* Opposites like `hot` and `cold` can rank close, since people use them in similar sentences.
* The answers sit in the browser, so someone determined can find them.

## Credits

* Word vectors: fastText (Mikolov et al., 2018), CC BY-SA 3.0
* Fonts: Bricolage Grotesque and Hanken Grotesk, SIL Open Font License
* Discord Embedded App SDK, license in `assets/discord/`
