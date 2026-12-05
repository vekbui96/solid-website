import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { Tag } from './Tag';

const meta: Meta<typeof Tag> = {
  title: 'Primitives/Tag',
  component: Tag,
  argTypes: {
    variant: { control: 'inline-radio', options: ['default', 'ai'] },
    pressed: { control: 'boolean' },
  },
  args: { children: 'Backend' },
};

export default meta;
type Story = StoryObj<typeof Tag>;

/** Static chip — used for skill tags (Java, AWS, …). */
export const Static: Story = {};

/** Interactive toggle — the discipline filter pills. */
export const Filter: Story = { args: { pressed: false, children: 'Frontend' } };

export const FilterSelected: Story = { args: { pressed: true, children: 'Frontend' } };

/** The ✦ AI variant — gradient border + glow to draw the click. */
export const AI: Story = { args: { variant: 'ai', pressed: false, children: 'AI' } };

export const AISelected: Story = { args: { variant: 'ai', pressed: true, children: 'AI' } };

/** The AI variant as a static chip (no `pressed`, renders a `<span>`). */
export const AIStatic: Story = { args: { variant: 'ai', children: 'AI' } };

/** Every variant in each mode: static, filter off, filter on. */
export const AllStates: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div style="display: grid; gap: 0.75rem;">
      {(['default', 'ai'] as const).map((variant) => (
        <div style="display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap;">
          <Tag variant={variant}>{variant} static</Tag>
          <Tag variant={variant} pressed={false}>
            {variant} filter
          </Tag>
          <Tag variant={variant} pressed>
            {variant} selected
          </Tag>
        </div>
      ))}
    </div>
  ),
};
