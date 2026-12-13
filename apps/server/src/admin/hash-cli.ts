// `pnpm admin:hash`: pide la contraseña del operador y escribe la línea ADMIN_PASSWORD_HASH para `.env`.
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { hashPassword } from "./password.js";

const muted = new Writable({ write: (_chunk, _encoding, done) => done() });
const rl = createInterface({ input: process.stdin, output: muted, terminal: Boolean(process.stdin.isTTY) });

process.stderr.write("Contraseña del operador (no se muestra): ");
const password = await new Promise<string>((resolve) => {
  rl.once("line", resolve);
  rl.once("close", () => resolve(""));
});
rl.close();
process.stderr.write("\n");

if (!password) {
  console.error("La contraseña no puede estar vacía.");
  process.exit(1);
}
console.log(`ADMIN_PASSWORD_HASH=${await hashPassword(password)}`);
