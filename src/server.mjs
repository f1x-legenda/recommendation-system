import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { categories } from './datasets.mjs';
import { recommendAll } from './model.mjs';
import { createSearchIndex, findItems } from './search.mjs';
import { correctCatalogTitles, franchiseMatches } from './franchises.mjs';

const publicFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};

export function createApp(model) {
  correctCatalogTitles(model.items);
  const catalog = model.popularity.map(id => model.items[id]);
  for (const item of Object.values(model.items)) {
    if (!Object.hasOwn(model.neighbors, item.id)) catalog.push(item);
  }
  const searchIndex = createSearchIndex(catalog);
  const modelItems = ids => ids.map(id => model.items[id]);
  const popular = limit => Object.fromEntries(Object.entries(model.categories).map(([key, ids]) =>
    [key, modelItems(ids.slice(0, limit))]));
  function json(response, data, status = 200) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(data));
  }

  return createServer(async (request, response) => {
    try {
      if (request.method !== 'GET') return json(response, { error: 'Метод не поддерживается' }, 405);
      const { pathname, searchParams } = new URL(request.url, 'http://127.0.0.1');
      const favorites = [...new Set(searchParams.getAll('favorite'))]
        .filter(id => Object.hasOwn(model.items, id)).slice(0, 5);

      if (pathname === '/api/search') {
        const query = (searchParams.get('q') ?? '').trim().slice(0, 100);
        const filter = searchParams.get('category');
        const category = Object.hasOwn(categories, filter) ? filter : undefined;
        const items = query ? findItems(searchIndex, query, { category, exclude: favorites }) :
          Object.entries(popular(10)).filter(([key]) => !category || category === key)
            .flatMap(([, group]) => group.filter(item => !favorites.includes(item.id)).slice(0, category ? 5 : 2));
        return json(response, { items });
      }
      if (pathname === '/api/recommendations') {
        const results = recommendAll(model, favorites);
        const related = new Set(franchiseMatches(model.items, favorites));
        return json(response, { groups: Object.fromEntries(Object.entries(results)
          .map(([category, ids]) => [category, modelItems(ids).map(item =>
            related.has(item.id) ? { ...item, reason: 'Та же франшиза' } : item)])),
        personal: favorites.length > 0 });
      }
      if (Object.hasOwn(publicFiles, pathname)) {
        const [file, type] = publicFiles[pathname];
        const data = await readFile(new URL('../web/' + file, import.meta.url));
        response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache',
          'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'" });
        response.end(data);
        return;
      }
      return json(response, { error: 'Страница не найдена' }, 404);
    } catch (error) {
      console.error(error);
      if (!response.headersSent) json(response, { error: 'Не удалось обработать запрос' }, 500);
      else response.end();
    }
  });
}

function openBrowser(url) {
  const commands = {
    win32: ['rundll32.exe', ['url.dll,FileProtocolHandler', url]],
    darwin: ['open', [url]],
  };
  const [command, args] = commands[process.platform] ?? ['xdg-open', [url]];
  const child = spawn(command, args, { detached: true, windowsHide: true, stdio: 'ignore' });
  child.on('error', () => console.log('Откройте в браузере ' + url));
  child.unref();
}

async function main() {
  let model;
  try {
    model = JSON.parse(await readFile(new URL('../.data/models/recommender.json', import.meta.url), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (model?.version !== 2) {
    console.log('Подготовьте расширенный каталог командами npm run data и npm run train.');
    process.exitCode = 1;
    return;
  }
  const app = createApp(model);
  const port = Number(process.env.PORT ?? 4317);
  app.on('error', error => {
    if (error.code !== 'EADDRINUSE') throw error;
    console.log('Порт ' + port + ' уже занят. Если приложение запущено, откройте http://127.0.0.1:' + port);
    process.exitCode = 1;
  });
  app.listen(port, '127.0.0.1', () => {
    const url = 'http://127.0.0.1:' + app.address().port;
    console.log('Рекомендации доступны по адресу ' + url);
    console.log('Чтобы остановить приложение, нажмите Ctrl+C.');
    if (process.env.RECOMMENDER_NO_OPEN !== '1') openBrowser(url);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
