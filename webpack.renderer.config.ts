/* eslint-disable @typescript-eslint/no-var-requires */
// Convert this file to plain JavaScript (CommonJS) so webpack-cli can load it without ts-node.
const path = require("path");
const HtmlWebpackPlugin = require("html-webpack-plugin");

/** @type {import('webpack').Configuration} */
module.exports = (env, argv) => {
  const isProduction = argv.mode === 'production';
  
  return {
    mode: isProduction ? "production" : "development",
    target: "electron-renderer",
    entry: {
      app: path.resolve(__dirname, "src/renderer/index.tsx"),
    },
    output: {
      path: path.resolve(__dirname, ".webpack/renderer"),
      filename: "[name].js",
      clean: true,
    },
    resolve: {
      extensions: [".ts", ".tsx", ".js", ".json"],
      alias: {
        "@shared": path.resolve(__dirname, "src/shared"),
      },
    },
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          include: [
            path.resolve(__dirname, "src/renderer"),
            path.resolve(__dirname, "src/shared"),
          ],
          use: [
            {
              loader: "ts-loader",
              options: { configFile: "tsconfig.renderer.json", transpileOnly: true },
            },
          ],
        },
      ],
    },
    devtool: isProduction ? false : "source-map",
    plugins: [
      new HtmlWebpackPlugin({
        templateContent: ({}) => `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;" />
    <meta name="viewport" content="width=device-width, initial-scale=1"/>
    <title>Projo Inventarisierung</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`,
      }),
    ],
    watchOptions: {
      ignored: /node_modules/,
      aggregateTimeout: 300,
      poll: 1000
    },
  };
};