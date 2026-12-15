/** ESM-only packages in node_modules → CommonJS for Jest 24. */
const babel = require('@babel/core');

module.exports = {
  process(src, filename) {
    return babel.transformSync(src, {
      filename,
      babelrc: false,
      configFile: false,
      compact: false,
      plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
    }).code;
  },
};
