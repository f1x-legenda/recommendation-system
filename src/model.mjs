const compareIds = new Intl.Collator('en', { numeric: true }).compare;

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
  for (const id of popularity) {
    const { category, title, detail, features = [] } = catalog.get(id);
    items[id] = { id, category, title, detail };
    (categories[category] ??= []).push(id);
    for (const [feature] of features) {
      frequency.set(feature, (frequency.get(feature) ?? 0) + 1);
    }
  }
  const index = {};
  for (const feature of frequency.keys()) index[feature] = [];
  for (const id of popularity) {
    const features = catalog.get(id).features ?? [];
    if (!features.length) continue;
    const weighted = features.map(([feature, value]) =>
      [feature, value * (1 + Math.log((popularity.length + 1) / (frequency.get(feature) + 1)))]);
    const norm = Math.hypot(...weighted.map(([, value]) => value));
    vectors[id] = weighted.map(([feature, value]) => [feature, value / norm]);
    const supported = counts.get(id) / (counts.get(id) + shrinkage);
    for (const [feature, value] of vectors[id]) index[feature].push([id, value * supported]);
  }
  return { ...model, categories, items, vectors, index };
}

export function recommend(model, favorites, limit = 10, popularityOnly = false, category) {
  const seen = new Set(favorites);
  const scores = new Map();
  const accepts = id => !seen.has(id) && (!category || model.items[id]?.category === category);
  if (!popularityOnly) {
    for (const id of seen) {
      const related = Object.hasOwn(model.neighbors, id) ? model.neighbors[id] : [];
      for (const [candidate, value] of related) {
        if (accepts(candidate)) scores.set(candidate, (scores.get(candidate) ?? 0) + value);
      }
    }
    if (category) {
      const transferred = new Map();
      for (const id of seen) {
        if (model.items[id]?.category === category) continue;
        for (const [feature, weight] of model.vectors[id] ?? []) {
          for (const [candidate, value] of model.index[feature]) {
            if (accepts(candidate)) {
              transferred.set(candidate, (transferred.get(candidate) ?? 0) + weight * value);
            }
          }
        }
      }
      if (transferred.size && scores.size) {
        const scale = 0.25 * Math.max(...scores.values()) / Math.max(...transferred.values());
        for (const [id, value] of transferred) scores.set(id, (scores.get(id) ?? 0) + scale * value);
      } else if (transferred.size) {
        for (const [id, value] of transferred) scores.set(id, value);
      }
    }
  }
  const popularity = category ? model.categories[category] ?? [] : model.popularity;
  const rank = new Map();
  if (category && scores.size) {
    let index = 0;
    for (const id of popularity) rank.set(id, index++);
  }
  const sorted = [...scores.keys()].sort((a, b) =>
    scores.get(b) - scores.get(a) || (rank.get(a) - rank.get(b)) || compareIds(a, b));
  const result = sorted.slice(0, limit);
  for (const id of popularity) {
    if (result.length >= limit) break;
    if (!seen.has(id) && !scores.has(id)) result.push(id);
  }
  return result;
}

export function recommendAll(model, favorites, limit = 10) {
  return Object.fromEntries(Object.keys(model.categories).map(category =>
    [category, recommend(model, favorites, limit, false, category)]));
}

export function search(catalog, phrase, limit = 8) {
  const query = phrase.trim().toLowerCase();
  if (!query) return [];
  const exact = [];
  const starts = [];
  const matches = [];
  for (const item of catalog) {
    const title = item.title.toLowerCase();
    if (title === query) exact.push(item);
    else if (title.startsWith(query)) starts.push(item);
    else if (title.includes(query) || item.detail?.toLowerCase().includes(query)) matches.push(item);
  }
  return [...exact, ...starts, ...matches].slice(0, limit);
}
