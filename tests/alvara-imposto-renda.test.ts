import { afterEach, describe, expect, it, vi } from 'vitest';
import { extrairValoresDecisao } from '@/modules/alvara/extracao';
import { carregarEstadoAlvara, criarEstadoAlvara, salvarEstadoAlvara } from '@/modules/alvara/estado';
import { abrirOverlayAlvara } from '@/modules/alvara/overlay-painel1';
import { montarDockAlvara } from '@/modules/alvara/dock-painel2';
import * as siscondj from '@/modules/alvara/preenchimento-siscondj';

afterEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('Imposto de Renda no painel de Alvará', () => {
  it('cria e mantém o card da verba extraída da decisão', () => {
    const decisao = '2- Proceda a Secretaria à transferência do valor de R$ 889,35, referente ao IR, ao órgão competente, via Siscondj.';
    const estado = criarEstadoAlvara(extrairValoresDecisao(decisao), null);
    expect(estado.itens).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'imposto-renda', tipo: 'Imposto de Renda', valor: 'R$ 889,35', destinoTipo: 'DARF', siscon: false }),
    ]));
    const overlay = abrirOverlayAlvara(estado);
    const card = overlay.querySelector<HTMLElement>('[data-item-id="imposto-renda"]');
    expect(card).not.toBeNull();
    expect(card?.querySelector<HTMLInputElement>('[data-field="valor"]')?.value).toBe('R$ 889,35');
    expect(card?.querySelector<HTMLSelectElement>('[data-field="destinoTipo"]')?.value).toBe('DARF');
    expect(card?.querySelector('[data-siscon-button]')).toBeNull();
  });

  it('mostra o card de IR no painel 2 do SISCONDJ', () => {
    vi.spyOn(siscondj, 'ehPaginaSiscondj').mockReturnValue(true);
    const preencher = vi.spyOn(siscondj, 'executarPreenchimentoSiscondj').mockResolvedValue();
    const estado = criarEstadoAlvara(extrairValoresDecisao('R$ 889,35, referente ao IR'), null);
    salvarEstadoAlvara(estado);
    const card = montarDockAlvara()?.querySelector<HTMLElement>('[data-card-id="imposto-renda"]');
    expect(card).toBeTruthy();
    expect(card?.textContent).toContain('Imposto de Renda');
    expect(card?.querySelector<HTMLInputElement>('[data-campo="valor"]')?.value).toBe('R$ 889,35');
    expect(card?.querySelector<HTMLInputElement>('[data-campo="codigoReceita"]')?.value).toBe('1889');
    expect(card?.querySelector('[data-campo="dataApuracao"]')).not.toBeNull();
    expect(card?.querySelector('[data-campo="destinatarioDocumento"]')).not.toBeNull();
    expect(card?.querySelector('[data-campo="conta"]')).toBeNull();
    const codigo = card!.querySelector<HTMLInputElement>('[data-campo="codigoReceita"]')!;
    const apuracao = card!.querySelector<HTMLInputElement>('[data-campo="dataApuracao"]')!;
    codigo.value = '1889';
    apuracao.value = '31/01/2026';
    card!.querySelector<HTMLButtonElement>('.btn-preencher-verba')!.click();
    expect(preencher).toHaveBeenCalledWith('Imposto de Renda', expect.objectContaining({
      valor: 'R$ 889,35', codigoReceita: '1889', dataApuracao: '31/01/2026', dados: null,
    }));
  });

  it('permite incluir manualmente e salvar a verba sem dados bancários', () => {
    const overlay = abrirOverlayAlvara(criarEstadoAlvara(extrairValoresDecisao('Sem verbas.'), null));
    const select = overlay.querySelector<HTMLSelectElement>('[data-novo-tipo]')!;
    select.value = 'Imposto de Renda';
    overlay.querySelector<HTMLButtonElement>('[data-adicionar-tipo]')!.click();
    const card = overlay.querySelector<HTMLElement>('[data-alvara-card]')!;
    expect(card.querySelector<HTMLInputElement>('[data-field="tipo"]')?.value).toBe('Imposto de Renda');
    expect(card.querySelector<HTMLSelectElement>('[data-field="destinoTipo"]')?.value).toBe('DARF');
    expect(card.querySelector('[data-siscon-button]')).toBeNull();
    expect(carregarEstadoAlvara()?.itens[0]).toEqual(expect.objectContaining({ tipo: 'Imposto de Renda', destinoTipo: 'DARF', dados: null }));
  });
});
