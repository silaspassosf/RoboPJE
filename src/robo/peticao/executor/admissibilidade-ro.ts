import type { TimelineItem } from '@/pje-api/processo';
import { normPeticao, type ContextoPeticao } from '../regras';
import { tipoAtoJudicialDoc } from './tipos';

const RE_ADMISSIBILIDADE_RO_REF =
  /\b(?:recursos?\s+ordinarios?|recursos?\s+interpostos?|recurso\s+adesivo|apelo|recurso\s+d[oa]s?\s+(?:reclamante|reclamad[ao]s?|autor|re[us]?))\b/;
const RE_ADMISSIBILIDADE_RO_ACAO =
  /\b(?:processo\s+os?\s+recursos?|prossiga-?se\s+os?\s+recursos?|recebo\s+os?\s+recursos?|recebidos?\s+os?\s+recursos?|admito\s+os?\s+recursos?|defiro\s+o\s+processamento|preenchidos\s+os\s+pressupostos|intime(?:m)?-?se[^.;\n]{0,100}contrarrazoes|contrarrazoes\s+no\s+prazo\s+legal|prazo\s+legal\s+para\s+contrarrazoes|para\s+(?:apresentacao\s+de\s+|apresentarem\s+|oferecerem\s+|oferecimento\s+de\s+)?contrarrazoes|subam\s+os\s+autos|remetam-?se\s+os\s+autos\s+ao\s+e\.?\s*trt)\b/;
const RE_RO_ADM_AMBAS =
  /\b(?:recursos?\s+(?:ordinarios?\s+)?(?:interpostos?\s+)?pelas\s+partes|ambas\s+as\s+partes|contrarrazoes\s+reciprocas|intimem-?se\s+as\s+partes\s+para\s+(?:apresentacao\s+de\s+|apresentarem\s+|apresentar\s+|oferecerem\s+)?contrarrazoes|partes\s+para\s+contrarrazoes|recursos?\s+(?:ordinarios?\s+)?(?:interpostos?\s+)?pel[oa]\s+(?:reclamante|autor|autora)\s+e\s+pel[ao]s?\s+(?:reclamad[ao]s?|re[us]?)|recursos?\s+(?:ordinarios?\s+)?(?:interpostos?\s+)?pel[ao]s?\s+(?:reclamad[ao]s?|re[us]?)\s+e\s+pel[oa]\s+(?:reclamante|autor|autora)|recursos?\s+(?:ordinarios?\s+)?d[oa]\s+(?:reclamante|autor|autora)\s+e\s+d[ao]s?\s+(?:reclamad[ao]s?|re[us]?)|recursos?\s+(?:ordinarios?\s+)?d[ao]s?\s+(?:reclamad[ao]s?|re[us]?)\s+e\s+d[oa]\s+(?:reclamante|autor|autora)|recurso\s+ordinario[^.;\n]{0,60}recurso\s+adesivo)\b/;
const RE_RO_ADM_RCTE =
  /\b(?:recurso\s+(?:ordinario\s+)?(?:interposto\s+)?pel[oa]\s+(?:parte\s+)?(?:reclamante|autor|autora)\b|recurso\s+(?:ordinario\s+)?d[oa]\s+(?:parte\s+)?(?:reclamante|autor|autora)\b|intime(?:m)?-?se\s+(?:a|as|o|os)\s+(?:parte\s+)?(?:reclamad[ao]s?|reus?|res|re|demandad[ao]s?)\b[^.;\n]{0,90}contrarrazoes|contrarrazoes\s+pel[ao]s?\s+(?:reclamad[ao]s?|reus?|res|re)\b)/;
const RE_RO_ADM_RCDA =
  /\b(?:recurso\s+(?:ordinario\s+)?(?:interposto\s+)?pel[ao]s?\s+(?:parte\s+)?(?:reclamad[ao]s?|reus?|res|re|demandad[ao]s?)\b|recurso\s+(?:ordinario\s+)?d[ao]s?\s+(?:parte\s+)?(?:reclamad[ao]s?|reus?|res|re)\b|intime-?se\s+(?:o|a)\s+(?:parte\s+)?(?:reclamante|autor|autora)\b[^.;\n]{0,90}contrarrazoes|contrarrazoes\s+pel[oa]\s+(?:reclamante|autor|autora)\b)/;
const RE_DOC_CONTRARRAZOES_TL = /contra(?:r|[-\s])razoes/;

export type TipoAdmissibilidadeRo = 'rcte' | 'rcda' | 'ambas' | 'indeterminado';

export function classificarDecisaoAdmissibilidadeRo(texto: string): TipoAdmissibilidadeRo | null {
  if (!texto) return null;
  const norm = normPeticao(texto);
  if (!RE_ADMISSIBILIDADE_RO_REF.test(norm) || !RE_ADMISSIBILIDADE_RO_ACAO.test(norm)) {
    return null;
  }
  if (RE_RO_ADM_AMBAS.test(norm)) return 'ambas';
  const temRcte = RE_RO_ADM_RCTE.test(norm);
  const temRcda = RE_RO_ADM_RCDA.test(norm);
  if (temRcte && temRcda) return 'ambas';
  if (temRcte) return 'rcte';
  if (temRcda) return 'rcda';
  return 'indeterminado';
}

export async function avaliarContrarrazoesProntaRemessa(
  _idProcesso: number,
  docs: readonly TimelineItem[],
  ctx: ContextoPeticao,
  lerTextoDoc: (idDoc: number) => Promise<string>,
  maxAtos = 8,
): Promise<boolean> {
  // 1) Exige pelo menos uma sentença na timeline
  let temSentenca = false;
  let idSentencaMaisRecente = 0;
  for (const d of docs) {
    const tipoD = normPeticao(String(d?.tipo ?? d?.tipoDocumento ?? ''));
    if (tipoD.includes('sentenca')) {
      temSentenca = true;
      const idD = Number(d?.id ?? d?.idDocumento ?? 0);
      if (idD > idSentencaMaisRecente) idSentencaMaisRecente = idD;
    }
  }
  if (!temSentenca) return false;

  // 2) Procura decisão/despacho anterior até achar a decisão de admissibilidade do RO
  const atosCand = docs
    .filter((d) => {
      const ta = tipoAtoJudicialDoc(d);
      return ta === 'decisao' || ta === 'despacho';
    })
    .slice(0, maxAtos);

  let idDecAdm = 0;
  let tipoRo: TipoAdmissibilidadeRo | null = null;
  for (const ato of atosCand) {
    const idD = Number(ato?.id ?? ato?.idDocumento ?? 0);
    if (!idD) continue;
    if (idSentencaMaisRecente > 0 && idD < idSentencaMaisRecente) break;
    const txt = await lerTextoDoc(idD).catch(() => '');
    const cls = classificarDecisaoAdmissibilidadeRo(txt);
    if (cls) {
      idDecAdm = idD;
      tipoRo = cls;
      break;
    }
  }
  if (!idDecAdm || !tipoRo) return false;

  // Fallback se a decisão for genérica: infere pelos ROs entre a sentença e a decisão
  if (tipoRo === 'indeterminado') {
    let roAtivo = false;
    let roPassivo = false;
    for (const d of docs) {
      const idD = Number(d?.id ?? d?.idDocumento ?? 0);
      if (!idD || idD >= idDecAdm) continue;
      if (idSentencaMaisRecente > 0 && idD < idSentencaMaisRecente) continue;
      const rotulo = normPeticao(`${d?.tipo ?? d?.tipoDocumento ?? ''} ${d?.titulo ?? ''}`);
      if (rotulo.includes('recurso ordinario') && !RE_DOC_CONTRARRAZOES_TL.test(rotulo)) {
        const pDoc = normPeticao(String(d?.tipoPolo ?? d?.polo ?? ''));
        if (pDoc.includes('ativ') || pDoc === 'a') roAtivo = true;
        else if (pDoc.includes('passiv') || pDoc === 'p') roPassivo = true;
      }
    }
    if (roAtivo && roPassivo) tipoRo = 'ambas';
    else if (roAtivo) tipoRo = 'rcte';
    else if (roPassivo) tipoRo = 'rcda';
    else return false;
  }

  // 3) Mapeia reclamadas habilitadas (com advogado OU PJDP)
  const reusLista = Array.isArray(ctx.partes?.reus) ? (ctx.partes?.reus as Array<Record<string, unknown>>) : [];
  const termosPjdp = [
    'procuradoria', 'fazenda publica', 'municipio', 'prefeitura', 'estado de ',
    'uniao', 'inss', 'autarquia', 'fundacao publica', 'universidade publica',
    'hospital das clinicas', 'fazenda do estado',
  ];
  const reusHab: Array<{ idx: number; nome: string; advs: string[]; pjdp: boolean }> = [];
  reusLista.forEach((r, idx) => {
    const advsRaw = (r.representantes ?? r.advogados ?? []) as Array<Record<string, unknown>>;
    const advs = Array.isArray(advsRaw)
      ? advsRaw.map((a) => normPeticao(a?.nome ?? a?.nomeAdvogado ?? '')).filter(Boolean)
      : [];
    const nomeR = normPeticao(r.nome ?? r.nomeParte ?? '');
    const tipoR = normPeticao(r.tipo ?? r.tipoPessoa ?? '');
    const pjdp =
      tipoR.includes('direito publico') ||
      tipoR.includes('ente publico') ||
      termosPjdp.some((t) => nomeR.includes(t));
    if (advs.length > 0 || pjdp) {
      reusHab.push({ idx, nome: nomeR, advs, pjdp });
    }
  });

  const reusComCr = new Set<number>();
  let temCrRcte = false;
  let temCrPassivoDoc = false;

  const marcarReuPorAutor = (autorBruto: unknown) => {
    const aNorm = normPeticao(autorBruto ?? '');
    if (!aNorm) return;
    for (const r of reusHab) {
      if (
        r.advs.some((adv) => aNorm === adv || (adv.length >= 6 && (aNorm.includes(adv) || adv.includes(aNorm)))) ||
        (r.pjdp && /procurador|advogado da uniao|fazenda|municipio|estado/.test(aNorm)) ||
        (r.nome && r.nome.length >= 5 && aNorm.includes(r.nome))
      ) {
        reusComCr.add(r.idx);
      }
    }
  };

  const poloAtualNorm = normPeticao(ctx.polo ?? ctx.tipoPolo ?? '');
  if (poloAtualNorm.includes('ativ') || poloAtualNorm === 'a') {
    temCrRcte = true;
  } else if (poloAtualNorm.includes('passiv') || poloAtualNorm === 'p') {
    temCrPassivoDoc = true;
    marcarReuPorAutor(ctx.assinante);
  }

  for (const d of docs) {
    const idD = Number(d?.id ?? d?.idDocumento ?? 0);
    if (idD > 0 && idD <= idDecAdm) continue;
    const tipoD = normPeticao(String(d?.tipo ?? d?.tipoDocumento ?? ''));
    if (/^(?:despacho|decisao|sentenca|certidao|intimacao|notificacao|ata)/.test(tipoD)) continue;
    const dRec = d as unknown as Record<string, unknown>;
    const rotuloD = normPeticao(`${tipoD} ${d?.titulo ?? ''} ${dRec.descricao ?? ''}`);
    if (!RE_DOC_CONTRARRAZOES_TL.test(rotuloD)) continue;
    const poloD = normPeticao(String(d?.tipoPolo ?? d?.polo ?? ''));
    if (poloD.includes('ativ') || poloD === 'a') {
      temCrRcte = true;
    } else if (poloD.includes('passiv') || poloD === 'p') {
      temCrPassivoDoc = true;
      marcarReuPorAutor(dRec.nomeUsuario ?? dRec.nomeSignatario ?? dRec.usuarioCriacao ?? dRec.autor ?? '');
    }
  }

  if (reusHab.length === 1 && temCrPassivoDoc && reusComCr.size === 0) {
    reusComCr.add(reusHab[0]!.idx);
  }

  const todasRcdasCr = reusHab.length > 0 && reusComCr.size >= reusHab.length;
  if (tipoRo === 'rcte') return todasRcdasCr;
  if (tipoRo === 'rcda') return temCrRcte;
  return temCrRcte && todasRcdasCr;
}

