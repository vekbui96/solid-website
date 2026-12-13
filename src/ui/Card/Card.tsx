import { splitProps, Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import type { JSX } from 'solid-js';
// @ts-ignore — Vite resolves ?inline CSS to a string (rendered inside the shadow root).
import cardCss from '@vekbui96/design-system/components/card.css?inline';

export type CardProps = {
  /** Underlying element — `article` for project/experience cards, `div` otherwise. */
  as?: 'div' | 'article' | 'section' | 'li';
  /** Optional header / footer regions (unstyled; they stack with the body). */
  header?: JSX.Element;
  footer?: JSX.Element;
  class?: string;
  children?: JSX.Element;
} & JSX.HTMLAttributes<HTMLElement>;

/** Thin wrapper over the design system's card (`ui-card`): one raised surface, shared classes only. */
export const Card = (props: CardProps) => {
  const [local, rest] = splitProps(props, ['as', 'header', 'footer', 'class', 'children']);

  return (
    <>
      <style>{cardCss}</style>
      <Dynamic component={local.as ?? 'div'} class={['ui-card', local.class].filter(Boolean).join(' ')} {...rest}>
        <Show when={local.header}>
          <div>{local.header}</div>
        </Show>
        <div>{local.children}</div>
        <Show when={local.footer}>
          <div>{local.footer}</div>
        </Show>
      </Dynamic>
    </>
  );
};
