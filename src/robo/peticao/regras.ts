/**
 * Motor puro de análise de petições ("O texto contém" + E/OU/Não contém/Próximo de/Regex)
 * + Filtros de Partes e Timeline + Catálogo dos 5 grupos de regras.
 * Portado de `Script/pjeactions/robo_peticao_regras.js` para TypeScript strict (100% puro, sem acesso a DOM).
 */
export * from './contexto-processual';
export * from './regras-motor';
export * from './regras-catalogo';
