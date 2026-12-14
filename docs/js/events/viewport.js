export function contentBottom() {
  const viewport = window.visualViewport;
  const bottom = viewport
    ? (viewport.offsetTop || 0) + (viewport.height || window.innerHeight)
    : window.innerHeight;
  return Math.min(
    bottom,
    document.getElementById("content")?.getBoundingClientRect().bottom || bottom,
  );
}

export function listRoom(list, pager) {
  let reserved = 0;
  for (let node = list; node?.parentElement && node.id !== "content"; node = node.parentElement) {
    const parent = node.parentElement;
    const style = window.getComputedStyle(parent);
    const gap = Number.parseFloat(style.rowGap) || 0;
    reserved += Number.parseFloat(style.paddingBottom) || 0;
    for (let sibling = node.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
      if (sibling !== pager && sibling.closest("[hidden]")) continue;
      const siblingStyle = window.getComputedStyle(sibling);
      const padding =
        (Number.parseFloat(siblingStyle.paddingTop) || 0) +
        (Number.parseFloat(siblingStyle.paddingBottom) || 0);
      const controlHeight =
        Number.parseFloat(style.getPropertyValue("--workspace-control-height")) || 44;
      const height =
        sibling === pager
          ? Math.max(sibling.getBoundingClientRect().height, controlHeight + padding)
          : sibling.getBoundingClientRect().height;
      if (!height) continue;
      const tail =
        sibling === pager || siblingStyle.getPropertyValue("--workspace-tail").trim() === "1";
      const margin = tail
        ? 0
        : (Number.parseFloat(siblingStyle.marginTop) || 0) +
          (Number.parseFloat(siblingStyle.marginBottom) || 0);
      reserved += height + gap + margin;
    }
  }
  return Math.max(0, contentBottom() - list.getBoundingClientRect().top - reserved);
}
