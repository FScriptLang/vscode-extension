const path = require('path');

// Pure selection policy, shared by the extension controller and its tests.
function selectConfiguration(setting, persisted, candidates, documentPath) {
  if (setting) return { path: setting, source: 'setting' };
  if (persisted?.kind === 'none') return { source: 'explicit none' };
  if (persisted?.kind === 'manifest') return { path: persisted.path, source: 'selection' };
  if (documentPath) {
    const containing = candidates.filter(candidate => {
      const relative = path.relative(path.dirname(candidate), documentPath);
      return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
    }).sort((a, b) => path.dirname(b).length - path.dirname(a).length);
    return containing.length ? { path: containing[0], source: 'automatic' } : { source: 'default' };
  }
  return { source: 'default' };
}
module.exports = { selectConfiguration };

// Completion is purely textual. Never resolve a provider while editing TOML.
const schema = require('./schemas/fscript.schema.json');
function manifestCompletions(text, line) {
  const lines = text.split(/\r?\n/);
  const header = /^\s*\[\[?([\w.]+)\]\]?\s*(?:#.*)?$/;
  let start = line - 1;
  while (start >= 0 && !header.test(lines[start])) start--;
  const section = header.exec(lines[start])?.[1];
  if (!/^\s*[\w-]*$/.test(lines[line])) return [];
  const runtime = schema.properties.runtime.properties;
  const fields = section === 'runtime.packages' ? runtime.packages.items.properties
    : section === 'runtime' || section === 'compile' ? schema.properties[section].properties : {};
  const used = new Set();
  for (let i = start + 1; i < lines.length && !header.test(lines[i]); i++) {
    used.add(/^\s*([\w-]+)\s*=/.exec(lines[i])?.[1]);
  }
  return Object.entries(fields).filter(([key]) => !used.has(key) && key !== 'packages')
    .map(([key, spec]) => {
      const value = spec.examples?.[0] ?? spec.default ?? spec.enum?.[0] ??
        ({string: '', boolean: false, array: []})[spec.type];
      return { label: key, insertText: key + ' = ' + JSON.stringify(value), detail: spec.description };
    });
}
module.exports.manifestCompletions = manifestCompletions;
