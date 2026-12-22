/** A window this much shorter than it was has the keyboard under it, not a bar of the system. */
const KEYBOARD = 120;
/** Room kept between the text being written and the edge of what shows. */
const MARGIN = 12;

/** Where the person is typing: the caret in a text, or the field. Null when it isn't a text. */
function typingAt(): { element: Element; box: DOMRect } | null {
  const element = document.activeElement;
  if (!element || element === document.body) return null;
  if (element.matches("input, textarea, select"))
    return { element, box: element.getBoundingClientRect() };
  const selection = window.getSelection();
  if (!(element as HTMLElement).isContentEditable || !selection?.rangeCount)
    return null;
  const range = selection.getRangeAt(0);
  const box = range.getBoundingClientRect();
  const { startContainer } = range;
  const at =
    startContainer instanceof Element ? startContainer : startContainer.parentElement;
  // A caret in an empty line has no box of its own: the line has.
  if (at && !box.height) return { element: at, box: at.getBoundingClientRect() };
  return { element: at ?? element, box };
}

/** The nearest part of the page around an element that scrolls. */
function scrollerOf(element: Element): Element | null {
  for (let at = element.parentElement; at; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      at.scrollHeight > at.clientHeight
    )
      return at;
  }
  return null;
}

/** Scrolls what is being written into the part of the page that shows, above KeyboardBar. */
export function showTyping(): void {
  const typing = typingAt();
  const scroller = typing && scrollerOf(typing.element);
  if (!scroller) return;
  const view = scroller.getBoundingClientRect();
  const bar = document.querySelector(".phone-keybar")?.getBoundingClientRect();
  const top = view.top + MARGIN;
  const bottom =
    Math.min(view.bottom, window.innerHeight, bar?.top ?? Infinity) - MARGIN;
  const { box } = typing;
  if (box.bottom > bottom)
    // A field taller than the space shows from its top.
    scroller.scrollTop += Math.min(box.bottom - bottom, box.top - top);
  else if (box.top < top) scroller.scrollTop -= top - box.top;
}

/**
 * The page's side of the phone's keyboard. The iPhone app makes the page shorter while the
 * keyboard is up (ios/Keyboard.mm): `data-keyboard` on the root element says so to mobile.css,
 * which puts the tab bar away, and the text being written scrolls back into view. `data-phone`
 * marks the phone app. Returns a function that stops it.
 */
export function watchKeyboard(): () => void {
  const root = document.documentElement;
  root.toggleAttribute("data-phone", true);
  let width = window.innerWidth;
  let tallest = window.innerHeight;
  let height = window.innerHeight;
  // As the keyboard opens, WebKit scrolls the whole page to the caret for a moment and then puts
  // it back: only then is what shows what it stays.
  const settled = () => {
    if (root.hasAttribute("data-keyboard") && !window.scrollY) showTyping();
  };
  const measure = () => {
    // Turned: the height from before says nothing now.
    if (window.innerWidth !== width) tallest = 0;
    const shorter = window.innerWidth === width && window.innerHeight < height;
    width = window.innerWidth;
    height = window.innerHeight;
    tallest = Math.max(tallest, height);
    const open = tallest - height > KEYBOARD;
    root.toggleAttribute("data-keyboard", open);
    // Once the page has its new height and the bar is in it.
    if (open && shorter) requestAnimationFrame(settled);
  };
  window.addEventListener("resize", measure);
  window.addEventListener("scroll", settled);
  return () => {
    window.removeEventListener("resize", measure);
    window.removeEventListener("scroll", settled);
    root.removeAttribute("data-phone");
    root.removeAttribute("data-keyboard");
  };
}
