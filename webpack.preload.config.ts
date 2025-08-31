import * as path from "path";
import type { Configuration } from "webpack";

// Resolve root safely when loaded via ts-node/ESM/CJS
const ROOT = process.cwd();

// Guard against path being undefined in strange loader contexts
if (!path || typeof (path as any).resolve !== "function") {
  throw new Error("Node 'path' module not available");
}

const config: Configuration = {
  mode: "development",
  target: "electron-preload",
  entry: {
    preload: path.resolve(ROOT, "src/preload/preload.ts"),
  },
  output: {
    path: path.resolve(ROOT, ".webpack/preload"),
    filename: "[name].js",
    clean: true,
  },
  resolve: {
    extensions: [".ts", ".js", ".json"],
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        include: path.resolve(ROOT, "src/preload"),
        use: [
          {
            loader: "ts-loader",
            options: { configFile: "tsconfig.preload.json", transpileOnly: true },
          },
        ],
      },
    ],
  },
  devtool: "source-map",
};

export default config;