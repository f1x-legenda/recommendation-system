import { hash } from './datasets.mjs';
import { recommend } from './model.mjs';

export function splitProfiles(profiles) {
  const training = [];
  const validation = [];
  for (const profile of profiles) {
    if (hash('evaluation:' + profile.user) % 100 >= 20) {
      training.push(profile);
      continue;
    }
    const ordered = profile.items.slice(0, 40).sort((a, b) =>
      hash('hidden:' + profile.user + ':' + a) - hash('hidden:' + profile.user + ':' + b));
    validation.push({ target: ordered[0], favorites: ordered.slice(1, 6) });
  }
  return { training, validation };
}

export function evaluate(model, validation, limit = 10, category) {
  const known = new Set(category ? model.categories[category] : model.popularity);
  const report = { users: validation.length, knownTargets: 0 };
  for (const { target } of validation) {
    if (known.has(target)) report.knownTargets++;
  }
  for (const [label, popularityOnly] of [['model', false], ['popularity', true]]) {
    let hits = 0;
    let discountedGain = 0;
    for (const { target, favorites } of validation) {
      const rank = recommend(model, favorites, limit, popularityOnly, category).indexOf(target) + 1;
      if (rank) {
        hits++;
        discountedGain += 1 / Math.log2(rank + 1);
      }
    }
    report[label] = {
      hitRate: hits / validation.length,
      ndcg: discountedGain / validation.length,
    };
  }
  return report;
}
