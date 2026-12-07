import { GrupoAcoes } from '@/core/config/acoes-schema';
import { detectarRegionalAtual } from '@/core/config/regionais';
import { storage } from '@/core/storage/store';

export const CHAVE_CATALOGO_USUARIO = 'robopje_catalogo_usuario_v1';

const GRUPOS_BASE_COMPLETO: GrupoAcoes[] = [
  {
    "id": "despacho",
    "nome": "Despacho",
    "icone": "📝",
    "itens": [
      {
        "tipo": "divisor",
        "id": "div_desp_geral",
        "rotulo": "Geral / Todas as Fases"
      },
      {
        "tipo": "acao",
        "id": "despacho_generico",
        "categoria": "despacho",
        "nome": "Genérico",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Despacho",
          "sigilo": "nao",
          "modelo": "xsgen",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_meios",
        "categoria": "despacho",
        "nome": "Meios",
        "cor": "#228b22",
        "fase": "todas",
        "payload": {
          "tipo": "",
          "descricao": "Indicar meios",
          "sigilo": "nao",
          "modelo": "xsmeios",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_suspprov",
        "categoria": "despacho",
        "nome": "SuspPROV",
        "cor": "#ff8040",
        "fase": "todas",
        "payload": {
          "tipo": "Sobrestamento /",
          "descricao": "Sobrestamento",
          "sigilo": "nao",
          "modelo": "xsuspPROV",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;enviarpec:não;movimento:272;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_edital",
        "categoria": "despacho",
        "nome": "Edital",
        "cor": "#0000a0",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Determina Edital",
          "sigilo": "nao",
          "modelo": "xsedit",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:1;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|pec edital,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_edital_idpj",
        "categoria": "despacho",
        "nome": "Edital idpj",
        "cor": "#0000a0",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Determina Edital IDPJ",
          "sigilo": "nao",
          "modelo": "xseditid",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|pec idpj,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_editalantes",
        "categoria": "despacho",
        "nome": "EditalAntes",
        "cor": "#0000a0",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Determina Edital concomitante",
          "sigilo": "nao",
          "modelo": "editalant",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:não;prazo:;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao",
        "vinculo": "AutoGigs|pec edital,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_acordoexec",
        "categoria": "despacho",
        "nome": "AcordoExec",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "informou descumprimento do acordo",
          "sigilo": "nao",
          "modelo": "l - informou d",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:15;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_extiexec",
        "categoria": "despacho",
        "nome": "ExtiExec",
        "cor": "#ff8080",
        "fase": "todas",
        "payload": {
          "tipo": "Extinção da",
          "descricao": "Extinta execução",
          "sigilo": "nao",
          "modelo": "extexec",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Todos;enviarpec:não;movimento:(196),(7642);perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_extiacordo",
        "categoria": "despacho",
        "nome": "ExtiAcordo",
        "cor": "#ff8080",
        "fase": "todas",
        "payload": {
          "tipo": "Extinção da",
          "descricao": "Extinto acordo",
          "sigilo": "nao",
          "modelo": "extacor",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Todos;enviarpec:não;movimento:(196),(7635);perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_aghp",
        "categoria": "despacho",
        "nome": "AgHP",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Aguardar pagamento da requisição",
          "sigilo": "nao",
          "modelo": "aghpx",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_agsisb",
        "categoria": "despacho",
        "nome": "AgSisb",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Aguardar Sisbajud",
          "sigilo": "nao",
          "modelo": "agsisbx",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:22;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_hasta",
        "categoria": "despacho",
        "nome": "Hasta",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Preparar HASTA",
          "sigilo": "nao",
          "modelo": "hasta en",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ciencia_rte_5d",
        "categoria": "despacho",
        "nome": "Ciência Rte 5d",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência à reclamante da petição",
          "sigilo": "nao",
          "modelo": "ciencia a reclamante da peticao",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ciencia_outra_parte",
        "categoria": "despacho",
        "nome": "Ciência Outra Parte",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Manifeste-se sobre petição da outra parte",
          "sigilo": "nao",
          "modelo": "peticao da outra parte",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ciencia_rda_5d",
        "categoria": "despacho",
        "nome": "Ciência Rda 5d",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência à reclamada da petição",
          "sigilo": "nao",
          "modelo": "ciencia a reclamada da peticao",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_dilacao_prazo",
        "categoria": "despacho",
        "nome": "Dilação Prazo",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere dilação de prazo",
          "sigilo": "nao",
          "modelo": "defere dilacao de prazo",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_desp_conhecimento",
        "rotulo": "Conhecimento / Saneamento",
        "fase": "conhecimento"
      },
      {
        "tipo": "acao",
        "id": "despacho_unap100",
        "categoria": "despacho",
        "nome": "UnaP100",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "aud100",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|Not,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_ato_v100",
        "categoria": "despacho",
        "nome": "ato_v100",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Despacho 100% digital (seg/ter/sex)",
          "sigilo": "nao",
          "modelo": "Dr.  -Aud p",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ato_vpp",
        "categoria": "despacho",
        "nome": "ato_vpp",
        "cor": "#008000",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Despacho audiência (seg/ter/sex)",
          "sigilo": "nao",
          "modelo": "Dr.  -Aud u",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ato_unap",
        "categoria": "despacho",
        "nome": "ato_unap",
        "cor": "#008000",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Despacho audiência presencial (qua/qui)",
          "sigilo": "nao",
          "modelo": "aud una presenc",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Primeiro;enviarpec:não;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_unap",
        "categoria": "despacho",
        "nome": "UnaP",
        "cor": "#c0c0c0",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "AUD UNA PRESENC",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|Not,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_cejusc",
        "categoria": "despacho",
        "nome": "cejusc",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "interesse cejusc",
          "sigilo": "nao",
          "modelo": "e na remessa",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_assist",
        "categoria": "despacho",
        "nome": "Assist",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "admite assistentes",
          "sigilo": "nao",
          "modelo": "de assis",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_ai_em_ro",
        "categoria": "despacho",
        "nome": "AI em RO",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Admiss",
          "descricao": "Admissibilidade",
          "sigilo": "nao",
          "modelo": "to em rec",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_ro_rte",
        "categoria": "despacho",
        "nome": "RO Rte",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Admiss",
          "descricao": "Admissibilidade RO",
          "sigilo": "nao",
          "modelo": "ro de re",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:(1059),(69);perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ro_ambas",
        "categoria": "despacho",
        "nome": "RO Ambas",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Admiss",
          "descricao": "Admissibilidade RO",
          "sigilo": "nao",
          "modelo": "ros de ambas",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:(1059),(69);perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ratificar",
        "categoria": "despacho",
        "nome": "Ratificar",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "ratificar acordo",
          "sigilo": "nao",
          "modelo": "ratificar",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_homol_acordo",
        "categoria": "despacho",
        "nome": "Homol Acordo",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Homologação de Acordo",
          "descricao": "Homologa acordo",
          "sigilo": "nao",
          "modelo": "homoaco",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:466;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_audpresencial",
        "categoria": "despacho",
        "nome": "AudPresencial",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "mantida aud presencial",
          "sigilo": "nao",
          "modelo": "xaudp",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:1;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_datapericia",
        "categoria": "despacho",
        "nome": "DataPericia",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "data pericia e solicitações",
          "sigilo": "nao",
          "modelo": "cia e sol",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:1;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao",
        "vinculo": "AutoGigs|aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_ajude",
        "categoria": "despacho",
        "nome": "AJUDE",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "",
          "sigilo": "nao",
          "modelo": " cho de pet",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao",
        "vinculo": "AutoGigs|citar,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_ro_rda",
        "categoria": "despacho",
        "nome": "RO Rda",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Admiss",
          "descricao": "Admissibilidade RO",
          "sigilo": "nao",
          "modelo": "Conhecimento - Recebimento de RO da reclamada",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:(1059),(69);perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_justif_ausencia",
        "categoria": "despacho",
        "nome": "Justif Ausência",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Justificada a ausência - Arquivem-se",
          "sigilo": "nao",
          "modelo": "Conhecimento - Justificada a ausencia",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_exiguidade_aud",
        "categoria": "despacho",
        "nome": "Exiguidade Aud",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Exiguidade de prazo para audiência",
          "sigilo": "nao",
          "modelo": "exiguidade de prazo",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_exclui_doc_434",
        "categoria": "despacho",
        "nome": "Exclui Doc 434",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Exclusão de documentos - preclusão",
          "sigilo": "nao",
          "modelo": "exclusao de documentos - preclusao",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_homol_desist",
        "categoria": "despacho",
        "nome": "Homol Desist",
        "cor": "#ff8080",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Extinção",
          "descricao": "Homologação de desistência",
          "sigilo": "nao",
          "modelo": "homologacao de desistencia",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_recebe_aditam",
        "categoria": "despacho",
        "nome": "Recebe Aditam",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Recebe aditamento - Notifiquem-se reclamadas",
          "sigilo": "nao",
          "modelo": "recebo aditamento",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_desp_pericia",
        "rotulo": "Perícia"
      },
      {
        "tipo": "acao",
        "id": "despacho_laudo",
        "categoria": "despacho",
        "nome": "Laudo",
        "cor": "#ff8040",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "ciência laudo",
          "sigilo": "nao",
          "modelo": "Geral - Ciência do laudo pericial",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_escl_perito",
        "categoria": "despacho",
        "nome": "escl Perito",
        "cor": "#ff8040",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "ciência esclarecimentos",
          "sigilo": "nao",
          "modelo": "aos esclarecimentos ",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_esclarec",
        "categoria": "despacho",
        "nome": "esclarec",
        "cor": "#0080ff",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "ciencia esclarecimentos",
          "sigilo": "nao",
          "modelo": "esclacon",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_pos_escl_nada",
        "categoria": "despacho",
        "nome": "Pós-Escl Nada",
        "cor": "#ff8040",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Após esclarecimentos do perito - Nada a deferir",
          "sigilo": "nao",
          "modelo": "apos esclarecimentos do perito",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_escl_encerra",
        "categoria": "despacho",
        "nome": "Escl Encerra",
        "cor": "#ff8040",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência esclarecimentos - Encerrada a instrução",
          "sigilo": "nao",
          "modelo": "encerrada a instrucao",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_impug_sem_escl",
        "categoria": "despacho",
        "nome": "Impug Sem Escl",
        "cor": "#ff8040",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Impugnação sem pedido de esclarecimentos - Nada a deferir",
          "sigilo": "nao",
          "modelo": "sem pedido de esclarecimentos",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_exames_perito",
        "categoria": "despacho",
        "nome": "Exames Perito",
        "cor": "#ff8040",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Intima reclamante de pedido de exames pelo perito médico",
          "sigilo": "nao",
          "modelo": "pedido de exames pelo perito",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_desp_liquidacao",
        "rotulo": "Liquidação / Cálculos",
        "fase": "liquidacao"
      },
      {
        "tipo": "acao",
        "id": "despacho_pesq_p_exec",
        "categoria": "despacho",
        "nome": "Pesq P/Exec",
        "cor": "#ff8040",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Homologação de C",
          "descricao": "PESQUISAS - mudança para exec",
          "sigilo": "sim",
          "modelo": "xsbacen",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:não;prazo:;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_hcc",
        "categoria": "despacho",
        "nome": "Hcc",
        "cor": "#228b22",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Homologação de C",
          "descricao": "Homologação de Cálculos",
          "sigilo": "nao",
          "modelo": "hccl.",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:15;destinatario:Todos;enviarpec:sim;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_calcrcte",
        "categoria": "despacho",
        "nome": "CALCrcte",
        "cor": "#008080",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Reitera Calc Rcte",
          "sigilo": "nao",
          "modelo": "xreiteracalcrcte",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_calcrcda",
        "categoria": "despacho",
        "nome": "CALCrcda",
        "cor": "#008080",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Intima Rcda Calc",
          "sigilo": "nao",
          "modelo": "a reclda",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_contestar",
        "categoria": "despacho",
        "nome": "Contestar",
        "cor": "#0080ff",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "contestar cálculos",
          "sigilo": "nao",
          "modelo": "estar calc",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_concordar",
        "categoria": "despacho",
        "nome": "Concordar",
        "cor": "#0080ff",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "informar concordância",
          "sigilo": "nao",
          "modelo": "cia com os",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_aceita_calc_rda",
        "categoria": "despacho",
        "nome": "Aceita Calc Rda",
        "cor": "#0080ff",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Informe reclamada se aceita cálculos do exequente",
          "sigilo": "nao",
          "modelo": "aceitam calculos do exequente",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_nomeia_per_cont",
        "categoria": "despacho",
        "nome": "Nomeia Per Cont",
        "cor": "#008080",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Nomeação de perito contábil",
          "sigilo": "nao",
          "modelo": "nomeacao de perito contabil",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_desp_execucao",
        "rotulo": "Execução / Alvará",
        "fase": "execucao"
      },
      {
        "tipo": "acao",
        "id": "despacho_empretermo",
        "categoria": "despacho",
        "nome": "EmpreTermo",
        "cor": "#ff8040",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Indicar meios",
          "sigilo": "nao",
          "modelo": "xempresatermo",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_sociotermo",
        "categoria": "despacho",
        "nome": "SócioTermo",
        "cor": "#ff8040",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Indicar meios",
          "sigilo": "nao",
          "modelo": "xsociotermo",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_meios_p_exec",
        "categoria": "despacho",
        "nome": "Meios P/Exec",
        "cor": "#228b22",
        "fase": "execucao",
        "payload": {
          "tipo": "Homologação de C",
          "descricao": "indcar meios - mudança para exec",
          "sigilo": "nao",
          "modelo": "xsmeios",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|mover exec,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_parcial",
        "categoria": "despacho",
        "nome": "Parcial",
        "cor": "#ff8040",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Despacho",
          "sigilo": "nao",
          "modelo": "XSPARCIAL",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|pec,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_suspfalencia",
        "categoria": "despacho",
        "nome": "SuspFALENCIA",
        "cor": "#ff8040",
        "fase": "execucao",
        "payload": {
          "tipo": "Sobrestamento /",
          "descricao": "Sobrestamento",
          "sigilo": "nao",
          "modelo": "xsfal",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;enviarpec:não;movimento:50142;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_rosto_sob",
        "categoria": "despacho",
        "nome": "Rosto sob",
        "cor": "#8080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Sobrest",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "x180",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;enviarpec:não;movimento:272;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_idpj",
        "categoria": "despacho",
        "nome": "IDPJ",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "IDPJ",
          "descricao": "Julgamento IDPJ",
          "sigilo": "nao",
          "modelo": "IDPJsemdef",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Todos;enviarpec:não;movimento:(219),(7637),POLO ATIVO;perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|carta,AutoGigs|pec DEC,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_cumprir_cp",
        "categoria": "despacho",
        "nome": "CUMPRIR CP",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "CUMPRIR CP",
          "sigilo": "nao",
          "modelo": ". depre",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:1;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao",
        "vinculo": "AutoGigs|pec cp,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_prescricao",
        "categoria": "despacho",
        "nome": "Prescrição",
        "cor": "#ff8080",
        "fase": "execucao",
        "payload": {
          "tipo": "Extinção da",
          "descricao": "Prescrição Intercorrente",
          "sigilo": "nao",
          "modelo": "ição-Inter",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Todos;enviarpec:sim;movimento:(196),(595);perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs| Edital,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_parcela",
        "categoria": "despacho",
        "nome": "Parcela",
        "cor": "#ff8000",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Despacho",
          "sigilo": "nao",
          "modelo": "xsparcela",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:10;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ofreit",
        "categoria": "despacho",
        "nome": "OfREIT",
        "cor": "#ff8000",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "deposito pendente",
          "sigilo": "nao",
          "modelo": "xsofreit",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:11;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|pec oficio,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_suspsem",
        "categoria": "despacho",
        "nome": "SuspSEM",
        "cor": "#c0c0c0",
        "fase": "execucao",
        "payload": {
          "tipo": "Sobrestamento",
          "descricao": "Sobrestamento Frustrada",
          "sigilo": "nao",
          "modelo": "suspf",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:(276);perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_empresa",
        "categoria": "despacho",
        "nome": "Empresa",
        "cor": "#ff8040",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "hasta imoveis Empresa no 0005717-10.2016.4.03.6144  E 5005575-30.2018.4.03.6182",
          "sigilo": "nao",
          "modelo": "xamepl",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_indefere_idpj",
        "categoria": "despacho",
        "nome": "indefere IDPJ",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "IDPJ",
          "descricao": "IDPJ INDEFERIDO",
          "sigilo": "nao",
          "modelo": "teoria maior..",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Todos;enviarpec:não;movimento:(220),(7637)-POLO ATIVO;perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|idpj INDEFERIDO,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_teim",
        "categoria": "despacho",
        "nome": "Teim",
        "cor": "#ff8040",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Teimosinha",
          "sigilo": "sim",
          "modelo": "e teim",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:não;prazo:;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_1ano",
        "categoria": "despacho",
        "nome": "1ano",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "indica meios",
          "sigilo": "nao",
          "modelo": "menos1",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_ai_em_ap",
        "categoria": "despacho",
        "nome": "AI em AP",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Admiss",
          "descricao": "Admissibilidade",
          "sigilo": "nao",
          "modelo": "to em agr",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo + Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_pgto523",
        "categoria": "despacho",
        "nome": "Pgto523",
        "cor": "#008080",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Intimar para pagamento",
          "sigilo": "nao",
          "modelo": "pagar523",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:15;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_pgto523_arresto",
        "categoria": "despacho",
        "nome": "Pgto523+Arresto",
        "cor": "#008080",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Intimar para pagamento+penhora arresto",
          "sigilo": "nao",
          "modelo": "pagar523arresto",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:15;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao",
        "vinculo": "AutoGigs|Lib6,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_cp_devolve_hasta",
        "categoria": "despacho",
        "nome": "CP DEVOLVE HASTA",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "DEVOLVER CP - HASTA NO DEPRECANTE",
          "sigilo": "nao",
          "modelo": "CP DEVOLVE",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:não;prazo:;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_penhora_alugueis",
        "categoria": "despacho",
        "nome": "Penhora Alugueis",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "PENHORA DE ALUGUES Empresa Empresa DOMICILIO ELETRONICO",
          "sigilo": "nao",
          "modelo": "eis sp",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:10;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_idpj_tema_1232",
        "categoria": "despacho",
        "nome": "IDPJ Tema 1232",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "IDPJ",
          "descricao": "Indefere IDPJ tema 1232",
          "sigilo": "nao",
          "modelo": "indefere id",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Todos;enviarpec:não;movimento:(220),(7637),POLO ATIVO;perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|carta,AutoGigs|pec DEC,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_suspinss",
        "categoria": "despacho",
        "nome": "SuspINSS",
        "cor": "#c0c0c0",
        "fase": "execucao",
        "payload": {
          "tipo": "Sobrestamento",
          "descricao": "Sobrestamento Frustrada INSS",
          "sigilo": "nao",
          "modelo": "sobinss",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[intimar:sim;prazo:0;enviarpec:não;movimento:276;perito:não;domicilio:não;]"
        },
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_oficioposdom",
        "categoria": "despacho",
        "nome": "OficioPosDom",
        "cor": "#ff0000",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "deposito pendente",
          "sigilo": "nao",
          "modelo": "ofposdom",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:10;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "vinculo": "AutoGigs|mddposdom,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_acao_72",
        "categoria": "despacho",
        "nome": "Ação 72",
        "cor": "#228b22",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Liberação",
          "sigilo": "nao",
          "modelo": "hccl.",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ciencia_pesq",
        "categoria": "despacho",
        "nome": "Ciência Pesq",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência do resultado da pesquisa",
          "sigilo": "nao",
          "modelo": "resultado da pesquisa",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_def_sniper",
        "categoria": "despacho",
        "nome": "Def SNIPER",
        "cor": "#ff8040",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere SNIPER",
          "sigilo": "sim",
          "modelo": "defere sniper",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:não;prazo:;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_penhora_veic",
        "categoria": "despacho",
        "nome": "Penhora Veíc",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere penhora de veículo",
          "sigilo": "nao",
          "modelo": "penhora de veiculo",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:sim;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_defesa_embexec",
        "categoria": "despacho",
        "nome": "Defesa EmbExec",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Intimar para apresentar defesa aos Embargos à Execução",
          "sigilo": "nao",
          "modelo": "defesa emb exec",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_def_infojud",
        "categoria": "despacho",
        "nome": "Def INFOJUD",
        "cor": "#ff8040",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere INFOJUD",
          "sigilo": "sim",
          "modelo": "defere infojud",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:não;prazo:;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_ciencia_cont_idpj",
        "categoria": "despacho",
        "nome": "Ciência Cont IDPJ",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência ao exequente da contestação do IDPJ",
          "sigilo": "nao",
          "modelo": "contestacao do idpj",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_jucesp_idpj",
        "categoria": "despacho",
        "nome": "JUCESP IDPJ",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Apresentar ficha JUCESP simplificada para IDPJ",
          "sigilo": "nao",
          "modelo": "ficha jucesp simplificada",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:10;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_aguarda_oficio_30d",
        "categoria": "despacho",
        "nome": "Aguarda Ofício 30d",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Aguarde-se resposta ao ofício por trinta dias",
          "sigilo": "nao",
          "modelo": "oficio por trinta dias",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:30;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_mais_prazo_meios",
        "categoria": "despacho",
        "nome": "Mais Prazo Meios",
        "cor": "#228b22",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere mais prazo para indicar meios",
          "sigilo": "nao",
          "modelo": "mais prazo para meios",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:10;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_penhora_rosto",
        "categoria": "despacho",
        "nome": "Penhora Rosto",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere penhora no rosto dos autos",
          "sigilo": "nao",
          "modelo": "defere penhora no rosto dos autos",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_oficio_cartoes",
        "categoria": "despacho",
        "nome": "Ofício Cartões",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ofício para operadoras de cartão de crédito e pagamento",
          "sigilo": "nao",
          "modelo": "operadoras de cartao",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "despacho_dilacao_pgto",
        "categoria": "despacho",
        "nome": "Dilação Pgto",
        "cor": "#0080ff",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere dilação de prazo para pagamento",
          "sigilo": "nao",
          "modelo": "E - Defere dilacao prazo para pagamento",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_desp_ocultos",
        "rotulo": "Vínculos / Ocultos"
      },
      {
        "tipo": "acao",
        "id": "despacho_homol",
        "categoria": "despacho",
        "nome": "Homol",
        "cor": "#228b22",
        "fase": "todas",
        "payload": {
          "tipo": "Homologação de C",
          "descricao": "Homologação de Cálculos",
          "sigilo": "nao",
          "modelo": "homol. cálculos",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:15;enviarpec:sim;movimento:nenhum;perito:não;domicilio:não;]"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_susphasta",
        "categoria": "despacho",
        "nome": "SuspHasta",
        "cor": "#c0c0c0",
        "fase": "todas",
        "payload": {
          "tipo": "Sobrestamento",
          "descricao": "Sobrestamento aguarda leilão",
          "sigilo": "nao",
          "modelo": "susphasta",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_unap100_2",
        "categoria": "despacho",
        "nome": "UnaP100%",
        "cor": "#800000",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "al 100",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true,
        "abrirConferencia": "nao",
        "vinculo": "AutoGigs|citar,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_infrut",
        "categoria": "despacho",
        "nome": "Infrut",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "Extinção da",
          "descricao": "Prescrição Intercorrente",
          "sigilo": "nao",
          "modelo": "das infr",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true,
        "vinculo": "AutoGigs|pec,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_redesend",
        "categoria": "despacho",
        "nome": "RedesEnd",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Redesigna e indica end",
          "sigilo": "nao",
          "modelo": "xsredes e",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_pesq",
        "categoria": "despacho",
        "nome": "-Pesq",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "BACEN /",
          "descricao": "Determina Pesquisas",
          "sigilo": "sim",
          "modelo": "xsBACEN",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:não;prazo:;destinatario:Todos;enviarpec:não;movimento:11382;perito:não;domicilio:não;]"
        },
        "oculto": true,
        "vinculo": "Atualizar Pagina|Atualizar Pagina,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_ediidpj",
        "categoria": "despacho",
        "nome": "EdiIDPJ",
        "cor": "#ff8040",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Determina Edital IDPJ",
          "sigilo": "nao",
          "modelo": "xseditid",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true,
        "vinculo": "AutoGigs|pec,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_unatele100",
        "categoria": "despacho",
        "nome": "UnaTele100%",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "-Aud una telep. Juízo 100% Dig",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_pesq1",
        "categoria": "despacho",
        "nome": "-Pesq1",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Decisão geral",
          "descricao": "Determina Pesquisas ACORDO",
          "sigilo": "sim",
          "modelo": "xsBACEN",
          "juiz": "",
          "responsavel": "",
          "assinar": "não",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true,
        "vinculo": "Atualizar Pagina|Atualizar Pagina,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_idpj_defere",
        "categoria": "despacho",
        "nome": "IDPJ Defere",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "BACEN /",
          "descricao": "Defere IDPJ",
          "sigilo": "sim",
          "modelo": "IDPJ - S",
          "juiz": "",
          "responsavel": "",
          "assinar": "não",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true,
        "vinculo": "Atualizar Pagina|Atualizar Pagina,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "despacho_extincao_mov",
        "categoria": "despacho",
        "nome": "extincao mov",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Entinção",
          "descricao": "Extinção - regularizar e-gestão",
          "sigilo": "nao",
          "modelo": "xsext",
          "juiz": "",
          "responsavel": "",
          "assinar": "sim",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true,
        "abrirConferencia": "nao"
      },
      {
        "tipo": "acao",
        "id": "despacho_bacen_mov_homol",
        "categoria": "despacho",
        "nome": "bacen mov homol",
        "cor": "#228b22",
        "fase": "todas",
        "payload": {
          "tipo": "BACEN /",
          "descricao": "Pesquisas",
          "sigilo": "sim",
          "modelo": "xsbacenliq",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[perito:não;domicilio:não;]"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_ai_conhec",
        "categoria": "despacho",
        "nome": "AI Conhec",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Admissibilidade",
          "descricao": "Recebimento de agravo de Instrumento",
          "sigilo": "nao",
          "modelo": "instrumento em r",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_ai_liq_exec",
        "categoria": "despacho",
        "nome": "AI Liq/Exec",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Admissibilidade",
          "descricao": "Recebimento de agravo de Instrumento",
          "sigilo": "nao",
          "modelo": "instrumento em a",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_escl_perito_2",
        "categoria": "despacho",
        "nome": "Escl Perito",
        "cor": "#0f766e",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciencia esclarecimentos",
          "sigilo": "nao",
          "modelo": "Conhecimento - Ciencia dos esclarecimentos do Perito",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_escl_perito_liq",
        "categoria": "despacho",
        "nome": "Escl Perito Liq",
        "cor": "#0f766e",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência esclarecimentos",
          "sigilo": "nao",
          "modelo": "aos esclare",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_data_pericia",
        "categoria": "despacho",
        "nome": "Data Pericia",
        "cor": "#0f766e",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciencia dados pericia",
          "sigilo": "nao",
          "modelo": "data da pericia",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_interesse_cejusc",
        "categoria": "despacho",
        "nome": "Interesse CEJUSC",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Interesse CEJUSC",
          "sigilo": "nao",
          "modelo": "sse na rem",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_resp_calc",
        "categoria": "despacho",
        "nome": "Resp Calc",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Contestar Calculos",
          "sigilo": "nao",
          "modelo": "xrespcalc",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_contestar_calc",
        "categoria": "despacho",
        "nome": "Contestar Calc",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Contestar Calculos de Liquidacao",
          "sigilo": "nao",
          "modelo": "",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_revel_calc",
        "categoria": "despacho",
        "nome": "Revel Calc",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Revel - Apresentar Calculos",
          "sigilo": "nao",
          "modelo": "",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_prevjud",
        "categoria": "despacho",
        "nome": "Prevjud",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere Previdenciario",
          "sigilo": "nao",
          "modelo": "ere prevjud",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_nao_coaf",
        "categoria": "despacho",
        "nome": "Nao COAF",
        "cor": "#b45309",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Indefere COAF",
          "sigilo": "nao",
          "modelo": "ere coaf",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_nao_simba",
        "categoria": "despacho",
        "nome": "Nao SIMBA",
        "cor": "#b45309",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Indefere Simba",
          "sigilo": "nao",
          "modelo": "a - indeferime",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_rec_adesivo",
        "categoria": "despacho",
        "nome": "Rec Adesivo",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Admissibilidade",
          "descricao": "Recebimento de Recurso Adesivo",
          "sigilo": "nao",
          "modelo": "recebade",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:1059;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_agp_idpj",
        "categoria": "despacho",
        "nome": "AGP IDPJ",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Admissibilidade",
          "descricao": "Recebimento de agravo de Peticao em IDPJ",
          "sigilo": "nao",
          "modelo": "o em idpj",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_agp",
        "categoria": "despacho",
        "nome": "AGP",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Admissibilidade",
          "descricao": "Recebimento de agravo de Peticao",
          "sigilo": "nao",
          "modelo": "recebagp",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_agp_interloc",
        "categoria": "despacho",
        "nome": "AGP Interloc",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Admissibilidade",
          "descricao": "Nao-Recebimento de agravo de Peticao",
          "sigilo": "nao",
          "modelo": "o interloc",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_hom_acordo",
        "categoria": "despacho",
        "nome": "Hom Acordo",
        "cor": "#15803d",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Homologacao de Acordo",
          "sigilo": "nao",
          "modelo": "homaco",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_uber",
        "categoria": "despacho",
        "nome": "Uber",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Oficio Uber",
          "sigilo": "nao",
          "modelo": "uberoficio",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_def_ccs",
        "categoria": "despacho",
        "nome": "Def CCS",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "defere ccs",
          "sigilo": "nao",
          "modelo": "e ccs",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_def_censec",
        "categoria": "despacho",
        "nome": "Def CENSEC",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "defere censec",
          "sigilo": "nao",
          "modelo": "e censec",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_def_serp",
        "categoria": "despacho",
        "nome": "Def SERP",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "defere SERP",
          "sigilo": "nao",
          "modelo": "xserp",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "despacho_conv_triplo",
        "categoria": "despacho",
        "nome": "Conv Triplo",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "despacho",
          "sigilo": "nao",
          "modelo": "xconvx",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]",
          "petPreset": true
        },
        "oculto": true
      }
    ]
  },
  {
    "id": "peticao",
    "nome": "Petição",
    "icone": "📑",
    "itens": [
      {
        "tipo": "divisor",
        "id": "div_pet_geral",
        "rotulo": "Geral",
        "fase": "todas"
      },
      {
        "tipo": "acao",
        "id": "pet-xp836",
        "categoria": "peticao",
        "nome": "Já decidido (836)",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Despacho - Já decidido (art. 836 CLT)",
          "sigilo": "nao",
          "modelo": "xp836",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:não;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpperurg",
        "categoria": "peticao",
        "nome": "Urgência perito",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Intimação urgente do perito",
          "sigilo": "nao",
          "modelo": "xpperurg",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Perito;enviarpec:não;movimento:nenhum;perito:sim;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpcrte",
        "categoria": "peticao",
        "nome": "Ciência Rte",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência à reclamante (sem prazo)",
          "sigilo": "nao",
          "modelo": "xpcrte",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpcrda",
        "categoria": "peticao",
        "nome": "Ciência Rda",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência à reclamada (sem prazo)",
          "sigilo": "nao",
          "modelo": "xpcrda",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpnprazo",
        "categoria": "peticao",
        "nome": "Prazo em curso",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Prazo em curso - nada a deferir",
          "sigilo": "nao",
          "modelo": "xpnprazo",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:não;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xp112",
        "categoria": "peticao",
        "nome": "Renúncia 112",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Renúncia de mandato (art. 112 CPC - 10d)",
          "sigilo": "nao",
          "modelo": "xp112",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:10;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpdil",
        "categoria": "peticao",
        "nome": "Dilação curta",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Concede dilação curta de prazo",
          "sigilo": "nao",
          "modelo": "xpdil",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpratac",
        "categoria": "peticao",
        "nome": "Ratif. em aud.",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Aguarda ratificação de acordo em audiência",
          "sigilo": "nao",
          "modelo": "xpratac",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpmant",
        "categoria": "peticao",
        "nome": "Mantém protestos",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Mantém despacho (registrados protestos)",
          "sigilo": "nao",
          "modelo": "xpmant",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:não;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpatr5",
        "categoria": "peticao",
        "nome": "Atraso <5d",
        "cor": "#2563eb",
        "fase": "todas",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Atraso ínfimo de acordo (<5 dias)",
          "sigilo": "nao",
          "modelo": "xpatr5",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpacopad",
        "categoria": "peticao",
        "nome": "Acordo padrão",
        "cor": "#047857",
        "fase": "todas",
        "payload": {
          "tipo": "Sentença",
          "descricao": "Homologação de acordo padrão",
          "sigilo": "nao",
          "modelo": "xpacopad",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_pet_conhecimento",
        "rotulo": "Conhecimento",
        "fase": "conhecimento"
      },
      {
        "tipo": "acao",
        "id": "pet-xptest",
        "categoria": "peticao",
        "nome": "Testem. fora SP",
        "cor": "#7c3aed",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Defere testemunha telepresencial fora de SP",
          "sigilo": "nao",
          "modelo": "xptest",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpredj",
        "categoria": "peticao",
        "nome": "Redesigna julg.",
        "cor": "#7c3aed",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Redesigna julgamento",
          "sigilo": "nao",
          "modelo": "xpredj",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xp765",
        "categoria": "peticao",
        "nome": "Indef. adiamento",
        "cor": "#7c3aed",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Indefere adiamento (art. 765 CLT)",
          "sigilo": "nao",
          "modelo": "xp765",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpdocrda",
        "categoria": "peticao",
        "nome": "Doc. novo Rda",
        "cor": "#7c3aed",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência de documento novo à reclamada",
          "sigilo": "nao",
          "modelo": "xpdocrda",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xp185",
        "categoria": "peticao",
        "nome": "Hab. indiv. 185",
        "cor": "#7c3aed",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Habilitação individual por reclamada (Res. 185)",
          "sigilo": "nao",
          "modelo": "xp185",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xphte",
        "categoria": "peticao",
        "nome": "Transação HTE",
        "cor": "#5b21b6",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Sentença",
          "descricao": "Homologação de transação extrajudicial (HTE)",
          "sigilo": "nao",
          "modelo": "xphte",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xp434",
        "categoria": "peticao",
        "nome": "Art. 434 tardios",
        "cor": "#7c3aed",
        "fase": "conhecimento",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Exclui documentos tardios (art. 434 CPC)",
          "sigilo": "nao",
          "modelo": "xp434",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_pet_liquidacao",
        "rotulo": "Liquidação",
        "fase": "liquidacao"
      },
      {
        "tipo": "acao",
        "id": "pet-xp2dc",
        "categoria": "peticao",
        "nome": "Planilha 2d",
        "cor": "#d97706",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Concede 2 dias para planilha detalhada de cálculos",
          "sigilo": "nao",
          "modelo": "xp2dc",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:2;destinatario:Polo Passivo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpcobf",
        "categoria": "peticao",
        "nome": "Obrig. cumprida",
        "cor": "#d97706",
        "fase": "liquidacao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Reputa cumprida a obrigação de fazer",
          "sigilo": "nao",
          "modelo": "xpcobf",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_pet_execucao",
        "rotulo": "Execução",
        "fase": "execucao"
      },
      {
        "tipo": "acao",
        "id": "pet-xpcju",
        "categoria": "peticao",
        "nome": "Cert. juízo univ.",
        "cor": "#0f766e",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Expeça certidão de crédito ao juízo universal",
          "sigilo": "nao",
          "modelo": "xpcju",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpsisin",
        "categoria": "peticao",
        "nome": "Indícios ativ.",
        "cor": "#0f766e",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Exequente comprovar indícios de atividade (5d)",
          "sigilo": "nao",
          "modelo": "xpsisin",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xptema75",
        "categoria": "peticao",
        "nome": "Indef. Tema 75",
        "cor": "#0f766e",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Indefere diligência (Tema 75 - 8d)",
          "sigilo": "nao",
          "modelo": "xptema75",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:8;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpsusp",
        "categoria": "peticao",
        "nome": "Susp. autos princ.",
        "cor": "#b45309",
        "fase": "execucao",
        "payload": {
          "tipo": "Decisão",
          "descricao": "Suspensão provisória nos autos principais",
          "sigilo": "nao",
          "modelo": "xpsusp",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:0;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpargos",
        "categoria": "peticao",
        "nome": "SISBAJUD ARGOS",
        "cor": "#0f766e",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Determina pesquisa SISBAJUD ARGOS (30d)",
          "sigilo": "nao",
          "modelo": "xpargos",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:30;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpacopar",
        "categoria": "peticao",
        "nome": "Acordo parcial",
        "cor": "#b45309",
        "fase": "execucao",
        "payload": {
          "tipo": "Decisão",
          "descricao": "Homologação de acordo parcial (30d)",
          "sigilo": "nao",
          "modelo": "xpacopar",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:30;destinatario:Todos;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xprosto",
        "categoria": "peticao",
        "nome": "Rosto ofício",
        "cor": "#0f766e",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Penhora no rosto dos autos (ofício com vênia)",
          "sigilo": "nao",
          "modelo": "xprosto",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xpserp",
        "categoria": "peticao",
        "nome": "Retorno SERPJUD",
        "cor": "#0f766e",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência do retorno SERPJUD (5d)",
          "sigilo": "nao",
          "modelo": "xpserp",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "pet-xprena",
        "categoria": "peticao",
        "nome": "Retorno RENAJUD",
        "cor": "#0f766e",
        "fase": "execucao",
        "payload": {
          "tipo": "Despacho",
          "descricao": "Ciência do retorno RENAJUD (5d)",
          "sigilo": "nao",
          "modelo": "xprena",
          "juiz": "",
          "responsavel": "",
          "assinar": "nao",
          "comandosEspeciais": "[intimar:sim;prazo:5;destinatario:Polo Ativo;enviarpec:não;movimento:nenhum;perito:não;domicilio:não;]"
        }
      }
    ]
  },
  {
    "id": "autogigs",
    "nome": "GIGS",
    "icone": "📌",
    "itens": [
      {
        "tipo": "divisor",
        "id": "div_gigs_prazos",
        "rotulo": "Prazos"
      },
      {
        "tipo": "acao",
        "id": "autogigs_pesq",
        "categoria": "autogigs",
        "nome": "Pesq",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Argos",
          "salvar": "sim"
        },
        "vinculo": "AutoGigs|int sigilo,Despacho|-Pesq,Variados|Atualizar Timeline,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_homol",
        "categoria": "autogigs",
        "nome": "Homol",
        "cor": "#008040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Homologação de Cálculos",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_pec",
        "categoria": "autogigs",
        "nome": "pec",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs pec",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_recado",
        "categoria": "autogigs",
        "nome": "recado",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs ",
          "salvar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_acao_8",
        "categoria": "autogigs",
        "nome": "Ação 8",
        "cor": "#008040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Liberação",
          "salvar": "sim"
        },
        "vinculo": "AutoGigs|AlvBB,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_suspinss",
        "categoria": "autogigs",
        "nome": "SuspINSS",
        "cor": "#800040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sob 24",
          "salvar": "sim"
        },
        "vinculo": "Despacho|SuspINSS,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_suspf",
        "categoria": "autogigs",
        "nome": "Suspf",
        "cor": "#800040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sob 24",
          "salvar": "sim"
        },
        "vinculo": "AutoGigs|ExequentePessoal,Despacho|SuspSEM,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_carta",
        "categoria": "autogigs",
        "nome": "Carta",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "7",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs carta.",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_pz",
        "categoria": "autogigs",
        "nome": "PZ",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "8",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs pz ",
          "salvar": "Não"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_cejusc",
        "categoria": "autogigs",
        "nome": "-cejusc",
        "cor": "#000000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs remessa cejusc",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_sob",
        "categoria": "autogigs",
        "nome": "Sob",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sob ",
          "salvar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_chip",
        "categoria": "autogigs",
        "nome": "CHIP",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sob CHIP",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_pesq_p_exec",
        "categoria": "autogigs",
        "nome": "Pesq p exec",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Argos",
          "salvar": "sim"
        },
        "vinculo": "AutoGigs|int sigilo,Despacho|Pesq P/Exec,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_not",
        "categoria": "autogigs",
        "nome": "Not",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sum",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_pz_exec",
        "categoria": "autogigs",
        "nome": "PZ exec",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "2",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs exec",
          "salvar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_pec_idpj",
        "categoria": "autogigs",
        "nome": "pec idpj",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs pec idpj",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_pec_edital",
        "categoria": "autogigs",
        "nome": "pec edital",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs pec edital",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_pec_dec",
        "categoria": "autogigs",
        "nome": "pec DEC",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs pec dec",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_regc",
        "categoria": "autogigs",
        "nome": "RegC",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "{{USUARIO_PADRAO}}",
          "responsavel_processo": "",
          "observacao": "30/09/2025\nC\nINSS\nAdv\nHP\nCustas",
          "salvar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_aud",
        "categoria": "autogigs",
        "nome": "aud",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs audx",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_csum",
        "categoria": "autogigs",
        "nome": "CSum",
        "cor": "#004040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs csum",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_cord",
        "categoria": "autogigs",
        "nome": "COrd",
        "cor": "#004040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs cord",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_correio",
        "categoria": "autogigs",
        "nome": " correio",
        "cor": "#008040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Intimação correio",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_edital",
        "categoria": "autogigs",
        "nome": " Edital",
        "cor": "#008040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Edital",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_teim",
        "categoria": "autogigs",
        "nome": "teim",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "07/01/2026",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs teimosinha",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_pec_sigilo",
        "categoria": "autogigs",
        "nome": "pec + SIGILO",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sigilo pec",
          "salvar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_idpj_indeferido",
        "categoria": "autogigs",
        "nome": "idpj INDEFERIDO",
        "cor": "#008b8b",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "9",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs IDPJ INDEFERIDO - cumprir sentença se não houve agravo.",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_arq",
        "categoria": "autogigs",
        "nome": "arq",
        "cor": "#008b8b",
        "fase": "todas",
        "payload": {
          "tipo": "preparo",
          "tipo_atividade": "Prazo",
          "prazo": "",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "arq",
          "salvar": "Sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_alvbb",
        "categoria": "autogigs",
        "nome": "AlvBB",
        "cor": "#008040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "6",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "ANA - Alvará BB",
          "salvar": "sim"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_gigs_comentarios",
        "rotulo": "Comentários"
      },
      {
        "tipo": "acao",
        "id": "autogigs_lib0",
        "categoria": "autogigs",
        "nome": "Lib0",
        "cor": "#c0c0c0",
        "fase": "todas",
        "payload": {
          "tipo": "comentario",
          "tipo_atividade": "",
          "prazo": "",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": " Liberação",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_mail",
        "categoria": "autogigs",
        "nome": "Mail",
        "cor": "#c0c0c0",
        "fase": "todas",
        "payload": {
          "tipo": "comentario",
          "tipo_atividade": "",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Bom dia!\nEncaminhamos, pelo presente, despacho anexo que solicita informações sobre o ofício previamente enviado.\nO prazo é de 10 dias, sob as penas indicadas no comando judicial.\nAtt.,\n\n{{ASSINATURA_USUARIO}}",
          "salvar": "sim"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_gigs_lembretes",
        "rotulo": "Lembretes (Post-it API)"
      },
      {
        "tipo": "acao",
        "id": "autogigs_delord",
        "categoria": "autogigs",
        "nome": "DelOrd",
        "cor": "#800080",
        "fase": "todas",
        "payload": {
          "tipo": "lembrete",
          "tipo_atividade": "DomicilioElet",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Domic Eletronico - citação renovada por correio:",
          "salvar": "sim"
        },
        "vinculo": "Comunicação|ord-AR,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_delsum",
        "categoria": "autogigs",
        "nome": "DelSum",
        "cor": "#800080",
        "fase": "todas",
        "payload": {
          "tipo": "lembrete",
          "tipo_atividade": "DomicilioElet",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Domic Eletronico - citação renovada por correio:",
          "salvar": "sim"
        },
        "vinculo": "Comunicação|sum-AR,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_delordv",
        "categoria": "autogigs",
        "nome": "DelOrdV",
        "cor": "#0000ff",
        "fase": "todas",
        "payload": {
          "tipo": "lembrete",
          "tipo_atividade": "DomicilioElet",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Domic Eletronico - citação renovada por correio:",
          "salvar": "sim"
        },
        "vinculo": "Comunicação|ord-ARV,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_delsumv",
        "categoria": "autogigs",
        "nome": "DelSumV",
        "cor": "#0000ff",
        "fase": "todas",
        "payload": {
          "tipo": "lembrete",
          "tipo_atividade": "DomicilioElet",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Domic Eletronico - citação renovada por correio:",
          "salvar": "sim"
        },
        "vinculo": "Comunicação|sum-ARV,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_presc_chip",
        "categoria": "autogigs",
        "nome": "presc chip",
        "cor": "#008040",
        "fase": "todas",
        "payload": {
          "tipo": "lembrete",
          "tipo_atividade": "prescricao",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "sobrestado ou penhora - ",
          "salvar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_cejusc_2",
        "categoria": "autogigs",
        "nome": "Cejusc",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "lembrete",
          "tipo_atividade": "Cejusc",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "rcte concorda discorda\nrcda concorda discorda",
          "salvar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "autogigs_bloq",
        "categoria": "autogigs",
        "nome": "Bloq",
        "cor": "#808000",
        "fase": "todas",
        "payload": {
          "tipo": "lembrete",
          "tipo_atividade": "Bloqueio",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Bloqueio positivo - processar após IDPJ",
          "salvar": "sim"
        },
        "vinculo": "Comunicação|IDPJDef,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_mddok",
        "categoria": "autogigs",
        "nome": "MddOK",
        "cor": "#808000",
        "fase": "todas",
        "payload": {
          "tipo": "lembrete",
          "tipo_atividade": "Mdd positivo",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": " - já mudado na autuação",
          "salvar": "nao"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_gigs_ocultos",
        "rotulo": "Vínculos / Ocultos"
      },
      {
        "tipo": "acao",
        "id": "autogigs_idpj",
        "categoria": "autogigs",
        "nome": "IDPJ",
        "cor": "#ff8040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "09/01/2024",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": " - Mandado de Convênios",
          "salvar": "sim"
        },
        "oculto": true,
        "vinculo": "Despacho|IDPJ,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_lib_ana",
        "categoria": "autogigs",
        "nome": "Lib Ana",
        "cor": "#008040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Liberação",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_calcargos",
        "categoria": "autogigs",
        "nome": "CalcArgos",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "comentario",
          "tipo_atividade": "",
          "prazo": "LOCAL",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": " Calc Argos",
          "salvar": "sim"
        },
        "oculto": true,
        "vinculo": "Despacho|-Pesq,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_pesq_acordo",
        "categoria": "autogigs",
        "nome": "Pesq Acordo",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": " - Mandado de Convênios (acordo)",
          "salvar": "sim"
        },
        "oculto": true,
        "vinculo": "Despacho|-Pesq,Atualizar Pagina|Atualizar Pagina,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_ciao",
        "categoria": "autogigs",
        "nome": "ciao",
        "cor": "#400040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "7",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs mdd pendente email enviado",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_tei",
        "categoria": "autogigs",
        "nome": "-tei",
        "cor": "#000000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "23",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs resultado",
          "salvar": "nao"
        },
        "oculto": true,
        "vinculo": "Atualizar Pagina|Atualizar Pagina,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_ext",
        "categoria": "autogigs",
        "nome": "-ext",
        "cor": "#000000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "3",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": " liberação extrato bloqueios de ~",
          "salvar": "não"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_pzarq",
        "categoria": "autogigs",
        "nome": "-pzARQ",
        "cor": "#000000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "7",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs arq apos serasa",
          "salvar": "Sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_ajustar_sobrest",
        "categoria": "autogigs",
        "nome": "AJUSTAR SOBREST",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs AJUSTAR SOBREST",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_pzsisb",
        "categoria": "autogigs",
        "nome": "PZsisb",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "2",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sisb resp ",
          "salvar": "Não"
        },
        "oculto": true,
        "vinculo": "Atualizar Pagina|Atualizar Pagina,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_sob_mes",
        "categoria": "autogigs",
        "nome": "Sob mes",
        "cor": "#0080c0",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "8",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sob m",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_carta_2",
        "categoria": "autogigs",
        "nome": "carta",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "5",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs carta",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_mover_exec",
        "categoria": "autogigs",
        "nome": "mover exec",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs exec",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_exec1",
        "categoria": "autogigs",
        "nome": "Exec1",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "2",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs exec",
          "salvar": "sim"
        },
        "oculto": true,
        "vinculo": "AutoGigs|Pesq,Despacho|-Pesq,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "autogigs_pec_cp",
        "categoria": "autogigs",
        "nome": "pec cp",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs pec cp",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_pecdec",
        "categoria": "autogigs",
        "nome": "pecdec",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs pec dec",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_int_sigilo",
        "categoria": "autogigs",
        "nome": "int sigilo",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sigilo",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_sob24",
        "categoria": "autogigs",
        "nome": "Sob24",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sob 24",
          "salvar": "nao"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_pec_oficio",
        "categoria": "autogigs",
        "nome": "pec oficio",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs pec oficio",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_citar",
        "categoria": "autogigs",
        "nome": "citar",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "c.ord c.sum",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_checar_bloq",
        "categoria": "autogigs",
        "nome": "checar bloq",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs checar se restou bloqueios",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_mddposdom",
        "categoria": "autogigs",
        "nome": "mddposdom",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs mandado apos domicilio",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_exequentepessoal",
        "categoria": "autogigs",
        "nome": "ExequentePessoal",
        "cor": "#008040",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs exequente pessoal",
          "salvar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_apagar",
        "categoria": "autogigs",
        "nome": "Apagar",
        "cor": "#dc2626",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "pet - apagar",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_aud_1",
        "categoria": "autogigs",
        "nome": "Aud -1",
        "cor": "#0f766e",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs aud",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_aud_1_2",
        "categoria": "autogigs",
        "nome": "Aud 1",
        "cor": "#0f766e",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs aud",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_teimosinha",
        "categoria": "autogigs",
        "nome": "Teimosinha",
        "cor": "#b45309",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs teimosinha",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_homologacao",
        "categoria": "autogigs",
        "nome": "Homologacao",
        "cor": "#15803d",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "{{USUARIO_PADRAO}}",
          "responsavel_processo": "",
          "observacao": "Homologacao",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_lib",
        "categoria": "autogigs",
        "nome": "Liberacao",
        "cor": "#15803d",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "Liberacao",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_cumprir",
        "categoria": "autogigs",
        "nome": "Cumprir",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs cumprir",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_censec",
        "categoria": "autogigs",
        "nome": "CENSEC",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs censec",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_ccs",
        "categoria": "autogigs",
        "nome": "CCS",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs ccs",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_serp",
        "categoria": "autogigs",
        "nome": "SERP",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs serp",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_sniper",
        "categoria": "autogigs",
        "nome": "SNIPER",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs sniper",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_infojud",
        "categoria": "autogigs",
        "nome": "INFOJUD",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "xs infojud",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_hab_adv_div",
        "categoria": "autogigs",
        "nome": "Hab Adv Div",
        "cor": "#7c3aed",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "hab adv diverso",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_hab_exclusao",
        "categoria": "autogigs",
        "nome": "Hab Exclusao",
        "cor": "#7c3aed",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "hab pede exclusao",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "autogigs_hab_div_excl",
        "categoria": "autogigs",
        "nome": "Hab Div+Excl",
        "cor": "#7c3aed",
        "fase": "todas",
        "payload": {
          "tipo": "prazo",
          "tipo_atividade": "Prazo",
          "prazo": "-1",
          "responsavel": "",
          "responsavel_processo": "",
          "observacao": "hab adv diverso + exclusao",
          "salvar": "sim",
          "petPreset": true
        },
        "oculto": true
      }
    ]
  },
  {
    "id": "anexar",
    "nome": "Anexar",
    "icone": "📎",
    "itens": [
      {
        "tipo": "divisor",
        "id": "div_anex_geral",
        "rotulo": "Certidões & Juntadas"
      },
      {
        "tipo": "acao",
        "id": "anexar_devcp",
        "categoria": "anexar",
        "nome": "DEVCP",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "CP DEVOLVIDA",
          "sigilo": "não",
          "modelo": "XJ2 D",
          "assinar": "não"
        },
        "vinculo": "Movimento|ArqCP,Atualizar Pagina|Atualizar Pagina,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "anexar_parcial_desp",
        "categoria": "anexar",
        "nome": "Parcial+Desp",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "BLOQUEIO PARCIAL",
          "sigilo": "não",
          "modelo": "XSISBPARCIAL",
          "assinar": "não"
        },
        "vinculo": "Despacho|Parcial,AutoGigs|pec,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "anexar_sbjneg",
        "categoria": "anexar",
        "nome": "SBJNEG",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "CONSULTA NEGATIVA SISBAJUD",
          "sigilo": "não",
          "modelo": "xjSISBNEG",
          "assinar": "não"
        },
        "vinculo": "Despacho|Meios,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "anexar_carta",
        "categoria": "anexar",
        "nome": "Carta",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "Rastreamentos E-Carta ",
          "sigilo": "não",
          "modelo": "xs carta",
          "assinar": "não"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_juntada_1pdf",
        "categoria": "anexar",
        "nome": "juntada 1PDF",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "- ",
          "sigilo": "não",
          "modelo": "PDF",
          "assinar": "NÃO"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_aud",
        "categoria": "anexar",
        "nome": "Aud",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "Gravação e transcrição de audiência",
          "sigilo": "nao",
          "modelo": "xgrava",
          "assinar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_siscon",
        "categoria": "anexar",
        "nome": "Siscon",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "Valores disponíveis Siscon",
          "sigilo": "nao",
          "modelo": "xsiscon",
          "assinar": "nao"
        },
        "vinculo": "AutoGigs|Lib0,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "anexar_extrato",
        "categoria": "anexar",
        "nome": "Extrato",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Extrato Bancário",
          "descricao": "EXTRATO COM VALORES SISCON",
          "sigilo": "nao",
          "modelo": "PDF",
          "assinar": "sim"
        },
        "vinculo": "AutoGigs|Lib0,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "anexar_arisp",
        "categoria": "anexar",
        "nome": "ARISP",
        "cor": "#c0c0c0",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "Pesquisa ARISP",
          "sigilo": "não",
          "modelo": "xjarisp",
          "assinar": "não"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_teimosinha",
        "categoria": "anexar",
        "nome": "teimosinha",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "Teimosinha CONSULTA",
          "sigilo": "sim[Polo Ativo]",
          "modelo": "xteim",
          "assinar": "nao"
        },
        "vinculo": "AutoGigs|-tei,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "anexar_reg",
        "categoria": "anexar",
        "nome": "Reg$",
        "cor": "#ff80c0",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "PAGAMENTOS REGISTRADOS",
          "sigilo": "nao",
          "modelo": "xsval",
          "assinar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_juntadaprov",
        "categoria": "anexar",
        "nome": "juntadaPROV",
        "cor": "#ff8040",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "inéditos juntados na provisória",
          "sigilo": "não",
          "modelo": "xspecas",
          "assinar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_provdocs",
        "categoria": "anexar",
        "nome": "Provdocs",
        "cor": "#ff8040",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "Docs. inéditos do principal",
          "sigilo": "não",
          "modelo": "xprovdocs",
          "assinar": "não"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_generica",
        "categoria": "anexar",
        "nome": "GENÉRICA",
        "cor": "#c0c0c0",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "Juntada",
          "sigilo": "nao",
          "modelo": "xjuntada",
          "assinar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_terceiros",
        "categoria": "anexar",
        "nome": "Terceiros",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "Autuação de Terceiros Interessados - penhora",
          "sigilo": "não",
          "modelo": "autuaterc",
          "assinar": "não"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_desbloq",
        "categoria": "anexar",
        "nome": "Desbloq",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "Cancelamento e desbloqueio enviados",
          "sigilo": "nao",
          "modelo": "xjdesbl",
          "assinar": "nao"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_renajud_pdf",
        "categoria": "anexar",
        "nome": "RENAJUD PDF",
        "cor": "#004080",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "RENAJUD OK",
          "sigilo": "nao",
          "modelo": "PDF",
          "assinar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_mail",
        "categoria": "anexar",
        "nome": "Mail",
        "cor": "#c0c0c0",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "e-mail enviado",
          "sigilo": "nao",
          "modelo": "xsmail",
          "assinar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_exclusao_reclamada",
        "categoria": "anexar",
        "nome": "Exclusao reclamada",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "Exclusão de reclamada",
          "sigilo": "nao",
          "modelo": "exclusao de re",
          "assinar": "sim"
        }
      },
      {
        "tipo": "acao",
        "id": "anexar_sisbcancelado",
        "categoria": "anexar",
        "nome": "SisbCancelado",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "Certidão",
          "descricao": "cancelamento Sisbajud+Transferência e desbloqueio de sobras",
          "sigilo": "nao",
          "modelo": "sisbcancel",
          "assinar": "nao"
        },
        "vinculo": "AutoGigs|checar bloq,Nenhum"
      },
      {
        "tipo": "divisor",
        "id": "div_anex_ocultos",
        "rotulo": "Vínculos / Ocultos"
      },
      {
        "tipo": "acao",
        "id": "anexar_subs_sem_reserva",
        "categoria": "anexar",
        "nome": "SUBS SEM RESERVA",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "Retificação da Autuação",
          "sigilo": "nao",
          "modelo": ".Retificação - Sub",
          "assinar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "anexar_devolvida",
        "categoria": "anexar",
        "nome": "Devolvida",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "Notificacão Devolvida",
          "sigilo": "nao",
          "modelo": ".Not. D",
          "assinar": "nao"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "anexar_calc",
        "categoria": "anexar",
        "nome": "Calc",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "Planilha de a",
          "descricao": "Atualização de Cálculos",
          "sigilo": "nao",
          "modelo": "PDF",
          "assinar": "sim"
        },
        "oculto": true
      },
      {
        "tipo": "acao",
        "id": "anexar_infojud",
        "categoria": "anexar",
        "nome": "INFOJUD",
        "cor": "#008080",
        "fase": "todas",
        "payload": {
          "tipo": "certidão",
          "descricao": "PESQUISA INFOJUD",
          "sigilo": "nao",
          "modelo": "XINFOJUDJ",
          "assinar": "nao"
        },
        "oculto": true,
        "vinculo": "Comunicação|DocSigilo,Nenhum"
      }
    ]
  },
  {
    "id": "comunicacao",
    "nome": "PEC",
    "icone": "✉️",
    "itens": [
      {
        "tipo": "divisor",
        "id": "div_pec_intimacoes",
        "rotulo": "Intimações"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_decisao",
        "categoria": "comunicacao",
        "nome": "Decisão",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "10",
          "descricao": "Intimação",
          "sigilo": "nao",
          "modelo": "xs dec reg",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        }
      },
      {
        "tipo": "acao",
        "id": "comunicacao_idpjdef",
        "categoria": "comunicacao",
        "nome": "IDPJDef",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "17",
          "descricao": "Defesa IDPJ",
          "sigilo": "nao",
          "modelo": "xidpj c",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|ag pz-,AutoGigs|Carta,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_erro_int",
        "categoria": "comunicacao",
        "nome": "Erro int",
        "cor": "#800080",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Intimação",
          "sigilo": "nao",
          "modelo": "xdecsi",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:sim;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "comunicacao_decsigilosa",
        "categoria": "comunicacao",
        "nome": "DecSigilosa",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "30",
          "descricao": "Intimação doc sigiloso",
          "sigilo": "sim",
          "modelo": "xdecsig",
          "salvar": "sim",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:sim;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_exeq",
        "categoria": "comunicacao",
        "nome": "Exeq",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Intimação pessoal exequente",
          "sigilo": "nao",
          "modelo": "xsexeq",
          "salvar": "sim",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "comunicacao_pgtodom",
        "categoria": "comunicacao",
        "nome": "PgtoDom",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Intimação pagamento dom eletronico",
          "sigilo": "nao",
          "modelo": "pagtodom",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        }
      },
      {
        "tipo": "acao",
        "id": "comunicacao_sigilo",
        "categoria": "comunicacao",
        "nome": "Sigilo",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "8",
          "descricao": "Ciencia doc sigiloso",
          "sigilo": "não",
          "modelo": "ENTE - CONCE",
          "salvar": "não",
          "fluxo": "não",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_emolumentos",
        "categoria": "comunicacao",
        "nome": "Emolumentos",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "1",
          "descricao": "Emolumentos cnib",
          "sigilo": "nao",
          "modelo": "cnib emo",
          "salvar": "sim",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:sim;terceiros:não;assinar:sim;trt:não;autoridade:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "comunicacao_exeq_2",
        "categoria": "comunicacao",
        "nome": "exeq",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "0",
          "descricao": "ciencia pessoal do exequente",
          "sigilo": "nao",
          "modelo": "xsexeq",
          "salvar": "sim",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:sim;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        }
      },
      {
        "tipo": "acao",
        "id": "comunicacao_idpjsent",
        "categoria": "comunicacao",
        "nome": "IDPJsent",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Intimação",
          "subtipo": "Intimação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "10",
          "descricao": "Sentença IDPJ",
          "sigilo": "nao",
          "modelo": "sent idpj",
          "salvar": "sim",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_pec_mandado",
        "rotulo": "Mandado"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_excluir",
        "categoria": "comunicacao",
        "nome": "Excluir",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Mandado",
          "subtipo": "Mandado",
          "tipo_prazo": "Dias Úteis",
          "prazo": "1",
          "descricao": "Exclusão Convênios",
          "sigilo": "nao",
          "modelo": "Exclusão SERASA/C",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:sim;primeiro:sim;terceiros:não;assinar:não;trt:sim;autoridade:não;]"
        },
        "vinculo": "AutoGigs|arq,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_genericomdd",
        "categoria": "comunicacao",
        "nome": "Genéricomdd",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "Mandado",
          "subtipo": "Mandado",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Mandado",
          "sigilo": "nao",
          "modelo": "02 - Genérico intimação",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_mdd_cpgeral",
        "categoria": "comunicacao",
        "nome": "mdd CPGERAL",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "tipo": "Mandado",
          "subtipo": "Mandado",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Mandado",
          "sigilo": "nao",
          "modelo": "mdd cp geral",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_mddaud",
        "categoria": "comunicacao",
        "nome": "MDDAUD",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Mandado",
          "subtipo": "Mandado",
          "tipo_prazo": "Dias Úteis",
          "prazo": "1",
          "descricao": "Mandado",
          "sigilo": "não",
          "modelo": "XMDD AUD",
          "salvar": "não",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_mddpgto",
        "categoria": "comunicacao",
        "nome": "MddPGTO",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Mandado",
          "subtipo": "Mandado",
          "tipo_prazo": "Dias Úteis",
          "prazo": "2",
          "descricao": "Mandado PAGAMENTO",
          "sigilo": "nao",
          "modelo": "mddpgt",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:sim;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_mdd_sentenca",
        "categoria": "comunicacao",
        "nome": "Mdd Sentença",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "Mandado",
          "subtipo": "Mandado",
          "tipo_prazo": "Dias Úteis",
          "prazo": "8",
          "descricao": "Intimação Sentença",
          "sigilo": "nao",
          "modelo": "MandadoSentença",
          "salvar": "sim",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:sim;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_mdd_reit",
        "categoria": "comunicacao",
        "nome": "Mdd Reit",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "Mandado",
          "subtipo": "Mandado",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Reiteração oficio por Mdd",
          "sigilo": "nao",
          "modelo": "mddreit",
          "salvar": "sim",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:não;terceiros:sim;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_gaepp",
        "categoria": "comunicacao",
        "nome": "GAEPP",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "Mandado",
          "subtipo": "Mandado",
          "tipo_prazo": "Dias Úteis",
          "prazo": "1",
          "descricao": "Pesquisas GAEPP",
          "sigilo": "sim",
          "modelo": "00-Mandado de Pesquisas",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        },
        "oculto": true
      },
      {
        "tipo": "divisor",
        "id": "div_pec_edital",
        "rotulo": "Edital"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_editaldec_passivo",
        "categoria": "comunicacao",
        "nome": "EDITALDEC [passivo]",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Edital",
          "subtipo": "Edital",
          "tipo_prazo": "Dias Úteis",
          "prazo": "8",
          "descricao": "Edital",
          "sigilo": "nao",
          "modelo": "3DEC",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:sim;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_editalaud",
        "categoria": "comunicacao",
        "nome": "EDITALaud",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Edital",
          "subtipo": "Edital",
          "tipo_prazo": "Dias Úteis",
          "prazo": "1",
          "descricao": "Edital AUD",
          "sigilo": "não",
          "modelo": "1Cit",
          "salvar": "não",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_edital_def_idpj",
        "categoria": "comunicacao",
        "nome": "EDITAL def idpj",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Edital",
          "subtipo": "Edital",
          "tipo_prazo": "Dias Úteis",
          "prazo": "15",
          "descricao": "Edital defesa idpj",
          "sigilo": "não",
          "modelo": "IDPJ (Edital)",
          "salvar": "não",
          "fluxo": "não",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_editalpgto",
        "categoria": "comunicacao",
        "nome": "EditalPGTO",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Edital",
          "subtipo": "Edital",
          "tipo_prazo": "Dias Úteis",
          "prazo": "2",
          "descricao": "Edital PAGAMENTO",
          "sigilo": "nao",
          "modelo": "PagamentoEd",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:sim;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_editalsentenca_passivo",
        "categoria": "comunicacao",
        "nome": "EditalSentença [passivo]",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Edital",
          "subtipo": "Edital",
          "tipo_prazo": "Dias Úteis",
          "prazo": "8",
          "descricao": "Edital de Sentença",
          "sigilo": "nao",
          "modelo": "ditalsent",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:sim;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|ag pz-,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_editalvirt",
        "categoria": "comunicacao",
        "nome": "EDITALvirt",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Edital",
          "subtipo": "Edital",
          "tipo_prazo": "Dias Úteis",
          "prazo": "1",
          "descricao": "Edital AUD virtual",
          "sigilo": "nao",
          "modelo": "edital aud",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        },
        "oculto": true,
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "divisor",
        "id": "div_pec_notificacao",
        "rotulo": "Notificação"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_ordd",
        "categoria": "comunicacao",
        "nome": "ordD",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Notificação Inicial",
          "subtipo": "Notificação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "zordd",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_sumd",
        "categoria": "comunicacao",
        "nome": "sumD",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "tipo": "Notificação Inicial",
          "subtipo": "Notificação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Not UNA ",
          "sigilo": "nao",
          "modelo": "zsumd",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_ordvd",
        "categoria": "comunicacao",
        "nome": "ordVD",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "Notificação Inicial",
          "subtipo": "Notificação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "vord.",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_sumvd",
        "categoria": "comunicacao",
        "nome": "sumVD",
        "cor": "#008000",
        "fase": "todas",
        "payload": {
          "tipo": "Notificação Inicial",
          "subtipo": "Notificação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Not UNA ",
          "sigilo": "nao",
          "modelo": "v.sum",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_sum_ar",
        "categoria": "comunicacao",
        "nome": "sum-AR",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "Notificação Inicial",
          "subtipo": "Notificação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Not UNA ",
          "sigilo": "nao",
          "modelo": "Ar-Sum",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": ""
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_ord_ar",
        "categoria": "comunicacao",
        "nome": "ord-AR",
        "cor": "#ff0000",
        "fase": "todas",
        "payload": {
          "tipo": "Notificação Inicial",
          "subtipo": "Notificação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "Ar-ord",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_ord_arv",
        "categoria": "comunicacao",
        "nome": "ord-ARV",
        "cor": "#0000ff",
        "fase": "todas",
        "payload": {
          "tipo": "Notificação Inicial",
          "subtipo": "Notificação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "",
          "sigilo": "nao",
          "modelo": "arvord",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      },
      {
        "tipo": "acao",
        "id": "comunicacao_sum_arv",
        "categoria": "comunicacao",
        "nome": "sum-ARV",
        "cor": "#0000ff",
        "fase": "todas",
        "payload": {
          "tipo": "Notificação Inicial",
          "subtipo": "Notificação",
          "tipo_prazo": "Dias Úteis",
          "prazo": "5",
          "descricao": "Not UNA ",
          "sigilo": "nao",
          "modelo": "arvsum",
          "salvar": "nao",
          "fluxo": "nao",
          "comandosEspeciais": "[ativo:não;passivo:não;terceiros:não;assinar:não;trt:não;autoridade:não;]"
        },
        "vinculo": "Movimento|Ag Aud,Nenhum"
      }
    ]
  },
  {
    "id": "movimento",
    "nome": "Movimento",
    "icone": "🔀",
    "itens": [
      {
        "tipo": "divisor",
        "id": "div_mov_transicoes",
        "rotulo": "Transições & Sobrestamento"
      },
      {
        "tipo": "acao",
        "id": "movimento_iniciaexec",
        "categoria": "movimento",
        "nome": "IniciaExec",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "destino": "Iniciar execução",
          "chip": "",
          "responsavel": ""
        }
      },
      {
        "tipo": "acao",
        "id": "movimento_arqdef",
        "categoria": "movimento",
        "nome": "ArqDef",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "destino": "Arquivar [Arquivo]",
          "chip": "",
          "responsavel": ""
        }
      },
      {
        "tipo": "acao",
        "id": "movimento_cejusc",
        "categoria": "movimento",
        "nome": "cejusc",
        "cor": "#b22222",
        "fase": "todas",
        "payload": {
          "destino": "encaminhar ao ce",
          "chip": "",
          "responsavel": ""
        }
      },
      {
        "tipo": "acao",
        "id": "movimento_sobrest_liq",
        "categoria": "movimento",
        "nome": "Sobrest Liq",
        "cor": "#800080",
        "fase": "todas",
        "payload": {
          "destino": "Sobrestamento[declaração incidente 10/08/2024]",
          "chip": "",
          "responsavel": ""
        }
      },
      {
        "tipo": "acao",
        "id": "movimento_ag_pz",
        "categoria": "movimento",
        "nome": "ag pz-",
        "cor": "#b22222",
        "fase": "todas",
        "payload": {
          "destino": "Aguardando Prazo",
          "chip": "",
          "responsavel": ""
        }
      },
      {
        "tipo": "acao",
        "id": "movimento_sobrest_frustrada_2a",
        "categoria": "movimento",
        "nome": "Sobrest Frustrada 2A",
        "cor": "#ff8000",
        "fase": "todas",
        "payload": {
          "destino": "Sobrestamento[Execução Frustada 15/09/2025]",
          "chip": "",
          "responsavel": ""
        }
      },
      {
        "tipo": "acao",
        "id": "movimento_ag_aud",
        "categoria": "movimento",
        "nome": "Ag Aud",
        "cor": "#b22222",
        "fase": "todas",
        "payload": {
          "destino": "Aguardando Audiência",
          "chip": "",
          "responsavel": ""
        }
      },
      {
        "tipo": "acao",
        "id": "movimento_remessa",
        "categoria": "movimento",
        "nome": "Remessa",
        "cor": "#b22222",
        "fase": "todas",
        "payload": {
          "destino": "Remeter ao",
          "chip": "",
          "responsavel": ""
        }
      },
      {
        "tipo": "acao",
        "id": "movimento_arqcp",
        "categoria": "movimento",
        "nome": "ArqCP",
        "cor": "#0080ff",
        "fase": "todas",
        "payload": {
          "destino": "Arquivar [Arquivar carta]",
          "chip": "",
          "responsavel": ""
        }
      }
    ]
  },
  {
    "id": "ferramentas",
    "nome": "Ferramentas",
    "icone": "🛠️",
    "itens": [
      {
        "tipo": "divisor",
        "id": "div_ferr_processo",
        "rotulo": "Utilitários de Processo"
      },
      {
        "tipo": "acao",
        "id": "ferramentas_guardar_partes",
        "categoria": "ferramentas",
        "nome": "Guardar Partes",
        "cor": "#0f766e",
        "fase": "todas",
        "payload": {
          "id": "Guardar Dados Partes"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_100_digital_toggle",
        "categoria": "ferramentas",
        "nome": "100% Digital (Toggle)",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "id": "Juizo 100 Digital"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_100_digital_ativar",
        "categoria": "ferramentas",
        "nome": "100% Digital (Ativar)",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "id": "Juizo 100 Digital On"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_abrir_pje_calc",
        "categoria": "ferramentas",
        "nome": "Abrir PJe-Calc",
        "cor": "#7c3aed",
        "fase": "todas",
        "payload": {
          "id": "Abrir PJeCalc"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_atualizacao_rapida",
        "categoria": "ferramentas",
        "nome": "Atualização Rápida",
        "cor": "#9333ea",
        "fase": "todas",
        "payload": {
          "id": "Atualizacao Rapida"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_argos_poupa",
        "categoria": "ferramentas",
        "nome": "Argos Poupa",
        "cor": "#0f766e",
        "fase": "todas",
        "payload": {
          "id": "Argos Poupa"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_ferr_bndt_sigilo",
        "rotulo": "BNDT & Sigilo"
      },
      {
        "tipo": "acao",
        "id": "ferramentas_incluir_bndt",
        "categoria": "ferramentas",
        "nome": "Incluir BNDT",
        "cor": "#b91c1c",
        "fase": "todas",
        "payload": {
          "id": "Incluir BNDT"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_excluir_bndt",
        "categoria": "ferramentas",
        "nome": "Excluir BNDT",
        "cor": "#15803d",
        "fase": "todas",
        "payload": {
          "id": "Excluir BNDT"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_abrir_bndt",
        "categoria": "ferramentas",
        "nome": "Abrir BNDT",
        "cor": "#475569",
        "fase": "todas",
        "payload": {
          "id": "Abrir BNDT"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_sigilo_visib_autor",
        "categoria": "ferramentas",
        "nome": "Sigilo + Visib. Autor",
        "cor": "#6d28d9",
        "fase": "todas",
        "payload": {
          "id": "Aplicar Sigilo"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_remover_sigilo",
        "categoria": "ferramentas",
        "nome": "Remover Sigilo",
        "cor": "#7e22ce",
        "fase": "todas",
        "payload": {
          "id": "Remover Sigilo"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_ferr_gigs_prazos",
        "rotulo": "GIGS, Prazos & Sobrestamento"
      },
      {
        "tipo": "acao",
        "id": "ferramentas_cancelar_conclusao",
        "categoria": "ferramentas",
        "nome": "Cancelar Conclusão",
        "cor": "#d97706",
        "fase": "todas",
        "payload": {
          "id": "Cancelar Conclusao"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_encerrar_sobrest",
        "categoria": "ferramentas",
        "nome": "Encerrar Sobrest.",
        "cor": "#ea580c",
        "fase": "todas",
        "payload": {
          "id": "Encerrar Sobrestamento"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_limpar_gigs_venc",
        "categoria": "ferramentas",
        "nome": "Limpar GIGS Venc.",
        "cor": "#dc2626",
        "fase": "todas",
        "payload": {
          "id": "Limpar GIGS Vencidos"
        }
      },
      {
        "tipo": "acao",
        "id": "ferr_limpar_gigs_usuario",
        "categoria": "ferramentas",
        "nome": "Limpar GIGS do Usuário",
        "cor": "#b91c1c",
        "fase": "todas",
        "payload": {
          "id": "Limpar GIGS do Usuário",
          "usuario": "{{USUARIO_PADRAO}}",
          "usarUsuarioPadrao": true
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_fechar_prazos",
        "categoria": "ferramentas",
        "nome": "Fechar Prazos",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "id": "Fechar Prazos Abertos"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_remover_chip_prazo",
        "categoria": "ferramentas",
        "nome": "Remover Chip Prazo",
        "cor": "#be185d",
        "fase": "todas",
        "payload": {
          "id": "Remover Chip Prazo"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_ferr_pagina",
        "rotulo": "Página & Navegação"
      },
      {
        "tipo": "acao",
        "id": "ferramentas_atualizar_timeline",
        "categoria": "ferramentas",
        "nome": "Atualizar Timeline",
        "cor": "#0284c7",
        "fase": "todas",
        "payload": {
          "id": "Atualizar Timeline"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_atualizar_pagina",
        "categoria": "ferramentas",
        "nome": "Atualizar Página",
        "cor": "#0369a1",
        "fase": "todas",
        "payload": {
          "id": "Atualizar Pagina"
        }
      },
      {
        "tipo": "acao",
        "id": "ferramentas_fechar_pagina",
        "categoria": "ferramentas",
        "nome": "Fechar Página",
        "cor": "#475569",
        "fase": "todas",
        "payload": {
          "id": "Fechar Pagina"
        }
      },
      {
        "tipo": "divisor",
        "id": "div_ferr_retificar",
        "rotulo": "Retificação de Autuação"
      },
      {
        "tipo": "acao",
        "id": "retif_excluir_partes",
        "categoria": "ferramentas",
        "nome": "Excluir Partes",
        "cor": "#dc2626",
        "fase": "todas",
        "payload": {
          "id": "Retificar Excluir Partes",
          "petPreset": true
        }
      },
      {
        "tipo": "acao",
        "id": "retif_incluir_pf",
        "categoria": "ferramentas",
        "nome": "Incluir PF",
        "cor": "#1d4ed8",
        "fase": "todas",
        "payload": {
          "id": "Retificar Incluir PF",
          "petPreset": true
        }
      },
      {
        "tipo": "acao",
        "id": "retif_incluir_pj",
        "categoria": "ferramentas",
        "nome": "Incluir PJ",
        "cor": "#0f766e",
        "fase": "todas",
        "payload": {
          "id": "Retificar Incluir PJ",
          "petPreset": true
        }
      },
      {
        "tipo": "acao",
        "id": "retif_incluir_uniao",
        "categoria": "ferramentas",
        "nome": "Incluir União (INSS)",
        "cor": "#7c3aed",
        "fase": "todas",
        "payload": {
          "id": "Retificar Incluir Uniao INSS",
          "petPreset": true
        }
      },
      {
        "tipo": "acao",
        "id": "retif_incluir_mpt",
        "categoria": "ferramentas",
        "nome": "Incluir MPT",
        "cor": "#6d28d9",
        "fase": "todas",
        "payload": {
          "id": "Retificar Incluir MPT",
          "petPreset": true
        }
      }
    ]
  }
];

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
 * Constrói o catálogo padrão completo (318 botões distribuídos nas 7 abas, incluindo
 * a aba Petição com os 29 modelos `xp*` organizados em Geral, Conhecimento, Liquidação e Execução),
 * organizado em divisores nomeados e sem hardcodes pessoais.
 */
export function criarCatalogoPadrao(
  usuarioPadrao = detectarRegionalAtual().usuarioPadrao,
): GrupoAcoes[] {
  return aplicarParametrosUsuario(GRUPOS_BASE_COMPLETO, usuarioPadrao);
}

export const CATALOGO_PADRAO: GrupoAcoes[] = criarCatalogoPadrao();

/**
 * Migra um catálogo salvo pelo usuário garantindo que o grupo padrão `peticao`
 * (com os 29 modelos `xp*` e suas 4 divisões) seja inserido ao lado de `despacho`
 * quando ainda não existir na configuração salva, sem perder nenhuma customização.
 */
export function migrarCatalogoUsuario(
  salvo: GrupoAcoes[],
  usuarioPadrao = detectarRegionalAtual().usuarioPadrao,
): GrupoAcoes[] {
  const resultado = salvo.map((g) => ({
    ...g,
    itens: g.itens.map((it) => (it.tipo === 'divisor' ? { ...it } : { ...it, payload: { ...it.payload } })),
  }));

  if (!resultado.some((g) => g.id === 'peticao')) {
    const padrao = criarCatalogoPadrao(usuarioPadrao);
    const grupoPeticao = padrao.find((g) => g.id === 'peticao');
    if (grupoPeticao) {
      const idxDespacho = resultado.findIndex((g) => g.id === 'despacho');
      const posInsercao = idxDespacho >= 0 ? idxDespacho + 1 : 0;
      resultado.splice(posInsercao, 0, grupoPeticao);
    }
  }

  return resultado;
}

export function carregarCatalogoUsuario(
  usuarioPadrao = detectarRegionalAtual().usuarioPadrao,
): GrupoAcoes[] {
  const salvo = storage.get<unknown>(CHAVE_CATALOGO_USUARIO, null);
  if (Array.isArray(salvo) && salvo.length > 0) {
    const migrado = migrarCatalogoUsuario(salvo as GrupoAcoes[], usuarioPadrao);
    if (migrado.length !== salvo.length) {
      storage.set(CHAVE_CATALOGO_USUARIO, migrado);
    }
    return migrado;
  }
  return criarCatalogoPadrao(usuarioPadrao);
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
  return criarCatalogoPadrao(usuarioPadrao);
}
