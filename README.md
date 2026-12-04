# ALMOST

**Every word brings you closer.**

ALMOST is a word guessing game that runs fully in your browser. There is a secret word. You guess, and the game tells you how close your guess is **in meaning**, not in spelling. If the secret is `ocean`, then `sea` is very close and `chair` is far.

No backend, no database, no sign-up. Inspired by Semantle and Contexto.

## How to play

1. Type any word and press Enter. There is no guess limit.
2. You get a **rank**. #1 is the closest word to the secret. Smaller is better.
3. Follow the heat until you find the word.

| Zone | Rank |
| ---- | ---- |
| 🟥 Very hot | 1 to 100 |
| 🟧 Hot | 101 to 1,000 |
| 🟨 Warm | 1,001 to 10,000 |
| 🟦 Cold | above 10,000 |

## Features

* **Daily word:** the same for everyone on the same date
* **Random word:** play as much as you like
* **Friend's challenge:** pick a secret word and send the link
* **Hints**, counted separately from your guesses
* **Guess map:** closer to the centre means closer in meaning (the direction is only a rough guide)
* **Stats and streaks** for the daily word
* **Share your result**, plus light and dark themes

## How fastText is used

### What is fastText?

fastText is a library from Facebook AI Research. One thing it does is turn words into lists of numbers, called **vectors**.

It learns these by reading a huge amount of text. Words that show up around similar words end up with similar numbers. So `doctor` and `nurse` get similar lists, while `doctor` and `banana` do not.

### What we did

We did **not** train a model. We use the ready-made English vectors `wiki-news-300d-1M`: 1 million words, 300 numbers each, learned from 16 billion words of Wikipedia, web and news text.

That is far too big for a browser, so a Python script shrinks it once, before the game is published:

1. **Clean:** keep only lowercase words of 3 or more letters and drop very common ones like `the` and `and`.
2. **Trim:** keep the first 100,000 words. The file lists common words first.
3. **Shrink:** cut 300 numbers per word down to 100, keeping as much of the differences between words as possible (a method called PCA).
4. **Pack:** store each number in 1 byte. The result is about 10 MB.

### What happens in the browser

1. The game downloads the words and their vectors.
2. For the secret word, it compares its vector with all 100,000 others (multiply number by number, then add up).
3. It sorts the scores. Your guess's position in that list is its rank.

The fastText library itself never runs in the browser. It is only number comparison in plain JavaScript.

## Tech

HTML, CSS and JavaScript. No framework and no build step. Python and NumPy are needed only to create the data.

## Run locally

```bash
git clone <your-repo-url>
cd almost
python -m http.server 8000
```

Open http://localhost:8000. Opening `index.html` directly will not work, because the browser blocks file loading that way.

## Deploy

It is a static site. On GitHub: **Settings → Pages → Deploy from a branch → main / root**.

## Limitations

* Only words in the list are accepted.
* The answer can be found using browser developer tools.
* Opposites (like `hot` and `cold`) can rank close, because they appear in similar sentences.
* Vectors can carry biases from the text they were learned from.

## Setup and data generation

You need this **only if you want to rebuild the data**. The ready files are already in `assets/data/`.

```bash
pip install numpy
python scripts/make_data.py
```

The script:

1. Downloads the fastText file (several hundred MB, only the first time)
2. Cleans, trims and shrinks the vectors
3. Writes everything into `assets/data/`

| File | What is inside |
| ---- | -------------- |
| `words.json` | the 100,000 accepted words |
| `vectors.bin` | 100 numbers for each word |
| `secrets.json` | 500 possible answers |

### Changing things

* **Secret words:** edit `assets/data/secrets.json`. Add new words only at the end, because the order decides the daily word. The script never overwrites this file if it exists.
* **Smaller download:** lower `MAX_WORDS` or `DIM` in the script and run it again. Fewer words means fewer accepted guesses; smaller `DIM` means weaker ranking.

## Credits

* Word vectors: [fastText English vectors](https://fasttext.cc/docs/en/english-vectors) (Mikolov et al., 2018), CC BY-SA 3.0
* Fonts: Bricolage Grotesque and Hanken Grotesk, SIL Open Font License 1.1 (licenses in `assets/fonts/`