import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { applyFeatures, concepts, countFeatures } from './features.mjs';

export const categories = {
  games: 'Игры',
  books: 'Книги',
  music: 'Музыка (исполнители)',
  movies: 'Фильмы',
};

export function movieDisplayTitle(title) {
  return title.replace(/^(.+), (The|An|A)( \(\d{4}\))$/, '$2 $1$3');
}

export function hash(value) {
  let result = 2166136261;
  for (const character of value) {
    result = Math.imul(result ^ character.codePointAt(0), 16777619);
  }
  return result >>> 0;
}

export function parseCsv(record) {
  const fields = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < record.length; index++) {
    const character = record[index];
    if (character === '"') {
      if (quoted && record[index + 1] === '"') {
        field += '"';
        index++;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      fields.push(field);
      field = '';
    } else {
      field += character;
    }
  }
  return quoted ? null : [...fields, field];
}

async function* rows(path, tsv = false) {
  const lines = createInterface({ input: createReadStream(path, { encoding: 'utf8' }), crlfDelay: Infinity });
  let headers;
  let pending = '';
  for await (const line of lines) {
    const record = pending + line;
    const fields = tsv ? record.split('\t') : parseCsv(record);
    if (fields === null) {
      pending = record + '\n';
      continue;
    }
    pending = '';
    if (!headers) {
      headers = fields;
      headers[0] = headers[0].replace(/^\uFEFF/, '');
      continue;
    }
    if (fields.length !== headers.length) throw new Error('Неверное число полей: ' + path);
    yield Object.fromEntries(headers.map((name, index) => [name, fields[index]]));
  }
  if (pending) throw new Error('Незакрытое поле CSV: ' + path);
}

function add(users, user, id, weight) {
  if (!users.has(user)) users.set(user, new Map());
  const profile = users.get(user);
  profile.set(id, Math.max(weight, profile.get(id) ?? 0));
}

const raw = '.data/raw/';
const movie = raw + 'movies/ml-latest-small/';
const tables = {
  movies: {
    items: movie + 'movies.csv', events: movie + 'ratings.csv',
    item: row => ({
      id: row.movieId, title: row.title, detail: row.genres.replaceAll('|', ', '),
      features: [...new Set(row.genres.split('|').flatMap(concepts))].map(feature => [feature, 1]),
    }),
    event: row => [row.userId, row.movieId, Number(row.rating)],
    minimum: 4, profileLimit: 150,
  },
  books: {
    items: raw + 'books/books.csv', events: raw + 'books/ratings.csv',
    item: row => ({
      id: row.book_id, title: row.title, detail: row.authors, goodreadsId: row.goodreads_book_id,
    }),
    event: row => [row.user_id, row.book_id, Number(row.rating)],
    minimum: 4, sample: 25,
  },
  music: {
    items: raw + 'music/artists.dat', events: raw + 'music/user_artists.dat', tsv: true,
    item: row => ({ id: row.id, title: row.name }),
    event: row => [row.userID, row.artistID, Number(row.weight)],
    minimum: 5,
  },
};

function gzipLines(path) {
  const compressed = createReadStream(path);
  const input = createGunzip();
  pipeline(compressed, input, error => {
    if (error) input.destroy(error);
  });
  return createInterface({ input, crlfDelay: Infinity });
}

async function steam() {
  const catalog = new Map();
  const users = new Map();
  // Steam publishes Python literals. Read just the stable item fields; never execute the input.
  const itemPattern = /'item_id': ['"](\d+)['"], 'item_name': (['"])((?:\\.|(?!\2)[^\\])*)\2, 'playtime_forever': (\d+)/g;
  for await (const line of gzipLines(raw + 'games.gz')) {
    const user = /^[{]'user_id': (['"])((?:\\.|(?!\1)[^\\])*)\1/.exec(line)?.[2];
    if (!user || hash('sample:' + user) % 100 >= 20) continue;
    for (const match of line.matchAll(itemPattern)) {
      const [, id, , name, minutes] = match;
      if (Number(minutes) < 60) continue;
      catalog.set(id, { id, title: name.replace(/\\(['"\\])/g, '$1') });
      add(users, user, id, Number(minutes));
    }
  }
  return { catalog, users };
}

async function addCatalogFeatures(category, catalog) {
  const stats = new Map();
  if (category === 'games') {
    for await (const line of gzipLines(raw + 'game-metadata.gz')) {
      const id = /,\s*u?['"]id['"]:\s*u?['"](\d+)['"]/.exec(line)?.[1];
      if (!catalog.has(id)) continue;
      const tags = /u?['"]tags['"]:\s*\[([^\]]*)\]/.exec(line)?.[1] ?? '';
      const genres = /u?['"]genres['"]:\s*\[([^\]]*)\]/.exec(line)?.[1] ?? '';
      const labels = [...(tags + ', ' + genres).matchAll(/u?(['"])(.*?)\1/g)];
      for (const [index, [, , label]] of labels.entries()) {
        const features = concepts(label);
        if (features.length) countFeatures(stats, id, features, 1 / Math.sqrt(index + 1));
      }
    }
    applyFeatures(catalog, stats, 0.25);
  } else if (category === 'books') {
    const tagFeatures = new Map();
    for await (const row of rows(raw + 'books/tags.csv')) {
      const features = concepts(row.tag_name);
      if (features.length) tagFeatures.set(row.tag_id, features);
    }
    const byGoodreadsId = new Map([...catalog.values()].map(item => [item.goodreadsId, item.id]));
    for await (const row of rows(raw + 'books/book_tags.csv')) {
      const id = byGoodreadsId.get(row.goodreads_book_id);
      const features = tagFeatures.get(row.tag_id);
      if (id && features && Number(row.count) >= 5) countFeatures(stats, id, features, Number(row.count));
    }
    applyFeatures(catalog, stats, 0.15);
  } else if (category === 'music') {
    const tagFeatures = new Map();
    for await (const row of rows(raw + 'music/tags.dat', true)) {
      const features = concepts(row.tagValue);
      if (features.length) tagFeatures.set(row.tagID, features);
    }
    const voters = new Set();
    for await (const row of rows(raw + 'music/user_taggedartists.dat', true)) {
      const features = tagFeatures.get(row.tagID);
      if (!features || !catalog.has(row.artistID)) continue;
      for (const feature of features) {
        const vote = row.artistID + '/' + row.userID + '/' + feature;
        if (voters.has(vote)) continue;
        voters.add(vote);
        countFeatures(stats, row.artistID, [feature], 1);
      }
    }
    applyFeatures(catalog, stats, 0.25, 2);
  }
}

export async function loadDataset(category) {
  let catalog;
  let users;
  if (category === 'games') {
    ({ catalog, users } = await steam());
  } else {
    const table = tables[category];
    catalog = new Map();
    users = new Map();
    for await (const row of rows(table.items, table.tsv)) {
      const item = table.item(row);
      if (item.id && item.title?.trim()) catalog.set(item.id, item);
    }
    for await (const row of rows(table.events, table.tsv)) {
      const [user, id, weight] = table.event(row);
      if (user && catalog.has(id) && weight >= table.minimum &&
          (!table.sample || hash('sample:' + user) % 100 < table.sample)) {
        add(users, user, id, weight);
      }
    }
  }
  const profileLimit = tables[category]?.profileLimit ?? 40;
  const profiles = [...users].map(([user, weights]) => ({
    user,
    items: [...weights].sort(([idA, a], [idB, b]) =>
      b - a || hash(user + ':' + idA) - hash(user + ':' + idB) || idA.localeCompare(idB))
      .slice(0, profileLimit).map(([id]) => id),
  })).filter(profile => profile.items.length >= 2);
  if (!profiles.length) throw new Error('Датасет пуст: ' + category);
  await addCatalogFeatures(category, catalog);
  return { catalog, profiles };
}
