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

const card = get('card');
const blurbs = {
  'movies/2959': 'Офисный сотрудник, страдающий бессонницей, встречает Тайлера Дёрдена. Их подпольный бойцовский клуб постепенно выходит из-под контроля.',
  'movies/593': 'Стажёр ФБР Кларисса Старлинг пытается найти похищенную девушку. За подсказками она обращается к заключённому психиатру Ганнибалу Лектеру.',
  'movies/858': 'Майкл Корлеоне хочет жить независимо от дел своей семьи. Покушение на отца вынуждает его вмешаться в борьбу мафиозных кланов Нью-Йорка.',
  'movies/110': 'Историческая драма о Уильяме Уоллесе, который возглавляет восстание шотландцев против английской короны.',
  'movies/47': 'Два детектива расследуют серию убийств. Со временем они понимают, что преступник выстраивает свои действия вокруг семи смертных грехов.',
  'games/72850': 'В северной провинции Скайрим снова появляются драконы. Игрок исследует горные перевалы, вступает в гильдии и открывает силу древних криков.',
  'games/304930': 'Игра о выживании среди зомби. Игрок ищет припасы, ремонтирует транспорт и строит убежище в одиночку или вместе с друзьями.',
  'books/4': 'Девочка по прозвищу Глазастик наблюдает за тем, как меняется жизнь её семьи, когда отец берётся защищать в суде несправедливо обвинённого человека.',
  'books/25': 'Гарри, Рон и Гермиона покидают привычные стены школы и отправляются на поиски предметов, в которых Волан-де-Морт спрятал части своей души.',
  'music/300': 'Американская поп-певица, чьи песни соединяют танцевальные ритмы, яркие синтезаторные партии и элементы поп-рока.',
  'music/292': 'Американская певица с мощным голосом. В её репертуаре поп-баллады, танцевальные записи и композиции с влиянием соула и джаза.',
  'movies/318': 'Банкир Энди Дюфрейн попадает в тюрьму Шоушенк. За годы заключения его дружба с Рэдом становится для обоих способом сохранить надежду.',
  'movies/296': 'В Лос-Анджелесе переплетаются истории двух наёмников, боксёра и пары грабителей. Квентин Тарантино меняет порядок событий, и знакомые сцены открываются с другой стороны.',
  'movies/356': 'Форрест рассказывает незнакомцам на остановке о своей жизни, случайных встречах и любви к Дженни. За его личной историей проступает история Америки.',
  'movies/2571': 'Программист Нео узнаёт, что привычный ему мир создан машинами. Вместе с Морфеусом и Тринити он учится менять правила этой реальности.',
  'movies/198151': 'Нейтан Дрейк и Виктор Салливан отправляются на поиски сокровищ экспедиции Магеллана. Следы ведут и к пропавшему брату Нейтана.',
  'games/730': 'Командный шутер, где каждая сторона решает свою задачу. В режиме с бомбой одна команда пытается установить заряд, а другая защищает точки и обезвреживает его.',
  'games/4000': 'Физическая песочница, в которой из предметов, колёс и соединений можно собрать собственную машину, разыграть сцену или придумать режим для друзей.',
  'games/550': 'Четверо выживших пробираются через охваченные эпидемией города юга США. Чтобы добраться до убежища, игрокам приходится прикрывать и спасать друг друга.',
  'games/105600': 'В двухмерном мире можно прокладывать шахты, строить дома и создавать снаряжение. Победы над боссами открывают новые области и материалы.',
  'games/igdb-168670': 'Сборник приключений Нейтана Дрейка и Хлои Фрейзер. В поисках утраченных сокровищ герои исследуют руины, разгадывают головоломки и уходят от преследователей.',
  'books/1': 'Китнисс Эвердин вызывается заменить младшую сестру на Голодных играх. Власти Панема превращают борьбу подростков за выживание в телевизионное шоу.',
  'books/2': 'В одиннадцатый день рождения Гарри узнаёт, что он волшебник. В школе Хогвартс он находит друзей и пытается выяснить, что охраняет трёхголовый пёс.',
  'music/89': 'Американская певица и автор песен. В её музыке танцевальный поп и клубная электроника соседствуют с фортепианными балладами и джазовыми дуэтами.',
  'music/289': 'Американская поп-певица, известная танцевальными хитами конца девяностых и двухтысячных. В её записях сочетаются электронные ритмы и элементы R&B.',
  'music/288': 'Певица с Барбадоса, в музыке которой сочетаются карибские ритмы, поп, электроника и R&B.',
  'music/227': 'Ливерпульская группа, прошедшая путь от гитарного рок-н-ролла до студийных экспериментов с оркестровками и необычными эффектами.',
};
const genres = {
  'science fiction': 'научная фантастика', fantasy: 'фэнтези', horror: 'ужасы', mystery: 'детектив',
  thriller: 'триллер', comedy: 'комедия', romance: 'романтика', history: 'история', war: 'война',
  western: 'вестерн', adventure: 'приключения', action: 'экшен', animation: 'анимация', drama: 'драма',
  crime: 'криминал', dystopia: 'антиутопия', supernatural: 'мистика', gothic: 'готика', dark: 'мрачная атмосфера',
  atmospheric: 'атмосферное', folklore: 'фольклор', musical: 'мюзикл', soundtrack: 'саундтрек',
  experimental: 'экспериментальная музыка', jazz: 'джаз', rock: 'рок', blues: 'блюз', classical: 'классика',
  electronic: 'электроника', pop: 'поп', punk: 'панк', soul: 'соул', reggae: 'регги', metal: 'метал',
  'hip hop': 'хип-хоп', country: 'кантри', documentary: 'документальное кино', sports: 'спорт',
  rpg: 'ролевая игра', shooter: 'шутер', strategy: 'стратегия', sandbox: 'песочница', puzzle: 'головоломка',
  platformer: 'платформер', simulation: 'симулятор', 'sci-fi': 'фантастика', children: 'детское кино',
  'film-noir': 'нуар', imax: 'IMAX',
};
let detailsRequest;
card.addEventListener('close', () => detailsRequest?.abort());

function toggleFavorite(item) {
  if (favorites.has(item.id)) favorites.delete(item.id);
  else {
    if (favorites.size >= limit) return;
    favorites.set(item.id, item);
    input.value = '';
    clearTimeout(timer);
  }
  refreshSelection();
  refreshSearch();
  input.focus({ preventScroll: true });
}

async function showCard(item) {
  detailsRequest?.abort();
  const pending = new AbortController();
  detailsRequest = pending;
  const content = get('card-content');
  const action = get('card-action');
  const selected = favorites.has(item.id);
  const type = item.kind || ({ games: 'Игра', movies: 'Фильм', books: 'Книга', music: 'Музыка' })[item.category];
  get('card-category').replaceChildren(categoryMark(item.category), document.createTextNode(type));
  get('card-title').textContent = item.title;
  const credit = item.category === 'movies' ? null : item.detail;
  get('card-meta').textContent = [credit, item.reason].filter(Boolean).join(' · ');
  action.disabled = !selected && favorites.size >= limit;
  action.textContent = selected ? 'Убрать из выбора' : action.disabled ? 'Уже выбрано пять позиций' : 'Добавить в выбор';
  action.onclick = () => {
    card.close();
    toggleFavorite(item);
    get('selection-title').scrollIntoView({ block: 'nearest' });
  };
  content.textContent = 'Загрузка…';
  if (!card.open) card.showModal();
  get('card-title').focus({ preventScroll: true });
  card.scrollTop = 0;
  try {
    const { tags, description, similar, imdb } = await request('/api/item', new URLSearchParams({ id: item.id }), pending.signal);
    if (pending.signal.aborted) return;
    content.replaceChildren();
    const labels = item.category === 'movies' && item.detail && !item.detail.startsWith('(no genres')
      ? item.detail.toLowerCase().split(', ') : tags;
    const text = blurbs[item.id] || description;
    const source = item.id.startsWith('games/igdb-') ? 'PlayMyData'
      : item.id.startsWith('books/gutenberg-') ? 'Project Gutenberg'
      : item.id.startsWith('music/fma-') ? 'Free Music Archive'
      : ({ movies: 'MovieLens', games: 'Steam', music: 'Last.fm', books: 'Goodreads' })[item.category];
    if (text) content.append(element('p', '', text));
    else if (labels.length) {
      const intro = { movies: 'Жанры фильма', music: 'Музыкальные направления', games: 'Жанры и особенности игры', books: 'Жанры и темы книги' };
      content.append(element('p', '', intro[item.category] + ' — ' + labels.map(tag => genres[tag] || tag).join(', ') + '.'));
    } else {
      content.append(element('p', '', type + ' «' + item.title + '» из каталога ' + source + '. Подробная аннотация пока недоступна.'));
    }
    if (blurbs[item.id] && description && !item.id.startsWith('games/igdb-'))
      content.append(element('p', 'card-facts', description));
    if (!blurbs[item.id] && description && item.id.startsWith('games/igdb-') && !description.includes('PlayMyData'))
      content.append(element('p', 'card-facts', 'Описание из PlayMyData'));
    if (text && labels.length) {
      const chips = element('div', 'tags');
      for (const label of labels) chips.append(element('span', '', genres[label] || label));
      content.append(chips);
    }
    if (imdb) {
      const link = element('a', 'film-link', 'Подробнее на IMDb ↗');
      link.href = 'https://www.imdb.com/title/tt' + imdb + '/';
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      content.append(link);
    }
    if (similar.length) {
      content.append(element('h3', '', 'Похожие в каталоге'));
      for (const other of similar) {
        const link = element('button', 'related', other.title);
        link.onclick = () => showCard(other);
        content.append(link);
      }
    }
  } catch (error) {
    if (!pending.signal.aborted) content.textContent = blurbs[item.id] || 'Не удалось загрузить описание.';
  }
}

function itemRow(item, action) {
  const row = element('li');
  const body = element('button', 'item');
  const label = categories[item.category];
  const text = element('span', 'item-text');
  const title = element('span', 'item-title', item.title);
  const labels = [item.reason, action ? label : null, item.kind, item.detail === '(no genres listed)' ? null : item.detail].filter(Boolean);
  const detail = element('span', 'item-detail', labels.join(' · '));
  text.append(title);
  if (labels.length) text.append(detail);
  body.append(categoryMark(item.category), text);
  body.type = 'button';
  body.setAttribute('aria-haspopup', 'dialog');
  body.addEventListener('click', () => showCard(item));
  row.append(body);
  if (action) {
    const adding = action === 'add';
    const button = element('button', 'item-action', adding ? '+' : '×');
    button.type = 'button';
    button.disabled = adding && favorites.size >= limit;
    button.setAttribute('aria-label', (adding ? 'Добавить ' : 'Убрать ') + item.title + ' · ' + label);
    button.onclick = () => toggleFavorite(item);
    row.append(button);
  }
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
    : 'Нажмите «+» рядом с названием или откройте карточку.';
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
  results.querySelector('.item')?.click();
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
