const copyViaTextareaFallback = (text: string): boolean => {
  if (document.body === null) {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "0";
  textarea.style.left = "0";
  textarea.style.width = "1px";
  textarea.style.height = "1px";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";

  const previousFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;

  document.body.append(textarea);

  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    // Fallback for plain HTTP LAN contexts where navigator.clipboard is unavailable.
    // oxlint-disable-next-line typescript/no-deprecated
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus();
  }
};

/**
 * Copies plain text to the clipboard, falling back to a hidden textarea + execCommand
 * for plain HTTP LAN deployments. Returns false when both mechanisms fail.
 */
export const copyTextToClipboard = async (text: string): Promise<boolean> => {
  const clipboard = window.isSecureContext ? navigator.clipboard : undefined;

  if (clipboard !== undefined) {
    try {
      await clipboard.writeText(text);

      return true;
    } catch {
      // Fall through to textarea copy fallback.
    }
  }

  return copyViaTextareaFallback(text);
};
