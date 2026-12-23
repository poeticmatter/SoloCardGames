// Pointer events rather than HTML5 drag and drop, so mouse, pen and touch behave the same.
// `selector` picks the draggable cards. Every callback receives the card being dragged.
globalThis.enableCardDrag = ({ selector, canDrag, findTarget, describeTarget, onStart, onHover, onEnd, onDrop }) => {
  const DRAG_THRESHOLD_PX = 6;
  const SNAP_BACK_MS = 180;
  let drag = null;

  function createGhost(source) {
    const ghost = source.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.classList.add('ghost');
    const label = Object.assign(document.createElement('span'), { className: 'ghost-label' });
    ghost.append(label);
    document.body.append(ghost);
    document.body.classList.add('is-dragging');
    source.classList.add('is-drag-source');
    return { ghost, label };
  }

  function finish() {
    const finished = drag;
    drag = null;
    if (!finished.ghost) return finished;
    document.body.classList.remove('is-dragging');
    finished.source.classList.remove('is-drag-source');
    onHover(null, finished.source);
    onEnd(finished.source);
    return finished;
  }

  function cancel() {
    if (!drag) return;
    const { ghost, source } = finish();
    if (!ghost) return;
    const home = source.getBoundingClientRect();
    ghost.classList.add('returning');
    ghost.style.left = `${home.left + home.width / 2}px`;
    ghost.style.top = `${home.top + home.height / 2}px`;
    setTimeout(() => ghost.remove(), SNAP_BACK_MS);
  }

  // Releasing a drag over its own button would otherwise also count as clicking it.
  function ignoreClickFromRelease() {
    const stopClick = (event) => event.stopPropagation();
    document.addEventListener('click', stopClick, true);
    setTimeout(() => document.removeEventListener('click', stopClick, true));
  }

  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    // Looked up afresh: ending the previous reveal may have just replaced the pressed element.
    const source = document.elementFromPoint(event.clientX, event.clientY)?.closest(selector);
    if (!source || !canDrag(source)) return;
    drag = { source, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, target: null };
  });

  document.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!drag.ghost) {
      if (Math.hypot(x - drag.startX, y - drag.startY) < DRAG_THRESHOLD_PX) return;
      Object.assign(drag, createGhost(drag.source));
      onStart(drag.source);
    }
    drag.ghost.style.left = `${x}px`;
    drag.ghost.style.top = `${y}px`;
    drag.target = findTarget(x, y, drag.source);
    drag.label.textContent = drag.target ? describeTarget(drag.target, drag.source) : '';
    onHover(drag.target, drag.source);
  });

  document.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.pointerId) return;
    if (drag.ghost) ignoreClickFromRelease();
    if (!drag.target) {
      cancel();
      return;
    }
    const { ghost, target, source } = finish();
    ghost.remove();
    onDrop(target, source);
  });

  document.addEventListener('pointercancel', cancel);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') cancel();
  });
};
