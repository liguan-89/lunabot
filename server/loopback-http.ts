import { createConnection } from "node:net";

export function loopbackHttpAnswers(port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port });
    let settled = false;
    const finish = (answer: boolean) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(answer);
    };
    socket.once("connect", () => socket.write("GET /vnc.html HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n"));
    socket.once("data", () => finish(true));
    socket.once("error", () => finish(false));
    socket.once("close", () => finish(false));
    socket.setTimeout(timeoutMs, () => finish(false));
  });
}
