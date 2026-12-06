import { describe, expect, it, vi } from 'vitest';
import { detectarRegionalAtual } from '@/core/config/regionais';
import { parsearConfigImportacao } from '@/core/config/importador';
import { PjeApiClient, PjeHttpError } from '@/core/http/pje-client';
import { secureStorage } from '@/core/storage/store';
import { montarUrlConferencia } from '@/pje-api/processo';
import { montarModalShell } from '@/ui/modal-shell';
import { ModuleRegistry } from '@/core/registry/modules';

describe('Hardening de Segurança do RoboPJE', () => {
  it('bloqueia chamadas cross-origin no PjeApiClient (evita vazar X-XSRF-TOKEN e cookies)', async () => {
    const fetchMock = vi.fn();
    const client = new PjeApiClient({
      baseUrl: 'https://pje.trt2.jus.br',
      fetchFn: fetchMock as unknown as typeof fetch,
      getCookieString: () => 'Xsrf-Token=segredo',
    });

    await expect(client.request('https://attacker.example/steal')).rejects.toThrow(PjeHttpError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejeita esquemas perigosos (javascript:, http:) em montarUrlConferencia', () => {
    expect(montarUrlConferencia('/pjekz/processo/1/detalhe', 'javascript:alert(1)//')).toBe('/pjekz/processo/1/detalhe');
    expect(montarUrlConferencia('/pjekz/processo/1/detalhe', 'http://pje.trt2.jus.br')).toBe('/pjekz/processo/1/detalhe');
    expect(montarUrlConferencia('/pjekz/processo/1/detalhe', 'https://pje.trt2.jus.br')).toBe(
      'https://pje.trt2.jus.br/pjekz/processo/1/detalhe',
    );
  });

  it('impede prototype pollution via __proto__/constructor/prototype no importador JSON', () => {
    const jsonMalicioso = JSON.stringify({
      aaDespacho: [
        {
          nm_botao: 'Botao Teste',
          modelo: 'x1',
          payload: JSON.parse('{"__proto__":{"polluted":true},"constructor":"bad","ok":1}'),
        },
      ],
    });

    const res = parsearConfigImportacao(jsonMalicioso);
    const item = res.grupos[0]?.itens[0];
    expect(item?.tipo).toBe('acao');
    if (item?.tipo === 'acao') {
      expect(Object.prototype.hasOwnProperty.call(item.payload, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(item.payload, 'constructor')).toBe(false);
      expect((item.payload as Record<string, unknown>).polluted).toBeUndefined();
      expect((item.payload as Record<string, unknown>).ok).toBe(1);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('não reconhece hostname falso que apenas contém substring pje.trt2.jus.br', () => {
    const reg = detectarRegionalAtual('pje.trt2.jus.br.attacker.tld');
    expect(reg.hostPje).toBe('pje.trt2.jus.br'); // cai no fallback sem casar como host ativo
  });

  it('secureStorage falha fechado sem ler localStorage quando GM_* não existe', () => {
    expect(secureStorage.get('pjeplus_totp_secret_pje', '')).toBe('');
  });

  it('Shadow DOM do modal é closed (host.shadowRoot === null para scripts da página)', () => {
    const handle = montarModalShell({
      registry: new ModuleRegistry(),
      gruposAcoes: [],
      obterContexto: () => ({ idProcesso: null, origem: 'modal' }),
      onExecutarAcao: vi.fn(),
    });
    expect(handle.host.shadowRoot).toBeNull();
    handle.destruir();
  });
});
