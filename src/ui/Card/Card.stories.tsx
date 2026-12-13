import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { Card } from './Card';
import { Tag } from '../Tag/Tag';

const meta: Meta<typeof Card> = {
  title: 'Primitives/Card',
  component: Card,
  argTypes: {
    as: { control: 'inline-radio', options: ['div', 'article', 'section', 'li'] },
  },
  args: {
    children: (
      <p style="margin: 0;">
        The design system's card: one raised surface, themed by the portfolio theme in light and dark.
      </p>
    ),
  },
};

export default meta;
type Story = StoryObj<typeof Card>;

export const Basic: Story = {};

/** With header + footer slots — the shape used by project / experience cards. */
export const WithHeaderAndFooter: Story = {
  args: {
    as: 'article',
    header: <span>Enterprise Operations Copilot</span>,
    children: (
      <p style="margin: 0;">Natural-language operations over fragmented enterprise data.</p>
    ),
    footer: (
      <div class="sb-row">
        <Tag>Java</Tag>
        <Tag>AWS</Tag>
        <Tag>AI</Tag>
      </div>
    ),
  },
};

/** Header slot only, no footer. */
export const HeaderOnly: Story = {
  args: {
    as: 'section',
    header: <span>Header only</span>,
  },
};

/** A project card with header and footer (the shared card has no hover-lift variant). */
export const ProjectCard: Story = {
  args: {
    as: 'article',
    header: <span>Spec-Driven Development Harness</span>,
    children: <p style="margin: 0;">Natural-language specs that drive the AI coding tools.</p>,
    footer: (
      <div class="sb-row">
        <Tag>TypeScript</Tag>
        <Tag>AI</Tag>
      </div>
    ),
  },
};
