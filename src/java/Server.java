import com.google.gson.Gson;
import com.sun.net.httpserver.*;
import java.awt.Desktop;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Executors;
import static java.nio.charset.StandardCharsets.UTF_8;

public final class Server {
    private static final Map<String,String> FILES = Map.of(
        "/", "text/html; charset=utf-8", "/collection.png", "image/png",
        "/app.js", "text/javascript; charset=utf-8", "/style.css", "text/css; charset=utf-8");
    private final Gson gson = new Gson();
    private final Model model;
    private final Search search;

    private Server(Model model) throws IOException {
        this.model = model;
        search = new Search(model);
    }

    private static void send(HttpExchange exchange, int code, String type, byte[] bytes) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", type);
        exchange.sendResponseHeaders(code, bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    private void json(HttpExchange exchange, int code, Object data) throws IOException {
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        send(exchange, code, "application/json; charset=utf-8", gson.toJson(data).getBytes(UTF_8));
    }

    private List<Model.Item> popular(String category, Set<String> selected) {
        List<Model.Item> result = new ArrayList<>();
        model.categories.forEach((key, ids) -> {
            if (category == null || category.equals(key))
                ids.stream().limit(10).filter(id -> !selected.contains(id)).limit(category == null ? 2 : 5)
                    .map(model.items::get).forEach(result::add);
        });
        return result;
    }

    private void route(HttpExchange exchange) throws IOException {
        if (!exchange.getRequestMethod().equals("GET")) {
            json(exchange, 405, Map.of("error", "Метод не поддерживается"));
            return;
        }
        URI uri = exchange.getRequestURI();
        String path = uri.getPath();
        if (FILES.containsKey(path)) {
            Path file = Path.of("web", path.equals("/") ? "index.html" : path.substring(1));
            exchange.getResponseHeaders().set("Cache-Control", "no-cache");
            exchange.getResponseHeaders().set("Content-Security-Policy",
                "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
            send(exchange, 200, FILES.get(path), Files.readAllBytes(file));
            return;
        }
        Map<String,String> params = new HashMap<>();
        Set<String> selected = new LinkedHashSet<>();
        for (String part : Objects.toString(uri.getRawQuery(), "").split("&")) {
            String[] pair = part.split("=", 2);
            String key = URLDecoder.decode(pair[0], UTF_8);
            String value = pair.length == 2 ? URLDecoder.decode(pair[1], UTF_8) : "";
            params.putIfAbsent(key, value);
            if (key.equals("favorite") && selected.size() < 5 && model.items.containsKey(value)) selected.add(value);
        }
        if (path.equals("/api/search")) {
            String query = params.getOrDefault("q", "").strip();
            String category = params.getOrDefault("category", "");
            if (!model.categories.containsKey(category)) category = null;
            if (query.length() > 100) query = query.substring(0, 100);
            json(exchange, 200, Map.of("items", query.isEmpty() ? popular(category, selected)
                : search.find(query, category, selected)));
        } else if (path.equals("/api/recommendations")) {
            Map<String,Object> groups = new LinkedHashMap<>();
            for (String category : model.categories.keySet())
                groups.put(category, model.recommend(category, selected, gson));
            json(exchange, 200, Map.of("groups", groups, "personal", !selected.isEmpty()));
        } else json(exchange, 404, Map.of("error", "Страница не найдена"));
    }

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            try {
                route(exchange);
            } catch (RuntimeException | IOException error) {
                if (exchange.getResponseCode() == -1) {
                    error.printStackTrace();
                    json(exchange, 500, Map.of("error", "Не удалось обработать запрос"));
                }
            }
        }
    }

    public static void main(String[] args) throws IOException {
        Path file = Path.of(args.length == 0 ? ".data/models/recommender.json" : args[0]);
        if (!Files.isRegularFile(file)) throw new IOException("Сначала выполните npm run data и npm run train");
        int port = Integer.parseInt(System.getenv().getOrDefault("PORT", "4317"));
        HttpServer http = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 32);
        Server app = new Server(Model.load(file));
        http.createContext("/", app::handle);
        http.setExecutor(Executors.newFixedThreadPool(4));
        http.start();
        String url = "http://127.0.0.1:" + http.getAddress().getPort();
        System.out.println("Рекомендации доступны по адресу " + url);
        if (!"1".equals(System.getenv("RECOMMENDER_NO_OPEN")) && Desktop.isDesktopSupported()) {
            try { Desktop.getDesktop().browse(URI.create(url)); }
            catch (Exception ignored) { System.out.println(url); }
        }
    }
}
