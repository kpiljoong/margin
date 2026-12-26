// The name of a copy of a file beside it, as Finder names one: "Plan
// copy.md", then "Plan copy 2.md" … (a copy of a copy counts on from it).
// taken(rel) says whether a name is in use.
const path = require('path');

function copyName(rel, taken) {
  const dir = path.posix.dirname(rel);
  const ext = path.posix.extname(rel);
  const base = path.posix.basename(rel, ext).replace(/ copy(?: \d+)?$/, '');
  const at = (name) => (dir === '.' ? name : `${dir}/${name}`);
  for (let n = 1; ; n++) {
    const name = at(`${base} copy${n === 1 ? '' : ` ${n}`}${ext}`);
    if (!taken(name)) return name;
  }
}

module.exports = { copyName };
