const app = document.getElementById("appContent");
const fallback = document.getElementById("appFallback");

window.frontendFallback = {
  showApp() {
    app.hidden = false;
    fallback.hidden = true;
  },

  showError(error) {
    console.error("Could not load the game frontend.", error);
    app.hidden = true;
    fallback.hidden = false;
  },
};
