// Only for the end-to-end tests: the real screens of the app, built for a browser. e2e/run.sh copies this into a temporary
// folder next to the app's own code. Parts that only exist on a phone are replaced by the files in stand-ins.
const { getDefaultConfig } = require('expo/metro-config');
const { FileStore } = require('@expo/metro/metro-cache');
const path = require('node:path');
const fs = require('node:fs');

const config = getDefaultConfig(__dirname);
const folder = path.join(__dirname, 'stand-ins');
const standIns = Object.fromEntries(fs.readdirSync(folder).map((f) => [f.replace(/\.tsx?$/, '').replaceAll('+', '/'), path.join(folder, f)]));
config.cacheStores = [new FileStore({ root: path.join(__dirname, '.cache') })]; // its own: the shared one remembers other folders
config.watchFolders = [fs.realpathSync(path.join(__dirname, 'node_modules'))];
config.resolver.resolveRequest = (context, name, platform) => {
  const file = standIns[name];
  return file ? { type: 'sourceFile', filePath: file } : context.resolveRequest(context, name, platform);
};
module.exports = config;
