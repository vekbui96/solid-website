/**
 * The site-wide styles, all from the shared design system (@vekbui96/design-system, pinned to a
 * release tag in package.json): the portfolio theme's self-hosted fonts, the shared scale and the
 * portfolio theme (palette, fonts, light + dark roles). They load on the document, outside the
 * <main-page> shadow root: @font-face only works there, and the custom properties inherit into the
 * shadow tree. index.html forces the light roles (data-theme="light"); the dark scenes come from
 * src/styles/scenes.scss. The component CSS (ui-*) is inlined by each src/ui wrapper instead.
 *
 * The portfolio defines no colours or fonts of its own. A new colour or role goes into the design
 * system (Ve's repo), then the pin moves. test/design-system.test.mjs enforces this.
 */
import "@vekbui96/design-system/fonts/portfolio.css";
import "@vekbui96/design-system/tokens.css";
import "@vekbui96/design-system/themes/portfolio.css";
