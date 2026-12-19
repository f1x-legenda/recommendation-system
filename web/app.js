const categories = {
  games: 'Игры',
  books: 'Книги',
  music: 'Музыка',
  movies: 'Фильмы',
};
const get = id => document.getElementById(id);
const input = get('query');
const results = get('search-results');
const selections = get('favorites');
const searchStatus = get('search-status');
const recommendationStatus = get('recommendation-status');
const recommendButton = get('show-recommendations');
const favorites = new Map();
const limit = 5;
let activeCategory = '';
let searchRequest;
let recommendationsRequest;
let timer;
let shownQuery;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function categoryMark(category) {
  const mark = element('span', 'item-mark');
  mark.dataset.category = category;
  mark.setAttribute('aria-hidden', 'true');
  const icon = element('span', 'category-icon');
  icon.append(element('span', 'icon-detail'));
  mark.append(icon);
  return mark;
}

function itemRow(item, action) {
  const row = element('li');
  const body = element(action ? 'button' : 'div', 'item');
  const label = categories[item.category];
  const text = element('span', 'item-text');
  const title = element('span', 'item-title', item.title);
  const labels = [item.reason, action ? label : null, item.kind, item.detail].filter(Boolean);
  const detail = element('span', 'item-detail', labels.join(' · '));
  text.append(title);
  if (labels.length) text.append(detail);
  body.append(categoryMark(item.category), text);
  if (action) {
    const adding = action === 'add';
    body.type = 'button';
    body.disabled = adding && favorites.size >= limit;
    body.setAttribute('aria-label', (adding ? 'Добавить ' : 'Убрать ') + item.title + ' · ' + label);
    const icon = element('span', 'item-action', adding ? '+' : '×');
    icon.setAttribute('aria-hidden', 'true');
    body.append(icon);
    body.addEventListener('click', () => {
      if (adding) {
        favorites.set(item.id, item);
        input.value = '';
        clearTimeout(timer);
      } else {
        favorites.delete(item.id);
      }
      refreshSelection();
      refreshSearch();
      if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
    });
  }
  row.append(body);
  return row;
}

function parameters() {
  const params = new URLSearchParams();
  for (const id of favorites.keys()) params.append('favorite', id);
  return params;
}

async function request(path, params, signal) {
  const response = await fetch(path + '?' + params, { signal });
  if (!response.ok) throw new Error('Request failed: ' + response.status);
  return response.json();
}

async function refreshSearch() {
  searchRequest?.abort();
  const pending = new AbortController();
  searchRequest = pending;
  const query = input.value.trim();
  shownQuery = undefined;
  const params = parameters();
  if (query) params.set('q', query);
  if (activeCategory) params.set('category', activeCategory);
  get('search-title').textContent = query ? 'Результаты поиска' : 'Популярное';
  results.replaceChildren();
  searchStatus.textContent = 'Загрузка…';
  try {
    const { items } = await request('/api/search', params, pending.signal);
    if (pending.signal.aborted) return;
    shownQuery = query;
    results.replaceChildren(...items.map(item => itemRow(item, 'add')));
    searchStatus.textContent = items.length ? '' : activeCategory
      ? 'Попробуйте укоротить запрос или выбрать «Все».'
      : 'Попробуйте часть названия, имя автора или исполнителя.';
  } catch (error) {
    if (error.name === 'AbortError') return;
    searchStatus.textContent = 'Не удалось загрузить каталог. Повторите поиск.';
  }
}

function refreshSelection() {
  recommendationsRequest?.abort();
  recommendButton.disabled = false;
  get('count').textContent = favorites.size + ' / ' + limit;
  get('view-choice').textContent = get('count').textContent;
  document.querySelectorAll('.slots i').forEach((slot, index) => {
    slot.classList.toggle('filled', index < favorites.size);
  });
  get('empty-selection').hidden = favorites.size > 0 && favorites.size < limit;
  get('empty-selection').textContent = favorites.size >= limit
    ? 'Выбрано пять позиций. Можно убрать любую из списка.'
    : 'Нажмите на название в каталоге, чтобы добавить его сюда.';
  selections.replaceChildren(...[...favorites.values()].map(item => itemRow(item, 'remove')));
  recommendButton.textContent = favorites.size ? 'Получить рекомендации' : 'Показать популярное';
  get('recommendations').hidden = true;
  recommendationStatus.textContent = '';
}

recommendButton.addEventListener('click', async () => {
  if (!get('recommendations').hidden) {
    get('recommendations').hidden = true;
    recommendButton.textContent = favorites.size ? 'Получить рекомендации' : 'Показать популярное';
    input.scrollIntoView({ block: 'center' });
    input.focus({ preventScroll: true });
    return;
  }
  recommendationsRequest?.abort();
  const pending = new AbortController();
  recommendationsRequest = pending;
  recommendButton.disabled = true;
  recommendationStatus.textContent = 'Собираем подборку…';
  try {
    const { groups, personal } = await request('/api/recommendations', parameters(), pending.signal);
    if (pending.signal.aborted) return;
    const sections = Object.entries(categories).map(([category, label]) => {
      const section = element('section', 'recommendation-group');
      const heading = element('h3', 'group-heading');
      heading.append(categoryMark(category), document.createTextNode(label));
      const list = element('ul', 'items');
      list.append(...(groups[category] ?? []).map(item => itemRow(item)));
      section.append(heading, list);
      return section;
    });
    get('groups').replaceChildren(...sections);
    const title = get('recommendations-title');
    title.textContent = personal ? 'Ваша подборка' : 'Популярное';
    get('recommendations').hidden = false;
    recommendButton.textContent = 'Вернуться к поиску';
    recommendationStatus.textContent = '';
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'start' });
  } catch (error) {
    if (error.name !== 'AbortError') recommendationStatus.textContent = 'Не удалось получить подборку. Попробуйте ещё раз.';
  } finally {
    if (recommendationsRequest === pending) recommendButton.disabled = false;
  }
});

const filters = get('filters');
for (const [key, label] of [['', 'Все'], ...Object.entries(categories)]) {
  const button = element('button', 'filter');
  if (key) button.append(categoryMark(key));
  button.append(document.createTextNode(label));
  button.type = 'button';
  button.setAttribute('aria-pressed', String(!key));
  button.addEventListener('click', () => {
    activeCategory = key;
    for (const candidate of filters.children) candidate.setAttribute('aria-pressed', String(candidate === button));
    clearTimeout(timer);
    refreshSearch();
  });
  filters.append(button);
}
input.addEventListener('input', () => {
  searchRequest?.abort();
  results.replaceChildren();
  shownQuery = undefined;
  clearTimeout(timer);
  timer = setTimeout(refreshSearch, 140);
});
input.addEventListener('keydown', async event => {
  if (event.key !== 'Enter') return;
  if (shownQuery !== input.value.trim()) {
    clearTimeout(timer);
    await refreshSearch();
  }
  results.querySelector('button:not(:disabled)')?.click();
});
refreshSearch();

get('help').addEventListener('click', () => get('guide').showModal());
get('view-choice').addEventListener('click', () => {
  get('selection-title').scrollIntoView({ block: 'start' });
});
document.addEventListener('keydown', event => {
  if (event.key !== '/' || event.target === input || get('guide').open ||
      event.ctrlKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  input.focus();
});
