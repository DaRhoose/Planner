// Packs the screen files into one signed-able bundle. Usage: node bundle.js assetsDir version out
const fs = require('fs');
const [dir, version, out] = process.argv.slice(2);
const shell = Number(fs.readFileSync(__dirname + '/src/nz/personal/planner/Screens.java', 'utf8').match(/SHELL = (\d+)/)[1]);
const files = Object.fromEntries(fs.readdirSync(dir).filter(f => /\.(js|html)$/.test(f)).map(f => [f, fs.readFileSync(`${dir}/${f}`, 'utf8')]));
fs.writeFileSync(out, JSON.stringify({ version: Number(version), shell, files }));
