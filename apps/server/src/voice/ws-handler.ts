import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import websocket from "@fastify/websocket";
import type { SessionStore } from "./sessions.js";
import {
  CLOSE_BAD_MESSAGE,
  CLOSE_NORMAL,
  clientMessageSchema,
  type BridgeFactory,
  type ModoMicrofono,
  type ServerMessage,
} from "./protocol.js";

export function wsRoutes(
  store: SessionStore,
  createBridge?: BridgeFactory,
  getModoMicrofono: () => Promise<ModoMicrofono> = async () => "presionar",
) {
  return async (app: FastifyInstance): Promise<void> => {
    await app.register(websocket);
    app.get(
      "/ws",
      {
        websocket: true,
        preValidation: async (req, reply) => {
          const { token } = req.query as { token?: string };
          if (!store.claim(token)) return reply.code(401).send({ error: "token_invalido" });
          (req as unknown as { sessionToken: string }).sessionToken = token as string;
        },
      },
      (socket, req) => {
        const token = (req as unknown as { sessionToken: string }).sessionToken;
        const sessionId = randomUUID();
        const send = (msg: ServerMessage) => {
          if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(msg));
        };
        const bridge = createBridge?.({
          sessionId,
          send,
          close: (motivo) => {
            if (socket.readyState === socket.OPEN) socket.close(CLOSE_NORMAL, motivo);
          },
        });
        socket.on("message", async (raw: Buffer) => {
          let parsed;
          try {
            parsed = clientMessageSchema.safeParse(JSON.parse(raw.toString()));
          } catch {
            parsed = null;
          }
          if (!parsed?.success) {
            send({ type: "error", message: "mensaje_invalido" });
            socket.close(CLOSE_BAD_MESSAGE, "mensaje_invalido");
            return;
          }
          if (parsed.data.type === "end") {
            socket.close(CLOSE_NORMAL, "fin");
            return;
          }
          await bridge?.onClientMessage(parsed.data);
        });
        socket.on("close", () => {
          store.release(token);
          void bridge?.close("cliente_desconectado");
        });
        void getModoMicrofono()
          .catch((): ModoMicrofono => "presionar")
          .then((modo_microfono) => send({ type: "ready", modo_microfono }));
      },
    );
  };
}
