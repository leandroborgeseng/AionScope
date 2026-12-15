import assert from "node:assert/strict";
import { createReadStream, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { after, test } from "node:test";
import { streamArquivo, streamNodeParaWeb } from "./stream-arquivo";

const dir = mkdtempSync(path.join(os.tmpdir(), "aion-stream-"));
const arquivo = path.join(dir, "grande.bin");
const TAMANHO = 1024 * 1024;
writeFileSync(arquivo, Buffer.alloc(TAMANHO, 7));
after(() => rmSync(dir, { recursive: true, force: true }));

function vigiarErros() {
  const erros: string[] = [];
  const onErro = (err: Error) => {
    erros.push(`${(err as NodeJS.ErrnoException).code ?? ""} ${err.message}`);
  };
  process.on("uncaughtException", onErro);
  return {
    erros,
    parar() {
      process.off("uncaughtException", onErro);
    },
  };
}

test("cancelamento destrói o arquivo e não lê o restante", async () => {
  const vigia = vigiarErros();
  try {
    const node = createReadStream(arquivo, { highWaterMark: 64 * 1024 });
    const reader = streamNodeParaWeb(node).getReader();
    const primeiro = await reader.read();
    assert.equal(primeiro.done, false);
    assert.ok((primeiro.value?.byteLength ?? 0) > 0);
    assert.ok((primeiro.value?.byteLength ?? 0) < TAMANHO);
    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(node.destroyed, true);
    assert.ok(node.bytesRead < statSync(arquivo).size);
    assert.deepEqual(vigia.erros, []);
  } finally {
    vigia.parar();
  }
});

test("dado atrasado depois do cancel não vira Controller is already closed", async () => {
  const vigia = vigiarErros();
  try {
    const node = new PassThrough();
    const reader = streamNodeParaWeb(node).getReader();
    node.write(Buffer.from("ok"));
    const primeiro = await reader.read();
    assert.equal(Buffer.from(primeiro.value ?? []).toString(), "ok");
    await reader.cancel();
    assert.equal(node.destroyed, true);
    node.emit("data", Buffer.from("atrasado"));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(vigia.erros, []);
  } finally {
    vigia.parar();
  }
});

test("abort no meio do pipe, com contrapressão, não deixa exceção solta", async () => {
  const vigia = vigiarErros();
  try {
    for (let i = 0; i < 8; i += 1) {
      const node = createReadStream(arquivo, { highWaterMark: 16 * 1024 });
      const web = streamNodeParaWeb(node);
      const ac = new AbortController();
      const writer = new WritableStream(
        {
          async write() {
            await new Promise((resolve) => setTimeout(resolve, 1));
          },
        },
        { highWaterMark: 1 },
      );
      setTimeout(() => ac.abort(), 5 + i);
      try {
        await web.pipeTo(writer, { signal: ac.signal });
      } catch {
        /* abort do consumidor */
      }
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(node.destroyed, true);
    }
    assert.deepEqual(vigia.erros, []);
    const inteiro = Buffer.from(await new Response(streamArquivo(arquivo)).arrayBuffer());
    assert.equal(inteiro.length, TAMANHO);
    assert.equal(inteiro[0], 7);
  } finally {
    vigia.parar();
  }
});
