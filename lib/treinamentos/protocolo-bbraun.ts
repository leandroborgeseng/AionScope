import { existsSync } from "fs";
import path from "path";

export const NOME_PDF_PROTOCOLO_BBRAUN_INFUSOMAT = "BBraun-Infusomat-compactplus-TSC.pdf";

/**
 * PDF versionado em data/protocolos (o Dockerfile copia data/ para a imagem).
 * TREINAMENTOS_PROTOCOLO_BBRAUN_PATH só para testes.
 */
export function caminhoProtocoloBbraunInfusomat() {
  const env = process.env.TREINAMENTOS_PROTOCOLO_BBRAUN_PATH?.trim();
  if (env) return env;
  return path.join(
    /* turbopackIgnore: true */ process.cwd(),
    "data",
    "protocolos",
    NOME_PDF_PROTOCOLO_BBRAUN_INFUSOMAT,
  );
}

export function protocoloBbraunInfusomatExiste() {
  return existsSync(/* turbopackIgnore: true */ caminhoProtocoloBbraunInfusomat());
}
