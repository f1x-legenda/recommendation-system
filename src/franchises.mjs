import { readFileSync } from 'node:fs';

// IDs from the catalog. Titles alone would also match works such as Uncharted Waters.
const franchises = JSON.parse(readFileSync(new URL('./franchises.json', import.meta.url), 'utf8'));

const byItem = new Map();
for (const franchise of franchises) {
  const ids = Object.entries(franchise).flatMap(([category, localIds]) =>
    localIds.map(id => category + '/' + id));
  for (const id of ids) byItem.set(id, ids);
}

export function franchiseMatches(items, favorites, category) {
  const selected = new Set(favorites);
  const related = new Set();
  for (const favorite of selected) {
    const source = items[favorite];
    if (!source) continue;
    for (const id of byItem.get(favorite) ?? []) {
      const candidate = items[id];
      if (!candidate || candidate.category === source.category || selected.has(id)) continue;
      if (!category || candidate.category === category) related.add(id);
    }
  }
  return [...related];
}

export function correctCatalogTitles(items) {
  // MovieLens 198151 → IMDb tt1464335 (Uncharted, 2022).
  const uncharted = items['movies/198151'];
  if (uncharted) uncharted.title = 'Uncharted (2022)';
}
