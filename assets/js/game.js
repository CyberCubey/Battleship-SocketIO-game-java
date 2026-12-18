import { addRotateShortcut, clearPlacementPreview, showPlacementPreview } from "../../frontend/src/functions.js";

function initializeGame(socket) {
  const ships = [
    { type: "aircraft_carrier", name: "Carrier", length: 5 },
    { type: "battleship", name: "Battleship", length: 4 },
    { type: "cruiser", name: "Cruiser", length: 3 },
    { type: "submarine", name: "Submarine", length: 3 },
    { type: "destroyer", name: "Destroyer", length: 2 },
  ];
  const rows = "ABCDEFGHIJ";
  const fleet = new Map();
  const ownMarks = new Map();
  const enemyMarks = new Map();
  const lobby = document.getElementById("lobby");
  const game = document.getElementById("game");
  const setupView = document.getElementById("setupView");
  const combatView = document.getElementById("combatView");
  const gameStatus = document.getElementById("gameStatus");
  const lobbyStatus = document.getElementById("lobbyStatus");
  const gameTitle = document.getElementById("gameTitle");
  const connectionState = document.getElementById("connectionState");
  const gameTimer = document.getElementById("gameTimer");
  const fleetControls = document.getElementById("fleetControls");
  const fleetList = document.getElementById("fleetList");
  const readyButton = document.getElementById("readyButton");
  const rotateButton = document.getElementById("rotateButton");
  const surrenderButton = document.getElementById("surrenderButton");

  let selectedShip = ships[0].type;
  let direction = "hor";
  let fleetSubmitted = false;
  let gameStarted = false;
  let gameFinished = false;
  let yourTurn = false;
  let pendingTarget = null;
  let rejoinPending = false;
  let timerInterval = null;
  let elapsedSeconds = 0;
  let hoveredCell = null;

  function setStatus(message) {
    gameStatus.textContent = message;
    lobbyStatus.textContent = message;
  }

  function showGame(roomId) {
    lobby.classList.add("hidden");
    game.classList.remove("hidden");
    document.getElementById("roomId").textContent = roomId;
  }

  function rememberGame(roomId, playerToken) {
    localStorage.setItem("battleship-room", roomId);
    localStorage.setItem("battleship-token", playerToken);
  }

  function forgetGame() {
    localStorage.removeItem("battleship-room");
    localStorage.removeItem("battleship-token");
    localStorage.removeItem("battleship-fleet");
    localStorage.removeItem("battleship-own-marks");
    localStorage.removeItem("battleship-enemy-marks");
  }

  function updateTimer() {
    const minutes = String(Math.floor(elapsedSeconds / 60)).padStart(2, "0");
    const seconds = String(elapsedSeconds % 60).padStart(2, "0");
    gameTimer.textContent = `Time: ${minutes}:${seconds}`;
  }

  function startTimer() {
    if (timerInterval) window.clearInterval(timerInterval);
    elapsedSeconds = 0;
    updateTimer();
    timerInterval = window.setInterval(() => {
      elapsedSeconds += 1;
      updateTimer();
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) window.clearInterval(timerInterval);
    timerInterval = null;
  }

  function restoreFleet() {
    const savedFleet = localStorage.getItem("battleship-fleet");
    if (!savedFleet) return;

    try {
      for (const [type, placement] of JSON.parse(savedFleet)) {
        if (ships.some((ship) => ship.type === type)) fleet.set(type, placement);
      }
      fleetSubmitted = fleet.size === ships.length;
      const savedOwnMarks = localStorage.getItem("battleship-own-marks");
      const savedEnemyMarks = localStorage.getItem("battleship-enemy-marks");
      if (savedOwnMarks) {
        for (const [key, mark] of JSON.parse(savedOwnMarks)) ownMarks.set(key, mark);
      }
      if (savedEnemyMarks) {
        for (const [key, mark] of JSON.parse(savedEnemyMarks)) enemyMarks.set(key, mark);
      }
    } catch (error) {
      console.error("Could not restore the saved fleet.", error);
      fleet.clear();
      ownMarks.clear();
      enemyMarks.clear();
      fleetSubmitted = false;
      localStorage.removeItem("battleship-fleet");
      localStorage.removeItem("battleship-own-marks");
      localStorage.removeItem("battleship-enemy-marks");
      setStatus("Your saved fleet could not be restored. Please place it again.");
    }
  }

  function cellKey(row, col) {
    return `${row},${col}`;
  }

  function cellsFor(ship, row, col, shipDirection) {
    return Array.from({ length: ship.length }, (_, index) => ({
      row: row + (shipDirection === "vert" ? index : 0),
      col: col + (shipDirection === "hor" ? index : 0),
    }));
  }

  function canPlace(ship, row, col, shipDirection) {
    const cells = cellsFor(ship, row, col, shipDirection);
    if (cells.some((cell) => cell.row > 9 || cell.col > 9)) return false;

    const occupied = new Set();
    for (const placedShip of fleet.values()) {
      for (const cell of cellsFor(placedShip, placedShip.row, placedShip.col, placedShip.direction)) {
        occupied.add(cellKey(cell.row, cell.col));
      }
    }

    return cells.every((cell) => !occupied.has(cellKey(cell.row, cell.col)));
  }

  function shipCells() {
    const occupied = new Set();
    for (const ship of fleet.values()) {
      for (const cell of cellsFor(ship, ship.row, ship.col, ship.direction)) {
        occupied.add(cellKey(cell.row, cell.col));
      }
    }
    return occupied;
  }

  function createBoard(container, onCell, options = {}) {
    container.replaceChildren();
    const corner = document.createElement("span");
    corner.className = "axis-corner";
    container.appendChild(corner);

    for (let col = 1; col <= 10; col += 1) {
      const label = document.createElement("span");
      label.className = "axis-label";
      label.textContent = String(col);
      container.appendChild(label);
    }

    const shipsOnBoard = options.ships || new Set();
    const marks = options.marks || new Map();

    for (let row = 0; row < 10; row += 1) {
      const rowLabel = document.createElement("span");
      rowLabel.className = "axis-label";
      rowLabel.textContent = rows[row];
      container.appendChild(rowLabel);

      for (let col = 0; col < 10; col += 1) {
        const key = cellKey(row, col);
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "board-cell";
        cell.setAttribute("aria-label", `${rows[row]}${col + 1}`);
        if (shipsOnBoard.has(key)) cell.classList.add("is-ship");
        if (marks.has(key)) cell.classList.add(`is-${marks.get(key)}`);
        if (options.disabled || marks.has(key)) cell.disabled = true;
        if (onCell) cell.addEventListener("click", () => onCell(row, col));
        if (options.onHover) {
          cell.addEventListener("pointerenter", () => options.onHover(row, col));
          cell.addEventListener("pointerleave", () => options.onHoverLeave?.());
        }
        container.appendChild(cell);
      }
    }
  }

  function renderSetup() {
    const setupBoard = document.getElementById("setupBoard");
    clearPlacementPreview(setupBoard);
    hoveredCell = null;
    createBoard(
      setupBoard,
      (row, col) => placeSelectedShip(row, col),
      {
        ships: shipCells(),
        disabled: fleetSubmitted,
        onHover: (row, col) => {
          hoveredCell = { row, col };
          const ship = ships.find((item) => item.type === selectedShip);
          if (!ship || fleetSubmitted) {
            clearPlacementPreview(setupBoard);
            return;
          }
          showPlacementPreview(setupBoard, ship, row, col, direction, canPlace(ship, row, col, direction));
        },
        onHoverLeave: () => {
          hoveredCell = null;
          clearPlacementPreview(setupBoard);
        },
      }
    );
    fleetList.replaceChildren();

    for (const ship of ships) {
      const placed = fleet.get(ship.type);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `fleet-item${selectedShip === ship.type ? " is-selected" : ""}`;
      button.textContent = placed
        ? `${ship.name} · ${ship.length} cells · remove`
        : `${ship.name} · ${ship.length} cells`;
      button.disabled = fleetSubmitted;
      button.addEventListener("click", () => {
        if (placed) {
          fleet.delete(ship.type);
          selectedShip = ship.type;
        } else {
          selectedShip = ship.type;
        }
        renderSetup();
      });
      fleetList.appendChild(button);
    }

    readyButton.disabled = fleetSubmitted || fleet.size !== ships.length;
    rotateButton.disabled = fleetSubmitted;
  }

  function placeSelectedShip(row, col) {
    const ship = ships.find((item) => item.type === selectedShip);
    if (!ship || fleet.has(ship.type)) return;
    if (!canPlace(ship, row, col, direction)) {
      setStatus("That ship does not fit there. Try another square or rotate it.");
      return;
    }

    fleet.set(ship.type, { ...ship, row, col, direction });
    selectedShip = ships.find((item) => !fleet.has(item.type))?.type ?? null;
    setStatus(
      fleet.size === ships.length
        ? "Fleet ready. Deploy it when you are ready."
        : "Ship placed. Choose the next vessel."
    );
    renderSetup();
  }

  function randomizeFleet() {
    if (fleetSubmitted) return;

    for (let attempt = 0; attempt < 100; attempt += 1) {
      fleet.clear();
      let completed = true;

      for (const ship of ships) {
        let placed = false;
        for (let position = 0; position < 300 && !placed; position += 1) {
          const row = Math.floor(Math.random() * 10);
          const col = Math.floor(Math.random() * 10);
          const shipDirection = Math.random() < 0.5 ? "hor" : "vert";
          if (canPlace(ship, row, col, shipDirection)) {
            fleet.set(ship.type, { ...ship, row, col, direction: shipDirection });
            placed = true;
          }
        }
        if (!placed) {
          completed = false;
          break;
        }
      }

      if (completed) break;
    }

    selectedShip = null;
    setStatus(fleet.size === ships.length
      ? "Fleet randomized. Deploy it when you are ready."
      : "Could not place the fleet. Please try randomizing again.");
    renderSetup();
  }

  function toTarget(row, col) {
    return `${rows[row]}${col + 1}`;
  }

  function renderCombat() {
    const ownCells = shipCells();
    createBoard(document.getElementById("ownBoard"), null, {
      ships: ownCells,
      marks: ownMarks,
      disabled: true,
    });
    createBoard(
      document.getElementById("enemyBoard"),
      (row, col) => {
        if (!yourTurn || gameFinished) return;
        const target = toTarget(row, col);
        const key = cellKey(row, col);
        if (enemyMarks.has(key)) return;
        pendingTarget = target;
        yourTurn = false;
        setStatus(`Firing at ${target}...`);
        renderCombat();
        socket.emit("attack", { target });
      },
      { marks: enemyMarks, disabled: !yourTurn || gameFinished }
    );
    gameTitle.textContent = gameFinished
      ? "Game complete"
      : yourTurn ? "Your turn to fire" : "Enemy turn";
  }

  document.getElementById("createGame").addEventListener("click", () => {
    socket.emit("createGame");
    setStatus("Creating your game...");
  });

  document.getElementById("joinForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const roomId = document.getElementById("roomCode").value.trim().toUpperCase();
    if (roomId) {
      socket.emit("joinGame", { roomId });
      setStatus("Joining game...");
    }
  });

  rotateButton.addEventListener("click", () => {
    direction = direction === "hor" ? "vert" : "hor";
    rotateButton.textContent = `Orientation: ${direction === "hor" ? "Horizontal" : "Vertical"}`;
    if (hoveredCell) {
      const ship = ships.find((item) => item.type === selectedShip);
      if (ship) {
        const setupBoard = document.getElementById("setupBoard");
        showPlacementPreview(
          setupBoard,
          ship,
          hoveredCell.row,
          hoveredCell.col,
          direction,
          canPlace(ship, hoveredCell.row, hoveredCell.col, direction)
        );
      }
    }
  });
  addRotateShortcut(rotateButton, game, setupView);

  document.getElementById("randomizeButton").addEventListener("click", randomizeFleet);

  readyButton.addEventListener("click", () => {
    const submittedFleet = ships.map((ship) => {
      const placement = fleet.get(ship.type);
      return {
        type: ship.type,
        coords: { x: placement.col + 1, y: placement.row + 1 },
        direction: placement.direction,
      };
    });
    fleetSubmitted = true;
    startTimer();
    localStorage.setItem("battleship-fleet", JSON.stringify(Array.from(fleet.entries())));
    renderSetup();
    setStatus("Fleet deployed. Waiting for your opponent...");
    socket.emit("ready", { fleet: submittedFleet });
  });

  surrenderButton.addEventListener("click", () => {
    if (window.confirm("Surrender this game?")) socket.emit("surrender");
  });

  socket.on("connect", () => {
    connectionState.textContent = "Connected";
    connectionState.classList.add("is-connected");

    const roomId = localStorage.getItem("battleship-room");
    const playerToken = localStorage.getItem("battleship-token");
    if (roomId && playerToken && !rejoinPending) {
      rejoinPending = true;
      socket.emit("rejoinGame", { roomId, playerToken });
    }
  });

  
  socket.on("disconnect", () => {
    connectionState.textContent = "Reconnecting";
    connectionState.classList.remove("is-connected");
    rejoinPending = false;
    if (!gameFinished) setStatus("Connection lost. Trying to reconnect...");
  });

  socket.on("gameCreated", ({ roomId, playerToken }) => {
    rememberGame(roomId, playerToken);
    showGame(roomId);
    renderSetup();
    setStatus("Share the room code with a friend, then deploy your fleet.");
  });

  socket.on("gameJoined", ({ roomId, playerToken }) => {
    rememberGame(roomId, playerToken);
    showGame(roomId);
    renderSetup();
    setStatus("Joined the room. Deploy your fleet while you wait.");
  });

  socket.on("gameRejoined", ({ roomId, status, yourTurn: turn }) => {
    rejoinPending = false;
    showGame(roomId);
    restoreFleet();

    if (status === "playing") {
      gameStarted = true;
      yourTurn = turn;
      startTimer();
      fleetControls.classList.add("hidden");
      setupView.classList.add("hidden");
      combatView.classList.remove("hidden");
      surrenderButton.classList.remove("hidden");
      renderCombat();
      setStatus(yourTurn ? "Reconnected. It is your turn to fire." : "Reconnected. Waiting for the enemy shot.");
    } else {
      fleetControls.classList.remove("hidden");
      if (fleetSubmitted) startTimer();
      renderSetup();
      setStatus(fleetSubmitted
        ? "Reconnected. Your fleet is deployed; waiting for your opponent."
        : "Reconnected. Finish deploying your fleet.");
    }
  });

  socket.on("opponentJoined", () => {
    setStatus("Opponent joined. Deploy your fleet to begin.");
  });

  socket.on("playerReady", () => {
    setStatus("Your opponent has deployed. Finish setting up your fleet.");
  });

  socket.on("gameStarted", ({ yourTurn: startsFirst }) => {
    gameStarted = true;
    yourTurn = startsFirst;
    fleetControls.classList.add("hidden");
    setupView.classList.add("hidden");
    combatView.classList.remove("hidden");
    surrenderButton.classList.remove("hidden");
    renderCombat();
    setStatus(yourTurn ? "Both fleets are deployed. You fire first." : "Both fleets are deployed. Waiting for the enemy shot.");
  });

  socket.on("attackResult", ({ target, result, yourTurn: nextTurn }) => {
    if (pendingTarget === target) {
      const match = /^([A-J])(10|[1-9])$/.exec(target);
      if (match) {
        const key = cellKey(match[1].charCodeAt(0) - 65, Number(match[2]) - 1);
        enemyMarks.set(key, result);
      }
      localStorage.setItem("battleship-enemy-marks", JSON.stringify(Array.from(enemyMarks.entries())));
      pendingTarget = null;
      setStatus(`${target}: ${result === "hit" ? "Hit!" : "Miss."}`);
    } else {
      const match = /^([A-J])(10|[1-9])$/.exec(target);
      if (match) {
        const key = cellKey(match[1].charCodeAt(0) - 65, Number(match[2]) - 1);
        ownMarks.set(key, result);
      }
      localStorage.setItem("battleship-own-marks", JSON.stringify(Array.from(ownMarks.entries())));
      setStatus(`Enemy fired at ${target}: ${result === "hit" ? "your ship was hit." : "they missed."}`);
    }
    yourTurn = nextTurn;
    renderCombat();
  });

  socket.on("gameOver", ({ youWon, reason }) => {
    gameFinished = true;
    yourTurn = false;
    stopTimer();
    forgetGame();
    surrenderButton.classList.add("hidden");
    renderCombat();
    setStatus(youWon
      ? reason === "surrender" ? "Your opponent surrendered. You win!" : "Victory! Your opponent's fleet has been defeated."
      : reason === "surrender" ? "You surrendered. Game over." : "Your fleet has been defeated.");
  });

  socket.on("gameCancelled", () => {
    gameFinished = true;
    stopTimer();
    forgetGame();
    setStatus("Your opponent left before the game started. Create a new game to play again.");
  });

  socket.on("opponentDisconnected", () => {
    setStatus("Your opponent disconnected. Waiting for them to return...");
  });

  socket.on("opponentReconnected", () => {
    setStatus("Your opponent reconnected.");
  });

  socket.on("gameError", ({ message }) => {
    if (rejoinPending) {
      rejoinPending = false;
      forgetGame();
      game.classList.add("hidden");
      lobby.classList.remove("hidden");
    }
    if (pendingTarget) yourTurn = true;
    pendingTarget = null;
    setStatus(message || "Something went wrong. Please try again.");
    if (gameStarted && !gameFinished) renderCombat();
  });

  renderSetup();
}

const socket = window.gameSocket;
if (socket) initializeGame(socket);
