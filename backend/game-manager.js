import { randomBytes } from "node:crypto";
import { GameBoard } from "battleships-engine";

const RECONNECT_GRACE_PERIOD = 30_000;
const BOARD_SIZE = 10;


//  engine uses the opposite lengths for these two ship names.
const shipRules = {
  aircraft_carrier: { engineType: "aircraft_carrier", length: 5 },
  battleship: { engineType: "battleship", length: 4 },
  cruiser: { engineType: "destroyer", length: 3 },
  submarine: { engineType: "submarine", length: 3 },
  destroyer: { engineType: "cruiser", length: 2 },
};


export class GameManager {
  constructor(io) {
    this.io = io;
    this.games = new Map();

    io.on("connection", (socket) => this.onConnection(socket));
  }


  //#region socket event list
  onConnection(socket) {
    socket.on("createGame", () => this.createGame(socket));
    socket.on("joinGame", (payload) => this.joinGame(socket, payload));
    socket.on("rejoinGame", (payload) => this.rejoinGame(socket, payload));
    socket.on("ready", (payload) => this.ready(socket, payload));
    socket.on("attack", (payload) => this.attack(socket, payload));
    socket.on("surrender", () => this.surrender(socket));
    socket.on("disconnect", () => this.disconnect(socket));

  }
  //#endregion

  //#region socket
  sendError(socket, message) {
    socket.emit("gameError", { message });
  }
  //#endregion

  //#region game-state
  findPlayer(socket) {
    const playerId = this.getPlayerId(socket);

    for (const game of this.games.values()) {
      const player = game.players.find(
        (candidate) => candidate.playerId === playerId
      );
      if (player) return { game, player };
    }

    return null;
  }

  getPlayerId(socket) {
    return socket.data?.playerId ?? socket.id;
  }

  newPlayer(socket, number) {
    return {
      socket,
      playerId: this.getPlayerId(socket),
      number,
      token: randomBytes(24).toString("hex"),
      board: null,
      shots: new Set(),
      reconnectTimer: null,
    };
  }

  newGameId() {
    let id;
    do {
      id = randomBytes(3).toString("hex").toUpperCase();
    } while (this.games.has(id));
    return id;
  }

  makeBoard(fleet) {
    if (!Array.isArray(fleet) || fleet.length !== Object.keys(shipRules).length) {
      throw new Error("add all five ships to your fleet, one of each type.");
    }

    const board = new GameBoard();
    const placed = new Set();

    for (const ship of fleet) {
      if (
        !ship ||
        typeof ship !== "object" ||
        !Object.hasOwn(shipRules, ship.type)
      ) {
        throw new Error("ship type isn't part of the fleet.");
      }

      const rule = shipRules[ship.type];
      const { x, y } = ship.coords ?? {};
      const { direction } = ship;

      if (placed.has(ship.type)) {
        const name = ship.type.replace("_", " ");
        throw new Error(`Place the ${name} only once.`);
      }

      if (
        !Number.isInteger(x) ||
        !Number.isInteger(y) ||
        x < 1 ||
        x > BOARD_SIZE ||
        y < 1 ||
        y > BOARD_SIZE ||
        (direction !== "hor" && direction !== "vert")
      ) {
        throw new Error("Check the ship's coordinates and direction.");
      }

      const end =
        direction === "hor" ? x + rule.length - 1 : y + rule.length - 1;
      if (end > BOARD_SIZE) {
        throw new Error("That ship won't fit on the 10x10 board.");
      }

      try {
        board.placeShip({
          type: rule.engineType,
          coords: { x, y },
          direction,
        });
      } catch (error) {
        if (error instanceof Error && error.message.includes("overlaps")) {
          throw new Error("Ships can't overlap.");
        }
        throw error;
      }

      placed.add(ship.type);
    }

    return board;
  }
  //#endregion

  //#region update
  emitToPlayers(game, event, getPayload) { // getPayload is the callback that creates data sent to specific player
    for (const player of game.players) {
      if (player.socket?.connected) {
        player.socket.emit(event, getPayload(player));
      }
    }
  }
  //#endregion

  //#region controller flow
  finishGame(game, winner, reason) {
    game.status = "finished";

    for (const player of game.players) {
      if (player.reconnectTimer) clearTimeout(player.reconnectTimer);
      if (!player.socket?.connected) continue;

      player.socket.emit("gameOver", {
        winner: winner?.number ?? null,
        youWon: player === winner,
        reason,
      });
    }

    this.games.delete(game.id);
  }

  startIfReady(game) {
    if (
      game.status !== "waiting" ||
      game.players.length !== 2 ||
      game.players.some((player) => !player.board)
    ) {
      return;
    }

    game.status = "playing";
    game.currentTurn = game.players[0];
    this.emitToPlayers(game, "gameStarted", (player) => ({
      yourTurn: player === game.currentTurn,
    }));
  }

  createGame(socket) {
    if (this.findPlayer(socket)) {
      this.sendError(socket, "You are already playing a game.");
      return;
    }

    const id = this.newGameId();
    const player = this.newPlayer(socket, 1);
    const game = { id, status: "waiting", players: [player] };

    this.games.set(id, game);
    socket.join(id);
    socket.emit("gameCreated", {
      roomId: id,
      playerToken: player.token,
      playerNumber: player.number,
    });
  }

  joinGame(socket, payload) {
    if (this.findPlayer(socket)) {
      this.sendError(socket, "You are already playing a game.");
      return;
    }

    const id =
      typeof payload?.roomId === "string"
        ? payload.roomId.trim().toUpperCase()
        : "";
    const game = this.games.get(id);

    if (!game || game.status !== "waiting" || game.players.length !== 1) {
      this.sendError(socket, "That game code isn't available.");
      return;
    }

    const player = this.newPlayer(socket, 2);
    game.players.push(player);
    socket.join(id);
    socket.emit("gameJoined", {
      roomId: id,
      playerToken: player.token,
      playerNumber: player.number,
    });
    game.players[0].socket?.emit("opponentJoined", {
      playerNumber: player.number,
    });
  }

  rejoinGame(socket, payload) {
    if (this.findPlayer(socket)) {
      this.sendError(socket, "You are already playing a game.");
      return;
    }

    const id =
      typeof payload?.roomId === "string"
        ? payload.roomId.trim().toUpperCase()
        : "";
    const game = this.games.get(id);
    const player = game?.players.find(
      (candidate) => candidate.token === payload?.playerToken
    );

    if (!player || player.socket?.connected) {
      this.sendError(socket, "That previous game, that were you in, is no longer available to rejoin.");
      return;
    }

    if (player.reconnectTimer) clearTimeout(player.reconnectTimer);
    player.reconnectTimer = null;
    player.socket = socket;
    player.playerId = this.getPlayerId(socket);
    socket.join(id);
    socket.emit("gameRejoined", {
      roomId: id,
      playerNumber: player.number,
      status: game.status,
      yourTurn: game.currentTurn === player,
    });

    const opponent = game.players.find((candidate) => candidate !== player);
    opponent?.socket?.emit("opponentReconnected", {
      playerNumber: player.number,
    });
  }

  ready(socket, payload) {
    const membership = this.findPlayer(socket);
    if (!membership || membership.game.status !== "waiting") {
      this.sendError(socket, "You can't submit your fleet right now.");
      return;
    }

    const { game, player } = membership;
    if (player.board) {
      this.sendError(socket, "You've already submitted your fleet.");
      return;
    }

    try {
      player.board = this.makeBoard(payload?.fleet);
    } catch (error) {
      this.sendError(
        socket,
        error instanceof Error ? error.message : "The fleet is invalid."
      );
      return;
    }

    const opponent = game.players.find((candidate) => candidate !== player);
    opponent?.socket?.emit("playerReady", { playerNumber: player.number });
    this.startIfReady(game);
  }

  attack(socket, payload) {
    const membership = this.findPlayer(socket);
    if (!membership || membership.game.status !== "playing") {
      this.sendError(socket, "You need an active game before you can attack.");
      return;
    }

    const { game, player } = membership;
    const defender = game.players.find((candidate) => candidate !== player);

    if (game.currentTurn !== player) {
      this.sendError(socket, "Wait for your turn to attack.");
      return;
    }

    const target =
      typeof payload?.target === "string" ? payload.target.toUpperCase() : "";
    const match = /^([A-J])(10|[1-9])$/.exec(target);
    if (!match || !defender?.board) {
      this.sendError(socket, "Choose a square between A1 and J10.");
      return;
    }

    const x = Number(match[2]);
    const y = match[1].charCodeAt(0) - 64;
    const key = `(${x},${y})`;
    if (player.shots.has(key)) {
      this.sendError(socket, "You've already fired at that square.");
      return;
    }

    const result = defender.board.takenCells.has(key) ? "hit" : "miss";
    try {
      defender.board.receiveAttack({ x, y });
    } catch (error) {
      this.sendError(
        socket,
        error instanceof Error ? error.message : "The attack could not be resolved."
      );
      return;
    }

    player.shots.add(key);

    if (defender.board.hasLost()) {
      this.emitToPlayers(game, "attackResult", () => ({
        target,
        result,
        yourTurn: false,
      }));
      this.finishGame(game, player, "fleet-destroyed");
      return;
    }

    game.currentTurn = defender;
    this.emitToPlayers(game, "attackResult", (recipient) => ({
      target,
      result,
      yourTurn: recipient === game.currentTurn,
    }));
  }

  surrender(socket) {
    const membership = this.findPlayer(socket);
    if (!membership || membership.game.status !== "playing") {
      this.sendError(socket, "You need an active game before you can surrender.");
      return;
    }

    const winner = membership.game.players.find(
      (player) => player !== membership.player
    );
    this.finishGame(membership.game, winner, "surrender");
  }

  disconnect(socket) {
    const membership = this.findPlayer(socket);
    if (!membership) return;

    const { game, player } = membership;
    player.socket = null;
    player.reconnectTimer = setTimeout(() => {
      const winner = game.players.find((candidate) => candidate !== player);

      if (game.status === "playing" && winner) {
        this.finishGame(game, winner, "disconnect");
      } else {
        game.status = "finished";
        winner?.socket?.emit("gameCancelled", {
          reason: "opponent-disconnected",
        });
        this.games.delete(game.id);
      }
    }, RECONNECT_GRACE_PERIOD);

    const opponent = game.players.find((candidate) => candidate !== player);
    opponent?.socket?.emit("opponentDisconnected", {
      playerNumber: player.number,
      reconnectGracePeriod: RECONNECT_GRACE_PERIOD,
    });
  }
  //#endregion
}
