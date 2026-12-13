import { createEffect, onCleanup, Show } from 'solid-js';
import type { JSX } from 'solid-js';
// @ts-ignore — Vite resolves ?inline CSS to a string (rendered inside the shadow root).
import dialogCss from '@vekbui96/design-system/components/dialog.css?inline';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  /** Accessible name; wired to the dialog via aria-labelledby. */
  title?: string;
  /** Close when the backdrop is clicked (default true). */
  closeOnBackdrop?: boolean;
  /** A bottom sheet on phones (a centred dialog from 48rem). */
  sheet?: boolean;
  class?: string;
  children?: JSX.Element;
};

let dialogSeq = 0;

/**
 * Thin wrapper over the design system's dialog (`ui-dialog`): a native `<dialog>` opened with
 * `showModal()`, so the browser traps focus, closes on Escape and returns focus to the trigger. The
 * wrapper adds backdrop-click to close and locks the page's scroll while open.
 */
export const Dialog = (props: DialogProps) => {
  let el: HTMLDialogElement | undefined;
  const titleId = `pf-dialog-title-${++dialogSeq}`;

  createEffect(() => {
    if (!el) return;
    if (!props.open) {
      if (el.open) el.close();
      return;
    }
    if (!el.open) el.showModal();
    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    onCleanup(() => {
      document.documentElement.style.overflow = prevOverflow;
    });
  });

  return (
    <>
      <style>{dialogCss}</style>
      <dialog
        ref={el}
        class={['ui-dialog', props.sheet ? 'ui-dialog--sheet' : null, props.class].filter(Boolean).join(' ')}
        aria-labelledby={props.title ? titleId : undefined}
        onCancel={(e) => {
          e.preventDefault();
          props.onClose();
        }}
        onClick={(e) => {
          // padding lives on .ui-dialog__body, so a click on the <dialog> itself is the backdrop
          if (e.target === el && props.closeOnBackdrop !== false) props.onClose();
        }}
      >
        <div class="ui-dialog__body">
          <Show when={props.title}>
            <h2 id={titleId} class="ui-dialog__title">
              {props.title}
            </h2>
          </Show>
          {props.children}
        </div>
      </dialog>
    </>
  );
};
