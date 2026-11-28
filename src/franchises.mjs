// IDs from the catalog. Titles alone would also match works such as Uncharted Waters.
const franchises = [
  {
    // Uncharted. Sony Pictures and Naughty Dog.
    games: ['igdb-168670', 'igdb-7331', 'igdb-26193', 'igdb-10962', 'igdb-431',
      'igdb-565', 'igdb-998', 'igdb-168668', 'igdb-168669', 'igdb-41876', 'igdb-41877', 'igdb-41878'],
    movies: ['198151'],
  },
  {
    // Gran Turismo. PlayStation and Sony Pictures.
    games: ['igdb-101006', 'igdb-14363', 'igdb-7316', 'igdb-1602', 'igdb-1601',
      'igdb-1600', 'igdb-1597', 'igdb-1594', 'igdb-172566', 'igdb-172567'],
    movies: ['289097'],
  },
  {
    // Warcraft. Blizzard and Legendary.
    games: ['igdb-123', 'igdb-132', 'igdb-131', 'igdb-130'],
    movies: ['122890'],
  },
  {
    // Super Mario. Nintendo and Illumination.
    games: ['igdb-254339', 'igdb-26758', 'igdb-1074', 'igdb-229246',
      'igdb-222095', 'igdb-222098', 'igdb-222099'],
    movies: ['286131', '546'],
  },
  {
    // Sonic the Hedgehog. Sega and Paramount.
    games: ['71113', '71163', 'igdb-6797', '202530', '203650'],
    movies: ['210577', '271799'],
  },
  {
    // Dune. Frank Herbert and Legendary.
    books: ['126', '1105'],
    movies: ['254726', '2021', '7842'],
  },
];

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
