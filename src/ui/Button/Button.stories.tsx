import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { Button } from './Button';

const meta: Meta<typeof Button> = {
  title: 'Primitives/Button',
  component: Button,
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'ghost', 'ai'] },
    size: { control: 'inline-radio', options: ['sm', 'md'] },
    disabled: { control: 'boolean' },
    href: { control: 'text' },
  },
  args: { children: 'Button', variant: 'primary', size: 'md' },
};

export default meta;
type Story = StoryObj<typeof Button>;

export const Primary: Story = {};

export const Ghost: Story = { args: { variant: 'ghost' } };

export const AI: Story = { args: { variant: 'ai', children: 'Job Analyzer' } };

export const Small: Story = { args: { size: 'sm' } };

export const Disabled: Story = { args: { disabled: true } };

/** Renders as an `<a>` when `href` is set — used for the résumé download. */
export const AsLink: Story = {
  args: { href: '#', variant: 'ghost', children: 'Download résumé ↓' },
};

/** A disabled link keeps its href but reports `aria-disabled`. */
export const AsLinkDisabled: Story = {
  args: { href: '#', variant: 'ghost', disabled: true, children: 'Download résumé ↓' },
};

/** Every variant at both sizes, enabled and disabled, side by side. */
export const AllStates: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style="display: grid; gap: 1rem;">
      {(['primary', 'ghost', 'ai'] as const).map((variant) => (
        <div style="display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap;">
          <Button variant={variant}>{variant}</Button>
          <Button variant={variant} size="sm">
            {variant} sm
          </Button>
          <Button variant={variant} disabled>
            {variant} disabled
          </Button>
          <Button variant={variant} href="#">
            {variant} link
          </Button>
        </div>
      ))}
    </div>
  ),
};
