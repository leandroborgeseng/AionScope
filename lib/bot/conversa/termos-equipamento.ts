/**
 * Nomes de equipamento e termos de corretiva da triagem.
 * Lista versionada no repositório. Não lê variável de ambiente.
 * Cada termo casa por palavra inteira, sem acento e sem caixa.
 */
export const TERMOS_EQUIPAMENTO = [
  "bomba de infusao",
  "bomba de seringa",
  "desfibrilador",
  "cardioversor",
  "monitor",
  "monitor multiparametro",
  "ventilador",
  "ventilador mecanico",
  "oximetro",
  "eletrocardiografo",
  "incubadora",
  "berco aquecido",
  "autoclave",
  "bisturi",
  "foco cirurgico",
  "aparelho de anestesia",
  "carrinho de emergencia",
  "aspirador",
  "umidificador",
  "fototerapia",
  "eletrocauterio",
  "ultrassom",
  "tomografo",
  "ressonancia",
  "marcapasso",
  "respirador",
  "cama eletrica",
  "raio-x",
  "raio x",
  "balanca",
] as const;

/** Só contam junto de equipamento, setor do usuário, TAG ou OS. */
export const TERMOS_CORRETIVA = [
  "parou",
  "quebrou",
  "defeito",
  "chamado",
  "conserto",
  "nao sobe",
  "nao liga",
  "tecnico",
] as const;

/** Estes, com o setor já no cadastro, bastam como contexto. */
export const TERMOS_CORRETIVA_CADASTRO = ["nao sobe", "nao liga", "tecnico"] as const;
