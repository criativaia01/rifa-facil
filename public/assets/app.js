// Funções compartilhadas pelas páginas públicas e pelo painel.
const App = (() => {
  let settings = null;

  async function api(path, { method = 'GET', body } = {}) {
    const resp = await fetch('/api' + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || 'Algo deu errado. Tente novamente.');
    return data;
  }

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const num = (n) => Number(n || 0).toLocaleString('pt-BR');
  const $ = (sel, el = document) => el.querySelector(sel);

  // ------------------------------------------------------------------ Ícones
  // Ícones em traço (24×24) desenhados para o projeto. Herdam a cor do texto.
  const ICONS = {
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    'arrow-up-right': '<path d="M7 17L17 7M8 7h9v9"/>',
    'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
    'arrow-left': '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    'chevron-left': '<path d="M15 6l-6 6 6 6"/>',
    'chevron-right': '<path d="M9 6l6 6-6 6"/>',
    'chevron-down': '<path d="M6 9l6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    ticket: '<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 6.5v2M14 11v2M14 15.5v2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.7.3-1 .8-1 1.6v.3M12 17h.01"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5.5a2.5 2.5 0 0 0 2.6 3.9M16 6h2.5a2.5 2.5 0 0 1-2.6 3.9M12 13v4M8.5 20h7M10 17h4v3h-4z"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13"/><path d="M12 7C10.5 4 7 3.5 7 5.8 7 7 9 7 12 7zM12 7c1.5-3 5-3.5 5-1.2C17 7 15 7 12 7z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
    wheel: '<circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/><circle cx="12" cy="12" r="2.2" fill="var(--card, #fff)"/>',
    zap: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.6"/>',
    'x-circle': '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
    hourglass: '<path d="M7 3h10M7 21h10M8 3v2.5a4 4 0 0 0 1.4 3L12 12l2.6-3.5A4 4 0 0 0 16 5.5V3M8 21v-2.5a4 4 0 0 1 1.4-3L12 12l2.6 3.5a4 4 0 0 1 1.4 3V21"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    shield: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
    share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    save: '<path d="M5 4h11l4 4v12H4V4z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 8"/>',
    file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
    money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M7 9.5h.01M17 14.5h.01"/>',
    sparkles: '<path d="M11 3l1.8 4.7 4.7 1.8-4.7 1.8L11 16l-1.8-4.7L4.5 9.5l4.7-1.8z"/><path d="M18.5 14l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/>',
    flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3M7.4 15h9.2"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    checklist: '<path d="M10 6h10M10 12h10M10 18h10M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17"/>',
    building: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h3a1 1 0 0 1 1 1v11M3 21h18M8 7h4M8 11h4M8 15h4"/>',
    scale: '<path d="M12 4v16M8 20h8M4 7h16M7 7l-3 7h6zM17 7l-3 7h6z"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h4"/>',
    eraser: '<path d="M4 20h16M7 16l-2.4-2.4a1.5 1.5 0 0 1 0-2.1L12 4l7 7-7.5 7.5H9zM9.5 8.5l6 6"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2M14 18h2v2M18 18h2v2h-2"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    eye: '<path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z"/><circle cx="12" cy="12" r="3"/>',
    logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    cookie: '<path d="M12 3a9 9 0 1 0 9 9 3 3 0 0 1-3-3 3 3 0 0 1-3-3 3 3 0 0 1-3-3z"/><path d="M8.5 10h.01M9 15h.01M14 15.5h.01M12 12h.01"/>',
    adult: '<circle cx="12" cy="12" r="9"/><text x="12" y="15.4" text-anchor="middle" font-size="9" font-weight="700" font-family="system-ui, sans-serif" fill="currentColor" stroke="none">18</text>',
    whatsapp: '<path fill="currentColor" stroke="none" d="M12 2.2a9.7 9.7 0 0 0-8.4 14.6L2.3 21.7l5-1.3A9.7 9.7 0 1 0 12 2.2zm0 17.7c-1.5 0-2.9-.4-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 19.9zm4.4-6c-.2-.1-1.4-.7-1.7-.8-.2-.1-.4-.1-.5.1l-.8.9c-.1.2-.3.2-.5.1-.2-.1-1-.4-2-1.2-.7-.7-1.2-1.5-1.4-1.7-.1-.2 0-.4.1-.5l.4-.4.2-.4v-.4l-.8-1.8c-.2-.5-.4-.4-.5-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.1s.9 2.4 1 2.6c.1.2 1.8 2.8 4.4 3.9 2.2.9 2.6.7 3.1.6.5-.1 1.4-.6 1.6-1.1.2-.5.2-1 .1-1.1l-.6-.4z"/>',
    instagram: '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><path d="M16.8 7.2h.01"/>',
  };

  // icon('trophy') → <svg>. Use label para ícones que comunicam algo sozinhos.
  function icon(name, { label = '', cls = '' } = {}) {
    const body = ICONS[name] || ICONS.info;
    const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true" focusable="false"';
    return `<svg class="i i-${name}${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
  }

  // ------------------------------------------------------------------ Tema
  // Gera toda a paleta a partir de duas cores (principal e fundo), sempre com
  // contraste de leitura (WCAG AA). Fundo escuro vira tema escuro sozinho.
  const DEFAULT_PRIMARY = '#d94331';
  const DEFAULT_BG = '#f2f5ef';
  const WHITE = [255, 255, 255];
  const INK = [17, 24, 20];

  function hexToRgb(hex) {
    let h = String(hex || '').trim().replace(/^#/, '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  const rgbToHex = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
  const rgba = (c, a) => `rgba(${c.map(Math.round).join(',')},${a})`;
  function luminance([r, g, b]) {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function contrast(a, b) {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  }
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  // Empurra a cor na direção "toward" até atingir o contraste mínimo com
  // todos os fundos informados (cartão e fundo da página, por exemplo).
  function ensure(color, bgs, min, toward) {
    const list = Array.isArray(bgs[0]) ? bgs : [bgs];
    for (let t = 0; t <= 1.0001; t += 0.03) {
      const c = mix(color, toward, t);
      if (list.every((bg) => contrast(c, bg) >= min)) return c;
    }
    return toward;
  }

  function theme(primary, background) {
    const P = hexToRgb(primary) || hexToRgb(DEFAULT_PRIMARY);
    const B = hexToRgb(background) || hexToRgb(DEFAULT_BG);
    const dark = contrast(B, WHITE) > contrast(B, INK);
    const base = dark ? WHITE : INK;

    const card = dark ? mix(B, WHITE, 0.06) : mix(B, WHITE, 0.85);
    const surface = mix(card, base, dark ? 0.07 : 0.04);
    // Textos ficam legíveis tanto nos cartões quanto direto no fundo da página.
    const text = ensure(mix(B, base, 0.9), [card, B], 7, base);
    const muted = ensure(mix(card, base, 0.52), [card, B], 4.6, base);
    const line = mix(card, base, dark ? 0.15 : 0.12);
    const lineStrong = mix(card, base, dark ? 0.28 : 0.24);

    const whiteOnP = contrast(P, WHITE);
    const onPrimary = whiteOnP >= 4.5 || whiteOnP >= contrast(P, INK) ? WHITE : INK;
    const primaryInk = ensure(P, [card, B], 4.5, base);
    const primaryHover = mix(P, onPrimary === WHITE ? INK : WHITE, 0.12);
    const primaryDeep = mix(P, INK, 0.3);
    const primarySoft = mix(card, P, dark ? 0.2 : 0.1);
    const primarySoftInk = ensure(P, primarySoft, 4.5, base);
    const lowPrimary = contrast(P, card) < 1.8;

    const tone = (c) => {
      const soft = mix(card, c, dark ? 0.2 : 0.12);
      return { solid: c, soft, ink: ensure(c, soft, 4.5, base), on: contrast(c, WHITE) >= 4.5 ? WHITE : INK };
    };
    const ok = tone([31, 122, 82]);
    const warn = tone([196, 132, 8]);
    const danger = tone([192, 50, 38]);

    const vars = {
      '--primary': rgbToHex(P),
      '--on-primary': rgbToHex(onPrimary),
      '--primary-ink': rgbToHex(primaryInk),
      '--primary-hover': rgbToHex(primaryHover),
      '--primary-deep': rgbToHex(primaryDeep),
      '--primary-soft': rgbToHex(primarySoft),
      '--primary-soft-ink': rgbToHex(primarySoftInk),
      '--primary-ring': rgba(P, dark ? 0.45 : 0.28),
      '--btn-outline': lowPrimary ? rgbToHex(lineStrong) : 'transparent',
      '--bg': rgbToHex(B),
      '--card': rgbToHex(card),
      '--card-2': rgbToHex(surface),
      '--text': rgbToHex(text),
      '--muted': rgbToHex(muted),
      '--line': rgbToHex(line),
      '--line-strong': rgbToHex(lineStrong),
      '--header-bg': rgba(card, 0.92),
      '--overlay': dark ? 'rgba(0,0,0,.62)' : 'rgba(14,20,17,.5)',
      '--shadow': dark ? 'rgba(0,0,0,.4)' : 'rgba(22,32,26,.09)',
      '--media-bg': rgbToHex(mix(card, base, dark ? 0.1 : 0.08)),
      '--ok': rgbToHex(ok.solid), '--on-ok': rgbToHex(ok.on), '--ok-soft': rgbToHex(ok.soft), '--ok-ink': rgbToHex(ok.ink),
      '--warn': rgbToHex(warn.solid), '--on-warn': rgbToHex(warn.on), '--warn-soft': rgbToHex(warn.soft), '--warn-ink': rgbToHex(warn.ink),
      '--danger': rgbToHex(danger.solid), '--on-danger': rgbToHex(danger.on), '--danger-soft': rgbToHex(danger.soft), '--danger-ink': rgbToHex(danger.ink),
    };
    const notes = [];
    if (Math.max(contrast(B, WHITE), contrast(B, INK)) < 7) notes.push('O fundo tem um tom médio: os textos sobre ele ficam bem escuros (ou claros) para continuar legíveis. Fundos mais claros ou mais escuros dão um visual mais suave.');
    if (lowPrimary) notes.push('A cor principal ficou muito parecida com o fundo. Os botões ganham um contorno para continuar visíveis.');
    if (onPrimary === INK) notes.push('A cor principal é clara, então o texto dos botões fica escuro para continuar legível.');
    if (primaryInk.some((v, i) => Math.abs(v - P[i]) > 8)) notes.push('Links e destaques usam um tom ajustado da cor principal para ter contraste com o fundo.');
    return { vars, dark, notes };
  }

  function setThemeVars(t) {
    const root = document.documentElement;
    for (const [k, v] of Object.entries(t.vars)) root.style.setProperty(k, v);
    root.dataset.theme = t.dark ? 'dark' : 'light';
    root.style.colorScheme = t.dark ? 'dark' : 'light';
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
    meta.content = t.vars['--card'];
    setFavicon(t.vars['--primary'], t.vars['--on-primary']);
  }

  // Ícone da aba na cor principal do site (o arquivo /favicon.svg fica como padrão).
  function setFavicon(color, ink) {
    if (!/^#[0-9a-f]{6}$/i.test(color || '') || !/^#[0-9a-f]{6}$/i.test(ink || '')) return;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${color}" d="M6 5h20a2.5 2.5 0 0 1 2.5 2.5V12a4 4 0 0 0 0 8v4.5A2.5 2.5 0 0 1 26 27H6a2.5 2.5 0 0 1-2.5-2.5V20a4 4 0 0 0 0-8V7.5A2.5 2.5 0 0 1 6 5z"/><path stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="0.1 3.2" d="M21 8.5v15"/><path fill="${ink}" d="M12.5 10.2l1.7 3.5 3.8.5-2.8 2.6.7 3.8-3.4-1.8-3.4 1.8.7-3.8-2.8-2.6 3.8-.5z"/></svg>`;
    let link = document.querySelector('link[rel="icon"]');
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.type = 'image/svg+xml';
    link.href = 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  function applyTheme(s) {
    const t = theme(s.primary_color, s.background_color);
    setThemeVars(t);
    try { localStorage.setItem('themeCache', JSON.stringify(t)); } catch {}
    document.title = document.title ? `${document.title} | ${s.site_name}` : s.site_name;
  }

  // Aplica o último tema conhecido antes da API responder (evita "piscar").
  try {
    const cached = JSON.parse(localStorage.getItem('themeCache') || 'null');
    if (cached && cached.vars && !document.body?.classList.contains('admin')) setThemeVars(cached);
  } catch {}

  // ------------------------------------------------------------------ Eventos
  // Rede de segurança: link "#" nunca rola para o topo e formulário sem destino nunca
  // recarrega a página (cada formulário do site já trata o envio com fetch).
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href="#"]');
    if (a) e.preventDefault();
  });
  document.addEventListener('submit', (e) => {
    if (!e.target.getAttribute('action')) e.preventDefault();
  });

  // Desativa o botão enquanto a ação roda (evita clique duplo) e devolve o texto no fim.
  async function busy(btn, fn, label = 'Aguarde…') {
    if (!btn || btn.dataset.busy) return;
    const html = btn.innerHTML;
    const width = btn.offsetWidth;
    btn.dataset.busy = '1';
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    if (width) btn.style.minWidth = width + 'px'; // mantém a largura: nada "pula" ao lado
    btn.innerHTML = `${icon('refresh', { cls: 'spin' })}<span>${esc(label)}</span>`;
    try { return await fn(); } finally {
      if (btn.isConnected) {
        btn.innerHTML = html;
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        btn.style.minWidth = '';
      }
      delete btn.dataset.busy;
    }
  }

  // ------------------------------------------------------------------ Utilidades
  function toast(msg, err = false) {
    const t = document.createElement('div');
    t.className = 'toast' + (err ? ' err' : '');
    t.setAttribute('role', err ? 'alert' : 'status');
    t.innerHTML = `${icon(err ? 'alert' : 'check-circle')}<span>${esc(msg)}</span>`;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3800);
  }

  function maskPhone(input) {
    input.addEventListener('input', () => {
      let d = input.value.replace(/\D/g, '').slice(0, 11);
      if (d.length > 10) d = `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
      else if (d.length > 6) d = `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
      else if (d.length > 2) d = `(${d.slice(0, 2)}) ${d.slice(2)}`;
      input.value = d;
    });
  }

  function waLink(phone, text) {
    let d = String(phone || '').replace(/\D/g, '');
    if (d && d.length <= 11) d = '55' + d;
    return `https://wa.me/${d}${text ? '?text=' + encodeURIComponent(text) : ''}`;
  }

  // Cabeçalho padrão das páginas internas.
  function pageHead({ eyebrow = '', title, lead = '', icon: ic = '' }) {
    return `<header class="page-head">
      ${eyebrow ? `<p class="eyebrow">${ic ? icon(ic) : ''}${esc(eyebrow)}</p>` : ''}
      <h1>${esc(title)}</h1>
      ${lead ? `<p class="lead">${lead}</p>` : ''}
    </header>`;
  }

  // Partes fixas da página (cabeçalho, menu, rodapé, WhatsApp, cookies). Pode ser chamada de
  // novo: troca tudo no mesmo lugar, sem empurrar o conteúdo (evita o layout "pular").
  let escBound = false;
  function renderShell(s) {
    document.querySelectorAll('[data-shell]').forEach((el) => el.remove());
    const skip = document.createElement('a');
    skip.className = 'skip-link';
    skip.href = '#app';
    skip.textContent = 'Pular para o conteúdo';
    const top = [skip];
    if (s.test_mode) {
      const t = document.createElement('div');
      t.className = 'test-banner';
      t.setAttribute('role', 'status');
      t.innerHTML = `${icon('flask')}<span><b>Modo de teste:</b> os pagamentos são simulados e nenhuma compra é real.</span>`;
      top.push(t);
    }

    const here = location.pathname.replace(/\/+$/, '') || '/';
    const cur = (p) => (here === p ? 'aria-current="page"' : '');
    const header = document.createElement('header');
    header.className = 'site-header';
    header.innerHTML = `
      <div class="container site-head-inner">
        <a class="brand" href="/" aria-label="${esc(s.site_name)} - página inicial">${s.logo_url ? `<img src="${esc(s.logo_url)}" alt="${esc(s.site_name)}">` : `<span class="brand-mark" aria-hidden="true"></span><span>${esc(s.site_name)}</span>`}</a>
        <nav class="site-links" aria-label="Navegação principal">
          <a href="/" ${cur('/')}>Campanhas</a>
          <a href="/ganhadores" ${cur('/ganhadores')}>Ganhadores</a>
          <a href="/como-funciona" ${cur('/como-funciona')}>Como funciona</a>
        </nav>
        <a class="header-action" href="/meus-titulos" ${cur('/meus-titulos')}>${icon('ticket')}<span>Meus títulos</span></a>
        <button class="menu-btn" type="button" aria-label="Abrir menu" aria-expanded="false" aria-controls="siteMenu" id="menuBtn">${icon('menu')}</button>
      </div>`;
    top.push(header);
    top.forEach((el) => { el.dataset.shell = ''; });
    document.body.prepend(...top);
    document.body.classList.add('has-shell');

    const drawer = document.createElement('div');
    drawer.className = 'drawer';
    drawer.innerHTML = `
      <div class="shade"></div>
      <nav id="siteMenu" aria-label="Menu principal">
        <div class="drawer-head"><b>Menu</b><button type="button" class="icon-btn" data-close-menu aria-label="Fechar menu">${icon('x')}</button></div>
        <a href="/" ${cur('/')}>${icon('grid')}Campanhas</a>
        <a href="/meus-titulos" ${cur('/meus-titulos')}>${icon('ticket')}Meus títulos</a>
        <a href="/ganhadores" ${cur('/ganhadores')}>${icon('trophy')}Ganhadores</a>
        <a href="/como-funciona" ${cur('/como-funciona')}>${icon('help')}Como funciona</a>
        <div class="drawer-sep"></div>
        ${s.whatsapp ? `<a href="${waLink(s.whatsapp, s.whatsapp_message)}" target="_blank" rel="noopener">${icon('whatsapp')}Falar no WhatsApp</a>` : ''}
        ${s.instagram ? `<a href="https://instagram.com/${esc(s.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">${icon('instagram')}Instagram</a>` : ''}
        <a href="/termos">${icon('scale')}Termos e políticas</a>
      </nav>`;
    drawer.dataset.shell = '';
    document.body.appendChild(drawer);
    const menuBtn = $('#menuBtn');
    const openMenu = (on) => {
      drawer.classList.toggle('open', on);
      document.body.classList.toggle('no-scroll', on);
      menuBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
      if (on) { const first = drawer.querySelector('a'); first && first.focus(); } else menuBtn.focus();
    };
    menuBtn.onclick = () => openMenu(true);
    $('.shade', drawer).onclick = () => openMenu(false);
    $('[data-close-menu]', drawer).onclick = () => openMenu(false);

    const company = [s.company_name, s.company_document].filter(Boolean).map(esc).join(' · ');
    const footer = document.createElement('footer');
    footer.className = 'footer';
    footer.innerHTML = `
      <div class="container footer-inner">
        <div class="footer-brand">
          <b>${esc(s.site_name)}</b>
          ${company ? `<p>${company}</p>` : ''}
          ${s.company_address || s.company_city ? `<p>${icon('pin')}${esc([s.company_address, s.company_city].filter(Boolean).join(' · '))}</p>` : ''}
          ${s.contact_email ? `<p>${icon('mail')}<a href="mailto:${esc(s.contact_email)}">${esc(s.contact_email)}</a></p>` : ''}
          ${s.authorization_number ? `<p class="footer-auth">${icon('shield')}Autorização: ${esc(s.authorization_number)}</p>` : ''}
        </div>
        <nav class="footer-links" aria-label="Informações legais">
          <a href="/como-funciona">Como funciona</a>
          <a href="/regulamento">Regulamento</a>
          <a href="/termos">Termos de uso</a>
          <a href="/privacidade">Privacidade</a>
          <a href="/reembolso">Cancelamento e reembolso</a>
          <a href="/cookies">Cookies</a>
        </nav>
      </div>
      <div class="container footer-bottom">
        <p class="footer-age">${icon('adult', { label: 'Proibido para menores de 18 anos' })}<span>Proibida a participação de menores de 18 anos (ECA, art. 81, VI).</span></p>
        ${s.footer_text ? `<p>${esc(s.footer_text)}</p>` : ''}
        <p>© ${new Date().getFullYear()} ${esc(s.site_name)}</p>
      </div>`;
    footer.dataset.shell = '';
    document.body.appendChild(footer);

    if (s.whatsapp) {
      const wa = document.createElement('a');
      wa.className = 'wa-float';
      wa.href = waLink(s.whatsapp, s.whatsapp_message);
      wa.target = '_blank';
      wa.rel = 'noopener';
      wa.setAttribute('aria-label', 'Falar no WhatsApp');
      wa.innerHTML = icon('whatsapp');
      wa.dataset.shell = '';
      document.body.appendChild(wa);
    }

    // Aviso de cookies: o site só usa armazenamento essencial (sem rastreamento).
    let seen = false;
    try { seen = localStorage.getItem('cookieNotice') === '1'; } catch {}
    if (!seen) {
      const c = document.createElement('div');
      c.className = 'cookie-bar';
      c.setAttribute('role', 'region');
      c.setAttribute('aria-label', 'Aviso de cookies');
      c.innerHTML = `${icon('cookie')}<p>Usamos só o armazenamento essencial para o site funcionar, sem rastreamento. <a href="/cookies">Saiba mais</a></p>
        <button class="btn sm" type="button">Entendi</button>`;
      c.querySelector('button').onclick = () => { try { localStorage.setItem('cookieNotice', '1'); } catch {} c.remove(); };
      c.dataset.shell = '';
      document.body.appendChild(c);
    }

    // Tecla Esc fecha menu e janelas (registrada uma vez só).
    if (!escBound) {
      escBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const d = document.querySelector('.drawer.open');
        if (d) { d.classList.remove('open'); const b = $('#menuBtn'); b && b.setAttribute('aria-expanded', 'false'); b && b.focus(); }
        document.querySelectorAll('.modal.open').forEach((m) => modal(m, false));
        document.body.classList.remove('no-scroll');
      });
    }
  }

  const SHELL_KEYS = ['site_name', 'logo_url', 'test_mode', 'whatsapp', 'whatsapp_message', 'instagram', 'company_name', 'company_document', 'company_address', 'company_city', 'contact_email', 'authorization_number', 'footer_text'];
  const shellKey = (s) => JSON.stringify(SHELL_KEYS.map((k) => (s && s[k]) || ''));

  // Caixa de aceite usada nos formulários de compra e números grátis.
  function consentHtml(id) {
    return `<label class="check consent" for="${id}">
      <input type="checkbox" id="${id}" required>
      <span>Declaro ter <b>18 anos ou mais</b> e que li e aceito o <a href="/regulamento" target="_blank">Regulamento</a>, os <a href="/termos" target="_blank">Termos de uso</a>, a <a href="/privacidade" target="_blank">Política de privacidade</a> e a <a href="/reembolso" target="_blank">Política de cancelamento e reembolso</a>.</span>
    </label>`;
  }

  async function init() {
    // Desenha o cabeçalho na hora com os últimos dados conhecidos; depois só troca se mudou.
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem('shellCache') || 'null'); } catch {}
    renderShell(cached || { site_name: '' });
    try {
      settings = await api('/settings');
    } catch {
      settings = { ...(cached || {}), site_name: (cached && cached.site_name) || 'Rifa' };
    }
    applyTheme(settings);
    if (!cached || shellKey(cached) !== shellKey(settings)) renderShell(settings);
    try {
      const keep = {};
      SHELL_KEYS.forEach((k) => { if (settings[k] !== undefined) keep[k] = settings[k]; });
      localStorage.setItem('shellCache', JSON.stringify(keep));
    } catch {}
    return settings;
  }

  function countdown(el, iso, onEnd) {
    const end = new Date(iso).getTime();
    const tick = () => {
      const ms = Math.max(end - Date.now(), 0);
      const m = Math.floor(ms / 60000);
      const s = Math.floor((ms % 60000) / 1000);
      el.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      if (ms <= 0) { clearInterval(id); onEnd && onEnd(); }
    };
    const id = setInterval(tick, 1000);
    tick();
    return () => clearInterval(id);
  }

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement('textarea');
      t.value = text; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    }
    toast('Copiado!');
  }

  // Abre/fecha janelas (.modal) travando a rolagem do fundo.
  function modal(el, open) {
    el.classList.toggle('open', open);
    document.body.classList.toggle('no-scroll', open);
  }

  // Desenha a roleta num <canvas> e devolve a função de girar.
  function drawWheel(canvas, labels) {
    const items = labels.length ? [...labels, 'Não foi dessa vez'] : ['Não foi dessa vez', 'Tente de novo'];
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const r = size / 2;
    const seg = (Math.PI * 2) / items.length;
    const css = getComputedStyle(document.documentElement);
    const v = (name, fb) => css.getPropertyValue(name).trim() || fb;
    const fills = [[v('--primary', DEFAULT_PRIMARY), v('--on-primary', '#fff')], [v('--card-2', '#eef2ee'), v('--text', '#111')]];
    items.forEach((label, i) => {
      const [bg, fg] = items.length % 2 && i === items.length - 1 ? [v('--line-strong', '#ccc'), v('--text', '#111')] : fills[i % 2];
      ctx.beginPath();
      ctx.moveTo(r, r);
      ctx.arc(r, r, r - 2, i * seg - Math.PI / 2, (i + 1) * seg - Math.PI / 2);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.save();
      ctx.translate(r, r);
      ctx.rotate(i * seg + seg / 2 - Math.PI / 2);
      ctx.fillStyle = fg;
      ctx.font = `600 ${Math.max(20, 32 - items.length * 1.5)}px 'DM Sans', system-ui, sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.length > 16 ? label.slice(0, 15) + '…' : label, r - 24, 0);
      ctx.restore();
    });
    let turns = 0;
    return (resultLabel) => {
      let idx = items.indexOf(resultLabel);
      if (idx < 0) idx = items.indexOf('Não foi dessa vez');
      turns += 5;
      const target = 360 * turns - (idx * 360) / items.length - 180 / items.length;
      canvas.style.transform = `rotate(${target}deg)`;
      return new Promise((res) => setTimeout(res, 4100));
    };
  }

  // ---------------------------------------------------------------- Proteção dos formulários
  // Campo isca (invisível para pessoas, robôs preenchem) + token com a hora em que a página
  // abriu. O servidor confere os dois (lib/security.js).
  function protect(form, name, { token = true } = {}) {
    if (!form) return { fields: async () => ({}) };
    let trap = form.querySelector('.hp-field input');
    if (!trap) {
      form.insertAdjacentHTML('beforeend', '<div class="hp-field" aria-hidden="true"><label>Não preencha este campo<input type="text" name="apelido_extra" tabindex="-1" autocomplete="off"></label></div>');
      trap = form.querySelector('.hp-field input');
    }
    const fetchToken = () => fetch('/api/form-token?f=' + encodeURIComponent(name))
      .then((r) => r.json()).then((d) => d.token || '').catch(() => '');
    let pending = token ? fetchToken() : Promise.resolve('');
    return {
      async fields() {
        let t = await pending;
        if (token && !t) { pending = fetchToken(); t = await pending; }
        return { _hp: trap.value, ...(token ? { _ft: t } : {}) };
      },
    };
  }

  // Lista de números que recolhe quando é grande: mostra os primeiros e um botão
  // "Ver todos". Assim o comprador não precisa rolar centenas de números para chegar à roleta.
  const NUM_LIMIT = 24;
  function numbersBlock(list, { center = false, limit = NUM_LIMIT } = {}) {
    const many = list.length > limit;
    return `<div class="numbers-wrap${many ? ' is-collapsed' : ''}">
      <div class="numbers${center ? ' center' : ''}">${list.map((n) => `<span>${esc(n)}</span>`).join('')}</div>
      ${many ? `<button type="button" class="numbers-toggle" aria-expanded="false" data-more="Ver todos os ${num(list.length)} números" data-less="Mostrar menos">${icon('chevron-down')}<span>Ver todos os ${num(list.length)} números</span></button>` : ''}
    </div>`;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.numbers-toggle');
    if (!b) return;
    const wrap = b.closest('.numbers-wrap');
    const open = wrap.classList.toggle('is-collapsed') === false;
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
    b.querySelector('span').textContent = open ? b.dataset.less : b.dataset.more;
    // Ao recolher, volta para o começo da lista (senão a página "pula" para baixo).
    if (!open && wrap.getBoundingClientRect().top < 0) wrap.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });

  return { api, esc, brl, num, $, icon, protect, busy, numbersBlock, theme, setThemeVars, contrast: (a, b) => contrast(hexToRgb(a) || WHITE, hexToRgb(b) || WHITE), pageHead, consentHtml, toast, maskPhone, waLink, init, countdown, copy, modal, drawWheel, get settings() { return settings; } };
})();
