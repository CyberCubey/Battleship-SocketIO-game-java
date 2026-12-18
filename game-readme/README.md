(i had it written with help by Google's copilot, when researching for game-idea; who wrote the stylized text. But I gave the prompt and the rules)
# 🚢 Multiplayer Battleship (Mono-Repo)

An online, real-time multiplayer **Battleship** game built using Java and Socket.IO. This repository is structured as a monorepo containing both the game server orchestration logic and the client-side communication modules.

<p align="center">
  <img src="https://playpager.com/images/16x9/battleship-16x9.webp" alt="Battleship Game" width="100%">
</p>

---

## 🎮 Core Game Rules & Protocol Mechanics

The engine strictly implements the classic strategic guessing parameters:

### 1. Setup Phase (Fleet Deployment)
* **Grid Topography**: Each player manages a private `10x10` (or `15x15`) coordinate grid identified mapping alpha rows (A-J) to numeric columns (1-10).
* **The Fleet**: Both players must secretly arrange exactly **5 distinct warships** onto their map grid:
  * Carrier (Occupies 5 spaces)
  * Battleship (Occupies 4 spaces)
  * Cruiser (Occupies 3 spaces)
  * Submarine (Occupies 3 spaces)
  * Destroyer (Occupies 2 spaces)
* **Placement Restrictions**: Ships must be placed perfectly horizontally or vertically in contiguous square segments. Overlapping or diagonal placement causes validation failures.
* **State Event**: The match engine pauses state until both sockets emit a secure `ready` payload containing valid coordinates. Neither player can see each other's battlefield/location of their ships/board.

### 2. Turn-Based Combat Phase (The Salvo Loop)
* **Alternating Turns**: Sockets alternate states between attacking (`isTurn = true`) and defending.
* **Target Declaration**: The attacking client fires a single target square payload over the websocket pipeline (e.g., `{"target": "F5"}`).
* **Hit/Miss Validation**: The centralized server engine verifies the spatial coordinate state against the defender’s hidden map data:
  * **Hit (Red Peg)**: Target matches a occupied ship coordinate.
  * **Miss (White Peg)**: Target matches an empty water space.
* **Tracking Synchronization**: Both sockets receive a real-time event packet updating their primary oceanic maps and targeting grids. Seeing and updating manually on a board if they hit or miss anything, adding pins.

### 3. Win Conditions
* **Fleet Attrition**: When every coordinate node belonging to an individual ship receives a hit, the player loses.
* **Endgame Trigger**: The moment a player loses all 5 active ships (all 17 nodes destroyed), the server terminates the state machine loop and declares the opposing active socket connection the winner.

### 4. Socket.IO Game Events
* `createGame` starts a room. The server replies with `gameCreated`, including a `roomId` and private `playerToken`.
* `joinGame` takes `{ "roomId": "ABC123" }`. The server replies with `gameJoined` and that player's private token.
* `rejoinGame` takes `{ "roomId": "ABC123", "playerToken": "..." }` to reclaim a seat during the 30-second disconnect grace period.
* `ready` takes a `fleet` array. Each ship has a `type`, starting `coords` (`x` and `y` from 1 to 10), and `direction` (`hor` or `vert`). The types are `aircraft_carrier`, `battleship`, `cruiser`, `submarine`, and `destroyer`.
* `attack` takes `{ "target": "F5" }`. The server sends `attackResult` to both players without exposing the opponent's fleet.
* `surrender` ends an active game. Invalid actions are reported with `gameError`; completed games are reported with `gameOver`.

### 5. Edge Cases (Surrender & Disconnection)
* **Surrender / Concede**: A player can explicitly emit a `surrender` event. The server immediately halts the game loops, penalizes the conceding socket, and awards the victory to the remaining/opposing player.
* **Network Disconnection**: If a player's connection drops (`disconnect` event), the server starts a short grace-period timeout (e.g., 30 seconds) to allow reconnection.
* **Forfeit Trigger**: If the grace period (of e.g., 30 seconds) expires without a successful reconnect, the disconnected player automatically forfeits the match, and the online remaining player wins.
