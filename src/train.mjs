import { buildCards } from './cards.mjs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { categories, loadDataset } from './datasets.mjs';
import { fit } from './model.mjs';
import { evaluate, splitProfiles } from './evaluate.mjs';

if (process.argv.length > 2) {
  throw new Error('Запустите npm run train: одна модель обучается на всех четырёх датасетах.');
}

const catalog = new Map();
const profiles = [];
const training = [];
const validation = {};
const metrics = {};

for (const [category, label] of Object.entries(categories)) {
  console.log('Подготовка: ' + label);
  const dataset = await loadDataset(category);
  const key = id => category + '/' + id;
  for (const item of dataset.catalog.values()) {
    catalog.set(key(item.id), { ...item, id: key(item.id), category });
  }
  // Split using source-local IDs, then namespace both items and profiles before pooling.
  const { training: trainSet, validation: testSet } = splitProfiles(dataset.profiles);
  if (!trainSet.length || !testSet.length) throw new Error('Недостаточно данных: ' + category);
  const namespace = profile => ({ user: key(profile.user), items: profile.items.map(key) });
  profiles.push(...dataset.profiles.map(namespace));
  training.push(...trainSet.map(namespace));
  validation[category] = testSet.map(profile => ({
    target: key(profile.target), favorites: profile.favorites.map(key),
  }));
  metrics[category] = {
    profiles: dataset.profiles.length,
    interactions: dataset.profiles.reduce((sum, profile) => sum + profile.items.length, 0),
    trainUsers: trainSet.length,
  };
}

function check() {
  const model = fit(training, { catalog });
  for (const category of Object.keys(categories)) {
    Object.assign(metrics[category], evaluate(model, validation[category], 10, category));
  }
}

console.log('Обучение и оценка общей модели');
check();
console.log('Итоговое обучение на всех подготовленных профилях');
const model = fit(profiles, { catalog });
for (const category of Object.keys(categories)) {
  metrics[category].items = 0;
  metrics[category].itemsWithFeatures = 0;
  metrics[category].itemsWithInteractions = model.categories[category].length;
}
for (const { id, category } of Object.values(model.items)) {
  metrics[category].items++;
  if (model.vectors[id]) metrics[category].itemsWithFeatures++;
}
for (const category of Object.keys(categories)) {
  console.log(categories[category], metrics[category]);
}

await mkdir('.data/models', { recursive: true });
const path = '.data/models/recommender.json';
await writeFile(path + '.tmp', JSON.stringify({ version: 2, ...model }));
await rename(path + '.tmp', path);
await writeFile('.data/models/metrics.json', JSON.stringify(metrics, null, 2) + '\n');
console.log('Единая модель сохранена в ' + path);

await buildCards();
