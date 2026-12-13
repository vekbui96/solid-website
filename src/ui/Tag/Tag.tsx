import { splitProps, Show } from 'solid-js';
import type { JSX } from 'solid-js';
// @ts-ignore — Vite resolves ?inline CSS to a string (rendered inside the shadow root).
import badgeCss from '@vekbui96/design-system/components/badge.css?inline';
// @ts-ignore
import chipCss from '@vekbui96/design-system/components/chip.css?inline';

export type TagTone = 'accent' | 'ok' | 'warn' | 'danger';

export type TagProps = {
  /** Static tags only: the badge's tone (accent by default). */
  tone?: TagTone;
  /**
   * When provided, the Tag becomes a toggle: the shared chip (`ui-chip`, a `<button>` with `aria-pressed`),
   * like the project filter pills. When omitted it is a static inline badge (`ui-badge ui-badge--sm`).
   */
  pressed?: boolean;
  class?: string;
  children?: JSX.Element;
} & JSX.HTMLAttributes<HTMLElement>;

/** Thin wrapper over the design system's badge and chip: shared classes only, no styling of its own. */
export const Tag = (props: TagProps) => {
  const [local, rest] = splitProps(props, ['tone', 'pressed', 'class', 'children']);

  const badgeCls = () =>
    ['ui-badge', 'ui-badge--sm', local.tone && local.tone !== 'accent' ? `ui-badge--${local.tone}` : null, local.class]
      .filter(Boolean)
      .join(' ');

  return (
    <Show
      when={local.pressed !== undefined}
      fallback={
        <>
          <style>{badgeCss}</style>
          <span class={badgeCls()} {...(rest as JSX.HTMLAttributes<HTMLSpanElement>)}>
            {local.children}
          </span>
        </>
      }
    >
      <style>{chipCss}</style>
      <button
        type="button"
        class={['ui-chip', local.class].filter(Boolean).join(' ')}
        aria-pressed={local.pressed ? 'true' : 'false'}
        {...(rest as JSX.ButtonHTMLAttributes<HTMLButtonElement>)}
      >
        {local.children}
      </button>
    </Show>
  );
};
