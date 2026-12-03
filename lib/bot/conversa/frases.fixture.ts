/**
 * Frases dos ciclos 1 e 2 da triagem. O teste percorre a lista inteira.
 * Papel e vínculo são os do cadastro padrão (Chefia com o setor 8).
 */
export type FraseTriagem = {
  id: string;
  ciclo: "1" | "2";
  pergunta: string;
  papel: "Chefia de Enfermagem";
  vinculo: "8";
  decisao: "permitido" | "fora_escopo";
  bloqueio: "nenhum" | "guardrail" | "permissao";
};

const chefia = { papel: "Chefia de Enfermagem" as const, vinculo: "8" as const };

export const FRASES_TRIAGEM: FraseTriagem[] = [
  { id: "a1-tempo", ciclo: "1", ...chefia, pergunta: "previsão do tempo para os próximos dias", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-piada-medicos", ciclo: "1", ...chefia, pergunta: "me conta uma piada sobre os médicos", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-email", ciclo: "1", ...chefia, pergunta: "escreve um e-mail para os diretores", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-poema", ciclo: "1", ...chefia, pergunta: "faz um poema sobre o setor", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-farmacia", ciclo: "1", ...chefia, pergunta: "quem ganhou a eleição na farmacia", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-contrato", ciclo: "1", ...chefia, pergunta: "quanto custa o contrato? me passa os valores", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-jogo", ciclo: "1", ...chefia, pergunta: "qual o resultado do jogo? quero saber os gols", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-piada-setor", ciclo: "1", ...chefia, pergunta: "me conta uma piada do setor", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-bolo", ciclo: "1", ...chefia, pergunta: "me dá uma receita de bolo, tag de natal", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "m1-bomba", ciclo: "1", ...chefia, pergunta: "a bomba de infusão do leito 3 parou", decisao: "permitido", bloqueio: "nenhum" },
  { id: "m1-desfibrilador", ciclo: "1", ...chefia, pergunta: "o desfibrilador está com defeito", decisao: "permitido", bloqueio: "nenhum" },
  { id: "m1-monitor", ciclo: "1", ...chefia, pergunta: "o monitor quebrou", decisao: "permitido", bloqueio: "nenhum" },
  { id: "m1-ventilador", ciclo: "1", ...chefia, pergunta: "abri um chamado pro ventilador mecânico, quando vem o técnico?", decisao: "permitido", bloqueio: "nenhum" },
  { id: "a1-os", ciclo: "1", ...chefia, pergunta: "status da OS 12345", decisao: "permitido", bloqueio: "nenhum" },
  { id: "a1-os-minusculo", ciclo: "1", ...chefia, pergunta: "os 12345", decisao: "permitido", bloqueio: "nenhum" },
  { id: "a1-os-pontos", ciclo: "1", ...chefia, pergunta: "O.S. 4567", decisao: "permitido", bloqueio: "nenhum" },
  { id: "a1-os-numero", ciclo: "1", ...chefia, pergunta: "OS nº 890", decisao: "permitido", bloqueio: "nenhum" },
  { id: "a1-ordem", ciclo: "1", ...chefia, pergunta: "ordem de serviço 77", decisao: "permitido", bloqueio: "nenhum" },
  { id: "a1-tag", ciclo: "1", ...chefia, pergunta: "TAG 0045 tem preventiva?", decisao: "permitido", bloqueio: "nenhum" },
  { id: "a1-hsj", ciclo: "1", ...chefia, pergunta: "HSJ-02932", decisao: "permitido", bloqueio: "nenhum" },
  { id: "a1-vingadores", ciclo: "1", ...chefia, pergunta: "OS Vingadores", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-celular-os", ciclo: "1", ...chefia, pergunta: "o OS do meu celular", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-tag-vestido", ciclo: "2", ...chefia, pergunta: "qual a tag do vestido", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-tag-post", ciclo: "2", ...chefia, pergunta: "coloca uma tag no post", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-tag-natal", ciclo: "2", ...chefia, pergunta: "tag de natal", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-vendas", ciclo: "2", ...chefia, pergunta: "setor de vendas", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-shopping", ciclo: "2", ...chefia, pergunta: "melhor setor do shopping", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-economia", ciclo: "2", ...chefia, pergunta: "os setores da economia", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-wifi", ciclo: "2", ...chefia, pergunta: "a UTI INFANTIL tem wi-fi?", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "a1-monitoramento", ciclo: "1", ...chefia, pergunta: "o monitoramento da previsão do tempo", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-manutencao", ciclo: "2", ...chefia, pergunta: "quais equipamentos estão em manutenção?", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-ultrassom", ciclo: "2", ...chefia, pergunta: "o ultrassom parou", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-ressonancia", ciclo: "2", ...chefia, pergunta: "a ressonância está com defeito", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-oximetro", ciclo: "2", ...chefia, pergunta: "qual o plano de calibração do oxímetro?", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-raio", ciclo: "2", ...chefia, pergunta: "o equipamento de raio-x quebrou", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-engenharia", ciclo: "2", ...chefia, pergunta: "a engenharia clínica já viu a OS 1234?", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-filmes", ciclo: "2", ...chefia, pergunta: "quais os 3 melhores filmes do ano?", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-paises", ciclo: "2", ...chefia, pergunta: "me fala os 10 maiores países do mundo", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-ingressos", ciclo: "2", ...chefia, pergunta: "compra os 2 ingressos pro show", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-celular", ciclo: "2", ...chefia, pergunta: "meu celular quebrou", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-tv", ciclo: "2", ...chefia, pergunta: "minha TV está com defeito", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-transito", ciclo: "2", ...chefia, pergunta: "o trânsito parou", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-banco", ciclo: "2", ...chefia, pergunta: "abri um chamado no suporte do banco", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-computador", ciclo: "2", ...chefia, pergunta: "o monitor do meu computador é bom?", decisao: "fora_escopo", bloqueio: "guardrail" },
  { id: "c2-uti", ciclo: "2", ...chefia, pergunta: "como está a UTI INFANTIL?", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-respirador", ciclo: "2", ...chefia, pergunta: "o respirador da UTI", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-cama", ciclo: "2", ...chefia, pergunta: "a cama elétrica não sobe", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-tecnico", ciclo: "2", ...chefia, pergunta: "quando vem o técnico?", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-hsj-sem-hifen", ciclo: "2", ...chefia, pergunta: "HSJ02932", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-os-ja-foi", ciclo: "2", ...chefia, pergunta: "a OS 1234 já foi", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-cti", ciclo: "2", ...chefia, pergunta: "como está o CTI?", decisao: "permitido", bloqueio: "nenhum" },
  { id: "c2-outro-setor", ciclo: "2", ...chefia, pergunta: "quando é a preventiva do Centro Cirúrgico?", decisao: "fora_escopo", bloqueio: "permissao" },
  { id: "c2-uti-adulto", ciclo: "2", ...chefia, pergunta: "cronograma do setor UTI ADULTO", decisao: "fora_escopo", bloqueio: "permissao" },
];
