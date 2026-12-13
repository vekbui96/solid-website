import type { JSX } from 'solid-js';

export type VisuallyHiddenProps = {
  children?: JSX.Element;
};

/**
 * Hides content visually while keeping it available to screen readers. Uses the design system's
 * `.visually-hidden` (base.css, loaded by the page that hosts the component: Storybook loads it).
 */
export const VisuallyHidden = (props: VisuallyHiddenProps) => <span class="visually-hidden">{props.children}</span>;
