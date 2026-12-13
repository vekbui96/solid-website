import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { Button } from './Button';

const VARIANTS = ['primary', 'secondary', 'danger', 'danger-outline', 'ghost'] as const;

const meta: Meta<typeof Button> = {
  title: 'Primitives/Button',
  component: Button,
  argTypes: {
    variant: { control: 'inline-radio', options: [...VARIANTS] },
    size: { control: 'inline-radio', options: ['md', 'lg'] },
    block: { control: 'boolean' },
    disabled: { control: 'boolean' },
    href: { control: 'text' },
  },
  args: { children: 'Button', variant: 'primary', size: 'md' },
};

export default meta;
type Story = StoryObj<typeof Button>;

export const Primary: Story = {};

export const Secondary: Story = { args: { variant: 'secondary', children: 'Job Analyzer' } };

export const Ghost: Story = { args: { variant: 'ghost' } };

export const Danger: Story = { args: { variant: 'danger', children: 'Delete' } };

/** The 64px thumb-reach action. */
export const Large: Story = { args: { size: 'lg' } };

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
    <div class="sb-stack">
      {VARIANTS.map((variant) => (
        <div class="sb-row">
          <Button variant={variant}>{variant}</Button>
          <Button variant={variant} size="lg">
            {variant} lg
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
