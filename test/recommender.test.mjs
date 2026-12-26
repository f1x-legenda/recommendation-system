import test from 'node:test';
import assert from 'node:assert/strict';
import { movieDisplayTitle, parseCsv } from '../src/datasets.mjs';
import { evaluate, splitProfiles } from '../src/evaluate.mjs';
import { concepts } from '../src/features.mjs';
import { fit, recommend, recommendAll, search } from '../src/model.mjs';
import { createSearchIndex, findItems } from '../src/search.mjs';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { startServer } from '../src/server.mjs';

test('CSV preserves commas, escaped quotes and line breaks', () => {
  assert.deepEqual(parseCsv('7,"The ""Great"", Book","two\nlines"'), ['7', 'The "Great", Book', 'two\nlines']);
  assert.equal(parseCsv('7,"unfinished'), null);
});

test('fitting learns from co-occurrence and recommends unseen items', () => {
  const model = fit([
    { items: ['a', 'b'] }, { items: ['a', 'b'] }, { items: ['b', 'c'] },
    { items: ['c', 'd'] }, { items: ['c', 'd'] },
  ]);
  assert.deepEqual(recommend(model, ['a'], 2), ['b', 'c']);
  assert.deepEqual(recommend(model, ['d'], 2), ['c', 'b']);
  assert.deepEqual(recommend(model, ['unknown'], 2), ['b', 'c']);
  assert.equal(recommend(model, ['a', 'b', 'a']).includes('a'), false);
  assert.deepEqual(recommend(model, [], 2), recommend(model, [], 2, true));
});

test('catalog search ranks exact title matches ahead of other results', () => {
  const catalog = [
    { id: '1', title: 'A story', detail: 'Dune Press' },
    { id: '2', title: 'Dune Messiah' },
    { id: '3', title: 'Dune' },
  ];
  assert.deepEqual(search(catalog, ' DUNE ').map(item => item.id), ['3', '2', '1']);
  assert.deepEqual(search(catalog, ' '), []);
});

test('MovieLens titles can be found with their article first', () => {
  const title = movieDisplayTitle('Matrix, The (1999)');
  assert.equal(title, 'The Matrix (1999)');
  assert.equal(search([{ id: 'm', title }], 'The Matrix')[0].id, 'm');
});

test('validation users are absent from fitting and their targets are hidden', () => {
  const profiles = Array.from({ length: 100 }, (_, index) => ({
    user: 'user' + index, items: ['a' + index, 'b' + index, 'c' + index],
  }));
  const split = splitProfiles(profiles);
  assert.ok(split.training.length > 0 && split.validation.length > 0);
  assert.equal(split.training.length + split.validation.length, profiles.length);
  assert.deepEqual(splitProfiles(profiles), split);
  const trainingItems = new Set(split.training.flatMap(profile => profile.items));
  for (const { target, favorites } of split.validation) {
    assert.ok(!trainingItems.has(target));
    assert.ok(!favorites.includes(target));
  }
});

test('metrics count the hidden item once and treat unavailable targets as misses', () => {
  const model = fit([{ items: ['a', 'b'] }, { items: ['c', 'd'] }, { items: ['c', 'd'] }]);
  const report = evaluate(model, [
    { favorites: ['a'], target: 'b' },
    { favorites: ['a'], target: 'missing' },
  ], 1);
  assert.equal(report.knownTargets, 1);
  assert.deepEqual(report.model, { hitRate: 0.5, ndcg: 0.5 });
  assert.deepEqual(report.popularity, { hitRate: 0, ndcg: 0 });
});

test('genre aliases connect different catalogs without joining their source users', () => {
  assert.deepEqual(concepts('Sci-Fi'), concepts('science-fiction'));
  const catalog = new Map([
    ['movies/1', { category: 'movies', title: 'Space movie', features: [['science fiction', 1]] }],
    ['movies/2', { category: 'movies', title: 'Movie from the same profiles' }],
    ['books/1', { category: 'books', title: 'Popular detective book', features: [['mystery', 1]] }],
    ['books/2', { category: 'books', title: 'Space book', features: [['science fiction', 1]] }],
    ['books/3', { category: 'books', title: 'Extra book' }],
    ['music/1', { category: 'music', title: 'Performer without matching tags' }],
  ]);
  const model = fit([
    { user: 'movies/1', items: ['movies/1', 'movies/2'] },
    { user: 'books/1', items: ['books/1', 'books/2'] },
    { user: 'books/2', items: ['books/1', 'books/3'] },
    { user: 'music/1', items: ['music/1'] },
  ], { catalog });
  assert.deepEqual(model.neighbors['movies/1'].map(([id]) => id), ['movies/2']);
  assert.deepEqual(recommendAll(model, [], 1).books, ['books/1']);
  assert.deepEqual(recommendAll(model, ['movies/1'], 1), {
    books: ['books/2'], movies: ['movies/2'], music: ['music/1'],
  });
  assert.deepEqual(recommendAll(model, ['movies/1', 'books/2'], 1), {
    books: ['books/1'], movies: ['movies/2'], music: ['music/1'],
  });
});

test('search handles Russian aliases, misspellings, punctuation and wrong keyboard layout', () => {
  const index = createSearchIndex([
    { id: 'movie', title: 'The Matrix (1999)', category: 'movies' },
    { id: 'game', title: 'Minecraft', category: 'games' },
    { id: 'film', title: 'Interstellar (2014)', category: 'movies' },
    { id: 'artist', title: 'Björk', category: 'music' },
    { id: 'book', title: 'The Hobbit', detail: 'J.R.R. Tolkien', category: 'books' },
  ]);
  for (const [query, id] of [['Матрица', 'movie'], ['майн-крафт', 'game'],
    ['interstelar', 'film'], ['интерстелар', 'film'], ['vfnhbwf', 'movie'], ['bjork', 'artist'],
    ['Tolkien', 'book']]) {
    assert.equal(findItems(index, query)[0]?.id, id, query);
  }
  assert.deepEqual(findItems(index, 'Матрица', { category: 'books' }), []);
  assert.deepEqual(findItems(index, 'Матрица', { exclude: ['movie'] }), []);
});

test('catalog-only titles can be selected and recommended through their tags', () => {
  const catalog = new Map([
    ['movies/1', { category: 'movies', title: 'A film', features: [['science fiction', 1]] }],
    ['movies/2', { category: 'movies', title: 'Another film' }],
    ['books/new', { category: 'books', title: 'New book', features: [['science fiction', 1]] }],
    ['books/other', { category: 'books', title: 'Other book' }],
  ]);
  const model = fit([{ items: ['movies/1', 'movies/2'] }], { catalog });
  assert.deepEqual(model.categories.books, []);
  assert.deepEqual(recommendAll(model, ['movies/1'], 1).books, ['books/new']);
  assert.deepEqual(recommendAll(model, ['books/new'], 1).movies, ['movies/1']);
});

test('verified franchise matches rank above general genre matches in both directions', () => {
  const film = 'movies/198151';
  const game = 'games/igdb-168670';
  const unrelated = 'games/224320';
  const catalog = new Map([
    [game, { category: 'games', title: 'Uncharted: Legacy of Thieves Collection', features: [['adventure', 1]] }],
    [unrelated, { category: 'games', title: 'Uncharted Waters Online' }],
    [film, { category: 'movies', title: "Uncharted: Drake's Fortune" }],
    ['movies/123', { category: 'movies', title: 'Another adventure', features: [['adventure', 1]] }],
  ]);
  const model = fit([{ items: ['movies/123'] }, { items: [unrelated] }], { catalog });
  assert.deepEqual(recommendAll(model, [game], 2).movies, [film, 'movies/123']);
  assert.equal(recommendAll(model, [film], 1).games[0], game);
  assert.deepEqual(recommendAll(model, [unrelated], 2).movies, ['movies/123']);
  assert.deepEqual(recommend(model, [game], 1, true, 'movies'), ['movies/123']);
  assert.deepEqual(recommendAll(model, [game, film], 2).movies, ['movies/123']);
});

test('localhost API returns grouped recommendations and category-filtered results', async t => {
  const catalog = new Map([
    ['movies/1', { category: 'movies', title: 'The Matrix (1999)', features: [['science fiction', 1]] }],
    ['movies/2', { category: 'movies', title: 'Another movie' }],
    ['books/new', { category: 'books', title: 'Space book', features: [['science fiction', 1]] }],
    ['games/igdb-168670', { category: 'games', title: 'Uncharted: Legacy of Thieves Collection' }],
    ['movies/198151', { category: 'movies', title: "Uncharted: Drake's Fortune" }],
  ]);
  const dir = await mkdtemp(join(tmpdir(), 'recommender-'));
  const model = join(dir, 'model.json');
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(model, JSON.stringify({ ...fit([{ items: ['movies/1', 'movies/2'] }], { catalog }), version: 2 }));
  const app = await startServer({ model, env: { ...process.env, PORT: '0', RECOMMENDER_NO_OPEN: '1' },
    stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => app.kill());
  const lines = createInterface({ input: app.stdout });
  const [message] = await Promise.race([once(lines, 'line'), once(app, 'exit').then(([code]) => {
    throw new Error('Java exited before startup: ' + code);
  })]);
  const url = message.split(' ').at(-1);
  assert.equal((await fetch(url + '/api/search', { method: 'POST' })).status, 405);
  assert.equal((await fetch(url + '/src/server.mjs')).status, 404);
  assert.equal((await fetch(url + '/collection.png')).headers.get('content-type'), 'image/png');
  const layout = await fetch(url + '/api/search?q=vfnhbwf');
  assert.equal((await layout.json()).items[0].id, 'movies/1');
  const card = await fetch(url + '/api/item?id=movies%2F1');
  const info = await card.json();
  assert.deepEqual(info.tags, ['science fiction']);
  assert.equal(info.similar[0].id, 'movies/2');
  assert.equal((await fetch(url + '/api/item?id=unknown')).status, 404);
  const root = await fetch(url + '/');
  assert.equal(root.status, 200);
  assert.match(await root.text(), /Поиск по каталогу/);
  const result = await fetch(url + '/api/search?' + new URLSearchParams({ q: 'матрица', category: 'movies' }));
  assert.equal((await result.json()).items[0].id, 'movies/1');
  const recommendations = await fetch(url + '/api/recommendations?favorite=movies%2F1');
  const data = await recommendations.json();
  assert.equal(data.personal, true);
  assert.equal(data.groups.books[0].id, 'books/new');
  const gameSearch = new URLSearchParams({ q: 'uncharted: legacy of thieves colection', category: 'games' });
  const gameResults = await fetch(url + '/api/search?' + gameSearch);
  const { items } = await gameResults.json();
  assert.equal(items[0].id, 'games/igdb-168670');
  const fromGame = new URLSearchParams({ favorite: items[0].id });
  const linked = await fetch(url + '/api/recommendations?' + fromGame);
  assert.deepEqual((await linked.json()).groups.movies[0], {
    id: 'movies/198151', category: 'movies', title: 'Uncharted (2022)', reason: 'Та же франшиза',
  });
});
