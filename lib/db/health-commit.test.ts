import test from "node:test";
import assert from "node:assert/strict";
import * as health from "../../app/api/v1/health/route";

test("health mostra o commit curto quando RAILWAY_GIT_COMMIT_SHA existe", async () => {
  limparVariaveisCommit();
  process.env.RAILWAY_GIT_COMMIT_SHA = "289817fabcdef0123456789abcdef0123456789a";
  const j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "289817f");
  limparVariaveisCommit();
});

test("health mostra o commit curto quando SOURCE_COMMIT existe (Coolify)", async () => {
  limparVariaveisCommit();
  process.env.SOURCE_COMMIT = "abc1234567890abcdef1234567890abcdef1234";
  const j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "abc1234");
  limparVariaveisCommit();
});

test("health mostra o commit curto quando COMMIT_SHA existe", async () => {
  limparVariaveisCommit();
  process.env.COMMIT_SHA = "fedcba9876543210fedcba9876543210fedcba98";
  const j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "fedcba9");
  limparVariaveisCommit();
});

test("health prioriza RAILWAY_GIT_COMMIT_SHA sobre as demais", async () => {
  limparVariaveisCommit();
  process.env.RAILWAY_GIT_COMMIT_SHA = "111111fabcdef0123456789abcdef0123456789a";
  process.env.SOURCE_COMMIT = "222222fabcdef0123456789abcdef0123456789a";
  process.env.COMMIT_SHA = "333333fabcdef0123456789abcdef0123456789a";
  const j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "111111f");
  limparVariaveisCommit();
});

test("health usa SOURCE_COMMIT quando RAILWAY_GIT_COMMIT_SHA está ausente ou inválida", async () => {
  limparVariaveisCommit();
  process.env.RAILWAY_GIT_COMMIT_SHA = "não-é-sha";
  process.env.SOURCE_COMMIT = "444444fabcdef0123456789abcdef0123456789a";
  const j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "444444f");
  limparVariaveisCommit();
});

test("health usa COMMIT_SHA quando as anteriores estão ausentes ou inválidas", async () => {
  limparVariaveisCommit();
  process.env.RAILWAY_GIT_COMMIT_SHA = "";
  process.env.SOURCE_COMMIT = "inválido";
  process.env.COMMIT_SHA = "555555fabcdef0123456789abcdef0123456789a";
  const j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "555555f");
  limparVariaveisCommit();
});

test("health aceita SHA de 7 a 40 caracteres hexadecimais", async () => {
  limparVariaveisCommit();
  // SHA curto (7 caracteres)
  process.env.SOURCE_COMMIT = "abc1234";
  let j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "abc1234");
  
  // SHA médio (12 caracteres)
  process.env.SOURCE_COMMIT = "abc123456789";
  j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "abc1234");
  
  // SHA completo (40 caracteres)
  process.env.SOURCE_COMMIT = "1234567890abcdef1234567890abcdef12345678";
  j = await (await health.GET(new Request("http://local/api/v1/health"))).json();
  assert.equal(j.commit, "1234567");
  
  limparVariaveisCommit();
});

test("health devolve commit null sem variável ou com valor inválido", async () => {
  const ler = async () => (await (await health.GET(new Request("http://local/api/v1/health"))).json()).commit;
  
  limparVariaveisCommit();
  assert.equal(await ler(), null);
  
  process.env.RAILWAY_GIT_COMMIT_SHA = "não-é-sha";
  assert.equal(await ler(), null);
  
  process.env.SOURCE_COMMIT = "123";  // menos de 7 caracteres
  assert.equal(await ler(), null);
  
  process.env.COMMIT_SHA = "zyxwvu9";  // não é hexadecimal
  assert.equal(await ler(), null);
  
  limparVariaveisCommit();
});

function limparVariaveisCommit() {
  delete process.env.RAILWAY_GIT_COMMIT_SHA;
  delete process.env.SOURCE_COMMIT;
  delete process.env.COMMIT_SHA;
}
