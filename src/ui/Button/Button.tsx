import { splitProps, Show } from 'solid-js';
import type { JSX } from 'solid-js';
// @ts-ignore — Vite resolves ?inline CSS to a string (rendered inside the shadow root).
import buttonCss from '@vekbui96/design-system/components/button.css?inline';
// @ts-ignore
import linkButtonCss from '../link-button.scss?inline';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'danger-outline' | 'ghost';
export type ButtonSize = 'md' | 'lg';

export type ButtonProps = {
  variant?: ButtonVariant;
  /** md = the shared 44px button; lg = the 64px thumb-reach action. */
  size?: ButtonSize;
  /** Fill the row. */
  block?: boolean;
  /** When set, the button renders as an `<a>` (for downloads, external links). */
  href?: string;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  class?: string;
  children?: JSX.Element;
} & JSX.HTMLAttributes<HTMLElement>;

/**
 * Thin wrapper over the design system's button (`ui-button`, @vekbui96/design-system). It only puts the
 * shared classes on the markup; the look comes from the package and the portfolio theme.
 */
export const Button = (props: ButtonProps) => {
  const [local, rest] = splitProps(props, ['variant', 'size', 'block', 'href', 'type', 'disabled', 'class', 'children']);

  const cls = () =>
    [
      'ui-button',
      `ui-button--${local.variant ?? 'primary'}`,
      local.size === 'lg' ? 'ui-button--lg' : null,
      local.block ? 'ui-button--block' : null,
      local.class,
    ]
      .filter(Boolean)
      .join(' ');

  return (
    <>
      <style>{buttonCss}</style>
      <style>{linkButtonCss}</style>
      <Show
        when={local.href !== undefined}
        fallback={
          <button
            class={cls()}
            type={local.type ?? 'button'}
            disabled={local.disabled}
            {...(rest as JSX.ButtonHTMLAttributes<HTMLButtonElement>)}
          >
            {local.children}
          </button>
        }
      >
        <a
          class={cls()}
          href={local.href}
          aria-disabled={local.disabled ? 'true' : undefined}
          {...(rest as JSX.AnchorHTMLAttributes<HTMLAnchorElement>)}
        >
          {local.children}
        </a>
      </Show>
    </>
  );
};
