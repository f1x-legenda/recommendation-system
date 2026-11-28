const compareIds = new Intl.Collator('en', { numeric: true }).compare;

export function fit(profiles, { neighbors = 100, shrinkage = 8 } = {}) {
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
  return { popularity, neighbors: Object.fromEntries(byItem) };
}

export function recommend(model, favorites, limit = 10, popularityOnly = false) {
  const seen = new Set(favorites);
  const scores = new Map();
  if (!popularityOnly) {
    for (const id of seen) {
      const related = Object.hasOwn(model.neighbors, id) ? model.neighbors[id] : [];
      for (const [candidate, value] of related) {
        if (!seen.has(candidate)) scores.set(candidate, (scores.get(candidate) ?? 0) + value);
      }
    }
  }
  const sorted = [...scores.keys()].sort((a, b) => scores.get(b) - scores.get(a) || compareIds(a, b));
  const result = sorted.slice(0, limit);
  for (const id of model.popularity) {
    if (result.length >= limit) break;
    if (!seen.has(id) && !scores.has(id)) result.push(id);
  }
  return result;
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
