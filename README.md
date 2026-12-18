<p align="center">
  <img src="https://www.csail.mit.edu/sites/default/files/2026-05/Co-Battleship3%20%281%29.png" alt="Battleship Game" width="800">
</p>

# battleship-socket

Run the multiplayer game locally with `npm start`, then open `http://localhost:4000`.
Create a room and share its six-character code, or enter a friend's code to join.
Place ships by selecting a vessel and clicking the board, or choose **Randomize fleet**.
Both players must deploy their fleets before turn-based attacks begin.
The root `.env` file sets the local `PORT` and `CORS_ORIGIN` values.

Edit styles in `assets/css/_base.scss` or `assets/css/_board.scss`. The `site.scss` entry point compiles them to the stylesheet served by the app with `npm run build:css`.

Socket.IO connection IDs are assigned in `backend/server.js`; `backend/game-manager.js` uses them to track each player's server-side board and game room.
