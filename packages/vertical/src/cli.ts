import { listarPaquetes, validarPaquete } from "./loader.js";

const id = process.argv[2];
if (!id) {
  console.error(`Uso: pnpm vertical:validar <id>. Paquetes disponibles: ${listarPaquetes().join(", ") || "(ninguno)"}`);
  process.exit(2);
}
const { errores } = validarPaquete(id);
if (errores.length === 0) {
  console.log(`Paquete "${id}": OK`);
} else {
  for (const e of errores) {
    console.error(`${e.archivo}${e.fila ? ` fila ${e.fila}` : ""}${e.campo ? ` campo ${e.campo}` : ""}: ${e.mensaje}`);
  }
  console.error(`Paquete "${id}": ${errores.length} error(es)`);
  process.exit(1);
}
