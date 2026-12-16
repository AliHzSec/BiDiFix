/**
 * Open shadow-root traversal (spec §16).
 *
 * Only *open* shadow roots are reachable: `element.shadowRoot` is null for
 * closed roots, so content scripts cannot process or observe them. That is a
 * platform limitation, not a bug, and is documented as such.
 */
export function collectOpenShadowRoots(root: Element): ShadowRoot[] {
  const roots: ShadowRoot[] = [];

  const walk = (element: Element): void => {
    if (element.shadowRoot) {
      roots.push(element.shadowRoot);
      for (const child of Array.from(element.shadowRoot.children)) walk(child);
    }
    for (const child of Array.from(element.children)) walk(child);
  };

  walk(root);
  return roots;
}
