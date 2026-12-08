import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class Step3SqlExecutor {
    private static Map<String, String> loadEnv(Path path) throws IOException {
        Map<String, String> values = new HashMap<>();
        for (String rawLine : Files.readAllLines(path, StandardCharsets.UTF_8)) {
            String line = rawLine.trim();
            if (line.isEmpty() || line.startsWith("#")) continue;
            int separator = line.indexOf('=');
            if (separator <= 0) continue;
            String key = line.substring(0, separator).trim();
            String value = line.substring(separator + 1).trim();
            if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
                value = value.substring(1, value.length() - 1);
            }
            values.put(key, value);
        }
        return values;
    }

    private static int tableCount(Connection connection, String schema) throws SQLException {
        try (var statement = connection.prepareStatement(
                "select count(*) from information_schema.tables where table_schema = ? and table_type = 'BASE TABLE'")) {
            statement.setString(1, schema);
            try (ResultSet rows = statement.executeQuery()) {
                rows.next();
                return rows.getInt(1);
            }
        }
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 3 || !List.of("--check", "--apply").contains(args[0])) {
            throw new IllegalArgumentException("Usage: Step3SqlExecutor --check|--apply <backend.env> <migration.sql>");
        }
        boolean apply = "--apply".equals(args[0]);
        Path envPath = Path.of(args[1]).toAbsolutePath().normalize();
        Path sqlPath = Path.of(args[2]).toAbsolutePath().normalize();
        Map<String, String> env = loadEnv(envPath);
        String url = env.get("SUPABASE_DB_URL");
        String user = env.get("SUPABASE_DB_USER");
        String password = env.get("SUPABASE_DB_PASSWORD");
        if (url == null || user == null || password == null) throw new IllegalStateException("Supabase DB connection configuration is incomplete.");
        if (!url.startsWith("jdbc:postgresql://")) throw new IllegalStateException("SUPABASE_DB_URL must be a PostgreSQL JDBC URL.");
        String authority = url.substring("jdbc:postgresql://".length());
        if (!authority.contains("/")) {
            url = url + (authority.contains(":") ? "" : ":5432") + "/postgres?sslmode=require";
        }

        try (Connection connection = DriverManager.getConnection(url, user, password)) {
            int publicBefore = tableCount(connection, "public");
            int v2Before = tableCount(connection, "salon_v2");
            if (!apply) {
                System.out.printf("{\"mode\":\"check\",\"public_tables\":%d,\"salon_v2_tables\":%d}%n", publicBefore, v2Before);
                return;
            }
            if (v2Before != 0 && v2Before != 49) throw new IllegalStateException("Refusing to apply over a partial salon_v2 schema containing " + v2Before + " tables.");
            if (v2Before == 49) {
                System.out.printf("{\"mode\":\"already_applied\",\"public_tables\":%d,\"salon_v2_tables\":49}%n", publicBefore);
                return;
            }

            String sql = Files.readString(sqlPath, StandardCharsets.UTF_8);
            try (Statement statement = connection.createStatement()) {
                statement.execute(sql);
            }

            int publicAfter = tableCount(connection, "public");
            int v2After = tableCount(connection, "salon_v2");
            if (publicAfter != publicBefore) throw new IllegalStateException("Public table count changed unexpectedly from " + publicBefore + " to " + publicAfter + ".");
            if (v2After != 49) throw new IllegalStateException("Expected 49 salon_v2 tables after migration, found " + v2After + ".");
            System.out.printf("{\"mode\":\"applied\",\"public_tables_before\":%d,\"public_tables_after\":%d,\"salon_v2_tables\":%d}%n", publicBefore, publicAfter, v2After);
        }
    }
}
