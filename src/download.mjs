import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';
import { gamePlatforms } from './datasets.mjs';

const goodbooks = 'https://github.com/zygmuntz/goodbooks-10k/releases/download/v1.0/';
const playMyData = 'https://huggingface.co/datasets/claudioDsi94/PlayMyData/resolve/030c3f5f56b9458c9638b4b5f3c6f62e783a3d0e/';
const archives = [
  ['movies-32m.zip', 'https://files.grouplens.org/datasets/movielens/ml-32m.zip', 'movies', ['ml-32m/movies.csv', 'ml-32m/links.csv', 'ml-32m/ratings.csv', 'ml-32m/README.txt']],
  ['music.zip', 'https://files.grouplens.org/datasets/hetrec2011/hetrec2011-lastfm-2k.zip', 'music'],
  ['fma.zip', 'https://os.unil.cloud.switch.ch/fma/fma_metadata.zip', 'music', ['fma_metadata/tracks.csv', 'fma_metadata/genres.csv']],
  ['books.zip', goodbooks + 'books.zip', 'books'],
  ['ratings.zip', goodbooks + 'ratings.zip', 'books'],
  ['book_tags.zip', goodbooks + 'book_tags.zip', 'books'],
  ['tags.zip', goodbooks + 'tags.zip', 'books'],
  ['gutenberg.csv.gz', 'https://gutenberg.pglaf.org/cache/epub/feeds/pg_catalog.csv.gz'],
  ['games.gz', 'https://mcauleylab.ucsd.edu/public_datasets/data/steam/australian_users_items.json.gz'],
  ['game-metadata.gz', 'https://mcauleylab.ucsd.edu/public_datasets/data/steam/steam_games.json.gz'],
  ['playmydata-genres.csv', playMyData + 'genres.csv'],
  ...gamePlatforms.map(platform => ['playmydata-' + platform + '.csv', playMyData + 'all_games_' + platform + '.csv']),
];

await mkdir('.data/raw', { recursive: true });
await Promise.all(archives.map(async ([name, url]) => {
  const path = '.data/raw/' + name;
  const existing = await stat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing?.size) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(600_000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const temporary = path + '.part';
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary));
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}));

for (const [name, , category, members = []] of archives) {
  if (!category) continue;
  const directory = '.data/raw/' + category;
  await mkdir(directory, { recursive: true });
  const path = '.data/raw/' + name;
  if (process.platform === 'win32') {
    execFileSync('tar', ['-xf', path, '-C', directory, ...members], { stdio: 'inherit' });
  } else {
    execFileSync('unzip', ['-o', '-q', path, ...members, '-d', directory], { stdio: 'inherit' });
  }
}
console.log('Датасеты подготовлены в .data/raw');
