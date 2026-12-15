#!/usr/bin/env node
/**
 * Standalone production build of the mahMail web app (`dist-app/`):
 * bundles the local GrapesJS fork, its compiled SCSS, the `mahmail`
 * and `mahmail-workspace` plugins, and `index.html` into static files ready to
 * host anywhere — no CDN copy of GrapesJS JS or CSS.
 */
const fs = require('fs');
const path = require('path');
const webpack = require('webpack');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const { appAliases, scssRule, defineForkVersion, EMAIL_CLIENT_FONTS } = require('../webpack.config');
const { writePlaceholders } = require('./placeholders');
const { zip } = require('./zip');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(ROOT, 'dist-app');

const config = {
  mode: 'production',
  entry: path.resolve(ROOT, 'dev/main.ts'),
  devtool: 'source-map',
  output: {
    path: OUT,
    filename: 'app.[contenthash:8].js',
    // Named chunks keep their name (the email client models' chunk is left as published).
    chunkFilename: '[name].app.[contenthash:8].js',
    clean: true,
  },
  performance: { hints: false },
  // Dart Sass's browser build probes for Node's require; it loads on demand for .mah files.
  ignoreWarnings: [{ module: /node_modules[\\/]sass[\\/]/ }],
  optimization: {
    minimizer: [
      new TerserPlugin({
        // @hyper-elements/email-client-models ships minified; its licence allows it bundled unmodified.
        exclude: /email-client-models/,
        extractComments: false,
        terserOptions: {
          compress: { evaluate: false },
          output: { comments: false },
        },
      }),
    ],
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        loader: require.resolve('ts-loader'),
        exclude: /node_modules/,
        options: {
          context: ROOT,
          configFile: path.resolve(ROOT, 'tsconfig.json'),
          transpileOnly: true,
        },
      },
      scssRule,
    ],
  },
  resolve: {
    extensions: ['.tsx', '.ts', '.js'],
    fallback: { buffer: require.resolve('buffer/') },
    alias: appAliases,
  },
  plugins: [
    defineForkVersion(),
    new HtmlWebpackPlugin({
      template: path.resolve(ROOT, 'index.html'),
      inject: 'head',
      // Keep comments intact.
      minify: false,
    }),
  ],
};

webpack(config, (err, stats) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.log(stats.toString({ colors: true, chunks: false, modules: false, entrypoints: false }));
  if (stats.hasErrors()) process.exit(1);
  fs.copyFileSync(path.resolve(ROOT, 'favicon.svg'), path.resolve(OUT, 'favicon.svg'));
  // Standalone presentation pages (e.g. /why).
  const why = path.resolve(ROOT, 'why');
  if (fs.existsSync(why)) fs.cpSync(why, path.resolve(OUT, 'why'), { recursive: true });
  // Placeholder images for the editor's default assets (drawn here, no image host).
  writePlaceholders(path.resolve(OUT, 'placeholders'));
  // Email client previews: the open stand-in fonts the client models draw with (SIL OFL 1.1).
  fs.cpSync(EMAIL_CLIENT_FONTS, path.resolve(OUT, 'email-client-fonts'), { recursive: true });
  // …and the models' own licence, which travels with the bundled package.
  fs.copyFileSync(path.resolve(path.dirname(require.resolve('@hyper-elements/email-client-models')), '../LICENSE'), path.resolve(OUT, 'email-client-models-LICENSE.txt'));
  // The Windows render worker (real Classic Outlook previews), one zip to download from the app.
  // Scripts get Windows line endings: cmd.exe needs them in .bat files.
  const workerDir = path.resolve(ROOT, 'tools', 'windows-outlook-worker');
  const workerFiles = ['start-outlook-worker.bat', 'mahmail-worker.ps1', 'README.md'].map((name) => {
    let text = fs.readFileSync(path.join(workerDir, name), 'utf8').replace(/\r\n/g, '\n');
    if (/\.(bat|ps1)$/.test(name)) text = text.replace(/\n/g, '\r\n');
    return { name: `mahmail-outlook-worker/${name}`, data: Buffer.from(text, 'utf8') };
  });
  fs.mkdirSync(path.resolve(OUT, 'outlook-worker'), { recursive: true });
  fs.writeFileSync(path.resolve(OUT, 'outlook-worker', 'mahmail-outlook-worker.zip'), zip(workerFiles));
  // Web fonts (incl. the git-ignored commercial ones present on this machine).
  const fonts = path.resolve(ROOT, 'fonts');
  if (fs.existsSync(fonts)) fs.cpSync(fonts, path.resolve(OUT, 'fonts'), { recursive: true, filter: (src) => !/\.(md|txt)$/i.test(src) || /OFL/.test(src) });
});
