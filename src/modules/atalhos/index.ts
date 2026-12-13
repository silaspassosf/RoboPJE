import {
  calcularSegundosRestantesTotp,
  extrairSecretBase32,
  gerarTotpRfc6238,
  obterOtpBridge,
  type TipoOtpBridge,
} from '@/core/bridge/companion-client';
import { obterPageWin } from '@/core/gm/sandbox';
import { secureStorage } from '@/core/storage/store';
import { aguardarMs as sleep } from '@/core/utils/formatacao';

// ═══════════════════════════════════════════════════════════════════
// 1. Barra OTP no Keycloak SSO (sso.cloud.pje.jus.br/auth/*)
// ═══════════════════════════════════════════════════════════════════

const OTP_STORAGE_KEYS: Record<TipoOtpBridge, string> = {
  pje: 'pjeplus_totp_secret_pje',
  sisb: 'pjeplus_totp_secret_sisb',
};
const OTP_SESSION_CTX_KEY = 'pjeplus_sso_ctx';
const OTP_CONTAINER_ID = 'pjeplus-otp-bar';
const OTP_SELECTOR = '#otp, input[name="otp"]';

function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const pageWin = obterPageWin<Window & Record<string, unknown>>();
  const isTa = el instanceof HTMLTextAreaElement;
  const taCtor =
    (pageWin.HTMLTextAreaElement as typeof HTMLTextAreaElement | undefined) ??
    window.HTMLTextAreaElement;
  const inpCtor =
    (pageWin.HTMLInputElement as typeof HTMLInputElement | undefined) ?? window.HTMLInputElement;
  const proto = isTa ? taCtor.prototype : inpCtor.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function detectarContextoSsoOtp(): TipoOtpBridge | null {
  if (typeof window === 'undefined') return null;
  const href = (window.location.href || '').toLowerCase();
  const params = new URLSearchParams(window.location.search || '');
  const clientId = (params.get('client_id') || '').toLowerCase();
  const redirectUri = (params.get('redirect_uri') || '').toLowerCase();

  if (clientId.includes('sisbajud') || redirectUri.includes('sisbajud') || href.includes('sisbajud')) {
    try {
      sessionStorage.setItem(OTP_SESSION_CTX_KEY, 'sisb');
    } catch {
      // Ignora
    }
    return 'sisb';
  }
  if (clientId.includes('pje') || redirectUri.includes('pje.trt')) {
    try {
      sessionStorage.setItem(OTP_SESSION_CTX_KEY, 'pje');
    } catch {
      // Ignora
    }
    return 'pje';
  }

  const formAction = (document.querySelector('form')?.getAttribute('action') || '').toLowerCase();
  if (formAction.includes('sisbajud')) {
    try {
      sessionStorage.setItem(OTP_SESSION_CTX_KEY, 'sisb');
    } catch {
      // Ignora
    }
    return 'sisb';
  }

  try {
    const salvo = sessionStorage.getItem(OTP_SESSION_CTX_KEY);
    if (salvo === 'sisb' || salvo === 'pje') return salvo;
  } catch {
    // Ignora
  }
  return null;
}

function pedirEGravarSeedOtp(tipo: TipoOtpBridge): string | null {
  const rotulo = tipo === 'sisb' ? 'SISBAJUD' : 'PJe';
  const atual = secureStorage.get<string>(OTP_STORAGE_KEYS[tipo], '');
  const aviso = atual ? ' (já configurado — deixe vazio para cancelar)' : '';
  const entrada = window.prompt(
    `Informe a chave TOTP (Base32 ou URI otpauth://) para ${rotulo}${aviso}:`,
    '',
  );
  if (!entrada || !entrada.trim()) return null;
  const limpa = extrairSecretBase32(entrada)
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, '');
  if (!limpa || limpa.length < 8) {
    window.alert(`Chave TOTP inválida para ${rotulo}. Verifique o segredo Base32.`);
    return null;
  }
  secureStorage.set(OTP_STORAGE_KEYS[tipo], limpa);
  return limpa;
}

async function acionarBotaoOtp(tipo: TipoOtpBridge, statusEl: HTMLSpanElement): Promise<void> {
  const input = document.querySelector<HTMLInputElement>(OTP_SELECTOR);
  if (!input) {
    statusEl.textContent = 'Campo OTP não encontrado.';
    return;
  }

  const rotulo = tipo === 'sisb' ? 'SISB' : 'PJe';
  statusEl.textContent = `Buscando ${rotulo} no keyring...`;
  statusEl.style.color = '#495057';

  // 1) Bridge local + fallback automático via companion-client
  const res = await obterOtpBridge(tipo);
  if (res.ok && res.codigo) {
    setNativeValue(input, res.codigo);
    input.focus();
    const origemTxt = res.origem === 'keyring' ? ' • keyring' : '';
    statusEl.textContent = `${rotulo}: ${res.codigo} (${res.restante ?? calcularSegundosRestantesTotp()}s${origemTxt})`;
    statusEl.style.color = '#1b5e20';
    return;
  }

  // 2) Tentativa explícita com gerarTotpRfc6238 se houver segredo local
  const secret = secureStorage.get<string>(OTP_STORAGE_KEYS[tipo], '').trim();
  if (secret) {
    try {
      const codigo = await gerarTotpRfc6238(secret);
      setNativeValue(input, codigo);
      input.focus();
      statusEl.textContent = `${rotulo}: ${codigo} (${calcularSegundosRestantesTotp()}s)`;
      statusEl.style.color = '#1b5e20';
      return;
    } catch {
      // Cai para mensagem de erro abaixo
    }
  }

  statusEl.textContent =
    res.erro || `Chave ${rotulo} não configurada — inicie a bridge ou clique em ⚙.`;
  statusEl.style.color = '#b71c1c';
}

function injetarBarraOtpSso(): void {
  const contexto = detectarContextoSsoOtp();
  const inputOtp = document.querySelector<HTMLInputElement>(OTP_SELECTOR);
  if (!inputOtp || document.getElementById(OTP_CONTAINER_ID)) return;

  const bar = document.createElement('div');
  bar.id = OTP_CONTAINER_ID;
  bar.style.cssText =
    'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0;padding:8px 10px;' +
    'background:#f8f9fa;border:1px solid #dee2e6;border-radius:6px;font-family:system-ui,-apple-system,sans-serif;';

  const statusEl = document.createElement('span');
  statusEl.style.cssText = 'font-size:12px;color:#495057;margin-left:4px;';
  if (contexto === 'sisb') statusEl.textContent = 'Detectado: SISBAJUD';
  else if (contexto === 'pje') statusEl.textContent = 'Detectado: PJe';

  const criarBtn = (texto: string, destaque: boolean, corFundo: string, onClick: () => void) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = texto;
    btn.style.cssText =
      `padding:6px 12px;border-radius:4px;font-size:13px;font-weight:600;cursor:pointer;` +
      `background:${destaque ? corFundo : '#f1f3f5'};color:${destaque ? '#ffffff' : '#212529'};` +
      `border:${destaque ? `2px solid ${corFundo}` : '1px solid #adb5bd'};`;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    });
    return btn;
  };

  const btnPje = criarBtn(
    contexto === 'pje' ? '🔐 OTP PJe ★' : '🔐 OTP PJe',
    contexto !== 'sisb',
    '#1565c0',
    () => void acionarBotaoOtp('pje', statusEl),
  );
  const btnSisb = criarBtn(
    contexto === 'sisb' ? '🔐 OTP SISB ★' : '🔐 OTP SISB',
    contexto === 'sisb',
    '#2e7d32',
    () => void acionarBotaoOtp('sisb', statusEl),
  );

  const btnCfg = document.createElement('button');
  btnCfg.type = 'button';
  btnCfg.textContent = '⚙';
  btnCfg.title = 'Configurar chaves TOTP (PJe / SISBAJUD)';
  btnCfg.style.cssText =
    'padding:5px 8px;border-radius:4px;font-size:13px;cursor:pointer;background:#fff;color:#495057;border:1px solid #ced4da;';
  btnCfg.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const temPje = Boolean(secureStorage.get<string>(OTP_STORAGE_KEYS.pje, ''));
    const temSisb = Boolean(secureStorage.get<string>(OTP_STORAGE_KEYS.sisb, ''));
    const escolha = window.prompt(
      `Configurar chave TOTP:\n1 - PJe (${temPje ? 'configurado' : 'não configurado'})\n2 - SISBAJUD (${
        temSisb ? 'configurado' : 'não configurado'
      })\n\nDigite 1 ou 2:`,
      '1',
    );
    if (escolha === '1' && pedirEGravarSeedOtp('pje')) {
      statusEl.textContent = 'Chave PJe salva.';
      statusEl.style.color = '#1b5e20';
    } else if (escolha === '2' && pedirEGravarSeedOtp('sisb')) {
      statusEl.textContent = 'Chave SISB salva.';
      statusEl.style.color = '#1b5e20';
    }
  });

  if (contexto === 'sisb') bar.append(btnSisb, btnPje);
  else bar.append(btnPje, btnSisb);
  bar.append(btnCfg, statusEl);

  const alvoPai = inputOtp.parentElement ?? document.body;
  alvoPai.insertAdjacentElement('afterend', bar);
}

export function iniciarBarraOtpSso(): boolean {
  if (
    typeof window === 'undefined' ||
    !(window.location.hostname.includes('sso.cloud.pje.jus.br') && window.location.pathname.includes('/auth/'))
  ) {
    return false;
  }

  detectarContextoSsoOtp();
  injetarBarraOtpSso();

  const pageWin = obterPageWin<Window & Record<string, unknown>>();
  if (!pageWin.__robopjeOtpObserver && document.body) {
    const obs = new MutationObserver(() => {
      if (!document.getElementById(OTP_CONTAINER_ID) && document.querySelector(OTP_SELECTOR)) {
        injetarBarraOtpSso();
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
    pageWin.__robopjeOtpObserver = obs;
  }
  return true;
}

// ═══════════════════════════════════════════════════════════════════
// 2. Seletor Rápido de Tribunal (trt.js em /comunicacoesprocessuais/minutas)
// ═══════════════════════════════════════════════════════════════════

async function digitarLentamenteTrt(input: HTMLInputElement, texto: string): Promise<void> {
  input.focus();
  input.value = '';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  await sleep(100);
  for (const ch of texto) {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true, cancelable: true }));
    input.value += ch;
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ch }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
    await sleep(50);
  }
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new Event('blur', { bubbles: true }));
}

function selecionarTribunalNaTabela(modal: Element): boolean {
  const tabela = modal.querySelector('table[name="Endereços do destinatário no sistema"]');
  if (!tabela) return false;
  for (const tr of Array.from(tabela.querySelectorAll('tbody tr'))) {
    const texto = (tr.textContent ?? '').toUpperCase();
    if (
      texto.includes('TRIBUNAL') ||
      texto.includes('01302-906') ||
      texto.includes('01302906') ||
      texto.includes('CONSOLACAO') ||
      texto.includes('CONSOLAÇÃO')
    ) {
      const btnSel = tr.querySelector<HTMLButtonElement>('button[aria-label="Selecionar endereço"]');
      if (btnSel) {
        btnSel.click();
        return true;
      }
    }
  }
  return false;
}

async function executarFluxoTribunalTrt(modal: Element): Promise<void> {
  const inputLogradouro = modal.querySelector<HTMLInputElement>('input#logradouro');
  if (inputLogradouro) {
    await digitarLentamenteTrt(inputLogradouro, 'TRI');
    await sleep(500);
    const btnFiltrar = modal.querySelector<HTMLButtonElement>(
      'button[mattooltip="Filtrar"], button.botao-filtro',
    );
    if (btnFiltrar) {
      btnFiltrar.click();
      await sleep(1800);
      if (selecionarTribunalNaTabela(modal)) return;
    }
  }

  const inputCep = modal.querySelector<HTMLInputElement>('input#inputCep');
  if (inputCep) {
    await digitarLentamenteTrt(inputCep, '01302906');
    await sleep(1500);
    for (const opt of Array.from(document.querySelectorAll<HTMLElement>('.mat-option, .mat-option-text'))) {
      const t = opt.textContent ?? '';
      if (t.includes('01302-906') || t.includes('01302906') || t.includes('TRIBUNAL')) {
        opt.click();
        break;
      }
    }
    await sleep(1800);
    const btnSalvar = modal.querySelector<HTMLButtonElement>('button.botao-salvar');
    if (btnSalvar && !btnSalvar.disabled) {
      btnSalvar.click();
      await sleep(1500);
      selecionarTribunalNaTabela(modal);
    }
  }
}

function injetarBotaoTribunalNoModal(modal: Element): void {
  if (modal.querySelector('#btn-trt-injetado')) return;
  const container = document.createElement('div');
  container.style.cssText = 'padding:10px;text-align:center;border-top:1px solid #ccc;background:#f9f9f9;';
  const btn = document.createElement('button');
  btn.id = 'btn-trt-injetado';
  btn.type = 'button';
  btn.textContent = 'TRIBUNAL';
  btn.className = 'mat-raised-button mat-button-base mat-primary';
  btn.style.cssText =
    'padding:8px 16px;background:#007bff;color:#fff;border:none;border-radius:4px;cursor:pointer;font-weight:700;font-size:14px;';
  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    btn.textContent = 'Buscando...';
    btn.style.opacity = '0.7';
    btn.disabled = true;
    await executarFluxoTribunalTrt(modal);
    btn.textContent = 'TRIBUNAL';
    btn.style.opacity = '1';
    btn.disabled = false;
  });
  container.appendChild(btn);
  modal.appendChild(container);
}

export function iniciarSeletorRapidoTribunal(): boolean {
  if (
    typeof window === 'undefined' ||
    !window.location.href.includes('/comunicacoesprocessuais/minutas') ||
    !document.body
  ) {
    return false;
  }

  const pageWin = obterPageWin<Window & Record<string, unknown>>();
  if (pageWin.__robopjeTrtObserver) return true;

  const existente = document.querySelector('.pec-dialogo-endereco');
  if (existente) injetarBotaoTribunalNoModal(existente);

  const obs = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const n of Array.from(m.addedNodes)) {
        if (n.nodeType !== 1) continue;
        const el = n as Element;
        if (el.classList.contains('pec-dialogo-endereco')) {
          injetarBotaoTribunalNoModal(el);
        } else {
          const child = el.querySelector('.pec-dialogo-endereco');
          if (child) injetarBotaoTribunalNoModal(child);
        }
      }
    }
  });
  obs.observe(document.body, { childList: true, subtree: true });
  pageWin.__robopjeTrtObserver = obs;
  return true;
}
