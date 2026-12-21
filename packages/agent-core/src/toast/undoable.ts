import type { Transaction } from "@tanstack/db";

import { messageOf } from "../errors";
import {
  toast,
  type ToastAction,
  type ToastDescriptionAction,
} from "./controller";

// Commit an optimistic action immediately, then raise the single shared Undo
// snackbar whose action runs the inverse verb. The fixed "undo" toast id is owned
// here, so only one undoable-action toast is ever on screen, app-wide — a second
// call replaces the first. Both transaction promises route their failure to
// onError, so callers can't drift on error handling. React-free (only toast +
// messageOf), so it lives in @zero/agent-core and every surface shares it.
//
// `act`/`undo` return the entity collection's optimistic Transaction (e.g.
// () => api.complete(id) and () => api.reopen(id)); a page surfaces a write error
// via tx.when("settled").
export function undoableAction(opts: {
  message: string | (() => string);
  act: () => Transaction;
  undo: () => Transaction;
  onError: (message: string) => void;
  // Optional secondary line and navigation link (e.g. the completed task's
  // project name and a jump to its screen), rendered beside the Undo action.
  description?: string;
  descriptionAction?: ToastDescriptionAction;
  secondaryAction?: ToastAction;
  link?: ToastAction;
}): void {
  opts.act().when("settled").catch((e) => opts.onError(messageOf(e)));
  toast(typeof opts.message === "function" ? opts.message() : opts.message, {
    id: "undo",
    description: opts.description,
    descriptionAction: opts.descriptionAction,
    secondaryAction: opts.secondaryAction,
    link: opts.link,
    action: {
      label: "Undo",
      onPress: () => {
        opts.undo().when("settled").catch((e) => opts.onError(messageOf(e)));
      },
    },
  });
}

// The same Undo snackbar for actions that write through the model instead of a
// collection (several rows at once, or rows a collection does not hold). It
// raises the toast once the write lands, and Undo receives what act returned.
export async function undoableWrite<T>(opts: {
  message: string | ((value: T) => string);
  act: () => Promise<T>;
  undo: (value: T) => Promise<void>;
  onError: (message: string) => void;
  description?: string | ((value: T) => string | undefined);
  link?: ToastAction;
}): Promise<void> {
  let value: T;
  try {
    value = await opts.act();
  } catch (e) {
    opts.onError(messageOf(e));
    return;
  }
  toast(typeof opts.message === "function" ? opts.message(value) : opts.message, {
    id: "undo",
    description: typeof opts.description === "function" ? opts.description(value) : opts.description,
    link: opts.link,
    action: {
      label: "Undo",
      onPress: () => { opts.undo(value).catch((e) => opts.onError(messageOf(e))); },
    },
  });
}
