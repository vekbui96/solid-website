import type { JSX } from 'solid-js';
// @ts-ignore — Vite resolves ?inline CSS to a string (rendered inside the shadow root).
import buttonCss from '@vekbui96/design-system/components/button.css?inline';
// @ts-ignore
import linkButtonCss from '../link-button.scss?inline';
// @ts-ignore
import styles from './SkipLink.scss?inline';

export type SkipLinkProps = {
  /** Target anchor — defaults to "#main". */
  href?: string;
  children?: JSX.Element;
};

/**
 * Keyboard-only "skip to content" link: the shared primary button, hidden until focused, then at the
 * top-left so keyboard users can jump past the nav. Place it as the first focusable element on the page.
 */
export const SkipLink = (props: SkipLinkProps) => (
  <>
    <style>{buttonCss}</style>
    <style>{linkButtonCss}</style>
    <style>{styles}</style>
    <a class="ui-button ui-button--primary pf-skip-link" href={props.href ?? '#main'}>
      {props.children ?? 'Skip to content'}
    </a>
  </>
);
