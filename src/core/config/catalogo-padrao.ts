import { GrupoAcoes } from '@/core/config/acoes-schema';
import { detectarRegionalAtual } from '@/core/config/regionais';
import { storage } from '@/core/storage/store';

export const CHAVE_CATALOGO_USUARIO = 'robopje_catalogo_usuario_v1';

function obterGruposBaseInstalacao(): GrupoAcoes[] {
  return [
  {
    id: 'despacho',
    nome: 'Despacho',
    icone: '📝',
    itens: [],
  },
  {
    id: 'peticao',
    nome: 'Petição',
    icone: '📑',
    itens: [],
  },
  {
    id: 'autogigs',
    nome: 'GIGS',
    icone: '📌',
    itens: [],
  },
  {
    id: 'anexar',
    nome: 'Anexar',
    icone: '📎',
    itens: [],
  },
  {
    id: 'comunicacao',
    nome: 'PEC',
    icone: '✉️',
    itens: [],
  },
  {
    id: 'retificacao',
    nome: 'Retificação',
    icone: '🧾',
    itens: [
      {
        tipo: 'divisor',
        id: 'div_ferr_retificar',
        rotulo: 'Retificação de Autuação',
      },
      {
        tipo: 'acao',
        id: 'retif_excluir_partes',
        categoria: 'retificacao',
        nome: 'Excluir Partes',
        cor: '#dc2626',
        fase: 'todas',
        payload: {
          id: 'Retificar Excluir Partes',
          petPreset: true,
        },
      },
      {
        tipo: 'acao',
        id: 'retif_incluir_pf',
        categoria: 'retificacao',
        nome: 'Incluir PF',
        cor: '#1d4ed8',
        fase: 'todas',
        payload: {
          id: 'Retificar Incluir PF',
          petPreset: true,
        },
      },
      {
        tipo: 'acao',
        id: 'retif_incluir_pj',
        categoria: 'retificacao',
        nome: 'Incluir PJ',
        cor: '#0f766e',
        fase: 'todas',
        payload: {
          id: 'Retificar Incluir PJ',
          petPreset: true,
        },
      },
      {
        tipo: 'acao',
        id: 'retif_incluir_uniao',
        categoria: 'retificacao',
        nome: 'Incluir União (INSS)',
        cor: '#7c3aed',
        fase: 'todas',
        payload: {
          id: 'Retificar Incluir Uniao INSS',
          petPreset: true,
        },
      },
      {
        tipo: 'acao',
        id: 'retif_incluir_mpt',
        categoria: 'retificacao',
        nome: 'Incluir MPT',
        cor: '#6d28d9',
        fase: 'todas',
        payload: {
          id: 'Retificar Incluir MPT',
          petPreset: true,
        },
      },
    ],
  },
  {
    id: 'movimento',
    nome: 'Movimento',
    icone: '🔀',
    itens: [],
  },
  {
    id: 'ferramentas',
    nome: 'Ferramentas',
    icone: '🛠️',
    itens: [
      {
        tipo: 'divisor',
        id: 'div_ferr_processo',
        rotulo: 'Utilitários de Processo',
      },
      {
        tipo: 'acao',
        id: 'ferramentas_guardar_partes',
        categoria: 'ferramentas',
        nome: 'Guardar Partes',
        cor: '#0f766e',
        fase: 'todas',
        payload: {
          id: 'Guardar Dados Partes',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_100_digital_toggle',
        categoria: 'ferramentas',
        nome: '100% Digital (Toggle)',
        cor: '#1d4ed8',
        fase: 'todas',
        payload: {
          id: 'Juizo 100 Digital',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_100_digital_ativar',
        categoria: 'ferramentas',
        nome: '100% Digital (Ativar)',
        cor: '#0284c7',
        fase: 'todas',
        payload: {
          id: 'Juizo 100 Digital On',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_abrir_pje_calc',
        categoria: 'ferramentas',
        nome: 'Abrir PJe-Calc',
        cor: '#7c3aed',
        fase: 'todas',
        payload: {
          id: 'Abrir PJeCalc',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_abrir_pauta',
        categoria: 'ferramentas',
        nome: 'Abrir Pauta',
        cor: '#ea580c',
        fase: 'todas',
        payload: {
          id: 'Abrir Pauta',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_atualizacao_rapida',
        categoria: 'ferramentas',
        nome: 'Atualização Rápida',
        cor: '#9333ea',
        fase: 'todas',
        payload: {
          id: 'Atualizacao Rapida',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_argos_poupa',
        categoria: 'ferramentas',
        nome: 'Argos Poupa',
        cor: '#0f766e',
        fase: 'todas',
        payload: {
          id: 'Argos Poupa',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_auditoria_execucao',
        categoria: 'ferramentas',
        nome: 'Auditoria de Execução',
        cor: '#0f766e',
        fase: 'execucao',
        payload: {
          tipo: 'modulo',
          moduloId: 'auditoria_execucao',
        },
      },
      {
        tipo: 'divisor',
        id: 'div_ferr_bndt_sigilo',
        rotulo: 'BNDT & Sigilo',
      },
      {
        tipo: 'acao',
        id: 'ferramentas_incluir_bndt',
        categoria: 'ferramentas',
        nome: 'Incluir BNDT',
        cor: '#b91c1c',
        fase: 'todas',
        payload: {
          id: 'Incluir BNDT',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_excluir_bndt',
        categoria: 'ferramentas',
        nome: 'Excluir BNDT',
        cor: '#15803d',
        fase: 'todas',
        payload: {
          id: 'Excluir BNDT',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_abrir_bndt',
        categoria: 'ferramentas',
        nome: 'Abrir BNDT',
        cor: '#475569',
        fase: 'todas',
        payload: {
          id: 'Abrir BNDT',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_sigilo_visib_autor',
        categoria: 'ferramentas',
        nome: 'Sigilo + Visib. Autor',
        cor: '#6d28d9',
        fase: 'todas',
        payload: {
          id: 'Aplicar Sigilo',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_remover_sigilo',
        categoria: 'ferramentas',
        nome: 'Remover Sigilo',
        cor: '#7e22ce',
        fase: 'todas',
        payload: {
          id: 'Remover Sigilo',
        },
      },
      {
        tipo: 'divisor',
        id: 'div_ferr_gigs_prazos',
        rotulo: 'GIGS, Prazos & Sobrestamento',
      },
      {
        tipo: 'acao',
        id: 'ferramentas_cancelar_conclusao',
        categoria: 'ferramentas',
        nome: 'Cancelar Conclusão',
        cor: '#d97706',
        fase: 'todas',
        payload: {
          id: 'Cancelar Conclusao',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_encerrar_sobrest',
        categoria: 'ferramentas',
        nome: 'Encerrar Sobrest.',
        cor: '#ea580c',
        fase: 'todas',
        payload: {
          id: 'Encerrar Sobrestamento',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_limpar_gigs_venc',
        categoria: 'ferramentas',
        nome: 'Limpar GIGS Venc.',
        cor: '#dc2626',
        fase: 'todas',
        payload: {
          id: 'Limpar GIGS Vencidos',
        },
      },
      {
        tipo: 'acao',
        id: 'ferr_limpar_gigs_usuario',
        categoria: 'ferramentas',
        nome: 'Limpar GIGS do Usuário',
        cor: '#b91c1c',
        fase: 'todas',
        payload: {
          id: 'Limpar GIGS do Usuário',
          usuario: '{{USUARIO_PADRAO}}',
          usarUsuarioPadrao: true,
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_fechar_prazos',
        categoria: 'ferramentas',
        nome: 'Fechar Prazos',
        cor: '#0284c7',
        fase: 'todas',
        payload: {
          id: 'Fechar Prazos Abertos',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_remessa_2_grau',
        categoria: 'ferramentas',
        nome: 'Remessa 2º Grau',
        cor: '#15803d',
        fase: 'todas',
        payload: {
          id: 'Remessa 2o Grau',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_remover_chip_prazo',
        categoria: 'ferramentas',
        nome: 'Remover Chip Prazo',
        cor: '#be185d',
        fase: 'todas',
        payload: {
          id: 'Remover Chip Prazo',
        },
      },
      {
        tipo: 'divisor',
        id: 'div_ferr_pagina',
        rotulo: 'Página & Navegação',
      },
      {
        tipo: 'acao',
        id: 'ferramentas_atualizar_timeline',
        categoria: 'ferramentas',
        nome: 'Atualizar Timeline',
        cor: '#0284c7',
        fase: 'todas',
        payload: {
          id: 'Atualizar Timeline',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_atualizar_pagina',
        categoria: 'ferramentas',
        nome: 'Atualizar Página',
        cor: '#0369a1',
        fase: 'todas',
        payload: {
          id: 'Atualizar Pagina',
        },
      },
      {
        tipo: 'acao',
        id: 'ferramentas_fechar_pagina',
        categoria: 'ferramentas',
        nome: 'Fechar Página',
        cor: '#475569',
        fase: 'todas',
        payload: {
          id: 'Fechar Pagina',
        },
      },
    ],
  },
  ];
}

function aplicarParametrosUsuario(
  grupos: GrupoAcoes[],
  usuarioPadrao: string,
): GrupoAcoes[] {
  const assinatura = usuarioPadrao || '[Assinatura do Servidor]';
  return grupos.map((g) => ({
    ...g,
    itens: g.itens.map((it) => {
      if (it.tipo === 'divisor') return { ...it };
      const payload: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(it.payload)) {
        if (typeof v === 'string') {
          payload[k] = v
            .replace(/\{\{USUARIO_PADRAO\}\}/g, usuarioPadrao)
            .replace(/\{\{ASSINATURA_USUARIO\}\}/g, assinatura);
        } else {
          payload[k] = v;
        }
      }
      return { ...it, payload };
    }),
  }));
}

/**
 * Constrói o catálogo básico limpo para novas instalações:
 * mantém as 7 abas estruturais (Despacho, Petição, GIGS, Anexar, PEC, Movimento e Ferramentas)
 * sem nenhum botão pessoal pré-carregado, mantendo apenas as ferramentas universais do PJe
 * (BNDT, Sigilo, GIGS/Prazos, Navegação e Retificação de Autuação).
 */
export function criarCatalogoBasicoInstalacao(
  usuarioPadrao = detectarRegionalAtual().usuarioPadrao,
): GrupoAcoes[] {
  return aplicarParametrosUsuario(obterGruposBaseInstalacao(), usuarioPadrao);
}

/**
 * Migra um catálogo salvo pelo usuário garantindo que a aba estrutural `peticao`
 * exista ao lado de `despacho` quando ainda não existir na configuração salva,
 * sem injetar botões pessoais nem perder nenhuma customização.
 */
export function migrarCatalogoUsuario(
  salvo: GrupoAcoes[],
  _usuarioPadrao = detectarRegionalAtual().usuarioPadrao,
): GrupoAcoes[] {
  const resultado = salvo.map((g) => ({
    ...g,
    itens: g.itens.map((it) => (it.tipo === 'divisor' ? { ...it } : { ...it, payload: { ...it.payload } })),
  }));

  if (!resultado.some((g) => g.id === 'peticao')) {
    const idxDespacho = resultado.findIndex((g) => g.id === 'despacho');
    const posInsercao = idxDespacho >= 0 ? idxDespacho + 1 : 0;
    resultado.splice(posInsercao, 0, {
      id: 'peticao',
      nome: 'Petição',
      icone: '📑',
      itens: [],
    });
  }

  // Migração estrutural: promove "Retificação de Autuação" de Ferramentas para aba própria
  // ao lado de PEC e antes de Movimento.
  if (!resultado.some((g) => g.id === 'retificacao')) {
    const grpFerr = resultado.find((g) => g.id === 'ferramentas');
    const itensMovidos: GrupoAcoes['itens'] = [];
    if (grpFerr) {
      const restantes: GrupoAcoes['itens'] = [];
      let emSecaoRetif = false;
      for (const it of grpFerr.itens) {
        if (it.tipo === 'divisor') {
          if (it.id === 'div_ferr_retificar' || /retifica/i.test(it.rotulo)) {
            emSecaoRetif = true;
            itensMovidos.push({ ...it });
            continue;
          }
          emSecaoRetif = false;
          restantes.push(it);
          continue;
        }
        const ehRetif =
          it.id.startsWith('retif_') ||
          String(it.payload.id ?? '').toLowerCase().startsWith('retificar');
        if (emSecaoRetif || ehRetif) {
          itensMovidos.push({ ...it, categoria: 'retificacao' });
        } else {
          restantes.push(it);
        }
      }
      grpFerr.itens = restantes;
    }

    const padraoRetif = obterGruposBaseInstalacao().find((g) => g.id === 'retificacao');
    const itensRetif =
      itensMovidos.length > 0
        ? itensMovidos
        : padraoRetif
          ? padraoRetif.itens.map((it) =>
              it.tipo === 'divisor' ? { ...it } : { ...it, payload: { ...it.payload } },
            )
          : [];

    const idxPec = resultado.findIndex((g) => g.id === 'comunicacao');
    const idxMov = resultado.findIndex((g) => g.id === 'movimento');
    const posRetif = idxPec >= 0 ? idxPec + 1 : idxMov >= 0 ? idxMov : resultado.length;
    resultado.splice(posRetif, 0, {
      id: 'retificacao',
      nome: 'Retificação',
      icone: '🧾',
      itens: itensRetif,
    });
  }

  return resultado;
}

const CHAVE_MIG_ABRIR_ABA_PADRAO = 'robopje_mig_abrir_aba_padrao_v1';
const CHAVE_MIG_ABRIR_PAUTA = 'robopje_mig_abrir_pauta_v1';
const CHAVE_MIG_REMESSA_2_GRAU = 'robopje_mig_remessa_2_grau_v1';
const CHAVE_MIG_AUDITORIA_EXECUCAO = 'robopje_mig_auditoria_execucao_v1';

export function carregarCatalogoUsuario(
  usuarioPadrao = detectarRegionalAtual().usuarioPadrao,
): GrupoAcoes[] {
  const salvo = storage.get<unknown>(CHAVE_CATALOGO_USUARIO, null);
  if (Array.isArray(salvo) && salvo.length > 0) {
    const jaTemAbasEstruturais =
      salvo.some((g) => g && typeof g === 'object' && (g as GrupoAcoes).id === 'peticao') &&
      salvo.some((g) => g && typeof g === 'object' && (g as GrupoAcoes).id === 'retificacao');
    if (
      jaTemAbasEstruturais &&
      storage.get<boolean>(CHAVE_MIG_ABRIR_ABA_PADRAO, false) &&
      storage.get<boolean>(CHAVE_MIG_ABRIR_PAUTA, false) &&
      storage.get<boolean>(CHAVE_MIG_REMESSA_2_GRAU, false) &&
      storage.get<boolean>(CHAVE_MIG_AUDITORIA_EXECUCAO, false)
    ) {
      return salvo as GrupoAcoes[];
    }
    const migrado = migrarCatalogoUsuario(salvo as GrupoAcoes[], usuarioPadrao);
    let alterado = migrado.length !== salvo.length;

    // Migração única: remove `abrirConferencia: 'nao'` injetado automaticamente nas versões antigas
    if (!storage.get<boolean>(CHAVE_MIG_ABRIR_ABA_PADRAO, false)) {
      for (const g of migrado) {
        if (g.id !== 'despacho' && g.id !== 'peticao') continue;
        for (const it of g.itens) {
          if (it.tipo === 'acao' && it.abrirConferencia === 'nao') {
            delete it.abrirConferencia;
            alterado = true;
          }
        }
      }
      storage.set(CHAVE_MIG_ABRIR_ABA_PADRAO, true);
    }

    // Migração única: adiciona botão "Abrir Pauta" na aba Ferramentas para instalações existentes
    if (!storage.get<boolean>(CHAVE_MIG_ABRIR_PAUTA, false)) {
      const grpFerr = migrado.find((g) => g.id === 'ferramentas');
      if (
        grpFerr &&
        !grpFerr.itens.some(
          (it) =>
            it.tipo === 'acao' &&
            (it.id === 'ferramentas_abrir_pauta' ||
              String(it.payload?.id ?? '').toLowerCase() === 'abrir pauta'),
        )
      ) {
        const novoBtn = {
          tipo: 'acao' as const,
          id: 'ferramentas_abrir_pauta',
          categoria: 'ferramentas' as const,
          nome: 'Abrir Pauta',
          cor: '#ea580c',
          fase: 'todas' as const,
          payload: { id: 'Abrir Pauta' },
        };
        const idxCalc = grpFerr.itens.findIndex(
          (it) => it.tipo === 'acao' && it.id === 'ferramentas_abrir_pje_calc',
        );
        if (idxCalc >= 0) {
          grpFerr.itens.splice(idxCalc + 1, 0, novoBtn);
        } else {
          grpFerr.itens.push(novoBtn);
        }
        alterado = true;
      }
      storage.set(CHAVE_MIG_ABRIR_PAUTA, true);
    }

    // Migração única: adiciona botão "Remessa 2º Grau" na aba Ferramentas para instalações existentes
    if (!storage.get<boolean>(CHAVE_MIG_REMESSA_2_GRAU, false)) {
      const grpFerr = migrado.find((g) => g.id === 'ferramentas');
      if (
        grpFerr &&
        !grpFerr.itens.some(
          (it) =>
            it.tipo === 'acao' &&
            (it.id === 'ferramentas_remessa_2_grau' ||
              String(it.payload?.id ?? '').toLowerCase() === 'remessa 2o grau'),
        )
      ) {
        const novoBtn = {
          tipo: 'acao' as const,
          id: 'ferramentas_remessa_2_grau',
          categoria: 'ferramentas' as const,
          nome: 'Remessa 2º Grau',
          cor: '#15803d',
          fase: 'todas' as const,
          payload: { id: 'Remessa 2o Grau' },
        };
        const idxFechar = grpFerr.itens.findIndex(
          (it) => it.tipo === 'acao' && it.id === 'ferramentas_fechar_prazos',
        );
        if (idxFechar >= 0) {
          grpFerr.itens.splice(idxFechar + 1, 0, novoBtn);
        } else {
          grpFerr.itens.push(novoBtn);
        }
        alterado = true;
      }
      storage.set(CHAVE_MIG_REMESSA_2_GRAU, true);
    }

    // Migração única: adiciona botão "Auditoria de Execução" na aba Ferramentas
    if (!storage.get<boolean>(CHAVE_MIG_AUDITORIA_EXECUCAO, false)) {
      const grpFerr = migrado.find((g) => g.id === 'ferramentas');
      if (
        grpFerr &&
        !grpFerr.itens.some(
          (it) =>
            it.tipo === 'acao' &&
            (it.id === 'ferramentas_auditoria_execucao' ||
              String(it.payload?.moduloId ?? '') === 'auditoria_execucao'),
        )
      ) {
        const novoBtn = {
          tipo: 'acao' as const,
          id: 'ferramentas_auditoria_execucao',
          categoria: 'ferramentas' as const,
          nome: 'Auditoria de Execução',
          cor: '#0f766e',
          fase: 'execucao' as const,
          payload: {
            tipo: 'modulo',
            moduloId: 'auditoria_execucao',
          },
        };
        grpFerr.itens.push(novoBtn);
        alterado = true;
      }
      storage.set(CHAVE_MIG_AUDITORIA_EXECUCAO, true);
    }

    if (alterado) {
      storage.set(CHAVE_CATALOGO_USUARIO, migrado);
    }
    return migrado;
  }
  return criarCatalogoBasicoInstalacao(usuarioPadrao);
}

export function salvarCatalogoUsuario(grupos: GrupoAcoes[]): GrupoAcoes[] {
  const copia = grupos.map((g) => ({
    ...g,
    itens: g.itens.map((it) => (it.tipo === 'divisor' ? { ...it } : { ...it, payload: { ...it.payload } })),
  }));
  storage.set(CHAVE_CATALOGO_USUARIO, copia);
  return copia;
}

export function resetarCatalogoUsuario(
  usuarioPadrao = detectarRegionalAtual().usuarioPadrao,
): GrupoAcoes[] {
  storage.remove(CHAVE_CATALOGO_USUARIO);
  return criarCatalogoBasicoInstalacao(usuarioPadrao);
}
