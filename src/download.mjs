import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';

const goodbooks = 'https://github.com/zygmuntz/goodbooks-10k/releases/download/v1.0/';
const archives = [
  ['movies.zip', 'https://files.grouplens.org/datasets/movielens/ml-latest-small.zip', 'movies'],
  ['music.zip', 'https://files.grouplens.org/datasets/hetrec2011/hetrec2011-lastfm-2k.zip', 'music'],
  ['books.zip', goodbooks + 'books.zip', 'books'],
  ['ratings.zip', goodbooks + 'ratings.zip', 'books'],
  ['book_tags.zip', goodbooks + 'book_tags.zip', 'books'],
  ['tags.zip', goodbooks + 'tags.zip', 'books'],
  ['games.gz', 'https://mcauleylab.ucsd.edu/public_datasets/data/steam/australian_users_items.json.gz'],
  ['game-metadata.gz', 'https://mcauleylab.ucsd.edu/public_datasets/data/steam/steam_games.json.gz'],
];

await mkdir('.data/raw', { recursive: true });
await Promise.all(archives.map(async ([name, url]) => {
  const path = '.data/raw/' + name;
  const existing = await stat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (existing?.size) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const temporary = path + '.part';
  try {
    await pipeline(Readable.fromWeb(response.body), createWriteStream(temporary));
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}));

for (const [name, , category] of archives) {
  if (!category) continue;
  const directory = '.data/raw/' + category;
  await mkdir(directory, { recursive: true });
  const path = '.data/raw/' + name;
  if (process.platform === 'win32') {
    execFileSync('tar', ['-xf', path, '-C', directory], { stdio: 'inherit' });
  } else {
    execFileSync('unzip', ['-o', '-q', path, '-d', directory], { stdio: 'inherit' });
  }
}
console.log('Четыре датасета подготовлены в .data/raw');
