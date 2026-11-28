import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { stdin, stdout } from 'node:process';
import { categories, movieDisplayTitle } from './datasets.mjs';
import { recommend, search } from './model.mjs';

const input = createInterface({ input: stdin, output: stdout, terminal: Boolean(stdin.isTTY) });
const lines = input[Symbol.asyncIterator]();
const options = Object.entries(categories);

async function ask(message) {
  stdout.write(message);
  const { value, done } = await lines.next();
  return done ? null : value.trim();
}

function show(items) {
  for (const [index, item] of items.entries()) {
    console.log((index + 1) + '. ' + item.title + (item.detail ? ' — ' + item.detail : ''));
  }
}

async function runCategory(category, label) {
  const path = '.data/models/' + category + '.json';
  let model;
  try {
    model = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    console.log('Сначала выполните npm run data и npm run train.');
    return;
  }
  if (category === 'movies') {
    for (const item of model.catalog) item.title = movieDisplayTitle(item.title);
  }
  const favorites = [];
  console.log('\n' + label + '. Можно указать до пяти любимых позиций.');
  while (favorites.length < 5) {
    const query = await ask('Введите часть названия (Enter — получить подборку): ');
    if (query === null) return;
    if (!query) break;
    const found = search(model.catalog, query).filter(item => !favorites.includes(item.id));
    if (!found.length) {
      console.log('Совпадений нет. Попробуйте другое написание или часть английского названия.');
      continue;
    }
    show(found);
    const answer = await ask('Номер позиции (Enter — вернуться к поиску): ');
    if (answer === null) return;
    const item = found[Number(answer) - 1];
    if (item) favorites.push(item.id);
    else if (answer) console.log('Введите номер из списка.');
  }
  const items = new Map(model.catalog.map(item => [item.id, item]));
  console.log(favorites.length ? '\nРекомендации по вашему выбору' : '\nПопулярные позиции');
  show(recommend(model, favorites).map(id => items.get(id)));
}

try {
  console.log('Рекомендательная система');
  while (true) {
    console.log('');
    for (const [index, [, label]] of options.entries()) console.log((index + 1) + '. ' + label);
    console.log('0. Выход');
    const value = await ask('Выберите категорию: ');
    if (value === null || value === '0') break;
    const option = options[Number(value) - 1];
    if (option) await runCategory(...option);
    else console.log('Введите номер категории от 1 до 4.');
  }
} finally {
  input.close();
}
