// The portfolio's documented exceptions to the shared design system (@vekbui96/design-system).
// test/design-system.test.mjs enforces the rules and fails on any exception that is no longer used.
//
// The rule: colours, fonts, the space scale and component styling come from the package (portfolio theme).
// Each entry below says why the portfolio still needs something of its own. When the design system gains a
// matching role, token or component, move to it and drop the entry. Changes to the design system are Ve's
// (never from here, never from the innovation loop).

export const DS_PACKAGE = "@vekbui96/design-system";
/** The only repository whose tags the pin may point at. */
export const DS_REPO = "https://github.com/vekbui96/design-system.git";
export const DS_THEME = "portfolio";

/**
 * The one stylesheet that may define custom properties and read the theme's primitives: it maps the site's
 * light and dark scenes onto the portfolio theme (the design system's dark mode is page-wide, the site has
 * light and dark sections on one page). Its colour literals each carry a `ds-allow` reason.
 */
export const SCENE_FILE = "src/styles/scenes.scss";

/** Custom properties other files may set: layout and motion values, not colours or fonts. */
export const LOCAL_PROPS = {
  "--fade-l": "navbar.scss: width of the phone nav strip's left edge fade",
  "--fade-r": "navbar.scss: width of the phone nav strip's right edge fade",
  "--reveal-delay": "reveal.ts: per-element entrance delay",
};

/**
 * Stylesheets that style components of their own (backgrounds, borders, radii, shadows): the selectors in each
 * file that do must use one of its class prefixes. The page sections are the portfolio's editorial pieces; the
 * shared components (from Commons) do not reproduce them, and Ve asked to keep the site's look.
 */
export const COMPONENT_EXCEPTIONS = {
  "src/index.scss": {
    prefixes: ["site", "hp-scene-dark", "topbar-dark"],
    reason: "the focus ring's rounded shape (6px) around links and buttons; base.css's ring is square",
  },
  "src/pages/Home/Home.scss": {
    prefixes: ["hp-"],
    reason: "the homepage's own pieces: CTA buttons, beat pills, diagrams, story cards, flow steps, capability rows, footer rule; no shared equivalents at the site's sizes and radii",
  },
  "src/pages/Header/header.scss": {
    prefixes: ["topbar", "brand"],
    reason: "the sticky glass header that follows the scene under it; no shared sticky header with a dark-scene state",
  },
  "src/pages/NavBar/navbar.scss": {
    prefixes: ["nav-link"],
    reason: "the header's section links (pill highlight on the active one); no shared nav component (the Ops dashboard keeps the same gap)",
  },
  "src/components/Contact/ContactForm.scss": {
    prefixes: ["cf-"],
    reason: "the contact form's inputs and submit on the dark scene, 10px radius and focus glow; ui-input/ui-button would change the look",
  },
  "src/components/Experience/Experience.scss": {
    prefixes: ["experience-", "skill-tag"],
    reason: "experience cards (hover lift) and skill pills; ui-card has no hover state and there is no neutral shared pill",
  },
  "src/components/Fit/FitAnalyzer.scss": {
    prefixes: ["fa-"],
    reason: "the Fit Analyzer: textarea, sample chips, analyze button, step dots, score dial, radar legend, strength cards, evidence chips, confidence badges, gap cards; no shared data-viz or timeline components",
  },
  "src/components/Projects/ProjectShowcase.scss": {
    prefixes: ["pj-"],
    reason: "project filter pills, expandable project cards and their inner pieces (flow steps, feature tiles, takeaway callout, link pills, skill pills); ui-chip/ui-card differ in size, radius and states",
  },
  "src/ui/ReasoningTrace/ReasoningTrace.scss": {
    prefixes: ["pf-rt"],
    reason: "the agent-step timeline (status dots with a pulse); the design system has no timeline component",
  },
};

/** Rules that restyle a shared ui-* class, with the reason. Selector text exactly as compiled. */
export const UI_EXCEPTIONS = {
  "a.ui-button":
    "a link that is a button (Button with href, SkipLink): v1.0.0's ui-button has no text-decoration reset for <a>; Commons and Ops keep the same exception",
};

/** The only stylesheets allowed in src/ui (the wrappers are otherwise style-free). */
export const UI_STYLESHEETS = {
  "src/ui/link-button.scss": "UI_EXCEPTIONS a.ui-button",
  "src/ui/SkipLink/SkipLink.scss": "layout only: the skip link sits off-screen until focused (its look is ui-button--primary)",
  "src/ui/ReasoningTrace/ReasoningTrace.scss": "COMPONENT_EXCEPTIONS: no shared timeline component",
};

/**
 * Raw (off-scale) lengths in margin, padding, gap and inset, per file: the exact count, so it can only go down.
 * On-scale values (4, 8, 12, 16, 20, 24, 32, 48, 64, 96px) must use --space-* everywhere. These are the site's
 * editorial spacing (6, 10, 14, 18, 22, 28, 56, 88, 100, 120px and the contact form's rem steps), which the
 * shared scale does not have; rounding them would move the layout Ve asked to keep.
 */
export const SPACING_EXCEPTIONS = {
  "src/index.scss": 3,
  "src/pages/Home/Home.scss": 34,
  "src/pages/Header/header.scss": 2,
  "src/pages/NavBar/navbar.scss": 4,
  "src/components/Contact/ContactForm.scss": 8,
  "src/components/Experience/Experience.scss": 4,
  "src/components/Fit/FitAnalyzer.scss": 27,
  "src/components/Projects/ProjectShowcase.scss": 41,
  "src/ui/ReasoningTrace/ReasoningTrace.scss": 3,
};

/** src/ui wrapper props the shared CSS cannot reproduce (dropped, not hacked around), for the record. */
export const WRAPPER_GAPS = {
  Button: "the old `ai` (accent outline) variant and `sm` size: no shared equivalents (ai is now `secondary`)",
  Tag: "the old `ai` variant: no shared accent-outline badge; static tags are the accent badge (tones ok/warn/danger)",
  Card: "the old `interactive` hover lift and the header/footer dividers: ui-card has neither",
  Dialog: "the blurred backdrop: ui-dialog's ::backdrop is the theme's --scrim",
};
