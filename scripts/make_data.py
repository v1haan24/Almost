import io
import json
import re
import urllib.request
import zipfile
from pathlib import Path

import numpy as np

URL = 'https://dl.fbaipublicfiles.com/fasttext/vectors-english/wiki-news-300d-1M.vec.zip'
HERE = Path(__file__).resolve().parent
ZIP_PATH = HERE / 'downloads' / 'wiki-news-300d-1M.vec.zip'
OUT = HERE.parent / 'assets' / 'data'

MAX_WORDS = 100_000
DIM = 100

CLEAN = re.compile(r'[a-z]{3,}')  # only lowercase a-z, at least 3 letters
STOP = set('''the and for that with was are this from but not you have had has his her its
they them their she him who which were been will would can could there what when where
than then into also some such only other more most very'''.split())

# Words that can be picked as the answer. The ORDER decides the daily word,
# so add new words only at the end.
SECRETS = '''
hunting juice muscle necklace salt desk sun box olive harp wedding motorcycle bucket
crocodile mop ship pirate sandal pear clock salmon scarf dinosaur tea treasure crow barn
cricket ocean spoon sleep medicine cherry computer vacation purse ladder museum library
mosque dolphin tomato cloud pencil rainbow giant palm mouse drum knife boxing deer saw
shrimp thief globe actor stove hammer winter hospital plate silver beaver beach bakery
lemon golf hill carpet bean sunset doll spinach rocket valley friend home dog summer
oven memory pumpkin child kitchen cabbage iron tunnel submarine stream rabbit elbow tent
tire stairs jacket strawberry seed waterfall guitar sandwich squirrel night helicopter
mug painting shop running town tree magician yogurt ring moon brother anchor shark nurse
tape statue worm temple forest jeans rain cake surfing potato soldier teacher turtle
farm fishing wine circus gold skin restaurant melon duck letter swing doctor prison
pocket toe fountain stadium star steel telescope bag sweater sock grape barber basket
key plastic dress sauce mother dancer planet brain pea lamp bicycle mirror pillow wool
slide wheel thumb police boat burger office laptop jewel fruit donkey judge ceiling
singer television lion football surgeon bell comet hotel carpenter monument bedroom
market goat sand coffee flute drawer birthday palace island parachute phone chocolate
kite volcano needle station screen turkey flamingo violin dam mango octopus street leaf
camel floor balcony branch cheetah skirt soil hair arm neighbor city coast dragon song
steam tractor towel yacht ginger cheese screw cave bed window penguin harbor snail
swimming gorilla soup garage wallet church radio corn magnet kettle thread rope tower
piano pan lantern pigeon lock electrician battery shoulder sky cookie otter ear foot
speaker bowl taxi engineer bamboo king castle sheep oak stomach giraffe engine clay beer
knee butter zebra horse onion watch flower head shoe wire pig brush coat wall dance
butterfly fridge glasses car mouth snow artist spice pants balloon sister princess earth
snake banana neck hat printer picnic crab rose passport canoe pine papaya leather
highway gate blood queen desert chicken fence owl tie party glue angel attic cucumber
cat morning toy calculator chain poet shirt dentist bus lighthouse orange candy bee
curtain apple satellite lip tooth candle diamond basement wood shore blender cinema hand
heart mosquito train umbrella storm bread autumn farmer bone map journey windmill chair
salad holiday bride beetle cliff airport frog coconut flag skating game eagle monkey
mall rock jungle hockey baker pepper sofa airplane fire envelope carrot trumpet glacier
koala wheat village lotus mountain lily pickle ice lobster fox stone cafe ambulance
wizard tongue pond pizza spider nail glass silk helmet chef road bridge mushroom music
gift scooter father book wolf internet garden blanket pilot park glove river parrot
festival scissors goose table roof money noodle jam shelf ant fever copper pineapple
lizard fig eye sail camera canyon lightning sailor dust bear paper poem comb factory
peach belt shovel pot bottle elephant camping peacock cupboard garlic theater fork
microscope rat toothbrush tiger story broom school tailor fog finger flour honey rubber
dream
'''.split()


def download():
    if ZIP_PATH.exists():
        print(f'Using the downloaded file: {ZIP_PATH}')
        return
    ZIP_PATH.parent.mkdir(parents=True, exist_ok=True)
    part = ZIP_PATH.with_name(ZIP_PATH.name + '.part')

    def progress(blocks, block_size, total):
        if total > 0:
            done = min(blocks * block_size, total)
            print(f'\rDownloading: {100 * done // total}% of {total / 1e6:.0f} MB', end='', flush=True)

    # Saved under a temporary name, so a broken download is never mistaken for a full one.
    urllib.request.urlretrieve(URL, part, progress)
    part.replace(ZIP_PATH)
    print()


def read_vectors():
    print('Reading words...')
    words, rows = [], []
    with zipfile.ZipFile(ZIP_PATH) as z, z.open(z.namelist()[0]) as raw:
        lines = io.TextIOWrapper(raw, encoding='utf-8', errors='ignore')
        next(lines)  # header line
        for line in lines:
            word, _, rest = line.partition(' ')
            if CLEAN.fullmatch(word) and word not in STOP:
                words.append(word)
                rows.append(np.array(rest.split(), dtype=np.float32))
                if len(words) == MAX_WORDS:
                    break
    return words, np.vstack(rows)


def normalise(x):
    return x / (np.linalg.norm(x, axis=1, keepdims=True) + 1e-9)


def shrink(x):
    print('Shrinking vectors...')
    x = normalise(x)
    if DIM < x.shape[1]:
        _, directions = np.linalg.eigh(x.T @ x)
        x = normalise(x @ directions[:, -DIM:])
    return np.clip(np.round(x * 127), -127, 127).astype(np.int8)


def main():
    download()
    words, x = read_vectors()
    q = shrink(x)

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'vectors.bin').write_bytes(q.tobytes())
    (OUT / 'words.json').write_text(json.dumps({'dim': q.shape[1], 'words': words}), encoding='utf-8')

    secrets_file = OUT / 'secrets.json'
    if secrets_file.exists():
        secrets = json.loads(secrets_file.read_text(encoding='utf-8'))
        print('Kept your existing secrets.json')
    else:
        secrets = SECRETS
        secrets_file.write_text(json.dumps(secrets), encoding='utf-8')

    index = {w: i for i, w in enumerate(words)}
    missing = [w for w in secrets if w not in index]
    if missing:
        print(f'Warning: not in the word list, the game will skip them: {", ".join(missing)}')

    print(f'Saved {len(words):,} words x {q.shape[1]} numbers and {len(secrets)} secret words in {OUT}')
    for probe in ('king', 'doctor', 'beach'):
        if probe in index:
            scores = q.astype(np.int32) @ q[index[probe]].astype(np.int32)
            best = [words[i] for i in np.argsort(-scores)[1:11]]
            print(f'{probe}: {", ".join(best)}')


if __name__ == '__main__':
    main()
