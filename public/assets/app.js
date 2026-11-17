// Funções compartilhadas pelas páginas públicas.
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

  function toast(msg, err = false) {
    const t = document.createElement('div');
    t.className = 'toast' + (err ? ' err' : '');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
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

  const WA_ICON = '<svg viewBox="0 0 32 32"><path d="M16 3C9 3 3.3 8.7 3.3 15.7c0 2.3.6 4.5 1.8 6.4L3.2 29l7.1-1.9c1.8 1 3.8 1.5 5.8 1.5 7 0 12.7-5.7 12.7-12.7S23 3 16 3zm0 23.2c-1.9 0-3.7-.5-5.3-1.5l-.4-.2-4.2 1.1 1.1-4.1-.3-.4c-1.1-1.7-1.6-3.6-1.6-5.5C5.3 9.9 10.1 5.2 16 5.2s10.7 4.8 10.7 10.6S21.9 26.2 16 26.2zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.9-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.7 5.8 5.1 2.9 1.1 3.4.9 4 .8.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z"/></svg>';

  function applyTheme(s) {
    const root = document.documentElement.style;
    if (s.primary_color) root.setProperty('--primary', s.primary_color);
    if (s.background_color) root.setProperty('--bg', s.background_color);
    document.title = document.title ? `${document.title} | ${s.site_name}` : s.site_name;
  }

  function renderShell(s) {
    const header = document.createElement('header');
    header.className = 'header';
    header.innerHTML = `
      <div class="container">
        <a class="brand" href="/">${s.logo_url ? `<img src="${esc(s.logo_url)}" alt="${esc(s.site_name)}">` : esc(s.site_name)}</a>
        <button class="menu-btn" aria-label="Menu" id="menuBtn">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg>
        </button>
      </div>`;
    document.body.prepend(header);

    const drawer = document.createElement('div');
    drawer.className = 'drawer';
    drawer.innerHTML = `
      <div class="shade"></div>
      <nav>
        <h3>Menu</h3>
        <a href="/">🏠 Campanhas</a>
        <a href="/meus-titulos">🎟️ Meus títulos</a>
        <a href="/ganhadores">🏆 Ganhadores</a>
        ${s.whatsapp ? `<a href="${waLink(s.whatsapp, s.whatsapp_message)}" target="_blank" rel="noopener">💬 Falar no WhatsApp</a>` : ''}
        ${s.instagram ? `<a href="https://instagram.com/${esc(s.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">📸 Instagram</a>` : ''}
      </nav>`;
    document.body.appendChild(drawer);
    $('#menuBtn').onclick = () => drawer.classList.add('open');
    $('.shade', drawer).onclick = () => drawer.classList.remove('open');

    const footer = document.createElement('footer');
    footer.className = 'footer';
    footer.innerHTML = `
      ${s.footer_text ? `<p>${esc(s.footer_text)}</p>` : ''}
      <p><a href="/privacidade">Política de Privacidade</a></p>
      <p>© ${new Date().getFullYear()} ${esc(s.site_name)}</p>`;
    document.body.appendChild(footer);

    if (s.whatsapp) {
      const wa = document.createElement('a');
      wa.className = 'wa-float';
      wa.href = waLink(s.whatsapp, s.whatsapp_message);
      wa.target = '_blank';
      wa.rel = 'noopener';
      wa.setAttribute('aria-label', 'Falar no WhatsApp');
      wa.innerHTML = WA_ICON;
      document.body.appendChild(wa);
    }
  }

  async function init() {
    try {
      settings = await api('/settings');
    } catch {
      settings = { site_name: 'Rifa' };
    }
    applyTheme(settings);
    renderShell(settings);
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

  // Desenha a roleta num <canvas> e devolve a função de girar.
  function drawWheel(canvas, labels) {
    const items = labels.length ? [...labels, 'Não foi dessa vez'] : ['Não foi dessa vez', 'Tente de novo'];
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const r = size / 2;
    const seg = (Math.PI * 2) / items.length;
    const primary = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim() || '#e53935';
    items.forEach((label, i) => {
      ctx.beginPath();
      ctx.moveTo(r, r);
      ctx.arc(r, r, r, i * seg - Math.PI / 2, (i + 1) * seg - Math.PI / 2);
      ctx.fillStyle = items.length % 2 && i === items.length - 1 ? '#374151' : i % 2 ? '#111827' : primary;
      ctx.fill();
      ctx.save();
      ctx.translate(r, r);
      ctx.rotate(i * seg + seg / 2 - Math.PI / 2);
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.max(11, 16 - items.length)}px system-ui`;
      ctx.textAlign = 'right';
      ctx.fillText(label.length > 16 ? label.slice(0, 15) + '…' : label, r - 12, 5);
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

  return { api, esc, brl, num, $, toast, maskPhone, waLink, init, countdown, copy, drawWheel, get settings() { return settings; } };
})();
