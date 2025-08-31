import * as path from "path";
import type { Configuration } from "webpack";

const ROOT = process.cwd();

// Guard against path module issues when loaded via ts-node
if (!path || typeof (path as any).resolve !== "function") {
  throw new Error("Node 'path' module not available");
}

const config: Configuration = {
  mode: "development",
  target: "electron-main",
  entry: {
    index: path.resolve(ROOT, "src/main/main.ts"),
  },
  output: {
    path: path.resolve(ROOT, ".webpack/main"),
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
        include: path.resolve(ROOT, "src/main"),
        use: [
          {
            loader: "ts-loader",
            options: { configFile: "tsconfig.main.json", transpileOnly: true },
          },
        ],
      },
    ],
  },
  node: {
    __dirname: false,
    __filename: false,
  },
  // Suppress optional 'fsevents' (macOS-only) resolution warning from chokidar on Windows
  externals: {
    fsevents: "commonjs2 fsevents",
  },
  devtool: "source-map",
};

export default config;