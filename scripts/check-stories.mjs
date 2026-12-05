// Fails when a component in src/ui has no story file next to it.
// A component is any src/ui/**/<Name>.tsx whose name starts with a capital
// letter and is not itself a story. Run by `build-storybook` and `check:stories`.
import { readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src/ui', import.meta.url));
const missing = [];
let count = 0;

const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/^[A-Z][A-Za-z0-9]*\.tsx$/.test(entry.name) && !entry.name.includes('.stories.')) {
      count++;
      const story = full.replace(/\.tsx$/, '.stories.tsx');
      if (!existsSync(story)) missing.push(relative(process.cwd(), full));
    }
  }
};
walk(root);

if (missing.length) {
  console.error(`check-stories: ${missing.length} src/ui component(s) have no story:`);
  for (const m of missing) console.error(`  - ${m} (add ${m.replace(/\.tsx$/, '.stories.tsx')})`);
  process.exit(1);
}
console.log(`check-stories: all ${count} src/ui components have a story.`);
