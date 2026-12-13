import type { Preview } from 'storybook-solidjs-vite';
// The shared design system with the portfolio theme, the same pinned package the site uses. Stories render
// in the light DOM here, so the global sheets apply directly (the wrappers also inline their own component
// CSS for the site's shadow root).
import '@vekbui96/design-system/fonts/portfolio.css';
import '@vekbui96/design-system/tokens.css';
import '@vekbui96/design-system/themes/portfolio.css';
import '@vekbui96/design-system/base.css';
import '@vekbui96/design-system/components.css';
import './stories.css';

const preview: Preview = {
  // The toolbar's Theme switches the portfolio theme's mode: <html data-theme="light|dark">, the same
  // selector the site and every other consumer of the design system use.
  decorators: [
    (Story, context) => {
      document.documentElement.dataset.theme = context.globals.theme === 'dark' ? 'dark' : 'light';
      return (
        <div class="sb-canvas">
          <Story />
        </div>
      );
    },
  ],
  globalTypes: {
    theme: {
      description: 'Portfolio theme mode (light = Acts I–II, dark = Act III)',
      defaultValue: 'light',
      toolbar: {
        title: 'Theme',
        icon: 'paintbrush',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' },
        ],
        dynamicTitle: true,
      },
    },
  },
  parameters: {
    // Show a11y findings in the panel; don't fail the build yet (we fix as we go).
    a11y: { test: 'todo' },
    controls: {
      matchers: { color: /(background|color)$/i, date: /Date$/i },
    },
  },
};

export default preview;
