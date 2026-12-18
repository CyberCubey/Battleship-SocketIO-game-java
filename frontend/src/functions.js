export function showPlacementPreview(board, ship, row, col, direction, isValid) {
  clearPlacementPreview(board);

  const cells = board.querySelectorAll(".board-cell");
  for (let index = 0; index < ship.length; index += 1) {
    const previewRow = row + (direction === "vert" ? index : 0);
    const previewCol = col + (direction === "hor" ? index : 0);
    if (previewRow > 9 || previewCol > 9) continue;

    const cell = cells[previewRow * 10 + previewCol];
    if (cell) cell.classList.add(isValid ? "is-preview" : "is-preview-invalid");
  }
}

export function clearPlacementPreview(board) {
  board.querySelectorAll(".is-preview, .is-preview-invalid").forEach((cell) => {
    cell.classList.remove("is-preview", "is-preview-invalid");
  });
}

export function addRotateShortcut(button, game, setupView) {
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const isTyping = target instanceof HTMLElement
      && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA");

    if (
      event.key.toLowerCase() === "r"
      && !event.repeat
      && !button.disabled
      && !game.classList.contains("hidden")
      && !setupView.classList.contains("hidden")
      && !isTyping
    ) {
      button.click();
    }
  });
}
