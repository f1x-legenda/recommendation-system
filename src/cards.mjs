import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { gamePlatforms, rows, gzipLines } from './datasets.mjs';

// Separate from model weights so existing models can be used without retraining.
export async function buildCards() {
  const raw = '.data/raw/';
  if (!existsSync(raw)) throw new Error('Сначала выполните npm run data');
  await mkdir('.data/models', { recursive: true });
  const cards = {};
  const add = (id, values) => {
    const text = values.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    if (text) cards[id] = text;
  };
  if (existsSync(raw + 'game-metadata.gz')) {
    for await (const line of gzipLines(raw + 'game-metadata.gz')) {
      const field = key => new RegExp("['\"]" + key + "['\"]:\\s*u?['\"]([^'\"]+)").exec(line)?.[1];
      if (!field('id')) continue;
      const tags = /'tags':\s*\[([^\]]*)\]/.exec(line)?.[1] ?? '';
      const labels = [...tags.matchAll(/'([^']+)'/g)].slice(0, 5).map(m => m[1]);
      const studio = field('developer'), year = field('release_date')?.match(/^\d{4}/)?.[0];
      add('games/' + field('id'), [studio && 'Разработчик — ' + studio + '.', year && 'Год выхода — ' + year + '.',
        labels.length && 'Метки Steam — ' + labels.join(', ') + '.']);
    }
  }
  for (const platform of gamePlatforms) {
    const path = raw + 'playmydata-' + platform + '.csv';
    if (!existsSync(path)) continue;
    for await (const row of rows(path)) {
      const summary = [row.summary, row.storyline].find(s => s && !/^(missing|nan|null)$/i.test(s.trim()));
      if (!summary && !cards['games/igdb-' + row.id]) add('games/igdb-' + row.id, ['Платформа из каталога PlayMyData — ' + platform + '.']);
      if (summary) add('games/igdb-' + row.id, [summary.length > 900 ? summary.slice(0, 900) + '…' : summary]);
    }
  }
  if (existsSync(raw + 'books/books.csv')) {
    for await (const r of rows(raw + 'books/books.csv')) {
      const year = parseInt(r.original_publication_year, 10);
      add('books/' + r.book_id, [year > 0 && 'Первая публикация — ' + year + ' год.',
        r.original_title && r.original_title !== r.title && 'Оригинальное название — «' + r.original_title + '».',
        r.average_rating && 'Средняя оценка читателей Goodreads — ' + r.average_rating + ' из 5.']);
    }
  }
  if (existsSync(raw + 'gutenberg.csv.gz')) {
    for await (const r of rows(raw + 'gutenberg.csv.gz')) {
      const subjects = r.Subjects?.split(';').slice(0, 3).join(';');
      add('books/gutenberg-' + r['Text#'], [subjects ? 'Темы по каталогу Project Gutenberg — ' + subjects + '.' : 'Язык издания в Project Gutenberg — ' + r.Language + '.']);
    }
  }
  const tracks = raw + 'music/fma_metadata/tracks.csv';
  if (existsSync(tracks)) {
    for await (const r of rows(tracks, false, true)) {
      const album = r['album.title'], genre = r['track.genre_top'], sec = Number(r['track.duration']);
      add('music/fma-' + r.id, [album && 'Альбом — «' + album + '».', genre && 'Жанр — ' + genre + '.',
        sec > 0 && 'Длительность — ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') + '.']);
    }
  }
  // Catalog entries without a synopsis still have useful audience data.
  const ratings = raw + 'movies/ml-32m/ratings.csv';
  if (existsSync(ratings)) {
    const stats = new Map();
    const lines = createInterface({ input: createReadStream(ratings), crlfDelay: Infinity });
    for await (const line of lines) {
      const start = line.indexOf(',') + 1;
      const end = line.indexOf(',', start);
      const id = line.slice(start, end);
      const score = Number(line.slice(end + 1, line.indexOf(',', end + 1)));
      if (!Number.isFinite(score)) continue;
      if (!stats.has(id)) stats.set(id, { count: 0, sum: 0 });
      const row = stats.get(id);
      row.count++;
      row.sum += score;
    }
    for (const [id, { count, sum }] of stats) {
      add('movies/' + id, ['Средняя оценка зрителей MovieLens — ' +
        (sum / count).toFixed(1).replace('.', ',') + ' из 5. Оценок в выборке — ' + count.toLocaleString('ru') + '.']);
    }
  }
  if (existsSync(raw + 'music/user_artists.dat')) {
    const plays = new Map();
    for await (const r of rows(raw + 'music/user_artists.dat', true)) {
      plays.set(r.artistID, (plays.get(r.artistID) || 0) + Number(r.weight));
    }
    for (const [id, total] of plays) {
      add('music/' + id, ['В выборке Last.fm у этого исполнителя ' + total.toLocaleString('ru') + ' прослушиваний.']);
    }
  }
  if (existsSync(raw + 'games.gz')) {
    const times = new Map();
    for await (const line of gzipLines(raw + 'games.gz')) {
      for (const [, id, minutes] of line.matchAll(/'item_id': ['"](\d+)['"], 'item_name': .*?, 'playtime_forever': (\d+)/g)) {
        if (cards['games/' + id] || !Number(minutes)) continue;
        if (!times.has(id)) times.set(id, { count: 0, sum: 0 });
        const entry = times.get(id);
        entry.count++;
        entry.sum += Number(minutes);
      }
    }
    for (const [id, { count, sum }] of times)
      add('games/' + id, ['Среднее время в игре среди игравших пользователей выборки Steam — ' + Math.round(sum / count) + ' мин.']);
  }

  const file = '.data/models/cards.json';
  await writeFile(file + '.tmp', JSON.stringify(cards));
  await rename(file + '.tmp', file);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await buildCards();
