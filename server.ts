import http from "node:http";
import next from "next";
import { loadEnvConfig } from "@next/env";
import { Server as SocketIOServer } from "socket.io";

const dev = process.env.NODE_ENV !== "production";
const host = "0.0.0.0";

async function bootstrap() {
  loadEnvConfig(process.cwd(), dev);

  const port = Number.parseInt(process.env.PORT ?? "3000", 10);
  const app = next({ dev, hostname: host, port });
  const handle = app.getRequestHandler();
  const { getGameService } = await import("./lib/game/runtime");

  await app.prepare();

  const server = http.createServer((req, res) => handle(req, res));
  const io = new SocketIOServer(server, {
    cors: {
      origin: process.env.NEXT_PUBLIC_APP_URL ?? true,
      credentials: true
    }
  });

  io.on("connection", async (socket) => {
    const gameService = getGameService(io);
    socket.emit("game:snapshot", await gameService.getSnapshot());
  });

  const gameService = getGameService(io);
  await gameService.initialize();

  server.listen(port, host, () => {
    console.log(`Push The Button listening on http://${host}:${port}`);
  });
}

bootstrap().catch((error) => {
  console.error("Failed to start Push The Button", error);
  process.exit(1);
});
