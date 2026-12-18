try {
  await import("../../assets/js/socket.js");
  await import("../../assets/js/game.js");

  if (!window.gameSocket) {
    throw new Error("The game connection could not be initialized.");
  }

  window.frontendFallback.showApp();
} catch (error) {
  window.frontendFallback.showError(error);
}
