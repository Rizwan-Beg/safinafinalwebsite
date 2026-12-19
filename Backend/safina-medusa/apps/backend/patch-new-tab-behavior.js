const fs = require('fs');
const path = require('path');

const distDir = path.join(__dirname, '../../node_modules/@medusajs/dashboard/dist');

// Passing "noreferrer" as the 3rd windowFeatures argument to window.open() causes Safari/WebKit
// (and some Chromium modes) to open a new browser window instead of a new tab in the current window.
const OLD_CALL = 'window.open(hrefWithBasePath, "_blank", "noreferrer");';
const NEW_CALL = 'const _w = window.open(hrefWithBasePath, "_blank"); if (_w) _w.opener = null;';

for (const filename of ['chunk-327JQRJK.mjs', 'app.js']) {
  const filePath = path.join(distDir, filename);
  if (!fs.existsSync(filePath)) continue;
  let content = fs.readFileSync(filePath, 'utf8');
  if (content.includes(OLD_CALL)) {
    content = content.split(OLD_CALL).join(NEW_CALL);
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Patched new-tab window.open behavior in ${filename}.`);
  } else {
    console.log(`${filename} already patched or target not found.`);
  }
}
