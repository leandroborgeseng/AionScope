import { createReadStream } from "node:fs";
import type { Readable } from "node:stream";

/** 64 KiB: o arquivo (o protocolo tem ~62 MB) não entra inteiro na heap. */
const HIGH_WATER_MARK = 64 * 1024;

function destruir(node: Readable) {
  if (!node.destroyed) node.destroy();
}

/**
 * Readable do Node → ReadableStream em modo pull.
 *
 * `Readable.toWeb` registra um listener de `data` que chama `controller.enqueue`
 * sem olhar se o consumidor já cancelou. O cancel fecha o controller antes do
 * `destroy`, e um `resume` já agendado entrega mais um chunk: o enqueue vira
 * `uncaughtException` `ERR_INVALID_STATE` ("Controller is already closed").
 * Com o PDF grande, o fluxo não pausa e a cópia dos chunks fica retida.
 *
 * Aqui só o `pull` lê, `cancel`/abort destroem a fonte, e enqueue/close/error
 * nunca rodam depois de `fechado`.
 */
export function streamNodeParaWeb(node: Readable, signal?: AbortSignal | null): ReadableStream<Uint8Array> {
  let fechado = false;
  let iterador: AsyncIterator<Buffer | string> | null = null;

  const parar = () => {
    fechado = true;
    destruir(node);
    const it = iterador;
    iterador = null;
    if (it?.return) {
      void Promise.resolve()
        .then(() => it.return?.())
        .catch(() => undefined);
    }
  };

  if (signal?.aborted) parar();
  else signal?.addEventListener("abort", parar, { once: true });

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (fechado || signal?.aborted) {
        parar();
        return;
      }
      if (!iterador) iterador = node[Symbol.asyncIterator]();
      let passo: IteratorResult<Buffer | string>;
      try {
        passo = await iterador.next();
      } catch (err) {
        if (fechado || signal?.aborted) return;
        fechado = true;
        destruir(node);
        try {
          controller.error(err instanceof Error ? err : new Error("falha ao ler arquivo"));
        } catch {
          /* controller já fechado */
        }
        return;
      }
      if (fechado || signal?.aborted) {
        parar();
        return;
      }
      if (passo.done) {
        fechado = true;
        try {
          controller.close();
        } catch {
          /* controller já fechado */
        }
        return;
      }
      const buf = typeof passo.value === "string" ? Buffer.from(passo.value) : passo.value;
      try {
        controller.enqueue(new Uint8Array(buf));
      } catch {
        parar();
      }
    },
    cancel() {
      parar();
    },
  });
}

export function streamArquivo(caminho: string, signal?: AbortSignal | null): ReadableStream<Uint8Array> {
  return streamNodeParaWeb(createReadStream(caminho, { highWaterMark: HIGH_WATER_MARK }), signal);
}
