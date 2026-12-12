/** A short message at the bottom of the window, from any page. */
export const toast = (text: string) => window.dispatchEvent(new CustomEvent("df-toast", { detail: text }));
