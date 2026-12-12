import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.velocity.VelocityContext;
import org.apache.velocity.app.VelocityEngine;

/**
 * Renders a .vm template with Apache Velocity (Java), once per scenario.
 * Usage: java -cp "lib/*" Render.java template.vm scenarios.json outDir
 * scenarios.json: { "name": { ...data }, ... }. Writes outDir/<n>.html in key order.
 * Engine defaults (Velocity 2.x), as a plain Java pipeline would use them.
 */
public class Render {
  public static void main(String[] args) throws Exception {
    String template = Files.readString(Path.of(args[0]), StandardCharsets.UTF_8);
    @SuppressWarnings("unchecked")
    Map<String, Object> scenarios = (Map<String, Object>) new Json(Files.readString(Path.of(args[1]), StandardCharsets.UTF_8)).value();
    VelocityEngine engine = new VelocityEngine();
    engine.init();
    int i = 0;
    for (Map.Entry<String, Object> e : scenarios.entrySet()) {
      @SuppressWarnings("unchecked")
      VelocityContext ctx = new VelocityContext(new LinkedHashMap<>((Map<String, Object>) e.getValue()));
      StringWriter out = new StringWriter();
      engine.evaluate(ctx, out, e.getKey(), template);
      Files.writeString(Path.of(args[2], (i++) + ".html"), out.toString(), StandardCharsets.UTF_8);
    }
  }

  /** Minimal JSON reader: objects, arrays, strings, numbers, booleans, null. */
  static final class Json {
    private final String s;
    private int i;
    Json(String s) { this.s = s; }
    Object value() {
      ws();
      char c = s.charAt(i);
      if (c == '{') {
        Map<String, Object> m = new LinkedHashMap<>();
        i++; ws();
        if (s.charAt(i) == '}') { i++; return m; }
        while (true) {
          ws(); String k = str(); ws(); i++; // :
          m.put(k, value()); ws();
          if (s.charAt(i++) == '}') return m;
        }
      }
      if (c == '[') {
        List<Object> l = new ArrayList<>();
        i++; ws();
        if (s.charAt(i) == ']') { i++; return l; }
        while (true) {
          l.add(value()); ws();
          if (s.charAt(i++) == ']') return l;
        }
      }
      if (c == '"') return str();
      if (s.startsWith("true", i)) { i += 4; return Boolean.TRUE; }
      if (s.startsWith("false", i)) { i += 5; return Boolean.FALSE; }
      if (s.startsWith("null", i)) { i += 4; return null; }
      int start = i;
      while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
      String n = s.substring(start, i);
      if (n.matches("-?\\d+")) return Long.parseLong(n) <= Integer.MAX_VALUE && Long.parseLong(n) >= Integer.MIN_VALUE ? (Object) Integer.parseInt(n) : (Object) Long.parseLong(n);
      return Double.parseDouble(n);
    }
    private void ws() { while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++; }
    private String str() {
      StringBuilder b = new StringBuilder();
      i++; // opening quote
      while (true) {
        char c = s.charAt(i++);
        if (c == '"') return b.toString();
        if (c != '\\') { b.append(c); continue; }
        char e = s.charAt(i++);
        switch (e) {
          case 'n': b.append('\n'); break;
          case 't': b.append('\t'); break;
          case 'r': b.append('\r'); break;
          case 'b': b.append('\b'); break;
          case 'f': b.append('\f'); break;
          case 'u': b.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; break;
          default: b.append(e);
        }
      }
    }
  }
}
