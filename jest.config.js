module.exports = {
  moduleFileExtensions: ["js", "ts", "json"],
  verbose: true,
  modulePathIgnorePatterns: ["<rootDir>/.claude/"],
  modulePaths: ["<rootDir>/src"],
  moduleNameMapper: {
    "^grapesjs$": "<rootDir>/libs/grapesjs-core/src/index.ts",
    "^mjml-browser$": "<rootDir>/libs/mjml/index.js",
  },
  testMatch: ["<rootDir>/tests/specs/**/*.(t|j)s"],
  setupFiles: ["<rootDir>/tests/setup.js"],
};
