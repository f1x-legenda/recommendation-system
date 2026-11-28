import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { categories, movieDisplayTitle } from './datasets.mjs';
import { recommendAll } from './model.mjs';
import { createSearchIndex, findItems } from './search.mjs';
import { correctCatalogTitles } from './franchises.mjs';

async function loadModel() {
  try {
    const model = JSON.parse(await readFile('.data/models/recommender.json', 'utf8'));
    if (model.version === 2) return model;
    console.log('Для нового каталога выполните npm run data и npm run train.');
    process.exitCode = 1;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.log('Сначала выполните npm run data и npm run train.');
    process.exitCode = 1;
  }
}

function displayItems(items, withCategory = false) {
  for (const [index, item] of items.entries()) {
    const label = withCategory ? '[' + categories[item.category] + '] ' : '';
    console.log((index + 1) + '. ' + label + item.title + (item.detail ? ' — ' + item.detail : ''));
  }
}

const model = await loadModel();
if (model) {
  correctCatalogTitles(model.items);
  const catalog = Object.values(model.items);
  for (const item of catalog) {
    if (item.category === 'movies') item.title = movieDisplayTitle(item.title);
  }
  const searchIndex = createSearchIndex(catalog);
  const input = createInterface({ input: stdin, output: stdout, terminal: Boolean(stdin.isTTY) });
  const lines = input[Symbol.asyncIterator]();
  const favorites = [];
  async function ask(message) {
    stdout.write(message);
    const { value, done } = await lines.next();
    return done ? null : value.trim();
  }
  try {
    console.log('Рекомендательная система');
    console.log('Выберите до пяти любимых игр, книг, треков, исполнителей или фильмов.');
    while (favorites.length < 5) {
      const query = await ask('Поиск по общему каталогу (Enter — получить подборку): ');
      if (!query) break;
      const found = findItems(searchIndex, query, { exclude: favorites, limit: 8 });
      if (!found.length) {
        console.log('Совпадений нет. Попробуйте другое написание или часть английского названия.');
        continue;
      }
      displayItems(found, true);
      const choice = await ask('Номер позиции (Enter — вернуться к поиску): ');
      if (choice === null) break;
      const item = found[Number(choice) - 1];
      if (item) {
        favorites.push(item.id);
        console.log('Добавлено: ' + item.title);
      } else if (choice) {
        console.log('Введите номер из списка.');
      }
    }

    console.log(favorites.length ? '\nРекомендации по вашему выбору' : '\nПопулярные позиции');
    const recommendations = recommendAll(model, favorites);
    for (const [category, label] of Object.entries(categories)) {
      console.log('\n' + label);
      displayItems(recommendations[category].map(id => model.items[id]));
    }
  } finally {
    input.close();
  }
}
