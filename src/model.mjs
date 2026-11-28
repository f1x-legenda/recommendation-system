import { franchiseMatches } from './franchises.mjs';

const compareIds = new Intl.Collator('en', { numeric: true }).compare;
const popularityRanks = new WeakMap();
export { search } from './search.mjs';

export function fit(profiles, { neighbors = 100, shrinkage = 8, catalog } = {}) {
  const counts = new Map();
  const pairs = new Map();

  for (const { items } of profiles) {
    for (const [index, id] of items.entries()) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
      for (let offset = index + 1; offset < items.length; offset++) {
        const other = items[offset];
        const [first, second] = id < other ? [id, other] : [other, id];
        if (!pairs.has(first)) pairs.set(first, new Map());
        const related = pairs.get(first);
        related.set(second, (related.get(second) ?? 0) + 1);
      }
    }
  }
  const byItem = new Map([...counts.keys()].map(id => [id, []]));
  for (const [id, related] of pairs) {
    for (const [other, count] of related) {
      const cosine = count / Math.sqrt(counts.get(id) * counts.get(other));
      const similarity = cosine * count / (count + shrinkage);
      byItem.get(id).push([other, similarity]);
      byItem.get(other).push([id, similarity]);
    }
    pairs.delete(id);
  }
  for (const [id, related] of byItem) {
    related.sort(([a, scoreA], [b, scoreB]) => scoreB - scoreA || compareIds(a, b));
    byItem.set(id, related.slice(0, neighbors));
  }
  const popularity = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || compareIds(a, b));
  const model = { popularity, neighbors: Object.fromEntries(byItem) };
  if (!catalog) return model;

  const categories = {};
  const vectors = {};
  const frequency = new Map();
  const items = {};
  for (const [id, { category, title, detail, kind, features = [] }] of catalog) {
    items[id] = { id, category, title, detail, kind };
    categories[category] ??= [];
    for (const [feature] of features) frequency.set(feature, (frequency.get(feature) ?? 0) + 1);
  }
  for (const id of popularity) {
    const { category } = items[id];
    (categories[category] ??= []).push(id);
  }
  const index = Object.fromEntries(Object.keys(categories).map(category => [category, {}]));
  for (const [id, { category, features = [], listens }] of catalog) {
    if (!features.length) continue;
    const weighted = features.map(([feature, value]) =>
      [feature, value * (1 + Math.log((catalog.size + 1) / (frequency.get(feature) + 1)))]);
    const norm = Math.hypot(...weighted.map(([, value]) => value));
    vectors[id] = weighted.map(([feature, value]) => [feature, value / norm]);
    const count = counts.get(id);
    const supported = count ? count / (count + shrinkage) :
      0.25 + Math.min(0.4, Math.log1p(listens ?? 0) / 30);
    for (const [feature, value] of vectors[id]) {
      (index[category][feature] ??= []).push([id, value * supported]);
    }
  }
  return { ...model, categories, items, vectors, index };
}

export function recommend(model, favorites, limit = 10, popularityOnly = false, category) {
  if (limit <= 0) return [];
  const seen = new Set(favorites);
  const scores = new Map();
  const franchiseRanks = new Map();
  const accepts = id => !seen.has(id) && (!category || model.items[id]?.category === category);
  if (!popularityOnly) {
    if (model.items) {
      for (const id of franchiseMatches(model.items, seen, category)) {
        franchiseRanks.set(id, franchiseRanks.size);
      }
    }
    for (const id of seen) {
      const related = Object.hasOwn(model.neighbors, id) ? model.neighbors[id] : [];
      for (const [candidate, value] of related) {
        if (accepts(candidate)) scores.set(candidate, (scores.get(candidate) ?? 0) + value);
      }
    }
    if (category) {
      const featureWeights = new Map();
      for (const id of seen) {
        const sameCategoryWithHistory = model.items[id]?.category === category && model.neighbors[id]?.length;
        for (const [feature, weight] of model.vectors[id] ?? []) {
          if (!featureWeights.has(feature)) featureWeights.set(feature, { all: 0, metadataOnly: 0 });
          const weights = featureWeights.get(feature);
          if (sameCategoryWithHistory) weights.metadataOnly += weight;
          else weights.all += weight;
        }
      }
      const transferred = new Map();
      for (const [feature, { all, metadataOnly }] of featureWeights) {
        for (const [candidate, value] of model.index[category]?.[feature] ?? []) {
          if (seen.has(candidate)) continue;
          const weight = all + (model.neighbors[candidate]?.length ? 0 : metadataOnly);
          if (weight) transferred.set(candidate, (transferred.get(candidate) ?? 0) + weight * value);
        }
      }
      if (transferred.size && scores.size) {
        const scale = 0.25 * maxScore(scores) / maxScore(transferred);
        for (const [id, value] of transferred) scores.set(id, (scores.get(id) ?? 0) + scale * value);
      } else if (transferred.size) {
        for (const [id, value] of transferred) scores.set(id, value);
      }
    }
  }
  const popularity = category ? model.categories[category] ?? [] : model.popularity;
  if (category && !popularityRanks.has(model)) {
    popularityRanks.set(model, new Map(model.popularity.map((id, index) => [id, index])));
  }
  const rank = category ? popularityRanks.get(model) : new Map();
  for (const id of franchiseRanks.keys()) {
    if (!scores.has(id)) scores.set(id, 0);
  }
  const compare = (a, b) =>
    ((franchiseRanks.get(a) ?? Infinity) - (franchiseRanks.get(b) ?? Infinity)) ||
    scores.get(b) - scores.get(a) ||
    ((rank.get(a) ?? Infinity) - (rank.get(b) ?? Infinity)) || compareIds(a, b);
  const result = [];
  for (const id of scores.keys()) {
    if (result.length === limit && compare(id, result.at(-1)) >= 0) continue;
    const insertion = result.findIndex(candidate => compare(id, candidate) < 0);
    result.splice(insertion < 0 ? result.length : insertion, 0, id);
    if (result.length > limit) result.pop();
  }
  for (const id of popularity) {
    if (result.length >= limit) break;
    if (!seen.has(id) && !scores.has(id)) result.push(id);
  }
  return result;
}

function maxScore(scores) {
  let maximum = 0;
  for (const score of scores.values()) maximum = Math.max(score, maximum);
  return maximum;
}

export function recommendAll(model, favorites, limit = 10) {
  return Object.fromEntries(Object.keys(model.categories).map(category =>
    [category, recommend(model, favorites, limit, false, category)]));
}
