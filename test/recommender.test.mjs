import test from 'node:test';
import assert from 'node:assert/strict';
import { movieDisplayTitle, parseCsv } from '../src/datasets.mjs';
import { evaluate, splitProfiles } from '../src/evaluate.mjs';
import { concepts } from '../src/features.mjs';
import { fit, recommend, recommendAll, search } from '../src/model.mjs';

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
