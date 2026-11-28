const vocabulary = {
  'science fiction': ['sci fi', 'scifi', 'cyberpunk', 'science fiction stories', 'space opera', 'space', 'space exploration'],
  fantasy: ['high fantasy', 'epic fantasy', 'dark fantasy', 'urban fantasy', 'sword and sorcery', 'magic'],
  horror: ['psychological horror', 'survival horror', 'body horror', 'gothic horror'],
  mystery: ['detective', 'crime fiction', 'mystery thriller', 'whodunit'],
  thriller: ['psychological thriller', 'suspense', 'thrillers'],
  comedy: ['humor', 'humour', 'funny', 'stand up comedy', 'dark comedy'],
  romance: ['romantic', 'rom com', 'romantic comedy'],
  history: ['historical', 'historical fiction', 'period drama', 'alternate history'],
  war: ['military', 'world war ii', 'world war 2', 'wwii', 'war fiction'],
  western: ['westerns', 'wild west', 'cowboy'],
  adventure: ['action adventure', 'adventure stories'],
  action: [],
  animation: ['animated', 'anime'],
  drama: ['psychological drama'],
  crime: ['gangster', 'heist', 'organized crime'],
  dystopia: ['dystopian', 'post apocalyptic', 'post apocalypse', 'apocalyptic'],
  supernatural: ['paranormal', 'ghosts', 'ghost story'],
  gothic: ['gothic fiction', 'goth', 'goth rock', 'gothic rock', 'gothic metal'],
  dark: ['dark ambient', 'dark folk', 'dark fantasy', 'dark wave', 'darkwave'],
  atmospheric: ['atmosphere', 'ambient', 'dark ambient', 'ambient electronic'],
  folklore: ['folk', 'folktales', 'fairy tales', 'folklore and mythology', 'mythology', 'traditional folk'],
  musical: ['musicals', 'musical theatre', 'musical theater', 'broadway', 'show tunes'],
  soundtrack: ['soundtracks', 'film score', 'movie soundtrack', 'film soundtrack', 'game soundtrack',
    'video game music', 'video game soundtrack', 'ost', 'vgm', 'score'],
  experimental: ['avant garde', 'experimental music'],
  jazz: ['jazz music', 'bebop', 'smooth jazz'],
  rock: ['rock music', 'classic rock', 'alternative rock', 'indie rock'],
  blues: ['blues rock', 'rhythm and blues'],
  classical: ['classical music', 'orchestral', 'symphonic'],
  electronic: ['electronica', 'electronic music', 'synthwave', 'synthpop', 'idm', 'techno', 'house', 'drum and bass'],
  pop: ['pop music', 'indie pop', 'electropop'],
  punk: ['punk rock', 'post punk', 'hardcore punk'],
  soul: ['soul music', 'rnb', 'r b', 'funk'],
  reggae: ['dub', 'ska'],
  metal: ['heavy metal', 'black metal', 'death metal', 'power metal'],
  'hip hop': ['hiphop', 'rap'],
  country: ['country music', 'country rock'],
  documentary: ['documentaries'],
  sports: ['sport', 'racing', 'football', 'basketball'],
  rpg: ['role playing rpg', 'role playing', 'action rpg', 'jrpg'],
  shooter: ['fps', 'first person shooter', 'third person shooter'],
  strategy: ['real time strategy rts', 'turn based strategy tbs', 'tactical'],
  sandbox: ['crafting', 'building', 'open world'],
  puzzle: ['puzzle platformer', 'puzzle game'],
  platformer: ['platform', '2d platformer', '3d platformer'],
  simulation: ['simulator', 'life simulation'],
};

const byAlias = new Map();
for (const [concept, aliases] of Object.entries(vocabulary)) {
  for (const alias of [concept, ...aliases]) {
    if (!byAlias.has(alias)) byAlias.set(alias, []);
    byAlias.get(alias).push(concept);
  }
}

export function concepts(label) {
  return byAlias.get(label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()) ?? [];
}

export function countFeatures(stats, id, features, amount) {
  if (!stats.has(id)) stats.set(id, new Map());
  const counts = stats.get(id);
  for (const feature of features) counts.set(feature, (counts.get(feature) ?? 0) + amount);
}

export function applyFeatures(catalog, stats, minimumRelative = 0, minimumCount = 0) {
  for (const [id, counts] of stats) {
    const ranked = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (!ranked.length) continue;
    const maximum = ranked[0][1];
    catalog.get(id).features = ranked.slice(0, 6)
      .filter(([, count]) => count >= Math.max(minimumCount, maximum * minimumRelative))
      .map(([feature, count]) => [feature, Math.sqrt(count / maximum)]);
  }
}
