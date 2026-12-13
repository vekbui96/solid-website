import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { Tag } from './Tag';

const meta: Meta<typeof Tag> = {
  title: 'Primitives/Tag',
  component: Tag,
  argTypes: {
    tone: { control: 'inline-radio', options: ['accent', 'ok', 'warn', 'danger'] },
    pressed: { control: 'boolean' },
  },
  args: { children: 'Backend' },
};

export default meta;
type Story = StoryObj<typeof Tag>;

/** Static tag (the shared inline badge) — skill tags (Java, AWS, …). */
export const Static: Story = {};

/** Interactive toggle (the shared chip) — the discipline filter pills. */
export const Filter: Story = { args: { pressed: false, children: 'Frontend' } };

export const FilterSelected: Story = { args: { pressed: true, children: 'Frontend' } };

/** Static tags in each tone: a quiet label, always with a word, never colour alone. */
export const Tones: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div class="sb-row">
      <Tag>accent</Tag>
      <Tag tone="ok">ok</Tag>
      <Tag tone="warn">warn</Tag>
      <Tag tone="danger">danger</Tag>
    </div>
  ),
};

/** Each mode: static, filter off, filter on. */
export const AllStates: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <div class="sb-row">
      <Tag>static</Tag>
      <Tag pressed={false}>filter</Tag>
      <Tag pressed>selected</Tag>
    </div>
  ),
};
