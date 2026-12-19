import com.google.gson.*;
import com.google.gson.stream.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;

final class Model {
    record Item(String id, String category, String title, String detail, String kind) {}
    record Weight(String key, double value) {}

    int version;
    List<String> popularity;
    Map<String, Item> items;
    Map<String, List<String>> categories;
    Map<String, List<Weight>> neighbors, vectors;
    Map<String, Map<String, List<Weight>>> index;

    private transient final Map<String, Integer> ranks = new HashMap<>();
    private transient final Map<String, List<String>> franchises = new HashMap<>();

    // The training pipeline stores each weighted entry as [key, value].
    private static final TypeAdapter<Weight> WEIGHT = new TypeAdapter<>() {
        public Weight read(JsonReader in) throws IOException {
            in.beginArray();
            Weight pair = new Weight(in.nextString(), in.nextDouble());
            in.endArray();
            return pair;
        }
        public void write(JsonWriter out, Weight pair) throws IOException {
            out.beginArray().value(pair.key()).value(pair.value()).endArray();
        }
    };

    static Model load(Path file) throws IOException {
        Gson gson = new GsonBuilder().registerTypeAdapter(Weight.class, WEIGHT).create();
        Model model;
        try (Reader reader = Files.newBufferedReader(file)) {
            model = gson.fromJson(reader, Model.class);
        }
        if (model == null || model.version != 2) throw new IOException("Ожидается модель версии 2");
        for (String id : model.popularity) model.ranks.put(id, model.ranks.size());
        model.items.computeIfPresent("movies/198151", (key, old) ->
            new Item(key, old.category(), "Uncharted (2022)", old.detail(), old.kind()));
        for (JsonElement family : JsonParser.parseString(Files.readString(Path.of("src/franchises.json"))).getAsJsonArray()) {
            List<String> ids = new ArrayList<>();
            family.getAsJsonObject().entrySet().forEach(entry -> {
                for (JsonElement id : entry.getValue().getAsJsonArray()) ids.add(entry.getKey() + "/" + id.getAsString());
            });
            for (String id : ids) model.franchises.put(id, ids);
        }
        return model;
    }

    private boolean hasHistory(String id) {
        return !neighbors.getOrDefault(id, List.of()).isEmpty();
    }

    private static class Feature {
        double all;
        double metadataOnly;
    }

    private Map<String, Double> scores(String category, Set<String> selected) {
        Map<String, Double> scores = new HashMap<>();
        Map<String, Feature> features = new LinkedHashMap<>();
        for (String id : selected) {
            for (Weight pair : neighbors.getOrDefault(id, List.of())) {
                if (!selected.contains(pair.key()) && category.equals(items.get(pair.key()).category()))
                    scores.merge(pair.key(), pair.value(), Double::sum);
            }
            boolean same = category.equals(items.get(id).category()) && hasHistory(id);
            for (Weight tag : vectors.getOrDefault(id, List.of())) {
                Feature feature = features.computeIfAbsent(tag.key(), key -> new Feature());
                if (same) feature.metadataOnly += tag.value();
                else feature.all += tag.value();
            }
        }
        Map<String, Double> transferred = new HashMap<>();
        features.forEach((name, weights) -> {
            for (Weight pair : index.get(category).getOrDefault(name, List.of())) {
                if (selected.contains(pair.key())) continue;
                double weight = weights.all + (hasHistory(pair.key()) ? 0 : weights.metadataOnly);
                if (weight != 0) transferred.merge(pair.key(), weight * pair.value(), Double::sum);
            }
        });
        if (scores.isEmpty()) return transferred;
        if (!transferred.isEmpty()) {
            double scale = 0.25 * Collections.max(scores.values()) / Collections.max(transferred.values());
            transferred.forEach((id, value) -> scores.merge(id, scale * value, Double::sum));
        }
        return scores;
    }

    // Numeric suffixes break ties in catalog order (e.g. books/2 before books/10).
    static int compareIds(String a, String b) {
        int i = 0;
        while (i < a.length() && i < b.length() && a.charAt(i) == b.charAt(i)) i++;
        if (i < a.length() && i < b.length() && Character.isDigit(a.charAt(i)) && Character.isDigit(b.charAt(i))) {
            int x = i, y = i;
            while (x < a.length() && Character.isDigit(a.charAt(x))) x++;
            while (y < b.length() && Character.isDigit(b.charAt(y))) y++;
            if (x != y) return Integer.compare(x, y);
        }
        return a.compareTo(b);
    }

    List<JsonObject> recommend(String category, Set<String> selected, Gson gson) {
        Set<String> related = new LinkedHashSet<>();
        for (String id : selected) {
            if (category.equals(items.get(id).category())) continue;
            for (String candidate : franchises.getOrDefault(id, List.of())) {
                if (!selected.contains(candidate) && items.containsKey(candidate)
                        && category.equals(items.get(candidate).category())) related.add(candidate);
            }
        }
        Map<String, Double> scores = scores(category, selected);
        Comparator<String> order = Comparator.<String>comparingDouble(scores::get).reversed()
            .thenComparingInt(id -> ranks.getOrDefault(id, Integer.MAX_VALUE)).thenComparing(Model::compareIds);
        PriorityQueue<String> best = new PriorityQueue<>(order.reversed());
        for (String id : scores.keySet()) {
            if (related.contains(id)) continue;
            if (best.size() < 10 || order.compare(id, best.peek()) < 0) {
                best.add(id);
                if (best.size() > 10) best.remove();
            }
        }
        Set<String> output = new LinkedHashSet<>(related);
        best.stream().sorted(order).forEach(output::add);
        for (String id : categories.get(category)) {
            if (output.size() >= 10) break;
            if (!selected.contains(id)) output.add(id);
        }
        return output.stream().limit(10).map(id -> {
            JsonObject item = gson.toJsonTree(items.get(id)).getAsJsonObject();
            if (related.contains(id)) item.addProperty("reason", "Та же франшиза");
            return item;
        }).toList();
    }
}
