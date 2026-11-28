import { mkdir, rename, writeFile } from 'node:fs/promises';
import { categories, loadDataset } from './datasets.mjs';
import { fit } from './model.mjs';
import { evaluate, splitProfiles } from './evaluate.mjs';

await mkdir('.data/models', { recursive: true });
const selected = process.argv.slice(2);
if (selected.some(category => !Object.hasOwn(categories, category))) {
  throw new Error('Допустимые категории: ' + Object.keys(categories).join(', '));
}
const metrics = {};
for (const category of new Set(selected.length ? selected : Object.keys(categories))) {
  console.log('Обучение: ' + categories[category]);
  const { catalog, profiles } = await loadDataset(category);
  const { training, validation } = splitProfiles(profiles);
  if (!training.length || !validation.length) throw new Error('Недостаточно данных: ' + category);
  metrics[category] = {
    profiles: profiles.length,
    interactions: profiles.reduce((sum, profile) => sum + profile.items.length, 0),
    trainUsers: training.length,
    ...evaluate(fit(training), validation),
  };
  const model = fit(profiles);
  const items = model.popularity.map(id => catalog.get(id));
  metrics[category].items = items.length;
  const path = '.data/models/' + category + '.json';
  await writeFile(path + '.tmp', JSON.stringify({ ...model, catalog: items }));
  await rename(path + '.tmp', path);
  console.log(metrics[category]);
}
const report = selected.length ? 'metrics-' + [...Object.keys(metrics)].join('-') + '.json' : 'metrics.json';
await writeFile('.data/models/' + report, JSON.stringify(metrics, null, 2) + '\n');
