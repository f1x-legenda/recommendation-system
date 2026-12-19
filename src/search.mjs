import { readFileSync } from 'node:fs';

const translated = JSON.parse(readFileSync(new URL('./translated.json', import.meta.url), 'utf8'));

export function normalize(value = '') {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/[’'™®]/g, '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const aliases = Object.fromEntries(Object.entries(translated).map(([category, entries]) =>
  [category, new Map(Object.entries(entries).map(([title, variants]) =>
    [normalize(title), variants.split('|')]))]));

export function createSearchIndex(catalog) {
  return [...catalog].map(item => {
    const display = item.title.replace(/\s*\([^)]*\)\s*$/, '').trim();
    const title = normalize(item.title);
    const shortTitle = normalize(display);
    const alternate = aliases[item.category];
    const names = [...new Set([title, shortTitle, ...(alternate?.get(title) ?? []),
      ...(alternate?.get(shortTitle) ?? [])].map(normalize).filter(Boolean))];
    return { item, names, detail: normalize(item.detail) };
  });
}

const latin = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const cyrillic = 'йцукенгшщзхъфывапролджэячсмитьбю';

function changeLayout(value) {
  const from = /[а-яё]/i.test(value) ? cyrillic : latin;
  const to = from === latin ? cyrillic : latin;
  return [...value.toLowerCase()].map(character => to[from.indexOf(character)] ?? character).join('');
}

function nearPrefix(query, title, allowance) {
  if (title.length < query.length - allowance || title[0] !== query[0]) return false;
  const end = Math.min(title.length, query.length + allowance);
  let previous = Array.from({ length: end + 1 }, (_, i) => i);
  for (let row = 1; row <= query.length; row++) {
    const next = [row];
    let minimum = row;
    for (let column = 1; column <= end; column++) {
      next[column] = Math.min(next[column - 1] + 1, previous[column] + 1,
        previous[column - 1] + Number(query[row - 1] !== title[column - 1]));
      minimum = Math.min(minimum, next[column]);
    }
    if (minimum > allowance) return false;
    previous = next;
  }
  return previous.slice(Math.max(1, query.length - allowance)).some(distance => distance <= allowance);
}

function score(entry, query) {
  if (entry.names.includes(query)) return 0;
  if (entry.names.some(name => name.startsWith(query))) return 1;
  if (entry.names.some(name => name.includes(query))) return 2;
  const words = query.split(' ');
  if (words.length > 1 && entry.names.some(name => words.every(word =>
    name.split(' ').some(candidate => candidate.startsWith(word))))) return 3;
  return entry.detail.includes(query) ? 4 : Infinity;
}

export function findItems(index, phrase, { limit = 12, category, exclude = [] } = {}) {
  const query = normalize(phrase);
  if (!query) return [];
  const alternate = normalize(changeLayout(phrase));
  const excluded = new Set(exclude);
  const direct = [];
  const remaining = [];
  for (const entry of index) {
    if ((category && entry.item.category !== category) || excluded.has(entry.item.id)) continue;
    const rank = score(entry, query);
    if (Number.isFinite(rank)) direct.push({ item: entry.item, rank });
    else remaining.push(entry);
  }
  if (!direct.length && alternate && alternate !== query) {
    for (const entry of remaining) {
      const rank = score(entry, alternate);
      if (Number.isFinite(rank)) direct.push({ item: entry.item, rank });
    }
  }
  const allowance = query.length >= 9 ? 2 : 1;
  if (!direct.length && query.length >= 5) {
    for (const entry of remaining) {
      if (entry.names.some(name => nearPrefix(query, name, allowance))) {
        direct.push({ item: entry.item, rank: 10 });
        if (direct.length >= limit) break;
      }
    }
  }
  return direct.sort((a, b) => a.rank - b.rank).slice(0, limit).map(({ item }) => item);
}

export function search(catalog, phrase, limit = 8) {
  return findItems(createSearchIndex(catalog), phrase, { limit });
}
