const fs = require("fs");
const path = require("path");

/** ESM-only packages (no "main", only "exports"): Jest 24 needs them as CommonJS. */
const esmOnly = (() => {
  const dir = path.join(__dirname, "node_modules");
  const names = new Set(["ansi-regex"]);
  for (const name of fs.readdirSync(dir)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, name, "package.json"), "utf8"));
      if (pkg.type === "module" && !pkg.main && pkg.exports) names.add(name);
    } catch {
      // scoped folders, files: not packages
    }
  }
  return Array.from(names).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
})();

module.exports = {
  moduleFileExtensions: ["js", "ts", "json"],
  verbose: true,
  modulePathIgnorePatterns: ["<rootDir>/.claude/"],
  modulePaths: ["<rootDir>/src"],
  moduleNameMapper: {
    "^grapesjs$": "<rootDir>/libs/grapesjs-core/src/index.ts",
    "\\?url$": "<rootDir>/tests/jest/urlStub.js",
  },
  resolver: "<rootDir>/tests/jest/esmResolver.js",
  transform: {
    "/node_modules/.+\\.m?js$": "<rootDir>/tests/jest/esmTransform.js",
    "^.+\\.[jt]sx?$": "babel-jest",
  },
  transformIgnorePatterns: [`/node_modules/(?!(${esmOnly.join("|")})/)`],
  testMatch: ["<rootDir>/tests/specs/**/*.(t|j)s"],
  setupFiles: ["<rootDir>/tests/setup.js"],
};
