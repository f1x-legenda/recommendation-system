import com.google.gson.JsonParser;
import java.io.IOException;
import java.nio.file.*;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

final class Search {
    private static final int LIMIT = 12;
    private static final Pattern REMOVE = Pattern.compile("[’'™®]");
    private static final Pattern MARKS = Pattern.compile("[\\u0300-\\u036f]");
    private static final Pattern SPACE = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final Pattern SUFFIX = Pattern.compile("\\([^)]*\\)\\s*$");
    private static final String LATIN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
    private static final String CYRILLIC = "йцукенгшщзхъфывапролджэячсмитьбю";
    private record Entry(Model.Item item, List<String> names, String detail) {}
    private final List<Entry> entries = new ArrayList<>();

    private static String normalize(String s) {
        if (s == null) return "";
        String clean = REMOVE.matcher(s.toLowerCase(Locale.ROOT).replace('ё','е')).replaceAll("");
        clean = MARKS.matcher(Normalizer.normalize(clean, Normalizer.Form.NFKD)).replaceAll("");
        return SPACE.matcher(clean).replaceAll(" ").trim();
    }

    Search(Model model) throws IOException {
        Map<String, List<String>> aliases = new HashMap<>();
        var translations = JsonParser.parseString(Files.readString(Path.of("src/translated.json")));
        translations.getAsJsonObject().entrySet().forEach(group ->
            group.getValue().getAsJsonObject().entrySet().forEach(pair ->
                aliases.put(group.getKey() + "/" + normalize(pair.getKey()),
                    Arrays.stream(pair.getValue().getAsString().split("\\|")).map(Search::normalize).toList())));
        for (String id : model.popularity) add(model.items.get(id), aliases);
        for (var item : model.items.values()) {
            if (!model.neighbors.containsKey(item.id())) add(item, aliases);
        }
    }

    private void add(Model.Item item, Map<String, List<String>> aliases) {
        Set<String> names = new LinkedHashSet<>();
        names.add(normalize(item.title()));
        if (item.title().contains("(")) names.add(normalize(SUFFIX.matcher(item.title()).replaceFirst("")));
        for (String name : List.copyOf(names))
            names.addAll(aliases.getOrDefault(item.category() + "/" + name, List.of()));
        names.remove("");
        entries.add(new Entry(item, List.copyOf(names), normalize(item.detail())));
    }

    private static String changeLayout(String phrase) {
        String lower = phrase.toLowerCase(Locale.ROOT);
        boolean russian = lower.matches("(?s).*[а-яё].*");
        String from = russian ? CYRILLIC : LATIN, to = russian ? LATIN : CYRILLIC;
        StringBuilder text = new StringBuilder();
        for (char c : lower.toCharArray()) {
            int index = from.indexOf(c);
            text.append(index < 0 ? c : to.charAt(index));
        }
        return normalize(text.toString());
    }

    // Levenshtein distance to a prefix, allowing extra words after the match.
    private static boolean near(String query, String name) {
        int allowance = query.length() >= 9 ? 2 : 1;
        int min = query.length() - allowance, end = Math.min(name.length(), query.length() + allowance);
        if (end < min || name.charAt(0) != query.charAt(0)) return false;
        int[] row = new int[end + 1];
        for (int j = 0; j <= end; j++) row[j] = j;
        for (int i = 1; i <= query.length(); i++) {
            int diagonal = row[0], best = row[0] = i;
            for (int j = 1; j <= end; j++) {
                int cost = diagonal + (query.charAt(i-1) == name.charAt(j-1) ? 0 : 1);
                diagonal = row[j];
                row[j] = Math.min(cost, 1 + Math.min(row[j], row[j-1]));
                best = Math.min(best, row[j]);
            }
            if (best > allowance) return false;
        }
        for (int j = min; j <= end; j++) if (row[j] <= allowance) return true;
        return false;
    }

    private static int rank(Entry entry, String query, String[] words) {
        int best = 5;
        for (String name : entry.names()) {
            if (name.equals(query)) return 0;
            if (name.startsWith(query)) best = 1;
            else if (best > 2 && name.contains(query)) best = 2;
            else if (best > 3 && words.length > 1) {
                boolean all = true;
                for (String word : words) {
                    if (!name.startsWith(word) && !name.contains(" " + word)) { all = false; break; }
                }
                if (all) best = 3;
            }
        }
        return best == 5 && entry.detail().contains(query) ? 4 : best;
    }

    private List<Model.Item> matches(String query, String category, Set<String> excluded, boolean fuzzy) {
        String[] words = query.split(" ");
        List<List<Model.Item>> buckets = List.of(new ArrayList<>(), new ArrayList<>(),
            new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
        for (Entry entry : entries) {
            var item = entry.item();
            if ((category != null && !category.equals(item.category())) || excluded.contains(item.id())) continue;
            int rank = 5;
            if (fuzzy) {
                for (String name : entry.names()) if (near(query, name)) { rank = 0; break; }
            } else rank = rank(entry, query, words);
            if (rank < 5 && buckets.get(rank).size() < LIMIT) buckets.get(rank).add(item);
            if (buckets.get(0).size() == LIMIT) break;
        }
        return buckets.stream().flatMap(List::stream).limit(LIMIT).toList();
    }

    List<Model.Item> find(String phrase, String category, Set<String> excluded) {
        String query = normalize(phrase);
        if (query.isEmpty()) return List.of();
        var result = matches(query, category, excluded, false);
        if (result.isEmpty()) {
            String alternate = changeLayout(phrase);
            if (!alternate.isEmpty() && !alternate.equals(query)) result = matches(alternate, category, excluded, false);
        }
        return result.isEmpty() && query.length() >= 5 ? matches(query, category, excluded, true) : result;
    }
}
