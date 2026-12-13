/**
 * The shared design system guard (node --test, no dependencies beyond sass).
 *
 * 1. No colours, fonts or theme primitives outside the package: no colour literals or font names in src,
 *    .storybook or index.html (a `ds-allow: <reason>` comment on the line or the line above excepts one);
 *    colours only as theme roles or a role mixed with transparent (color-mix(in srgb, var(--x) N%, transparent)).
 *    Custom properties are defined and theme primitives read only in the scene layer (SCENE_FILE).
 * 2. No raw spacing: on-scale lengths in margin/padding/gap/inset use --space-*; off-scale ones only where
 *    SPACING_EXCEPTIONS allows, at exactly the documented count.
 * 3. No component styling outside the package: backgrounds, borders, radii and shadows only in the documented
 *    COMPONENT_EXCEPTIONS files and class prefixes; no rule restyles a ui-* class (UI_EXCEPTIONS aside);
 *    src/ui keeps no stylesheets but the listed ones and imports component CSS only from the package.
 * 4. Every ui-* class the markup uses exists in the package.
 * 5. Version: the pin is a release tag, the installed copy is that version and unedited, and no newer tag
 *    exists (warns locally or offline; fails in CI, CI set).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import * as sass from "sass";
import {
  COMPONENT_EXCEPTIONS,
  DS_PACKAGE,
  DS_REPO,
  DS_THEME,
  LOCAL_PROPS,
  SCENE_FILE,
  SPACING_EXCEPTIONS,
  UI_EXCEPTIONS,
  UI_STYLESHEETS,
} from "./design-system.config.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const DS = join(ROOT, "node_modules", ...DS_PACKAGE.split("/"));
const CI = Boolean(process.env.CI);
const ALLOW = "ds-allow:";

const rel = (f) => relative(ROOT, f).split(sep).join("/");
function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const SRC = walk(join(ROOT, "src"));
const STORYBOOK = walk(join(ROOT, ".storybook"));
const styleFiles = [...SRC, ...STORYBOOK].filter((f) => /\.(s?css)$/.test(f));
const scssFiles = styleFiles.filter((f) => f.endsWith(".scss"));
const codeFiles = [...SRC, ...STORYBOOK].filter((f) => /\.(ts|tsx|mjs|js)$/.test(f));

// ---- the package's vocabulary ------------------------------------------------------------------------------
const pkgCss = (p) => readFileSync(join(DS, "dist", p), "utf8");
const defined = (css) => new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
const themeCss = pkgCss(`themes/${DS_THEME}.css`);
const rolesBlock = themeCss.slice(themeCss.indexOf("/* Roles: light */"));
const ROLES = defined(rolesBlock);
const PRIMITIVES = new Set([...defined(themeCss)].filter((p) => !ROLES.has(p) && !p.startsWith("--font-")));
const THEME_FONTS = new Set([...defined(themeCss)].filter((p) => p.startsWith("--font-")));
const SCALE = defined(pkgCss("tokens.css"));
const SCENE_PROPS = defined(readFileSync(join(ROOT, SCENE_FILE), "utf8").replace(/\/\/.*$/gm, ""));

// ---- helpers ------------------------------------------------------------------------------------------------
/** Source lines with comments removed, plus whether a ds-allow covers each line. */
function codeLines(file) {
  const raw = readFileSync(file, "utf8").split(/\r?\n/);
  const style = /\.(s?css|html)$/.test(file);
  return raw.map((line, i) => {
    let code = line.replace(/\/\*.*?\*\//g, "").replace(/<!--.*?-->/g, "");
    if (style) code = code.replace(/(^|\s)\/\/.*$/, "$1");
    const allowed = line.includes(ALLOW) || (i > 0 && raw[i - 1].includes(ALLOW));
    return { n: i + 1, line, code, allowed };
  });
}

const COLOUR_LITERAL = [
  { name: "hex colour", re: /#[0-9a-fA-F]{3,8}\b(?![-\w])/ },
  { name: "colour function", re: /\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\(/ },
];
/** color-mix is allowed only as a theme value made translucent. Returns the argument text of each call. */
function mixArgs(text) {
  const out = [];
  for (let i = text.indexOf("color-mix("); i >= 0; i = text.indexOf("color-mix(", i + 1)) {
    let depth = 0;
    let j = i + "color-mix".length;
    for (; j < text.length; j++) {
      if (text[j] === "(") depth++;
      else if (text[j] === ")" && --depth === 0) break;
    }
    out.push(text.slice(i + "color-mix(".length, j));
  }
  return out;
}
const MIX_OK = /^in srgb, var\(--[a-z0-9-]+\) \d+(?:\.\d+)?%, transparent$/;
const FONT_RULES = [
  { name: "font-family outside the theme", re: /font-family\s*:\s*(?!\s*(?:var\(--font-[\w-]+\)|inherit)\s*(?:[;}"'\n]|$))/ },
  { name: "fontFamily in markup", re: /fontFamily\s*:/ },
  { name: "font shorthand with a family", re: /(?:^|[\s{;"'])font\s*:\s*(?!\s*inherit\s*(?:[;}"'\n]|$))/ },
];

export function lineFindings(text) {
  const out = [];
  for (const { name, re } of [...COLOUR_LITERAL, ...FONT_RULES]) if (re.test(text)) out.push(name);
  for (const a of mixArgs(text)) if (!MIX_OK.test(a.trim())) out.push("color-mix other than a role with transparent");
  return out;
}

/** [selector, declarations] for every style rule of compiled CSS; @media/@supports unwrapped. */
export function cssRules(css) {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const walkBlock = (t) => {
    let i = 0;
    while (i < t.length) {
      const open = t.indexOf("{", i);
      if (open < 0) return;
      let depth = 0;
      let close = open;
      for (; close < t.length; close++) {
        if (t[close] === "{") depth++;
        else if (t[close] === "}" && --depth === 0) break;
      }
      const prelude = t.slice(i, open).replace(/^[\s;]+/, "").trim();
      const body = t.slice(open + 1, close);
      if (/^@(media|supports|container|layer)\b/.test(prelude)) walkBlock(body);
      else if (!prelude.startsWith("@") && !/^(from|to|\d+%)/.test(prelude)) out.push([prelude.replace(/\s+/g, " "), body]);
      i = close + 1;
    }
  };
  walkBlock(text);
  return out;
}

/** The subject compound of a selector: the part after the last combinator. */
export function subjectOf(selector) {
  let flat = selector;
  for (let prev = ""; prev !== flat; ) {
    prev = flat;
    flat = flat.replace(/\(([^()]*)\)/g, "(x)");
  }
  return flat.trim().split(/\s*[\s>+~]\s*/).at(-1) ?? "";
}

const compiled = new Map();
function compile(file) {
  if (!compiled.has(file)) {
    compiled.set(file, file.endsWith(".scss") ? sass.compile(file, { style: "expanded" }).css : readFileSync(file, "utf8"));
  }
  return compiled.get(file);
}
const props = (body) => [...body.matchAll(/(?:^|;)\s*(-?-?[a-z-]+)\s*:/g)].map((m) => m[1]);

const SPACE_PX = new Set([4, 8, 12, 16, 20, 24, 32, 48, 64, 96]);
const SPACE_REM = new Set([0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6]);
export function spacingLengths(css) {
  const onScale = [];
  const offScale = [];
  for (const m of css.matchAll(/(?<![\w-])(?:margin|padding|gap|row-gap|column-gap|inset)(?:-[a-z-]+)?\s*:\s*([^;}]+)/g)) {
    for (const x of m[1].matchAll(/(?<![\w.-])(\d*\.?\d+)(px|rem|em)\b/g)) {
      const v = Number(x[1]);
      if (v === 0) continue;
      const on = (x[2] === "px" && SPACE_PX.has(v)) || (x[2] === "rem" && SPACE_REM.has(v));
      (on ? onScale : offScale).push(x[0]);
    }
  }
  return { onScale, offScale };
}

const COMPONENT_PROPS = /^(background|background-color|background-image|border|border-color|border-width|border-style|border-radius|border-(?:top|right|bottom|left)-(?:left-|right-)?radius|box-shadow)$/;
const LAYOUT_PROPS = /^(flex|flex-grow|flex-shrink|flex-basis|order|align-self|justify-self|place-self|grid-column|grid-row|grid-area|width|min-width|max-width|margin(-[a-z-]+)?)$/;

// ---- 1. colours, fonts, primitives --------------------------------------------------------------------------
describe("colours and fonts come from the design system", () => {
  it("no colour literals or font names in src, .storybook or index.html (ds-allow aside)", () => {
    const found = [];
    for (const file of [...styleFiles, ...codeFiles, join(ROOT, "index.html")]) {
      if (file.endsWith(".test.mjs")) continue;
      for (const { n, line, code, allowed } of codeLines(file)) {
        if (allowed) continue;
        for (const name of lineFindings(code)) found.push(`${rel(file)}:${n} ${name}: ${line.trim()}`);
      }
    }
    assert.deepEqual(found, []);
  });

  it("every ds-allow carries a reason", () => {
    const bare = [...styleFiles, ...codeFiles, join(ROOT, "index.html")].flatMap((f) =>
      codeLines(f)
        .filter(({ line }) => line.includes(ALLOW) && !new RegExp(`${ALLOW}\\s*\\S.{8,}`).test(line))
        .map(({ n }) => `${rel(f)}:${n}`),
    );
    assert.deepEqual(bare, []);
  });

  it(`custom properties are defined only in ${SCENE_FILE} (LOCAL_PROPS aside)`, () => {
    const found = [];
    for (const file of styleFiles) {
      if (rel(file) === SCENE_FILE) continue;
      for (const [sel, body] of cssRules(compile(file))) {
        for (const p of props(body)) if (p.startsWith("--") && !(p in LOCAL_PROPS)) found.push(`${rel(file)}: ${sel} { ${p} }`);
      }
    }
    assert.deepEqual(found, []);
  });

  it("var() reads only theme roles, theme fonts, the scale and the scene layer; primitives only in the scene layer", () => {
    const known = new Set([...ROLES, ...THEME_FONTS, ...SCALE, ...SCENE_PROPS, ...Object.keys(LOCAL_PROPS)]);
    const found = [];
    for (const file of [...styleFiles, ...codeFiles]) {
      if (file.endsWith(".test.mjs")) continue;
      const text = /\.s?css$/.test(file) ? compile(file) : readFileSync(file, "utf8");
      const scene = rel(file) === SCENE_FILE;
      for (const m of text.matchAll(/var\((--[a-z0-9-]+)/g)) {
        const v = m[1];
        if (scene && PRIMITIVES.has(v)) continue;
        if (!known.has(v)) found.push(`${rel(file)}: ${v}${PRIMITIVES.has(v) ? " (a theme primitive)" : ""}`);
      }
    }
    assert.deepEqual([...new Set(found)], []);
  });

  it("the scene layer's literals are few and all documented", () => {
    const lits = codeLines(join(ROOT, SCENE_FILE)).filter(({ line }) => /#[0-9a-fA-F]{3,8}\b/.test(line));
    assert.ok(lits.every(({ allowed }) => allowed));
    assert.ok(lits.length <= 4, `scene layer has ${lits.length} colour literals; the theme should gain them instead`);
  });
});

// ---- 2. spacing ----------------------------------------------------------------------------------------------
describe("spacing uses the shared scale", () => {
  for (const file of styleFiles) {
    const name = rel(file);
    it(`${name}: no on-scale raw spacing; off-scale only as documented`, () => {
      const { onScale, offScale } = spacingLengths(compile(file));
      assert.deepEqual(onScale, [], "use var(--space-*) for these");
      const allowed = SPACING_EXCEPTIONS[name] ?? 0;
      assert.equal(
        offScale.length,
        allowed,
        `${offScale.length} off-scale lengths (${offScale.join(", ")}); SPACING_EXCEPTIONS allows exactly ${allowed}. Lower the entry when it drops.`,
      );
    });
  }
  it("every spacing exception names a real file", () => {
    for (const f of Object.keys(SPACING_EXCEPTIONS)) assert.ok(existsSync(join(ROOT, f)), f);
  });
});

// ---- 3. component styling -----------------------------------------------------------------------------------
describe("component styling lives in the design system", () => {
  it("backgrounds, borders, radii and shadows only in the documented files and class prefixes", () => {
    const found = [];
    for (const file of styleFiles) {
      const ex = COMPONENT_EXCEPTIONS[rel(file)];
      for (const [prelude, body] of cssRules(compile(file))) {
        const styling = props(body).filter((p) => COMPONENT_PROPS.test(p));
        if (!styling.length) continue;
        for (const sel of prelude.split(",").map((s) => s.trim())) {
          if (sel in UI_EXCEPTIONS) continue;
          if (/^(html|body|:root|\.sb-canvas)$/.test(sel)) continue; // page canvas: background var(--bg)
          const classes = [...sel.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
          const ok = ex && classes.some((c) => ex.prefixes.some((p) => c.startsWith(p)));
          if (!ok) found.push(`${rel(file)}: ${sel} { ${styling.join(", ")} }`);
        }
      }
    }
    assert.deepEqual(found, []);
  });

  it("no rule restyles a ui-* class (UI_EXCEPTIONS aside; layout placement is fine)", () => {
    const found = [];
    for (const file of styleFiles) {
      for (const [prelude, body] of cssRules(compile(file))) {
        const look = props(body).filter((p) => !LAYOUT_PROPS.test(p));
        for (const sel of prelude.split(",").map((s) => s.trim())) {
          if (!/\.ui-/.test(subjectOf(sel)) || !look.length || sel in UI_EXCEPTIONS) continue;
          found.push(`${rel(file)}: ${sel} { ${look.join(", ")} }`);
        }
      }
    }
    assert.deepEqual(found, []);
  });

  it("src/ui keeps no stylesheets but the documented ones", () => {
    const local = SRC.filter((f) => /\.s?css$/.test(f)).map(rel).filter((f) => f.startsWith("src/ui/"));
    assert.deepEqual(local.filter((f) => !(f in UI_STYLESHEETS)), []);
  });

  it("src/ui wrappers import component CSS only from the package", () => {
    const found = [];
    for (const f of SRC.filter((f) => rel(f).startsWith("src/ui/") && /\.tsx$/.test(f) && !f.includes(".stories."))) {
      for (const m of readFileSync(f, "utf8").matchAll(/from\s+["']([^"']+\.s?css[^"']*)["']/g)) {
        const spec = m[1];
        const own = spec.startsWith(".") ? rel(join(f, "..", spec.replace(/\?.*$/, ""))) : null;
        if (spec.startsWith(`${DS_PACKAGE}/components/`)) continue;
        if (own && own in UI_STYLESHEETS) continue;
        found.push(`${rel(f)}: ${spec}`);
      }
    }
    assert.deepEqual(found, []);
  });

  it("the global sheets (fonts, tokens, theme) load from their two entry points only", () => {
    const entries = new Set(["src/styles/design-system.ts", ".storybook/preview.tsx"]);
    const importers = codeFiles
      .filter((f) => /@vekbui96\/design-system\/(fonts|tokens|themes|base)/.test(readFileSync(f, "utf8")))
      .map(rel)
      .filter((f) => !entries.has(f));
    assert.deepEqual(importers, []);
  });

  it("every documented exception is still used", () => {
    for (const [file, { prefixes }] of Object.entries(COMPONENT_EXCEPTIONS)) {
      assert.ok(existsSync(join(ROOT, file)), `${file} is gone: drop its entry`);
      const uses = cssRules(compile(join(ROOT, file))).some(([prelude, body]) =>
        props(body).some((p) => COMPONENT_PROPS.test(p)) && prefixes.some((p) => prelude.includes(`.${p}`)),
      );
      assert.ok(uses, `${file} no longer styles components: drop its entry`);
    }
    const selectors = styleFiles.flatMap((f) => cssRules(compile(f)).flatMap(([p]) => p.split(",").map((s) => s.trim())));
    for (const sel of Object.keys(UI_EXCEPTIONS)) assert.ok(selectors.includes(sel), `${sel} is unused: drop it`);
    for (const f of Object.keys(UI_STYLESHEETS)) assert.ok(existsSync(join(ROOT, f)), `${f} is gone: drop it`);
  });
});

// ---- 4. classes ----------------------------------------------------------------------------------------------
describe("markup", () => {
  it("every ui-* class the markup uses exists in the package", () => {
    const shipped = pkgCss("components.css");
    const used = new Set(
      [...SRC, ...STORYBOOK]
        .filter((f) => /\.tsx$/.test(f))
        .flatMap((f) => [...readFileSync(f, "utf8").matchAll(/(?<![\w/-])ui-[a-z0-9_-]+/g)].map((m) => m[0]))
        .filter((c) => !c.endsWith("-") && !/^ui-(button|badge|dialog)--$/.test(c)),
    );
    const missing = [...used].filter((c) => !new RegExp(`\\.${c}(?![\\w-])`).test(shipped));
    assert.deepEqual(missing, []);
  });
});

// ---- the detectors themselves --------------------------------------------------------------------------------
describe("the guard catches what it should", () => {
  it("line rules", () => {
    const hit = (s) => lineFindings(s).length > 0;
    assert.ok(hit("color: #22d3ee;"));
    assert.ok(hit("background: rgba(34, 211, 238, 0.12);"));
    assert.ok(hit("color: hsl(220 70% 40%);"));
    assert.ok(hit("background: color-mix(in srgb, var(--accent), var(--bg));"));
    assert.ok(hit('font-family: "Inter", sans-serif;'));
    assert.ok(hit("style={{ fontFamily: 'Arial' }}"));
    assert.ok(hit("font: 16px Arial;"));
    assert.ok(!hit("background: color-mix(in srgb, var(--d-accent) 12%, transparent);"));
    assert.ok(!hit("font-family: var(--font-mono);"));
    assert.ok(!hit("font: inherit;"));
    assert.ok(!hit('<a href="#main">'));
    assert.ok(!hit("color: var(--accent);"));
  });
  it("spacing", () => {
    assert.deepEqual(spacingLengths("a { padding: 12px 20px; }").onScale, ["12px", "20px"]);
    assert.deepEqual(spacingLengths("a { margin: 14px 0 var(--space-4); }").offScale, ["14px"]);
    assert.deepEqual(spacingLengths("a { gap: 1.1rem; inset: 0; }").offScale, ["1.1rem"]);
    assert.deepEqual(spacingLengths("a { scroll-padding-inline: 6px; }").offScale, []);
  });
  it("selectors", () => {
    assert.equal(subjectOf(".pj-head .ui-button"), ".ui-button");
    assert.equal(subjectOf(".ui-card .pj-title"), ".pj-title");
    assert.equal(subjectOf(":host(:has(.ui-dialog))"), ":host(:has(x))");
  });
});

// ---- 5. version ----------------------------------------------------------------------------------------------
const semver = (v) => v.split(".").map(Number);
const newer = (a, b) => {
  const [x, y] = [semver(a), semver(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};

describe("design system version", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const spec = pkg.dependencies?.[DS_PACKAGE] ?? "";
  const pinned = spec.match(/^github:vekbui96\/design-system#v(\d+\.\d+\.\d+)$/)?.[1];

  it("is pinned to a release tag (github:vekbui96/design-system#vX.Y.Z)", () => {
    assert.match(spec, /^github:vekbui96\/design-system#v\d+\.\d+\.\d+$/);
  });

  it("the installed copy is the pinned version (run yarn install after changing the pin)", () => {
    assert.ok(existsSync(join(DS, "package.json")), "the package is installed");
    assert.equal(JSON.parse(readFileSync(join(DS, "package.json"), "utf8")).version, pinned);
  });

  it("the installed files are the published ones (nobody edited node_modules)", () => {
    // every component file equals its part of components.css (built from the same source), and every dist
    // CSS file carries the pinned version in its generated header: a hand edit or a copy from another
    // version fails
    const bundle = pkgCss("components.css");
    for (const f of readdirSync(join(DS, "dist", "components"))) {
      const text = pkgCss(`components/${f}`);
      assert.ok(bundle.includes(text.replace(/^\/\*[\s\S]*?\*\/\s*/, "").trim()), `components/${f} differs from components.css`);
      assert.ok(text.includes(`${DS_PACKAGE} ${pinned}`), `components/${f} is not v${pinned}`);
    }
    for (const f of ["tokens.css", `themes/${DS_THEME}.css`, `fonts/${DS_THEME}.css`, "base.css", "components.css"]) {
      assert.ok(pkgCss(f).includes(`${DS_PACKAGE} ${pinned}`), `${f} is not v${pinned}`);
    }
  });

  it("the pin is the latest tag (warns locally, fails in CI)", () => {
    let tags;
    try {
      tags = execFileSync("git", ["ls-remote", "--tags", "--refs", DS_REPO], {
        encoding: "utf8",
        timeout: 15000,
        stdio: ["ignore", "pipe", "ignore"],
      })
        .split("\n")
        .map((l) => l.match(/refs\/tags\/v(\d+\.\d+\.\d+)$/)?.[1])
        .filter(Boolean);
    } catch {
      if (CI) throw new Error("could not list the design system's tags");
      console.warn("design system: offline, skipped the latest-tag check");
      return;
    }
    assert.ok(tags.length > 0, "the design system has release tags");
    const latest = tags.reduce((a, b) => (newer(b, a) ? b : a));
    if (pinned && newer(latest, pinned)) {
      const msg = `design system v${pinned} is pinned but v${latest} is out: update the pin in package.json`;
      if (CI) throw new Error(msg);
      console.warn("WARNING: " + msg);
    }
  });
});
