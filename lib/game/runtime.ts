import type { Server as SocketIOServer } from "socket.io";
import { GameService } from "./service";

declare global {
  // eslint-disable-next-line no-var
  var __pushTheButtonGameService: GameService | undefined;
}

export function getGameService(io?: SocketIOServer) {
  if (!global.__pushTheButtonGameService) {
    global.__pushTheButtonGameService = new GameService(io);
  } else if (io) {
    global.__pushTheButtonGameService.attachIo(io);
  }

  return global.__pushTheButtonGameService;
}
