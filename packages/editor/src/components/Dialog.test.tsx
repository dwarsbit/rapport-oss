// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Dialog } from "./Dialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("stays open when a file picker in it closes without a file", () => {
  const onClose = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() =>
    root.render(
      <Dialog title="Add a template" onClose={onClose}>
        <input type="file" />
      </Dialog>,
    ),
  );
  const cancel = (selector: string) =>
    act(() => {
      const event = new Event("cancel", { bubbles: true, cancelable: true });
      host.querySelector(selector)!.dispatchEvent(event);
    });
  cancel("input");
  expect(onClose).not.toHaveBeenCalled();
  // Escape sends the dialog a cancel of its own.
  cancel("dialog");
  expect(onClose).toHaveBeenCalledOnce();
  act(() => root.unmount());
});
