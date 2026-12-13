// Parsers puros de decisão judicial para o módulo Alvará (100% puro, sem DOM)

import { formatarMoedaBr } from '@/core/utils/formatacao';

export interface ReferenciaDeposito {
  detectado: boolean;
  id: string;
  banco: string;
  contaJudicial: string;
}

export interface DetalhesValoresDecisao {
  inssReclamante: string;
  inssReclamada: string;
  honorariosPericiais: string[];
}

export interface ValoresExtraidosDecisao {
  credito: string;
  creditoPorDepositoSemValor: boolean;
  creditoOrigem: string;
  deposito: ReferenciaDeposito;
  contaJudicial: string;
  devolucaoReclamada: boolean;
  devolucaoReclamadaValor: string;
  devolucaoReclamadaDeposito: ReferenciaDeposito;
  transferenciaOutroProcesso: boolean;
  transferenciaOutroProcessoValor: string;
  transferenciaOutroProcessoDeposito: ReferenciaDeposito;
  transferenciaProcessoDestino: string;
  inss: string;
  impostoRenda: string;
  fgts: string;
  fgtsBanco: string;
  custas: string;
  honorariosAdvocaticios: string;
  honorariosAdvocaticiosAutor: string;
  honorariosAdvocaticiosReclamada: string;
  honorariosPericiais: string;
  peritoNome: string;
  creditoParcialDeposito: boolean;
  detalhes: DetalhesValoresDecisao;
}

export const REGEX_DECISAO_ALVARA = {
  depositoCreditoSemValor: [
    /(?:ante\s+o\s+)?dep[oó]sito\s+efetuado[\s\S]{0,500}?(?:libere-se|liber[eê]-se)\s+(?:ao|à|para\s+(?:o|a)|em\s+favor\s+(?:do|da))\s+(?:exequente|exequenta|reclamante|autora?|demandante)/i,
    /(?:libere-se|liber[eê]-se)\s+(?:ao|à|para\s+(?:o|a)|em\s+favor\s+(?:do|da))\s+(?:exequente|exequenta|reclamante|autora?|demandante)[\s\S]{0,180}?cr[eé]dito/i,
    /(?:libere-se|liber[eê]-se)\s+(?:o\s+valor\s+)?(?:ao|à|para\s+(?:o|a)|em\s+favor\s+(?:do|da))\s+(?:exequente|exequenta|reclamante|autora?|demandante)/i,
    /(?:libere-se|liber[eê]-se)\s+(?:o\s+)?cr[eé]dito\s+(?:ao|à|para\s+(?:o|a)|em\s+favor\s+(?:do|da))\s+(?:exequente|exequenta|reclamante|autora?|demandante)/i,
    /(?:libere-se|liber[eê]-se)\s+o\s+valor\s+ao\s+autor/i,
  ],

  credito: [
    /(?:libere-se|liber[eê]-se)\s+(?:ao|à|para\s+(?:o|a)|em\s+favor\s+(?:do|da))\s+(?:exequente|exequenta|reclamante|autora?|demandante)[\s\S]{0,100}?(?:cr[eé]dito|valor)[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
    /(?:libere-se|liber[eê]-se)\s+(?:o\s+valor\s+de\s+)?R\$\s*([\d.,]+)[\s\S]{0,100}?(?:ao|à|para\s+(?:o|a)|em\s+favor\s+(?:do|da))\s+(?:exequente|exequenta|reclamante|autora?|demandante)/i,
    /cr[eé]dito\s+(?:do|da)\s+(?:autor|autora|reclamante|exequente|demandante)[\s\S]{0,100}?R\$\s*([\d.,]+)/i,
    /cr[eé]dito[\s\S]{0,100}?R\$\s*([\d.,]+)/i,
  ],

  devolucaoReclamada: [
    /(?:devolu[cç][aã]o|devolva-se|restitui[cç][aã]o|libera[cç][aã]o)[\s\S]{0,180}?(?:à|a|para a)\s+reclamada/i,
    /dep[oó]sito\s+recursal[\s\S]{0,220}?(?:devolu[cç][aã]o|devolva-se|restitui[cç][aã]o)[\s\S]{0,180}?reclamada/i,
    /(?:devolu[cç][aã]o|devolva-se|restitui[cç][aã]o)[\s\S]{0,180}?dep[oó]sito\s+recursal/i,
  ],

  transferenciaOutroProcesso: [
    /transfer[eê]ncia[\s\S]{0,180}?(?:outro\s+processo|processo\s+de\s+destino)/i,
    /transfira-se[\s\S]{0,180}?(?:outro\s+processo|processo\s+de\s+destino)/i,
    /(?:novo\s+dep[oó]sito|dep[oó]sito)[\s\S]{0,180}?(?:em|para)\s+outro\s+processo/i,
    /transfira-se[\s\S]{0,180}?para\s+os\s+autos/i,
  ],

  inssNegativo:
    /(?:recolhimentos?\s+previdenci[aá]rios?|contribui[cç][õo]es?\s+previdenci[aá]rias?|inss)[\s\S]{0,120}?recolhid[oa]s?\s+(?:diretamente\s+)?em\s+guia\s+pr[oó]pria|recolhid[oa]s?\s+(?:diretamente\s+)?em\s+guia\s+pr[oó]pria/i,

  inssTotalDireto: [
    /(?:contribui[cç][õo]es\s+previdenci[aá]rias|inss|previd[eê]ncia)[\s\S]{0,300}?\(\s*total\s+de\s+R\$\s*([\d.,]+)\s*\)/i,
    /(?:contribui[cç][õo]es\s+previdenci[aá]rias|inss|previd[eê]ncia)[\s\S]{0,300}?total\s+(?:de\s+)?R\$\s*([\d.,]+)/i,
    /transfer[eê]ncia\s+de\s+valores\s+ao\s+[oó]rg[aã]o\s+competente[\s\S]{0,300}?total\s+(?:de\s+)?R\$\s*([\d.,]+)/i,
  ],

  inssReclamante: [
    /\(cota\s+do\s+reclamante\)[\s\S]{0,120}?R\$\s*([\d.,]+)/i,
    /inss[\s\S]{0,120}?reclamante[\s\S]{0,120}?R\$\s*([\d.,]+)/i,
  ],

  inssReclamada: [
    /cota[\s-]*parte\s+no\s+INSS[\s\S]{0,120}?R\$\s*([\d.,]+)/i,
    /inss[\s\S]{0,120}?reclamada[\s\S]{0,120}?R\$\s*([\d.,]+)/i,
  ],

  impostoRenda: [
    /R\$\s*(\d+(?:\.\d{3})*(?:,\d{1,2})?)(?:\s*\([^)]*\))?\s*,?\s*referente\s+a(?:o)?\s+(?:ir(?:rf)?\b|imposto\s+de\s+renda\b)/i,
    /(?:referente\s+a(?:o)?\s+)?(?:ir(?:rf)?\b|imposto\s+de\s+renda\b)\s*(?:,\s*)?(?:no\s+valor\s+de|no\s+importe\s+de|de|:)\s*R\$\s*(\d+(?:\.\d{3})*(?:,\d{1,2})?)/i,
  ],

  fgtsNegativo:
    /(?:fgts|fundo\s+de\s+garantia)[\s\S]{0,120}?recolhido\s+em\s+conta\s+vinculada|recolhido\s+em\s+conta\s+vinculada[\s\S]{0,120}?(?:fgts|fundo\s+de\s+garantia)/i,

  fgts: [
    /transfer[eê]ncia\s+do\s+valor\s+de\s+R\$\s*([\d.,]+)(?:(?!R\$)[\s\S]){0,80}?referente\s+ao\s+fgts/i,
    /R\$\s*([\d.,]+)(?:(?!R\$)[\s\S]){0,100}?referente\s+ao\s+fgts/i,
    /referente\s+ao\s+fgts(?:(?!R\$)[\s\S]){0,100}?R\$\s*([\d.,]+)/i,
    /(?:fgts|fundo\s+de\s+garantia)(?:(?!R\$)[\s\S]){0,120}?(?:no\s+valor\s+de|no\s+importe\s+de|de)?\s*R\$\s*([\d.,]+)/i,
  ],

  fgtsBanco:
    /(?:of[ií]cio\s+(?:ao|à|a)|oficie-se\s+(?:ao|à|a)|solicitando\s+a\s+transfer[eê]ncia[\s\S]{0,100}?(?:ao|à|a)|junto\s+(?:ao|à|a)|perante\s+(?:o|a)|no|na|ao|à|banco)\s+(Banco\s+do\s+Brasil|BB|Caixa\s+Econ[oô]mica\s+Federal|CEF|Caixa)/i,

  custas: [
    /custas\s+de\s*(?:\|\s*)?R\$\s*([\d.,]+)/i,
    /custas[\s\S]{0,100}?R\$\s*([\d.,]+)/i,
  ],

  honorariosAdvogadoAutor: [
    /(?:libere-se|liber[eê]-se)\s+(?:ao|à|para\s+(?:o|a))\s+patrono\s+(?:da\s+parte\s+)?(?:autora?|reclamante|exequente)\s+seus\s+honor[aá]rios[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
    /honor[aá]rios[\s\S]{0,100}?(?:ao|do)\s+patrono\s+(?:da\s+parte\s+)?(?:autora?|reclamante|exequente)[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
    /honor[aá]rios\s+advocat[ií]cios[\s\S]{0,100}?(?:ao|à|para\s+(?:o|a))\s+(?:autor|autora|reclamante|exequente)[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
  ],

  honorariosAdvogadoReclamada: [
    /(?:libere-se|liber[eê]-se)\s+(?:ao|à|para\s+(?:o|a))\s+patrono\s+(?:da\s+parte\s+)?(?:reclamada|executada|r[eé]u?)\s+seus\s+honor[aá]rios[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
    /honor[aá]rios[\s\S]{0,100}?(?:ao|do)\s+patrono\s+(?:da\s+parte\s+)?(?:reclamada|executada|r[eé]u?)[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
    /honor[aá]rios\s+advocat[ií]cios[\s\S]{0,100}?(?:ao|à|para\s+(?:o|a))\s+(?:reclamada|executada|r[eé]u)[\s\S]{0,80}?R\$\s*([\d.,]+)/i,
  ],

  honorariosAdvogadoGenerico: [
    /honor[aá]rios\s+advocat[ií]cios[\s\S]{0,150}?R\$\s*([\d.,]+)/i,
    /honor[aá]rios\s+sucumbenciais[\s\S]{0,150}?R\$\s*([\d.,]+)/i,
  ],

  honorariosPericiais: [
    /(?:libere-se|liber[eê]-se)\s+(?:ao|à|para\s+(?:o|a))\s+perit[oa][\s\S]{0,100}?seus\s+honor[aá]rios[\s\S]{0,80}?R\$\s*([\d.,]+)/gi,
    /honor[aá]rios\s+periciais[\s\S]{0,180}?R\$\s*([\d.,]+)/gi,
    /honor[aá]rios\s+(?:periciais\s+)?t[eé]cnicos[\s\S]{0,120}?R\$\s*([\d.,]+)/gi,
    /honor[aá]rios\s+m[eé]dicos[\s\S]{0,120}?R\$\s*([\d.,]+)/gi,
    /honor[aá]rios\s+(?:periciais\s+)?cont[aá]beis[\s\S]{0,120}?R\$\s*([\d.,]+)/gi,
  ],

  peritoNome: [
    /(?:libere-se|liber[eê]-se)\s+(?:ao|à|para\s+(?:o|a))\s+perit[oa](?:\s+(?:cont[aá]bil|m[eé]dic[oa]|t[eé]cnic[oa]|grafot[eé]cnic[oa]|do\s+ju[ií]zo))?\s+([A-ZÀ-ÿ][a-zà-ÿ]+(?:\s+(?:de|da|do|das|dos|[A-ZÀ-ÿ][a-zà-ÿ]+))*?)(?=\s+seus\s+honor[aá]rios|\s*,|\s*$)/i,
    /honor[aá]rios\s+periciais[\s\S]{0,240}?(?:em favor de|para o perito|para a perita|para)\s+([A-ZÀ-ÿ][a-zà-ÿ]+(?:\s+(?:de|da|do|das|dos|[A-ZÀ-ÿ][a-zà-ÿ]+)){1,5})/i,
    /(?:perito|perita|perícia)[\s\S]{0,160}?nome\s*:?\s*([A-ZÀ-ÿ][a-zà-ÿ]+(?:\s+[A-ZÀ-ÿ][a-zà-ÿ]+){1,5})/i,
  ],

  contaJudicial: [
    /conta\s+judicial\s*(?:n[º°o.]*\s*)?[:\-]?\s*(\d{5,20}(?:-\d)?)/i,
    /guia\s+(?:de\s+dep[oó]sito\s+)?(?:n[º°o.]*\s*)?[:\-]?\s*(\d{5,20}(?:-\d)?)/i,
  ],
} as const;

export function normalizarTextoDecisao(texto: unknown): string {
  return String(texto ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function parseMoedaBrl(valor: unknown): number {
  if (valor === null || valor === undefined) return 0;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;

  let texto = String(valor)
    .replace(/R\$\s*/gi, '')
    .replace(/\s/g, '')
    .trim();

  if (!texto) return 0;

  // Remove pontuação final acidental (ex.: "1.500,00." no fim de frase)
  texto = texto.replace(/[.,]+$/, '');
  texto = texto.replace(/\./g, '').replace(',', '.');

  const num = Number.parseFloat(texto);
  return Number.isFinite(num) ? num : 0;
}

export function formatarMoedaBrl(valor: number | string): string {
  const num = typeof valor === 'number' ? valor : parseMoedaBrl(valor);
  return formatarMoedaBr(num, false);
}

export function formatarMoedaComSimbolo(valor: number | string): string {
  const num = typeof valor === 'number' ? valor : parseMoedaBrl(valor);
  return formatarMoedaBr(num, true);
}

function firstMatch(texto: string, patterns: readonly RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = texto.match(pattern);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return null;
}

function allMatches(texto: string, patterns: readonly RegExp[]): string[] {
  const resultado: string[] = [];
  for (const pattern of patterns) {
    const regex = new RegExp(pattern.source, pattern.flags);
    let match: RegExpExecArray | null;
    while ((match = regex.exec(texto)) !== null) {
      if (match[1]) {
        resultado.push(match[1].trim());
      }
      if (!regex.global) break;
    }
  }
  return resultado;
}

function detectarPrimeiroPadrao(texto: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(texto);
  });
}

function extrairValorGenerico(texto: string, limite = 220): string {
  const match = texto.match(new RegExp(`R\\$\\s*([\\d.,]+)[\\s\\S]{0,${limite}}`, 'i'));
  return match?.[1] ? match[1].trim() : '';
}

function criarReferenciaVazia(): ReferenciaDeposito {
  return {
    detectado: false,
    id: '',
    banco: '',
    contaJudicial: '',
  };
}

export function extrairContaJudicial(texto: string): string {
  return firstMatch(texto, REGEX_DECISAO_ALVARA.contaJudicial) ?? '';
}

function extrairBancoAposId(trecho: string): string {
  const conhecido = trecho.match(
    /#\s*id\s*:\s*\[?\s*\w+\s*\]?\s*-\s*(Banco\s+do\s+Brasil|Caixa\s+Econ[oô]mica\s+Federal|BB|CEF|Caixa|Santander|Ita[uú]|Bradesco)\b/i,
  );
  if (conhecido?.[1]) {
    return conhecido[1].trim();
  }
  const generico = trecho.match(
    /#\s*id\s*:\s*\[?\s*\w+\s*\]?\s*-\s*([A-Za-zÀ-ÿ0-9._-]+(?:\s+[A-Za-zÀ-ÿ0-9._-]+){0,2}?)(?=\s+(?:na|no|em|para|conta|guia|parcela|com|de)\b|[),.;\n]|$)/i,
  );
  return generico?.[1] ? generico[1].trim() : '';
}

export function extrairReferenciaDeposito(texto: string): ReferenciaDeposito {
  const match = texto.match(/dep[oó]sito\s+efetuado[\s\S]{0,120}?#\s*id\s*:\s*\[?\s*(\w+)\s*\]?/i);
  const contaJudicial = extrairContaJudicial(texto);

  if (!match || match.index === undefined) {
    return {
      detectado: Boolean(contaJudicial),
      id: '',
      banco: '',
      contaJudicial,
    };
  }

  const trecho = texto.slice(match.index, match.index + match[0].length + 60);

  return {
    detectado: true,
    id: match[1] ?? '',
    banco: extrairBancoAposId(trecho),
    contaJudicial,
  };
}

export function extrairIdDepositoRelacionado(texto: string): ReferenciaDeposito {
  const deposito = extrairReferenciaDeposito(texto);
  if (deposito.detectado && deposito.id) {
    return deposito;
  }

  const match = texto.match(/(?:dep[oó]sito|guia|parcela|extrato)[\s\S]{0,100}?#\s*id\s*:\s*\[?\s*(\w+)\s*\]?/i);
  const contaJudicial = deposito.contaJudicial || extrairContaJudicial(texto);

  if (!match || match.index === undefined) {
    return {
      detectado: Boolean(contaJudicial),
      id: '',
      banco: '',
      contaJudicial,
    };
  }

  const trecho = texto.slice(match.index, match.index + match[0].length + 60);

  return {
    detectado: true,
    id: match[1] ?? '',
    banco: extrairBancoAposId(trecho),
    contaJudicial,
  };
}

export function extrairProcessoDestino(texto: string): string {
  const match = texto.match(
    /(?:processo\s+de\s+destino|outro\s+processo|para\s+os\s+autos)[\s\S]{0,100}?(\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4})/i,
  );
  return match?.[1] ?? '';
}

/**
 * Extrai valores monetários, verbas (crédito, INSS, IR, FGTS, custas, honorários)
 * e referências de depósito/guia/conta judicial do texto de uma decisão.
 */
export function extrairValoresDecisao(textoBruto: string): ValoresExtraidosDecisao {
  const texto = normalizarTextoDecisao(textoBruto);

  const credito = firstMatch(texto, REGEX_DECISAO_ALVARA.credito);
  const creditoPorDepositoSemValor = detectarPrimeiroPadrao(
    texto,
    REGEX_DECISAO_ALVARA.depositoCreditoSemValor,
  );
  const depositoCredito = extrairIdDepositoRelacionado(texto);
  const contaJudicial = depositoCredito.contaJudicial || extrairContaJudicial(texto);

  const devolucaoReclamada = detectarPrimeiroPadrao(texto, REGEX_DECISAO_ALVARA.devolucaoReclamada);
  const transferenciaOutroProcesso = detectarPrimeiroPadrao(
    texto,
    REGEX_DECISAO_ALVARA.transferenciaOutroProcesso,
  );

  // INSS: se recolhido diretamente em guia própria, não registrar.
  let inssTotal = 0;
  const inssNegativo = REGEX_DECISAO_ALVARA.inssNegativo.test(texto);
  let inssReclamante = '';
  let inssReclamada = '';

  if (!inssNegativo) {
    const inssTotalDireto = firstMatch(texto, REGEX_DECISAO_ALVARA.inssTotalDireto);
    if (inssTotalDireto) {
      inssTotal = parseMoedaBrl(inssTotalDireto);
    } else {
      inssReclamante = firstMatch(texto, REGEX_DECISAO_ALVARA.inssReclamante) ?? '';
      inssReclamada = firstMatch(texto, REGEX_DECISAO_ALVARA.inssReclamada) ?? '';
      inssTotal = parseMoedaBrl(inssReclamante) + parseMoedaBrl(inssReclamada);
    }
  }

  // FGTS: se recolhido em conta vinculada, não registrar.
  let fgtsValor = '';
  let fgtsBanco = '';
  const fgtsNegativo = REGEX_DECISAO_ALVARA.fgtsNegativo.test(texto);

  if (!fgtsNegativo) {
    const fgtsMatch = firstMatch(texto, REGEX_DECISAO_ALVARA.fgts);
    if (fgtsMatch) {
      fgtsValor = formatarMoedaBrl(fgtsMatch);
      const bancoMatch = texto.match(REGEX_DECISAO_ALVARA.fgtsBanco);
      const bancoRaw = bancoMatch?.[1] ?? '';
      if (/brasil|bb/i.test(bancoRaw)) {
        fgtsBanco = 'Banco do Brasil';
      } else if (/caixa|cef/i.test(bancoRaw)) {
        fgtsBanco = 'CEF';
      } else {
        fgtsBanco = 'Banco do Brasil';
      }
    }
  }

  const impostoRenda = firstMatch(texto, REGEX_DECISAO_ALVARA.impostoRenda);
  const custas = firstMatch(texto, REGEX_DECISAO_ALVARA.custas);

  // Honorários advocatícios: distingue autor vs reclamada
  const honAdvAutor = firstMatch(texto, REGEX_DECISAO_ALVARA.honorariosAdvogadoAutor);
  const honAdvReclamada = firstMatch(texto, REGEX_DECISAO_ALVARA.honorariosAdvogadoReclamada);
  const honAdvGenerico = firstMatch(texto, REGEX_DECISAO_ALVARA.honorariosAdvogadoGenerico);

  let honorariosAdvocaticiosAutor = honAdvAutor ?? '';
  const honorariosAdvocaticiosReclamada = honAdvReclamada ?? '';

  if (!honorariosAdvocaticiosAutor && !honorariosAdvocaticiosReclamada && honAdvGenerico) {
    honorariosAdvocaticiosAutor = honAdvGenerico;
  }

  const honorariosPericiaisValores = allMatches(texto, REGEX_DECISAO_ALVARA.honorariosPericiais);
  const honorariosPericiaisTotal = honorariosPericiaisValores.reduce(
    (total, valor) => total + parseMoedaBrl(valor),
    0,
  );

  const valorDevolucao = devolucaoReclamada
    ? firstMatch(texto, REGEX_DECISAO_ALVARA.credito) ?? extrairValorGenerico(texto)
    : '';

  const valorTransferencia = transferenciaOutroProcesso ? extrairValorGenerico(texto) : '';

  const peritoNomeRaw = firstMatch(texto, REGEX_DECISAO_ALVARA.peritoNome) ?? '';
  const peritoNome = peritoNomeRaw
    .replace(/\s+seus\s+honor[aá]rios.*$/i, '')
    .trim()
    .replace(/\s+(?:em|para|de|do|da|dos|das|a|o|e)$/i, '')
    .trim();

  return {
    credito: credito ? formatarMoedaBrl(credito) : '',
    creditoPorDepositoSemValor,
    creditoOrigem: creditoPorDepositoSemValor
      ? 'Depósito identificado sem valor monetário'
      : credito
        ? 'Valor monetário identificado na decisão'
        : '',
    deposito: depositoCredito,
    contaJudicial,
    devolucaoReclamada,
    devolucaoReclamadaValor: valorDevolucao ? formatarMoedaBrl(valorDevolucao) : '',
    devolucaoReclamadaDeposito: devolucaoReclamada ? depositoCredito : criarReferenciaVazia(),
    transferenciaOutroProcesso,
    transferenciaOutroProcessoValor: valorTransferencia ? formatarMoedaBrl(valorTransferencia) : '',
    transferenciaOutroProcessoDeposito: transferenciaOutroProcesso
      ? depositoCredito
      : criarReferenciaVazia(),
    transferenciaProcessoDestino: transferenciaOutroProcesso ? extrairProcessoDestino(texto) : '',
    inss: inssTotal > 0 ? formatarMoedaBrl(inssTotal) : '',
    impostoRenda: impostoRenda ? formatarMoedaBrl(impostoRenda) : '',
    fgts: fgtsValor,
    fgtsBanco,
    custas: custas ? formatarMoedaBrl(custas) : '',
    honorariosAdvocaticios: honorariosAdvocaticiosAutor
      ? formatarMoedaBrl(honorariosAdvocaticiosAutor)
      : '',
    honorariosAdvocaticiosAutor: honorariosAdvocaticiosAutor
      ? formatarMoedaBrl(honorariosAdvocaticiosAutor)
      : '',
    honorariosAdvocaticiosReclamada: honorariosAdvocaticiosReclamada
      ? formatarMoedaBrl(honorariosAdvocaticiosReclamada)
      : '',
    honorariosPericiais:
      honorariosPericiaisTotal > 0 ? formatarMoedaBrl(honorariosPericiaisTotal) : '',
    peritoNome,
    creditoParcialDeposito: /parte\s+de\s+(?:seu|meu)\s+cr[eé]dito/i.test(texto),
    detalhes: {
      inssReclamante,
      inssReclamada,
      honorariosPericiais: honorariosPericiaisValores,
    },
  };
}
