const fs = require('fs');
const path = require('path');

const distDir = path.join(__dirname, '../../node_modules/@medusajs/dashboard/dist');

const patches = [
  {
    file: 'home-KFQGXKRT.mjs',
    replacements: [
      ['navigate("/orders", { replace: true })', 'navigate("/analytics", { replace: true })'],
    ],
  },
  {
    file: 'login-7SAAVRE5.mjs',
    replacements: [
      ['const from = location.state?.from?.pathname || "/orders";', 'const rawFrom = location.state?.from?.pathname;\n  const from = !rawFrom || rawFrom === "/" ? "/analytics" : rawFrom;'],
    ],
  },
  {
    file: 'chunk-DWXAMON2.mjs',
    replacements: [
      ['if (from.startsWith("/settings")) {\n    return "/orders";\n  }', 'if (from.startsWith("/settings")) {\n    return "/analytics";\n  }'],
      ['const [from, setFrom] = useState12("/orders");', 'const [from, setFrom] = useState12("/analytics");'],
    ],
  },
  {
    file: 'app.js',
    replacements: [
      ['navigate("/orders", { replace: true });', 'navigate("/analytics", { replace: true });'],
      ['const from = location.state?.from?.pathname || "/orders";', 'const rawFrom = location.state?.from?.pathname;\n      const from = !rawFrom || rawFrom === "/" ? "/analytics" : rawFrom;'],
      ['if (from.startsWith("/settings")) {\n          return "/orders";\n        }', 'if (from.startsWith("/settings")) {\n          return "/analytics";\n        }'],
      ['const [from, setFrom] = (0, import_react27.useState)("/orders");', 'const [from, setFrom] = (0, import_react27.useState)("/analytics");'],
    ],
  },
];

for (const { file, replacements } of patches) {
  const filePath = path.join(distDir, file);
  if (!fs.existsSync(filePath)) continue;
  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;
  for (const [target, replacement] of replacements) {
    if (content.includes(target)) {
      content = content.split(target).join(replacement);
      changed = true;
    }
  }
  if (changed) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Patched default /analytics landing route in ${file}.`);
  } else {
    console.log(`${file} already patched or target not found.`);
  }
}
