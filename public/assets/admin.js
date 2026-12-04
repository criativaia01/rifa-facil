// Painel do dono do site.
(() => {
  const { esc, brl, num, $, toast, maskPhone, waLink, copy } = App;
  const I = App.icon;
  const view = $('#view');
  let token = '';
  try { token = localStorage.getItem('adminToken') || ''; } catch {}

  async function api(path, { method = 'GET', body } = {}) {
    const resp = await fetch('/api' + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.status === 401) { logout(); throw new Error(data.error || 'Faça login.'); }
    if (!resp.ok) throw new Error(data.error || 'Erro.');
    return data;
  }

  function logout() {
    token = '';
    try { localStorage.removeItem('adminToken'); } catch {}
    $('#panel').classList.add('hidden');
    $('#login').classList.remove('hidden');
  }

  const loginGuard = App.protect($('#loginForm'), 'login');
  const resetGuard = App.protect($('#resetForm'), 'login');
  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pass').value, ...(await loginGuard.fields()) }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      token = d.token;
      try { localStorage.setItem('adminToken', token); } catch {}
      start();
    } catch (err) { toast(err.message, true); }
  };

  $('#forgotLink').onclick = (e) => { e.preventDefault(); $('#resetCard').classList.remove('hidden'); $('#rCode').focus(); };
  $('#backLogin').onclick = (e) => { e.preventDefault(); $('#resetCard').classList.add('hidden'); };
  $('#resetForm').onsubmit = async (e) => {
    e.preventDefault();
    if ($('#rPass').value !== $('#rPass2').value) return toast('As duas senhas não são iguais.', true);
    try {
      const r = await fetch('/api/admin/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $('#rCode').value, new_password: $('#rPass').value, ...(await resetGuard.fields()) }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      token = d.token;
      try { localStorage.setItem('adminToken', token); } catch {}
      toast('Senha nova salva! Anote em um lugar seguro.');
      $('#resetCard').classList.add('hidden');
      start();
    } catch (err) { toast(err.message, true); }
  };

  const STATUS = {
    draft: ['Rascunho', ''], active: ['Ativa', 'ok'], paused: ['Pausada', 'warn'], finished: ['Finalizada', 'red'],
    pending: ['Aguardando', 'warn'], paid: ['Pago', 'ok'], expired: ['Expirado', ''], cancelled: ['Cancelado', ''], paid_no_numbers: ['Pago s/ números', 'red'],
  };
  const badge = (s) => `<span class="badge ${(STATUS[s] || ['', ''])[1]}">${(STATUS[s] || [s])[0]}</span>`;
  const siteUrl = (p) => location.origin + p;
  const dtLocal = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  // Reduz a foto no próprio celular antes de enviar (mais rápido e leve).
  function resizeImage(file, maxSide = 1600) {
    return new Promise((resolve, reject) => {
      if (file.type === 'image/gif') {
        const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * scale);
        cv.height = Math.round(img.height * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85));
        URL.revokeObjectURL(img.src);
      };
      img.onerror = () => reject(new Error('Não consegui ler esta imagem.'));
      img.src = URL.createObjectURL(file);
    });
  }
  async function uploadFiles(files) {
    const urls = [];
    for (const f of files) {
      const data = await resizeImage(f);
      const { url } = await api('/admin/upload', { method: 'POST', body: { image: data } });
      urls.push(url);
    }
    return urls;
  }

  // ------------------------------------------------------------ Abas
  const tabs = { dash, camps, orders, free, settings, security, draws };
  const BOTTOM = ['dash', 'camps', 'draws', 'orders'];
  const side = $('#adminSide');
  const shade = $('#sideShade');
  const moreBtn = $('#moreBtn');
  function menu(open) {
    side.classList.toggle('open', open);
    shade.classList.toggle('open', open);
    moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.classList.toggle('no-scroll', open && matchMedia('(max-width: 899px)').matches);
    if (open) { const cur = side.querySelector('.on') || side.querySelector('[data-tab]'); cur && cur.focus(); }
  }
  moreBtn.onclick = () => menu(!side.classList.contains('open'));
  shade.onclick = () => menu(false);
  $('#sideClose').onclick = () => { menu(false); moreBtn.focus(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && side.classList.contains('open')) { menu(false); moreBtn.focus(); } });
  $('#panel').addEventListener('click', (e) => {
    const b = e.target.closest('.side-nav [data-tab], .bottom-nav [data-tab]');
    if (!b) return;
    menu(false);
    go(b.dataset.tab);
  });
  let currentTab = 'dash';
  function go(tab, ...args) {
    currentTab = tab;
    document.querySelectorAll('#panel [data-tab]').forEach((x) => {
      x.classList.toggle('on', x.dataset.tab === tab);
      if (x.dataset.tab === tab) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current');
    });
    moreBtn.classList.toggle('on', !BOTTOM.includes(tab));
    view.innerHTML = '<div class="skeleton">Carregando…</div>';
    window.scrollTo(0, 0);
    tabs[tab](...args).catch((e) => { view.innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  }

  // Atualiza a aba atual no lugar: sem tela de "Carregando", mantendo a rolagem e o foco.
  async function stay(tab, ...args) {
    const y = window.scrollY;
    const el = document.activeElement;
    const focusId = el && el.id && view.contains(el) ? el.id : '';
    const caret = focusId && typeof el.selectionStart === 'number' ? el.selectionStart : null;
    view.style.minHeight = view.offsetHeight + 'px'; // a página não encolhe durante a troca
    try {
      await tabs[tab](...args);
    } catch (e) {
      toast(e.message, true);
    } finally {
      view.style.minHeight = '';
      window.scrollTo(0, y);
      const back = focusId && document.getElementById(focusId);
      if (back) {
        back.focus({ preventScroll: true });
        if (caret !== null) try { back.setSelectionRange(caret, caret); } catch {}
      }
    }
  }

  // ------------------------------------------------------------ Início
  async function dash() {
    const [s, health] = await Promise.all([api('/admin/stats'), api('/admin/health')]);
    view.innerHTML = `
      ${health.test_mode ? `<div class="notice" style="margin:14px 0">${I('flask')}<span><b>Modo de teste ligado:</b> as compras não cobram nada. Quando terminar, desligue em <b>Ajustes</b> e apague as compras de teste.</span></div>` : ''}
      ${health.pending_manual ? `<button type="button" class="notice info notice-btn" style="margin:14px 0" id="goPending">${I('bell')}<span><b>${num(health.pending_manual)} pedido(s) de Pix para conferir</b> (aguardando ou com prazo vencido nos últimos 3 dias). Confira no app do banco e toque em Aprovar nos que foram pagos.</span>${I('arrow-right')}</button>` : ''}
      ${health.payment_mode === 'pix_manual' && health.reserve_minutes < 30 ? `<div class="notice" style="margin:14px 0">${I('clock')}<span>O prazo para pagar está em <b>${health.reserve_minutes} minutos</b>. Com Pix direto na conta, recomendamos <b>60 minutos</b> (Ajustes → Minutos para pagar o Pix), para dar tempo de o comprador pagar e de você conferir.</span></div>` : ''}
      ${(health.overdue_draws || []).length ? `<div class="notice" style="margin:14px 0">${I('calendar')}<span>A data do sorteio já passou e a campanha continua aberta: <b>${health.overdue_draws.map(esc).join(', ')}</b>. Faça o sorteio ou atualize a data em Campanhas.</span></div>` : ''}
      ${!health.test_mode && (health.payment_mode === 'pix_manual' ? !health.pix_key_ok : !health.mercado_pago) ? `<div class="notice danger" style="margin:14px 0">${I('alert')}<span>O recebimento ainda não está configurado, então ninguém consegue comprar. Vá em <b>Ajustes → Como você quer receber</b> e cadastre sua chave Pix (qualquer banco) ou o Mercado Pago.</span></div>` : ''}
      ${(health.legal_missing || []).length ? `<div class="notice" style="margin:14px 0">${I('scale')}<span><b>Dados legais incompletos:</b> ${health.legal_missing.map(esc).join(', ')}. Eles aparecem no rodapé, no regulamento e nas políticas, e são exigidos pelo Código de Defesa do Consumidor e pela LGPD. Preencha em <b>Ajustes → Dados do responsável</b>.</span></div>` : ''}
      <details class="card" ${s.campaigns.length ? '' : 'open'}>
        <summary class="card-title" style="cursor:pointer;margin:0">${I('checklist')}Guia rápido: deixe seu site pronto</summary>
        <ol class="help" style="font-size:14px;line-height:1.7;padding-left:18px;margin-top:10px">
          <li><b>Ajustes:</b> nome do site, logo, cores, WhatsApp e seus dados (nome/CPF ou CNPJ, endereço, e-mail, número da autorização e encarregado de dados).</li>
          <li><b>Ajustes → Modo de teste:</b> ligue para testar sem cobrar.</li>
          <li><b>Campanhas → + Nova campanha:</b> fotos, título, preço, total de números, pacotes. Status <b>Ativa</b>.</li>
          <li><b>Teste:</b> abra o site, compre, toque em "Simular pagamento", veja em "Meus títulos" e gire a roleta.</li>
          <li><b>Ajustes → Mercado Pago:</b> cole o Access Token (o passo a passo está lá).</li>
          <li><b>Desligue o modo de teste</b> e clique em "Apagar compras de teste". Pronto para vender!</li>
        </ol>
      </details>
      <div class="stats">
        <div class="stat"><div class="k">Vendido hoje</div><div class="v">${brl(s.revenue_today)}</div></div>
        <div class="stat"><div class="k">Vendido total</div><div class="v">${brl(s.revenue_total)}</div></div>
        <div class="stat"><div class="k">Pedidos pagos</div><div class="v">${num(s.orders_paid)}</div></div>
        <div class="stat"><div class="k">Aguardando Pix</div><div class="v">${num(s.orders_pending)}</div></div>
        <div class="stat"><div class="k">Números grátis dados</div><div class="v">${num(s.free_given)}</div></div>
      </div>
      <div class="card">
        <div class="row"><h3 style="margin:0">Campanhas</h3><span class="spacer"></span><button type="button" class="btn sm" id="newCamp">${I('plus')}Nova campanha</button></div>
        ${s.campaigns.length ? `<div class="table-wrap"><table class="table" style="margin-top:8px">
          <tr><th>Campanha</th><th>Vendidos</th><th>Faturado</th></tr>
          ${s.campaigns.map((c) => `<tr>
            <td><button type="button" class="link-btn strong" data-edit="${c.id}">${esc(c.title)}</button> ${badge(c.status)}</td>
            <td>${num(c.numbers_sold)} / ${num(c.total_numbers)}${c.free_numbers ? `<div class="help">+${num(c.free_numbers)} grátis</div>` : ''}</td>
            <td>${brl(c.revenue)}</td></tr>`).join('')}
        </table></div>` : '<div class="empty">Crie sua primeira campanha para começar.</div>'}
      </div>
      <div class="card">
        <h3 class="card-title">${I('whatsapp')}Gerador de link do WhatsApp</h3>
        <p class="help">Crie um link que abre direto a conversa com qualquer número, já com a mensagem escrita.</p>
        <div class="grid2">
          <div><label class="lbl">Número (com DDD)</label><input class="input" id="waNum" type="tel" placeholder="(11) 99999-9999"></div>
          <div><label class="lbl">Mensagem</label><input class="input" id="waMsg" placeholder="Olá! Quero participar da rifa"></div>
        </div>
        <div class="link-box"><input class="input" id="waOut" readonly placeholder="O link aparece aqui"><button type="button" class="btn sm" id="waCopy">${I('copy')}Copiar</button></div>
      </div>`;
    $('#newCamp').onclick = () => go('camps', 'new');
    if ($('#goPending')) $('#goPending').onclick = (e) => { e.preventDefault(); go('orders', {}); };
    view.querySelectorAll('[data-edit]').forEach((a) => a.onclick = (e) => { e.preventDefault(); go('camps', a.dataset.edit); });
    const settingsNow = await api('/admin/settings');
    const n = $('#waNum'); const m = $('#waMsg'); const out = $('#waOut');
    maskPhone(n);
    if (settingsNow.whatsapp) { n.value = settingsNow.whatsapp; n.dispatchEvent(new Event('input')); }
    const upd = () => { out.value = n.value.replace(/\D/g, '').length >= 10 ? waLink(n.value, m.value) : ''; };
    n.addEventListener('input', upd); m.oninput = upd; upd();
    $('#waCopy').onclick = () => out.value && copy(out.value);
  }

  // ------------------------------------------------------------ Campanhas
  async function camps(editId) {
    if (editId) return campaignEditor(editId === 'new' ? null : editId);
    const list = await api('/admin/campaigns');
    view.innerHTML = `
      <div class="row admin-title-row"><h2 class="admin-title">${I('ticket')}Campanhas</h2><span class="spacer"></span><button type="button" class="btn sm" id="newCamp">${I('plus')}Nova campanha</button></div>
      ${list.length ? list.map((c) => `
        <div class="camp-row">
          ${c.images && c.images[0] ? `<img src="${esc(c.images[0])}" alt="">` : '<div class="ph"></div>'}
          <div>
            <b>${esc(c.title)}</b> ${badge(c.status)}
            <div class="help">${brl(c.price)} · ${num(c.counts.paid)} pagos · ${num(c.counts.reserved)} aguardando Pix · ${num(c.total_numbers)} no total</div>
          </div>
          <div class="camp-actions">
            ${c.status !== 'draft' ? `<button type="button" class="btn sm ghost" data-draw="${c.id}">${I('trophy')}Sortear</button>` : ''}
            <button type="button" class="btn sm ghost" data-edit="${c.id}">${I('edit')}Editar</button>
          </div>
        </div>`).join('') : '<div class="empty">Nenhuma campanha ainda.</div>'}`;
    $('#newCamp').onclick = () => go('camps', 'new');
    view.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => go('camps', b.dataset.edit));
    view.querySelectorAll('[data-draw]').forEach((b) => b.onclick = () => go('draws', b.dataset.draw));
  }

  // ------------------------------------------------------------ Seções em abas
  // Divide uma tela longa em seções (uma por vez) com um menu no topo.
  // Cada seção: <section class="pane" data-pane="id" data-label="Nome" data-icon="ícone">.
  // Lembra a última seção aberta e, se um campo obrigatório estiver numa seção escondida,
  // abre essa seção para o navegador mostrar o aviso.
  function panes(root, key, { onShow } = {}) {
    const list = [...root.querySelectorAll('.pane')];
    if (!list.length) return { show() {}, flag() {} };
    const nav = document.createElement('div');
    nav.className = 'pane-nav';
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-label', 'Seções');
    nav.innerHTML = list.map((p) => `<button type="button" role="tab" id="tab-${p.dataset.pane}" data-pane="${p.dataset.pane}" aria-controls="pane-${p.dataset.pane}">${I(p.dataset.icon || 'info')}<span>${esc(p.dataset.label)}</span><i class="pane-flag" hidden></i></button>`).join('');
    list[0].before(nav);
    list.forEach((p) => { p.id = 'pane-' + p.dataset.pane; p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', 'tab-' + p.dataset.pane); });
    const store = 'pane:' + key;
    function show(id, { focus = false, scroll = true } = {}) {
      if (!list.some((p) => p.dataset.pane === id)) id = list[0].dataset.pane;
      list.forEach((p) => { p.hidden = p.dataset.pane !== id; });
      nav.querySelectorAll('[role=tab]').forEach((b) => {
        const on = b.dataset.pane === id;
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
        if (on) nav.scrollTo({ left: b.offsetLeft - nav.clientWidth / 2 + b.offsetWidth / 2, behavior: 'smooth' });
        if (on && focus) b.focus();
      });
      try { sessionStorage.setItem(store, id); } catch {}
      // Se o menu de seções ficou acima da tela, volta para ele (o conteúdo novo começa ali).
      const top = nav.getBoundingClientRect().top;
      if (scroll && top < 0) window.scrollTo({ top: window.scrollY + top - 70 });
      if (onShow) onShow(id);
    }
    nav.onclick = (e) => { const b = e.target.closest('[data-pane]'); if (b) show(b.dataset.pane); };
    nav.onkeydown = (e) => {
      if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
      e.preventDefault();
      const els = [...nav.querySelectorAll('[role=tab]')];
      const i = els.indexOf(document.activeElement);
      const next = els[(i + (e.key === 'ArrowRight' ? 1 : -1) + els.length) % els.length];
      show(next.dataset.pane, { focus: true });
    };
    root.addEventListener('invalid', (e) => {
      const p = e.target.closest && e.target.closest('.pane');
      if (p && p.hidden) show(p.dataset.pane);
    }, true);
    let saved = null;
    try { saved = sessionStorage.getItem(store); } catch {}
    show(saved || list[0].dataset.pane, { scroll: false });
    return {
      show,
      // Marca uma seção com uma bolinha no menu ('err' = vermelho, 'warn' = amarelo).
      flag(id, level) {
        const f = nav.querySelector(`[data-pane="${id}"] .pane-flag`);
        if (!f) return;
        f.hidden = !level;
        f.className = 'pane-flag ' + (level || '');
      },
    };
  }

  // Linhas editáveis simples (pacotes e títulos premiados).
  function lines(container, list, cols, fields, empty, onChange) {
    const el = $(container);
    const render = () => {
      el.innerHTML = list.length ? list.map((item, i) => `
        <div class="line-edit" style="grid-template-columns:${cols}">
          ${fields.map((f) => f.type === 'checkbox'
            ? `<label class="check" style="margin:0"><input type="checkbox" data-i="${i}" data-k="${f.key}" ${item[f.key] ? 'checked' : ''}>${f.label}</label>`
            : `<input class="input" data-i="${i}" data-k="${f.key}" type="${f.type || 'text'}" ${f.type === 'number' ? 'inputmode="numeric" min="0"' : ''} placeholder="${f.label}" aria-label="${f.label}" value="${esc(item[f.key] ?? '')}">`).join('')}
          <button type="button" class="x-btn" data-del="${i}" aria-label="Remover">${I('x')}</button>
        </div>`).join('') : `<div class="help">${empty}</div>`;
      el.querySelectorAll('[data-k]').forEach((inp) => inp.oninput = inp.onchange = () => {
        list[inp.dataset.i][inp.dataset.k] = inp.type === 'checkbox' ? inp.checked : inp.value;
        if (onChange) onChange();
      });
      el.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { list.splice(+b.dataset.del, 1); render(); if (onChange) onChange(); });
    };
    render();
    return render;
  }

  const pct = (n) => `${Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
  const wheelColor = (i) => `hsl(${(i * 67 + 200) % 360} 62% 50%)`;

  // ------------------------------------------------------------ Editor de campanha
  async function campaignEditor(id) {
    const c = id ? await api('/admin/campaigns/' + id) : {
      title: '', subtitle: '', description: '', price: 1, total_numbers: 10000, min_qty: 1, max_qty: 5000,
      status: 'draft', images: [], packages: [{ qty: 10 }, { qty: 25, popular: true }, { qty: 50 }, { qty: 100 }, { qty: 250 }, { qty: 500 }],
      show_progress: true, featured: false, roulette_every: 0, roulette_prizes: [], prize_numbers: [], draw_date: null, draw_info: '',
      counts: { paid: 0, reserved: 0 },
    };
    const state = {
      images: [...(c.images || [])],
      packages: (c.packages || []).map((p) => ({ ...p })),
      roulette: (c.roulette_prizes || []).map((p) => ({ id: p.id, label: p.label, quantity: p.quantity, chance: Number(p.chance), remaining: p.remaining })),
      prizes: (c.prize_numbers || []).map((p) => ({ number: p.number, prize: p.prize })),
    };
    const ex = c.extras || {};
    const link = c.slug ? siteUrl('/c/' + c.slug) : '';
    const STATUS_HELP = {
      draft: 'Só você vê. A campanha não aparece no site.',
      active: 'Aparece no site e está vendendo.',
      paused: 'Aparece no site, mas ninguém consegue comprar.',
      finished: 'Vendas encerradas. Defina o ganhador na aba Sorteio e ganhadores.',
    };

    view.innerHTML = `
      <div class="editor-head">
        <button type="button" class="btn ghost sm" id="back">${I('arrow-left')}Campanhas</button>
        <div class="editor-title">
          <h2>${id ? esc(c.title) : 'Nova campanha'}</h2>
          <div class="help">${id ? `${badge(c.status)} ${num(c.counts.paid)} de ${num(c.total_numbers)} vendidos · ${num(c.counts.reserved)} aguardando Pix` : 'Preencha as seções. Dá para salvar como rascunho e continuar depois.'}</div>
        </div>
        ${id ? `<button type="button" class="btn sm outline" id="goDraw">${I('trophy')}Sortear</button>` : ''}
      </div>
      ${link ? `<div class="link-box editor-link"><input class="input" readonly value="${esc(link)}" aria-label="Link da campanha"><button type="button" class="btn sm" id="cpLink">${I('copy')}Copiar</button><a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(c.title + ' ' + link)}">${I('whatsapp')}Enviar</a></div>` : ''}

      <form id="cform" class="editor-form">
      <section class="pane" data-pane="info" data-label="Informações" data-icon="file">
        <div class="card">
          <h3 class="card-title">${I('file')}O que está sendo sorteado</h3>
          <label class="lbl" for="fTitle">Título *</label>
          <input class="input" id="fTitle" name="title" required maxlength="120" value="${esc(c.title)}" placeholder="Ex.: Moto Titan 160 0km ou R$ 15 mil no Pix">
          <label class="lbl" for="fSub">Subtítulo</label>
          <input class="input" id="fSub" name="subtitle" maxlength="160" value="${esc(c.subtitle || '')}" placeholder="Ex.: Ação de menos números">
          <label class="lbl" for="fDesc">Descrição do prêmio e regras</label>
          <textarea class="input" id="fDesc" name="description" rows="8" placeholder="Modelo, ano, cor, valor, prazo de entrega, como será o sorteio…">${esc(c.description || '')}</textarea>
          <div class="help">Descreva o prêmio com precisão. O que estiver aqui faz parte da oferta (CDC, art. 30). As regras gerais do <a href="/regulamento" target="_blank">Regulamento</a> valem para todas as campanhas.</div>
        </div>
        <div class="card">
          <h3 class="card-title">${I('eye')}Publicação</h3>
          <div class="seg" role="radiogroup" aria-label="Situação da campanha">
            ${['draft', 'active', 'paused', 'finished'].map((st) => `<label class="seg-opt"><input type="radio" name="status" value="${st}" ${c.status === st ? 'checked' : ''}><span>${STATUS[st][0]}</span></label>`).join('')}
          </div>
          <p class="help" id="statusHelp">${STATUS_HELP[c.status] || ''}</p>
          <label class="lbl" for="fSlug">Endereço da página</label>
          <div class="prefix-input"><span>/c/</span><input class="input" id="fSlug" name="slug" value="${esc(c.slug || '')}" placeholder="criado a partir do título"></div>
          <label class="check"><input type="checkbox" name="show_progress" ${c.show_progress ? 'checked' : ''}> Mostrar a barra de progresso (% vendido)</label>
          <label class="check"><input type="checkbox" name="featured" ${c.featured ? 'checked' : ''}> Destacar no topo da página inicial</label>
        </div>
      </section>

      <section class="pane" data-pane="price" data-label="Números e preço" data-icon="money">
        <div class="card">
          <h3 class="card-title">${I('money')}Preço e quantidade</h3>
          <div class="grid2">
            <div><label class="lbl" for="fPrice">Preço de cada número</label><div class="prefix-input"><span>R$</span><input class="input" id="fPrice" name="price" type="number" inputmode="decimal" step="0.01" min="0" value="${c.price}"></div></div>
            <div><label class="lbl" for="fTotal">Quantos números existem</label><input class="input" id="fTotal" name="total_numbers" type="number" inputmode="numeric" min="1" value="${c.total_numbers}"></div>
            <div><label class="lbl" for="fMin">Mínimo por compra</label><input class="input" id="fMin" name="min_qty" type="number" inputmode="numeric" min="1" value="${c.min_qty}"></div>
            <div><label class="lbl" for="fMax">Máximo por compra</label><input class="input" id="fMax" name="max_qty" type="number" inputmode="numeric" min="1" value="${c.max_qty}"></div>
          </div>
          <div class="calc" id="priceCalc"></div>
        </div>
        <div class="card">
          <h3 class="card-title">${I('plus')}Botões de quantidade</h3>
          <p class="help">Atalhos para o comprador escolher rápido (+10, +50…). Marque um como "mais popular" para destacar.</p>
          <div id="pkgs"></div>
          <button type="button" class="btn ghost sm" id="addPkg">${I('plus')}Adicionar botão</button>
          <p class="lbl">Como aparece na página</p>
          <div class="pkg-preview" id="pkgPreview"></div>
        </div>
      </section>

      <section class="pane" data-pane="photos" data-label="Fotos" data-icon="image">
        <div class="card">
          <h3 class="card-title">${I('image')}Fotos</h3>
          <p class="help">A primeira foto é a capa. Use as setas para mudar a ordem. Use só fotos suas ou que você tenha permissão para usar.</p>
          <div class="thumbs" id="thumbs"></div>
          <input type="file" id="imgFile" accept="image/*" multiple class="hidden">
        </div>
      </section>

      <section class="pane" data-pane="date" data-label="Data do sorteio" data-icon="calendar">
        <div class="card">
          <h3 class="card-title">${I('calendar')}Quando e como será o sorteio</h3>
          <div class="grid2">
            <div><label class="lbl" for="fDate">Data do sorteio</label><input class="input" id="fDate" name="draw_date" type="datetime-local" value="${dtLocal(c.draw_date)}"></div>
            <div><label class="lbl" for="fHow">Como será sorteado</label><input class="input" id="fHow" name="draw_info" maxlength="300" value="${esc(c.draw_info || '')}" placeholder="Ex.: Pela Loteria Federal"></div>
          </div>
          <div class="help">Isso aparece na página da campanha. Para definir o ganhador, use <b>Sorteio e ganhadores</b> no menu.</div>
        </div>
      </section>

      <section class="pane" data-pane="instant" data-label="Títulos premiados" data-icon="star">
        <div class="card">
          <h3 class="card-title">${I('star')}Títulos premiados</h3>
          <p class="help">Números que dão um prêmio na hora para quem comprar. O primeiro nome de quem ganhou aparece na página da campanha.</p>
          <div id="prizes"></div>
          <div class="row wrap">
            <button type="button" class="btn ghost sm" id="addPrize">${I('plus')}Adicionar número</button>
            <button type="button" class="btn ghost sm" id="randPrize">${I('dice')}Escolher números aleatórios</button>
          </div>
          <div class="rand-box hidden" id="randBox">
            <div class="grid2">
              <div><label class="lbl" for="rbQty">Quantos números</label><input class="input" id="rbQty" type="number" inputmode="numeric" min="1" value="10"></div>
              <div><label class="lbl" for="rbPrize">Prêmio de cada um</label><input class="input" id="rbPrize" value="R$ 100 no Pix"></div>
            </div>
            <button type="button" class="btn sm" id="rbGo">${I('dice')}Adicionar</button>
          </div>
        </div>
      </section>

      <section class="pane" data-pane="wheel" data-label="Roleta" data-icon="wheel">
        <div class="card">
          <h3 class="card-title">${I('wheel')}Roleta de prêmios</h3>
          <label class="switch-row"><input type="checkbox" id="wheelOn" ${c.roulette_every > 0 ? 'checked' : ''}><span><b>Dar giros na roleta para quem comprar</b><small>O comprador gira em "Meus títulos" depois que o Pix é confirmado.</small></span></label>
          <div id="wheelBox">
            <div class="step"><span class="step-n">1</span><div>
              <label class="lbl" for="fEvery">Quantos números comprados valem 1 giro?</label>
              <div class="prefix-input suffix"><input class="input" id="fEvery" name="roulette_every" type="number" inputmode="numeric" min="1" value="${c.roulette_every || 10}"><span>números = 1 giro</span></div>
              <p class="help" id="everyHelp"></p>
            </div></div>
            <div class="step"><span class="step-n">2</span><div>
              <p class="lbl">Prêmios, estoque e chance</p>
              <p class="help">Para cada prêmio: <b>quantos você tem</b> e a <b>chance de sair em cada giro</b>. A soma das chances vai até 100%; o que sobrar é "Não foi dessa vez". Não sabe que chance colocar? Preencha o estoque e toque em <b>Calcular chances</b>.</p>
              <div id="roul"></div>
              <div class="row wrap">
                <button type="button" class="btn ghost sm" id="addRoul">${I('plus')}Adicionar prêmio</button>
                <button type="button" class="btn sm outline" id="autoChance">${I('sparkles')}Calcular chances</button>
              </div>
            </div></div>
            <div class="step"><span class="step-n">3</span><div>
              <p class="lbl">Confira o resultado</p>
              <div class="odds" id="odds"></div>
            </div></div>
            <details class="help-box">
              <summary>${I('help')}Como a roleta funciona?</summary>
              <ul>
                <li>Cada giro sorteia um número de 0 a 100. Cada prêmio ocupa uma fatia do tamanho da chance dele. Ex.: chance de 2% = sai em média 1 vez a cada 50 giros.</li>
                <li>Quando o estoque de um prêmio acaba, ele sai da roleta e a fatia vira "Não foi dessa vez". Ninguém ganha um prêmio que você não tem.</li>
                <li><b>Calcular chances</b> divide o estoque de cada prêmio pelo número de giros que existirão se todos os números forem vendidos. Assim os prêmios vão saindo ao longo da campanha toda, e não todos logo no começo.</li>
                <li>Chance alta + estoque pequeno = prêmio acaba rápido. Chance baixa + estoque grande = sobra prêmio no fim.</li>
                <li>Números grátis não dão giros.</li>
              </ul>
            </details>
          </div>
        </div>
      </section>

      <section class="pane" data-pane="page" data-label="Destaque" data-icon="sparkles">
        <div class="card">
          <h3 class="card-title">${I('sparkles')}Destaque na página</h3>
          <label class="lbl" for="fBadge">Etiqueta na foto</label>
          <input class="input" id="fBadge" name="ex_badge" maxlength="60" value="${esc(ex.badge || '')}" placeholder="Ex.: Corre que está acabando!">
          <div class="help">Aparece sobre a foto. Deixe vazio para não mostrar.</div>
          <label class="lbl" for="fHlT">Caixa de promoção: título</label>
          <input class="input" id="fHlT" name="ex_title" maxlength="80" value="${esc(ex.highlight_title || '')}" placeholder="Ex.: PS5 ou R$ 3.500 no Pix">
          <label class="lbl" for="fHlX">Caixa de promoção: texto</label>
          <input class="input" id="fHlX" name="ex_text" maxlength="160" value="${esc(ex.highlight_text || '')}" placeholder="Ex.: Menor cota para compras de 10 ou mais">
          <div class="grid2">
            <div><label class="lbl" for="fHlF">Começa em (opcional)</label><input class="input" id="fHlF" name="ex_from" type="datetime-local" value="${dtLocal(ex.highlight_from)}"></div>
            <div><label class="lbl" for="fHlU">Termina em (contagem regressiva)</label><input class="input" id="fHlU" name="ex_until" type="datetime-local" value="${dtLocal(ex.highlight_until)}"></div>
          </div>
          <div class="help">A caixa aparece acima dos botões de quantidade, com "Encerra em X dias", e some sozinha quando a data passa. Deixe o título vazio para não mostrar.</div>
        </div>
      </section>

      <div class="notice danger hidden" id="formIssues" role="alert"></div>
      <div class="sticky-save row">
        <button type="submit" class="btn" id="saveBtn">${I('save')}Salvar campanha</button>
        ${id ? `<button type="button" class="btn ghost sm" id="delBtn" style="width:auto">${I('trash')}Excluir</button>` : ''}
      </div>
      </form>`;

    const form = $('#cform');
    const val = (n) => form.elements[n];
    $('#back').onclick = () => go('camps');
    if (link) $('#cpLink').onclick = () => copy(link);
    if ($('#goDraw')) $('#goDraw').onclick = () => go('draws', id);
    const sec = panes(form, 'campaign');
    form.querySelectorAll('[name=status]').forEach((r) => r.onchange = () => { $('#statusHelp').textContent = STATUS_HELP[r.value]; });

    // Fotos
    const thumbs = $('#thumbs');
    const fileInput = $('#imgFile');
    function renderThumbs() {
      thumbs.innerHTML = state.images.map((src, i) => `
        <div class="thumb"><img src="${esc(src)}" alt="">${i === 0 ? '<span class="cover">Capa</span>' : ''}
          <div class="tools"><button type="button" data-l="${i}" aria-label="Mover para a esquerda">${I('chevron-left')}</button><button type="button" data-d="${i}" aria-label="Remover foto">${I('trash')}</button><button type="button" data-r="${i}" aria-label="Mover para a direita">${I('chevron-right')}</button></div>
        </div>`).join('') + `<button type="button" class="upload-box" id="addImg">${I('image')}Adicionar<br>fotos</button>`;
      $('#addImg').onclick = () => fileInput.click();
      thumbs.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { state.images.splice(+b.dataset.d, 1); renderThumbs(); });
      thumbs.querySelectorAll('[data-l]').forEach((b) => b.onclick = () => { const i = +b.dataset.l; if (i > 0) { [state.images[i - 1], state.images[i]] = [state.images[i], state.images[i - 1]]; renderThumbs(); } });
      thumbs.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => { const i = +b.dataset.r; if (i < state.images.length - 1) { [state.images[i + 1], state.images[i]] = [state.images[i], state.images[i + 1]]; renderThumbs(); } });
    }
    fileInput.onchange = async () => {
      const files = [...fileInput.files];
      fileInput.value = '';
      if (!files.length) return;
      $('#addImg').textContent = 'Enviando…';
      try { state.images.push(...(await uploadFiles(files))); } catch (e) { toast(e.message, true); }
      renderThumbs();
    };
    renderThumbs();

    // Pacotes e títulos premiados
    const rPk = lines('#pkgs', state.packages, '1fr auto 44px', [{ key: 'qty', label: 'Quantidade', type: 'number' }, { key: 'popular', label: 'Mais popular', type: 'checkbox' }], 'Sem botões: o comprador escolhe só pelo + e −.', () => check());
    const rPr = lines('#prizes', state.prizes, '110px 1fr 44px', [{ key: 'number', label: 'Número', type: 'number' }, { key: 'prize', label: 'Prêmio (ex.: R$ 100 no Pix)' }], 'Nenhum título premiado.', () => check());
    $('#addPkg').onclick = () => { state.packages.push({ qty: '', popular: false }); rPk(); check(); };
    $('#addPrize').onclick = () => { state.prizes.push({ number: '', prize: '' }); rPr(); check(); $('#prizes .line-edit:last-child input').focus(); };
    $('#randPrize').onclick = () => { $('#randBox').classList.toggle('hidden'); if (!$('#randBox').classList.contains('hidden')) $('#rbQty').focus(); };
    $('#rbGo').onclick = () => {
      const total = parseInt(val('total_numbers').value, 10) || 0;
      const qty = parseInt($('#rbQty').value, 10) || 0;
      const prize = $('#rbPrize').value.trim();
      if (qty < 1 || !prize) return toast('Diga quantos números e qual o prêmio.', true);
      const used = new Set(state.prizes.map((p) => +p.number));
      let added = 0;
      while (added < qty && used.size < total) {
        const n = Math.floor(Math.random() * total);
        if (used.has(n)) continue;
        used.add(n); state.prizes.push({ number: n, prize }); added++;
      }
      state.prizes.sort((a, b) => (+a.number) - (+b.number));
      rPr(); check();
      $('#randBox').classList.add('hidden');
      toast(`${num(added)} números adicionados.`);
    };

    // Roleta: um cartão por prêmio com estoque, chance e a leitura "1 a cada X giros".
    const roul = $('#roul');
    function renderRoulette() {
      roul.innerHTML = state.roulette.length ? state.roulette.map((p, i) => {
        const given = p.id && p.remaining !== undefined && p.remaining !== null ? Math.max(Number(p.quantity || 0) - Number(p.remaining || 0), 0) : 0;
        return `
        <div class="prize-card" style="--sw:${wheelColor(i)}">
          <div class="prize-top">
            <span class="prize-dot" aria-hidden="true"></span>
            <input class="input" id="rl${i}" data-r="${i}" data-k="label" value="${esc(p.label)}" placeholder="Nome do prêmio (ex.: R$ 20 no Pix)" aria-label="Nome do prêmio ${i + 1}">
            <button type="button" class="x-btn" data-rdel="${i}" aria-label="Remover prêmio">${I('x')}</button>
          </div>
          <div class="grid2">
            <div><label class="lbl" for="rq${i}">Quantos você tem</label><div class="prefix-input suffix"><input class="input" id="rq${i}" data-r="${i}" data-k="quantity" type="number" inputmode="numeric" min="0" value="${esc(p.quantity)}"><span>unid.</span></div></div>
            <div><label class="lbl" for="rc${i}">Chance em cada giro</label><div class="prefix-input suffix"><input class="input" id="rc${i}" data-r="${i}" data-k="chance" type="number" inputmode="decimal" min="0" max="100" step="0.01" value="${esc(p.chance)}"><span>%</span></div></div>
          </div>
          <p class="help prize-read" data-read="${i}"></p>
          ${given ? `<p class="help">${I('check')} Já saíram ${num(given)} de ${num(p.quantity)}. Se mudar o estoque, conta a partir do total.</p>` : ''}
        </div>`;
      }).join('') : '<div class="help">Nenhum prêmio ainda. Adicione pelo menos um.</div>';
      roul.querySelectorAll('[data-k]').forEach((inp) => inp.oninput = () => { state.roulette[inp.dataset.r][inp.dataset.k] = inp.value; check(); });
      roul.querySelectorAll('[data-rdel]').forEach((b) => b.onclick = () => { state.roulette.splice(+b.dataset.rdel, 1); renderRoulette(); check(); });
    }
    $('#addRoul').onclick = () => { state.roulette.push({ label: '', quantity: 1, chance: 1 }); renderRoulette(); check(); roul.querySelector('.prize-card:last-child input').focus(); };
    const syncWheel = () => { $('#wheelBox').hidden = !$('#wheelOn').checked; };
    $('#wheelOn').onchange = () => { syncWheel(); check(); };
    syncWheel();
    const maxSpins = () => {
      const every = parseInt(val('roulette_every').value, 10) || 0;
      const total = parseInt(val('total_numbers').value, 10) || 0;
      return every > 0 ? Math.floor(total / every) : 0;
    };
    $('#autoChance').onclick = () => {
      const spins = maxSpins();
      const items = state.roulette.filter((p) => String(p.label || '').trim() && Number(p.quantity) > 0);
      if (!spins) return toast('Primeiro diga quantos números valem 1 giro.', true);
      if (!items.length) return toast('Adicione os prêmios com nome e estoque.', true);
      let list = items.map((p) => (Number(p.quantity) / spins) * 100);
      const sum = list.reduce((a, b) => a + b, 0);
      if (sum > 90) list = list.map((x) => (x / sum) * 90); // sempre sobra "Não foi dessa vez"
      items.forEach((p, k) => { p.chance = Math.max(Math.round(list[k] * 100) / 100, 0.01); });
      renderRoulette(); check();
      toast(sum > 90 ? 'Chances calculadas. Há muitos prêmios para os giros possíveis, então limitei a soma a 90%.' : 'Chances calculadas para os prêmios durarem a campanha toda.');
    };

    // Conferência ao vivo: resumo, avisos em cada seção e bloqueio do que não pode salvar.
    function setList(pane, errs, warns) {
      let el = form.querySelector(`#issues-${pane}`);
      if (!el) {
        el = document.createElement('ul');
        el.id = 'issues-' + pane;
        el.className = 'issues';
        form.querySelector(`.pane[data-pane="${pane}"]`).prepend(el);
      }
      el.innerHTML = [...errs.map((t) => `<li class="err">${I('alert')}<span>${esc(t)}</span></li>`), ...warns.map((t) => `<li>${I('info')}<span>${esc(t)}</span></li>`)].join('');
      el.hidden = !el.innerHTML;
      sec.flag(pane, errs.length ? 'err' : warns.length ? 'warn' : '');
    }
    function check() {
      const price = parseFloat(val('price').value) || 0;
      const total = parseInt(val('total_numbers').value, 10) || 0;
      const min = parseInt(val('min_qty').value, 10) || 1;
      const max = parseInt(val('max_qty').value, 10) || 1;
      const digits = String(Math.max(total - 1, 0)).length;
      const pad = (n) => String(n).padStart(digits, '0');
      const E = { price: [], instant: [], wheel: [] };
      const W = { price: [], instant: [], wheel: [] };

      // Números e preço
      $('#priceCalc').innerHTML = total > 0 ? `
        <div><span>Números</span><b>${pad(0)} a ${pad(total - 1)}</b></div>
        <div><span>Se vender tudo</span><b>${brl(price * total)}</b></div>
        <div><span>Compra mínima</span><b>${brl(price * min)}</b></div>
        <div><span>Compra máxima</span><b>${brl(price * Math.min(max, total))}</b></div>` : '';
      if (total < 1) E.price.push('O total de números precisa ser pelo menos 1.');
      if (min > max) E.price.push('O mínimo por compra está maior que o máximo.');
      if (max > total && total > 0) W.price.push(`O máximo por compra (${num(max)}) é maior que o total de números (${num(total)}).`);
      if (price <= 0) W.price.push('O preço está zerado.');
      const pk = state.packages.filter((p) => +p.qty > 0);
      const qtys = pk.map((p) => +p.qty);
      [...new Set(qtys.filter((q) => q < min || q > max))].forEach((q) => W.price.push(`O botão +${num(q)} está fora do limite de compra (${num(min)} a ${num(max)}).`));
      if (new Set(qtys).size !== qtys.length) W.price.push('Há botões de quantidade repetidos.');
      $('#pkgPreview').innerHTML = pk.length
        ? pk.map((p) => `<span class="pkg-chip${p.popular ? ' popular' : ''}">${p.popular ? '<small>Mais popular</small>' : ''}<b>+${num(p.qty)}</b><span>${brl(p.qty * price)}</span></span>`).join('')
        : '<span class="help">Sem botões.</span>';
      setList('price', E.price, W.price);

      // Títulos premiados
      const seen = new Set();
      state.prizes.forEach((p) => {
        if (p.number === '' || p.number === undefined || p.number === null) return;
        const n = +p.number;
        if (!Number.isInteger(n) || n < 0 || n >= total) E.instant.push(`O número ${p.number} não existe nesta campanha (vai de ${pad(0)} a ${pad(total - 1)}).`);
        else if (seen.has(n)) W.instant.push(`O número ${pad(n)} aparece duas vezes.`);
        seen.add(n);
        if (!String(p.prize || '').trim()) W.instant.push(`O número ${pad(n)} está sem prêmio e não será salvo.`);
      });
      setList('instant', E.instant, W.instant);

      // Roleta
      const on = $('#wheelOn').checked;
      const every = parseInt(val('roulette_every').value, 10) || 0;
      const items = state.roulette.filter((p) => String(p.label || '').trim());
      const sum = items.reduce((a, p) => a + Math.max(Number(p.chance) || 0, 0), 0);
      const spins = maxSpins();
      const exQ = [...new Set(qtys)].sort((a, b) => a - b).filter((q) => q > every).slice(0, 3);
      $('#everyHelp').innerHTML = on && every > 0
        ? `Quem compra ${num(every)} números ganha 1 giro${exQ.length ? '; ' + exQ.map((q) => `${num(q)} números = ${num(Math.floor(q / every))} giro${Math.floor(q / every) === 1 ? '' : 's'}`).join('; ') : ''}. Se vender tudo, serão até <b>${num(spins)} giros</b> no total.`
        : '';
      state.roulette.forEach((p, i) => {
        const el = roul.querySelector(`[data-read="${i}"]`);
        if (!el) return;
        const ch = Number(p.chance) || 0;
        const qty = Number(p.quantity) || 0;
        if (ch <= 0) { el.innerHTML = 'Chance zero: este prêmio nunca sai.'; return; }
        if (!qty) { el.innerHTML = 'Estoque zero: este prêmio não sai.'; return; }
        const oneIn = Math.max(Math.round(100 / ch), 1);
        const expected = (spins * ch) / 100;
        let txt = `Sai em média 1 vez a cada <b>${num(oneIn)} giro${oneIn === 1 ? '' : 's'}</b>.`;
        if (spins) {
          txt += expected >= qty
            ? ` O estoque deve <b>acabar com uns ${Math.max(Math.round((qty / expected) * 100), 1)}% dos números vendidos</b>.`
            : ` Se vender tudo, devem sair uns <b>${num(Math.round(expected))} de ${num(qty)}</b> (sobra estoque).`;
        }
        el.innerHTML = txt;
      });
      $('#odds').innerHTML = `
        <div class="odds-bar" role="img" aria-label="Fatias da roleta">
          ${items.map((p) => `<span style="flex:0 0 ${Math.min(Math.max(Number(p.chance) || 0, 0), 100)}%;background:${wheelColor(state.roulette.indexOf(p))}" title="${esc(p.label)}: ${pct(p.chance)}"></span>`).join('')}
          <span class="none"></span>
        </div>
        <ul class="odds-legend">
          ${items.map((p) => `<li><i style="background:${wheelColor(state.roulette.indexOf(p))}"></i>${esc(p.label)}<b>${pct(p.chance)}</b></li>`).join('')}
          <li><i class="none"></i>Não foi dessa vez<b>${pct(Math.max(100 - sum, 0))}</b></li>
        </ul>
        <p class="help">Soma das chances dos prêmios: <b class="${sum > 100.0001 ? 'txt-err' : ''}">${pct(sum)}</b> de no máximo 100%.</p>`;
      if (on) {
        if (every < 1) E.wheel.push('Diga quantos números comprados valem 1 giro.');
        if (sum > 100.0001) E.wheel.push(`A soma das chances está em ${pct(sum)}. Ela não pode passar de 100%. Diminua as chances ou toque em Calcular chances.`);
        if (!items.length) W.wheel.push('Sem prêmios, todo giro dá "Não foi dessa vez".');
        items.filter((p) => !(Number(p.quantity) > 0)).forEach((p) => W.wheel.push(`"${p.label}" está com estoque zero e não vai sair.`));
        state.roulette.filter((p) => !String(p.label || '').trim() && (Number(p.quantity) || Number(p.chance))).forEach(() => W.wheel.push('Há um prêmio sem nome; ele não será salvo.'));
      }
      setList('wheel', E.wheel, W.wheel);
      return [...E.price, ...E.instant, ...E.wheel];
    }
    ['price', 'total_numbers', 'min_qty', 'max_qty', 'roulette_every'].forEach((n) => val(n).addEventListener('input', check));
    renderRoulette();
    check();

    // Salvar
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const errs = check();
      const box = $('#formIssues');
      if (errs.length) {
        box.innerHTML = `${I('alert')}<span><b>Corrija antes de salvar:</b> ${errs.map(esc).join(' ')}</span>`;
        box.classList.remove('hidden');
        const bad = ['price', 'instant', 'wheel'].find((k) => form.querySelector(`#issues-${k} .err`));
        if (bad) sec.show(bad);
        return;
      }
      box.classList.add('hidden');
      const f = new FormData(form);
      const body = {
        title: f.get('title'), subtitle: f.get('subtitle'), description: f.get('description'), status: f.get('status'),
        slug: f.get('slug') || undefined,
        price: parseFloat(f.get('price')), total_numbers: parseInt(f.get('total_numbers'), 10),
        min_qty: parseInt(f.get('min_qty'), 10), max_qty: parseInt(f.get('max_qty'), 10),
        roulette_every: $('#wheelOn').checked ? (parseInt(val('roulette_every').value, 10) || 0) : 0,
        show_progress: !!f.get('show_progress'), featured: !!f.get('featured'),
        draw_date: f.get('draw_date') ? new Date(f.get('draw_date')).toISOString() : null,
        draw_info: f.get('draw_info'),
        extras: {
          badge: f.get('ex_badge'),
          highlight_title: f.get('ex_title'),
          highlight_text: f.get('ex_text'),
          highlight_from: f.get('ex_from') ? new Date(f.get('ex_from')).toISOString() : null,
          highlight_until: f.get('ex_until') ? new Date(f.get('ex_until')).toISOString() : null,
        },
        images: state.images,
        packages: state.packages.filter((p) => +p.qty > 0).map((p) => ({ qty: +p.qty, popular: !!p.popular })),
        prize_numbers: state.prizes.filter((p) => p.number !== '' && String(p.prize || '').trim()),
        roulette_prizes: state.roulette.filter((p) => String(p.label || '').trim()).map((p) => ({ ...p, quantity: +p.quantity || 0, chance: +p.chance || 0 })),
      };
      await App.busy($('#saveBtn'), async () => {
        try {
          const saved = await api(id ? '/admin/campaigns/' + id : '/admin/campaigns', { method: id ? 'PUT' : 'POST', body });
          toast('Campanha salva!');
          if (id) await stay('camps', saved.id); else go('camps', saved.id);
        } catch (err) { toast(err.message, true); }
      }, 'Salvando…');
    };

    if (!id) return;
    $('#delBtn').onclick = async () => {
      if (!confirm('Excluir esta campanha? Isso não pode ser desfeito.')) return;
      try { await api('/admin/campaigns/' + id, { method: 'DELETE' }); toast('Excluída.'); go('camps'); } catch (e) { toast(e.message, true); }
    };
  }

  // ------------------------------------------------------------ Sorteio e ganhadores
  let lastDrawCampaign = '';
  async function draws(campaignId) {
    const all = (await api('/admin/campaigns')).filter((c) => c.status !== 'draft');
    if (!all.length) {
      view.innerHTML = `<h2 class="admin-title">${I('trophy')}Sorteio e ganhadores</h2><div class="empty">Nenhuma campanha publicada ainda. Quando uma campanha estiver ativa ou finalizada, ela aparece aqui.</div>`;
      return;
    }
    let id = campaignId || lastDrawCampaign;
    if (!all.some((c) => c.id === id)) id = (all.find((c) => c.status === 'finished' && c.winner_number == null) || all.find((c) => c.status === 'active') || all[0]).id;
    lastDrawCampaign = id;
    const r = await api(`/admin/campaigns/${id}/results`);
    const c = r.campaign;
    const digits = String(Math.max(c.total_numbers - 1, 0)).length;
    const wa = (name, phone, text) => phone ? `<a class="btn sm wa" target="_blank" rel="noopener" href="${esc(waLink(phone, text))}">${I('whatsapp')}WhatsApp</a>` : '';
    const when = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
    const soldPct = c.total_numbers ? Math.round((r.counts.paid / c.total_numbers) * 1000) / 10 : 0;
    const instantWon = r.prize_numbers.filter((p) => p.sold);
    const stockLeft = r.roulette.stock.reduce((a, p) => a + (p.remaining || 0), 0);

    view.innerHTML = `
      <h2 class="admin-title">${I('trophy')}Sorteio e ganhadores</h2>
      <div class="card draw-pick">
        <label class="lbl" for="drawCamp">Campanha</label>
        <select class="input" id="drawCamp">
          ${all.map((x) => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${esc(x.title)} (${STATUS[x.status][0]})</option>`).join('')}
        </select>
        <div class="draw-summary">
          <div><span>Vendidos</span><b>${num(r.counts.paid)} de ${num(c.total_numbers)}</b><small>${pct(soldPct)}</small></div>
          <div><span>Data do sorteio</span><b>${c.draw_date ? when(c.draw_date) : 'Não definida'}</b><small>${esc(c.draw_info || '')}</small></div>
          <div><span>Situação</span><b>${badge(c.status)}</b><small>${r.counts.pending ? `${num(r.counts.pending)} aguardando Pix` : ''}</small></div>
        </div>
        ${r.counts.pending && !r.winner ? `<div class="notice" style="margin-top:12px">${I('clock')}<span>Há pedidos aguardando Pix. Confira em <b>Pedidos</b> antes de sortear: só concorrem números pagos.</span></div>` : ''}
      </div>

      <div class="card" id="mainDraw">
        <h3 class="card-title">${I('trophy')}Prêmio principal</h3>
        ${r.winner ? `
          <div class="winner-card">
            <div class="winner-num">${esc(r.winner.number)}</div>
            <div><b>${esc(r.winner.name || '')}</b><div class="help">${esc(r.winner.phone || '')}${r.winner.order_code ? ` · pedido #${esc(r.winner.order_code)}` : ''}</div></div>
          </div>
          <div class="row wrap">
            ${wa(r.winner.name, r.winner.phone, `Olá, ${String(r.winner.name || '').split(' ')[0]}! Você ganhou o sorteio "${c.title}" com o número ${r.winner.number}. Parabéns!`)}
            <button type="button" class="btn sm ghost" id="reopen">${I('refresh')}Desfazer e reabrir vendas</button>
          </div>
          <p class="help">O ganhador aparece na página <a href="/ganhadores" target="_blank">Ganhadores</a> só com o primeiro nome.</p>` : `
          <p class="help">Escolha como definir o ganhador. Depois de sortear, a campanha fica <b>Finalizada</b> e as vendas param.</p>
          <div class="draw-ways">
            <form class="draw-way" id="byNumber">
              <b>${I('ticket')}Pelo número da Loteria Federal</b>
              <p class="help">Digite o número sorteado (os últimos ${digits} algarismos do 1º prêmio, ou como estiver na descrição).</p>
              <input class="input big-num" id="drawNum" inputmode="numeric" maxlength="${digits}" placeholder="${'0'.repeat(digits)}" required pattern="\\d+" aria-label="Número sorteado">
              <label class="check"><input type="checkbox" id="nearest" checked> Se ninguém comprou esse número, vale o vendido mais próximo</label>
              <button type="submit" class="btn">${I('check')}Confirmar ganhador</button>
            </form>
            <div class="draw-way">
              <b>${I('dice')}Sorteio automático</b>
              <p class="help">O sistema escolhe ao acaso um dos ${num(r.counts.paid)} números pagos.</p>
              <button type="button" class="btn outline" id="drawRandom" ${r.counts.paid ? '' : 'disabled'}>${I('dice')}Sortear agora</button>
            </div>
          </div>
          <div id="drawResult" aria-live="polite"></div>`}
      </div>

      <div class="card">
        <h3 class="card-title">${I('eye')}Quem tem o número?</h3>
        <form class="row" id="lookupNum">
          <input class="input" id="lkNum" inputmode="numeric" maxlength="${digits}" placeholder="Ex.: ${'1'.padStart(digits, '0')}" aria-label="Número para consultar" style="max-width:180px">
          <button type="submit" class="btn sm outline">Consultar</button>
        </form>
        <div id="lkOut" class="help" aria-live="polite"></div>
      </div>

      ${c.roulette_every > 0 || r.roulette.stock.length ? `
      <div class="card">
        <h3 class="card-title">${I('wheel')}Roleta</h3>
        <p class="help">${num(r.roulette.total_spins)} giros feitos · ${num(r.roulette.winners.length)} prêmios saíram · ${num(stockLeft)} no estoque</p>
        ${r.roulette.stock.length ? `<div class="stock-list">${r.roulette.stock.map((p, i) => {
          const used = Math.max(p.quantity - p.remaining, 0);
          return `<div class="stock-row" style="--sw:${wheelColor(i)}"><span class="prize-dot"></span><b>${esc(p.label)}</b><span class="help">${pct(p.chance)}</span><span class="stock-bar"><i style="width:${p.quantity ? (used / p.quantity) * 100 : 0}%"></i></span><span>${num(used)} de ${num(p.quantity)}</span></div>`;
        }).join('')}</div>` : ''}
        ${r.roulette.winners.length ? `<div class="table-wrap"><table class="table">
          <tr><th>Prêmio</th><th>Quem ganhou</th><th>Quando</th><th></th></tr>
          ${r.roulette.winners.map((w) => `<tr><td><b>${esc(w.prize || '')}</b></td><td>${esc(w.name || '')}<div class="help">${esc(w.phone || '')}</div></td><td class="help">${when(w.at)}</td><td>${wa(w.name, w.phone, `Olá, ${String(w.name || '').split(' ')[0]}! Você ganhou "${w.prize}" na roleta da campanha "${c.title}". Vamos combinar a entrega?`)}</td></tr>`).join('')}
        </table></div>` : '<div class="empty">Ninguém ganhou na roleta ainda.</div>'}
        <button type="button" class="btn ghost sm" data-edit-wheel>${I('edit')}Ajustar prêmios e chances</button>
      </div>` : ''}

      ${r.prize_numbers.length ? `
      <div class="card">
        <h3 class="card-title">${I('star')}Títulos premiados</h3>
        <p class="help">${num(instantWon.length)} de ${num(r.prize_numbers.length)} já foram comprados.</p>
        <div class="table-wrap"><table class="table">
          <tr><th>Número</th><th>Prêmio</th><th>Quem comprou</th><th></th></tr>
          ${r.prize_numbers.map((p) => `<tr class="${p.sold ? '' : 'muted'}"><td><b>${esc(p.number)}</b></td><td>${esc(p.prize)}</td><td>${p.sold ? `${esc(p.name || '')}<div class="help">${esc(p.phone || '')}</div>` : '<span class="help">Ainda não vendido</span>'}</td><td>${p.sold ? wa(p.name, p.phone, `Olá, ${String(p.name || '').split(' ')[0]}! Seu número ${p.number} da campanha "${c.title}" é premiado: ${p.prize}. Vamos combinar a entrega?`) : ''}</td></tr>`).join('')}
        </table></div>
      </div>` : ''}`;

    $('#drawCamp').onchange = () => go('draws', $('#drawCamp').value);
    view.querySelectorAll('[data-edit-wheel]').forEach((b) => b.onclick = () => { try { sessionStorage.setItem('pane:campaign', 'wheel'); } catch {} go('camps', id); });

    $('#lookupNum').onsubmit = async (e) => {
      e.preventDefault();
      const n = parseInt($('#lkNum').value, 10);
      const out = $('#lkOut');
      if (!Number.isFinite(n) || n < 0 || n >= c.total_numbers) { out.textContent = 'Número fora desta campanha.'; return; }
      out.textContent = 'Consultando…';
      try {
        const x = await api(`/admin/campaigns/${id}/number/${n}`);
        out.innerHTML = x.sold
          ? `<b>${String(n).padStart(digits, '0')}</b>: ${esc(x.name || '')} · ${esc(x.phone || '')} ${x.status === 'paid' ? '' : `(${esc(x.status)})`}`
          : `<b>${String(n).padStart(digits, '0')}</b>: ninguém comprou.`;
      } catch (err) { out.textContent = err.message; }
    };

    if (r.winner) {
      $('#reopen').onclick = async () => {
        if (!confirm('Desfazer o resultado e voltar a vender? O ganhador sai da página de ganhadores.')) return;
        await App.busy($('#reopen'), async () => {
          try { await api(`/admin/campaigns/${id}/reopen`, { method: 'POST' }); toast('Resultado desfeito. Campanha ativa de novo.'); await stay('draws', id); } catch (err) { toast(err.message, true); }
        }, 'Desfazendo…');
      };
      return;
    }
    const finish = async (btn, body, label) => {
      await App.busy(btn, async () => {
        try {
          const w = await api(`/admin/campaigns/${id}/draw`, { method: 'POST', body });
          toast('Ganhador definido!');
          await stay('draws', id);
          if (w.note) $('#mainDraw').insertAdjacentHTML('beforeend', `<div class="notice info" style="margin-top:12px">${I('info')}<span>${esc(w.note)}</span></div>`);
        } catch (err) { $('#drawResult').innerHTML = `<div class="notice danger" style="margin-top:12px">${I('alert')}<span>${esc(err.message)}</span></div>`; }
      }, label);
    };
    $('#byNumber').onsubmit = (e) => {
      e.preventDefault();
      const n = $('#drawNum').value.trim();
      if (!confirm(`Confirmar o número ${n} como resultado de "${c.title}"? As vendas serão encerradas.`)) return;
      finish(e.submitter || $('#byNumber [type=submit]'), { number: n, nearest: $('#nearest').checked }, 'Conferindo…');
    };
    $('#drawRandom').onclick = () => {
      if (!confirm(`Sortear agora entre os ${num(r.counts.paid)} números pagos de "${c.title}"? As vendas serão encerradas.`)) return;
      finish($('#drawRandom'), { random: true }, 'Sorteando…');
    };
  }

  // ------------------------------------------------------------ Pedidos
  async function orders(filters = {}) {
    const camps = await api('/admin/campaigns');
    const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    const data = await api('/admin/orders?' + q);
    view.innerHTML = `
      <h2 class="admin-title">${I('file')}Pedidos</h2>
      <div class="card grid3">
        <select class="input" id="fCamp"><option value="">Todas as campanhas</option>${camps.map((c) => `<option value="${c.id}" ${filters.campaign_id === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select>
        <select class="input" id="fStatus"><option value="">Todos os status</option>${['paid', 'pending', 'expired', 'cancelled'].map((s) => `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${STATUS[s][0]}</option>`).join('')}</select>
        <input class="input" id="fQ" placeholder="Nome, telefone ou #código" value="${esc(filters.q || '')}">
      </div>
      <div class="row"><span class="muted small">${num(data.total)} pedido(s)</span><span class="spacer"></span><button type="button" class="btn ghost sm" id="csv">${I('download')}Exportar CSV</button></div>
      ${data.orders.map((o) => `
        <div class="order-row">
          <div>
            <b>${esc(o.name)}</b> <span class="muted small">#${o.code}</span> ${badge(o.status)} ${o.is_free ? '<span class="badge">Grátis</span>' : ''} ${o.manual && o.status === 'pending' ? '<span class="badge warn">Conferir Pix</span>' : ''}
            <div class="help">${esc(o.campaign)} · ${num(o.quantity)} título(s) · ${brl(o.amount)} · ${new Date(o.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</div>
            <div class="help help-icons">${I('phone')}${esc(o.phone)}${o.spins_total ? ` · ${I('wheel')}${o.spins_used}/${o.spins_total} giros` : ''}</div>
          </div>
          <div class="actions">
            <a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(o.phone, `Olá, ${o.name.split(' ')[0]}! Sobre seu pedido na campanha ${o.campaign}:`)}">${I('whatsapp')}WhatsApp</a>
            <button type="button" class="btn sm ghost" data-see="${o.id}">${I('ticket')}Números</button>
            ${o.status === 'pending' || o.status === 'expired' ? `<button type="button" class="btn sm ok" data-approve="${o.id}">${I('check')}Aprovar</button>` : ''}
            ${o.status === 'pending' ? `<button type="button" class="btn sm ghost" data-cancel="${o.id}">Cancelar</button>` : ''}
          </div>
        </div>`).join('') || '<div class="empty">Nenhum pedido encontrado.</div>'}
      <div class="row" style="justify-content:center;margin:14px 0">
        ${data.page > 1 ? `<button type="button" class="btn ghost sm" id="prev">${I('chevron-left')}Anterior</button>` : ''}
        <span class="muted small">Página ${data.page} de ${data.pages}</span>
        ${data.page < data.pages ? `<button type="button" class="btn ghost sm" id="next">Próxima${I('chevron-right')}</button>` : ''}
      </div>`;
    const current = () => ({ campaign_id: $('#fCamp').value, status: $('#fStatus').value, q: $('#fQ').value });
    const reload = (extra = {}) => stay('orders', { ...current(), ...extra });
    $('#fCamp').onchange = () => reload();
    $('#fStatus').onchange = () => reload();
    let typing;
    $('#fQ').oninput = () => { clearTimeout(typing); typing = setTimeout(() => reload(), 450); };
    $('#fQ').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(typing); reload(); } };
    // Trocar de página leva ao topo da lista (é outra página de resultados).
    if ($('#prev')) $('#prev').onclick = () => go('orders', { ...current(), page: data.page - 1 });
    if ($('#next')) $('#next').onclick = () => go('orders', { ...current(), page: data.page + 1 });
    // Mostra o resultado na hora; se o servidor recusar, volta como estava.
    const optimistic = async (btn, status, request) => {
      const row = btn.closest('.order-row');
      const badgeEl = row.querySelector('.badge');
      const before = { badge: badgeEl.outerHTML, actions: row.querySelector('.actions').innerHTML };
      badgeEl.outerHTML = badge(status);
      row.querySelectorAll('[data-approve], [data-cancel]').forEach((x) => x.remove());
      row.classList.add('just-updated');
      try {
        await request();
        reload({ page: data.page }); // atualiza totais em segundo plano, sem mexer na rolagem
        return true;
      } catch (e) {
        row.querySelector('.badge').outerHTML = before.badge;
        row.querySelector('.actions').innerHTML = before.actions;
        row.classList.remove('just-updated');
        toast(e.message, true);
        bindRowActions();
        return false;
      }
    };
    $('#csv').onclick = () => {
      const rows = [['Nome', 'Telefone', 'Campanha', 'Quantidade', 'Valor', 'Status', 'Data']]
        .concat(data.orders.map((o) => [o.name, o.phone, o.campaign, o.quantity, String(o.amount).replace('.', ','), (STATUS[o.status] || [o.status])[0], new Date(o.created_at).toLocaleString('pt-BR')]));
      const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
      a.download = 'pedidos.csv';
      a.click();
    };
    view.querySelectorAll('[data-see]').forEach((b) => b.onclick = async () => {
      const o = await api('/admin/orders/' + b.dataset.see);
      const won = o.spins.filter((s) => s.won).map((s) => s.prize_label);
      alert(`${o.name} — ${o.campaign}\n\nNúmeros (${o.numbers.length}):\n${o.numbers.join(', ') || '—'}${won.length ? `\n\nGanhou na roleta: ${won.join(', ')}` : ''}`);
    });
    function bindRowActions() {
      view.querySelectorAll('[data-approve]').forEach((b) => b.onclick = async () => {
        const ord = data.orders.find((x) => x.id === b.dataset.approve);
        if (!confirm(`Confirmar que o Pix de ${brl(ord.amount)} do pedido #${ord.code} (${ord.name}) caiu na sua conta? Os números serão liberados para o comprador.`)) return;
        if (await optimistic(b, 'paid', () => api(`/admin/orders/${ord.id}/approve`, { method: 'POST' }))) toast('Pedido aprovado.');
      });
      view.querySelectorAll('[data-cancel]').forEach((b) => b.onclick = async () => {
        if (!confirm('Cancelar este pedido e liberar os números?')) return;
        const id = b.dataset.cancel;
        if (await optimistic(b, 'cancelled', () => api(`/admin/orders/${id}/cancel`, { method: 'POST' }))) toast('Pedido cancelado.');
      });
    }
    bindRowActions();
  }

  // ------------------------------------------------------------ Números grátis
  async function free() {
    const [links, camps] = await Promise.all([api('/admin/free-links'), api('/admin/campaigns')]);
    const activeCamps = camps.filter((c) => c.status !== 'finished');
    view.innerHTML = `
      <h2 class="admin-title">${I('gift')}Números grátis</h2>
      <div class="card">
        <h3>Criar link de números grátis</h3>
        <p class="help">Divulgue o link (WhatsApp, Instagram, grupos). Cada telefone pode resgatar uma vez.</p>
        <form id="fform">
          <div class="grid2">
            <div><label class="lbl">Campanha</label><select class="input" name="campaign_id" required>${activeCamps.map((c) => `<option value="${c.id}">${esc(c.title)}</option>`).join('')}</select></div>
            <div><label class="lbl">Números por pessoa</label><input class="input" name="quantity" type="number" min="1" max="1000" value="1" required></div>
            <div><label class="lbl">Limite de pessoas</label><input class="input" name="max_claims" type="number" min="0" value="100"><div class="help">0 = sem limite</div></div>
            <div><label class="lbl">Válido até (opcional)</label><input class="input" name="expires_at" type="datetime-local"></div>
            <div><label class="lbl">Título da promoção</label><input class="input" name="title" maxlength="120" placeholder="Ex.: Presente para os seguidores"></div>
            <div><label class="lbl">Código do link (opcional)</label><input class="input" name="code" maxlength="20" placeholder="Ex.: INSTA10"></div>
          </div>
          <button type="submit" class="btn" style="margin-top:14px" ${activeCamps.length ? '' : 'disabled'}>Criar link</button>
          ${activeCamps.length ? '' : '<div class="help">Crie uma campanha primeiro.</div>'}
        </form>
      </div>
      ${links.map((l) => {
        const url = siteUrl('/gratis/' + l.code);
        return `
        <div class="card">
          <div class="row"><b>${esc(l.title)}</b><span class="spacer"></span>${l.active ? '<span class="badge ok link-state">Ativo</span>' : '<span class="badge link-state">Desativado</span>'}</div>
          <div class="help">${esc(l.campaign)} · ${num(l.quantity)} número(s) por pessoa · ${num(l.claims)}${l.max_claims ? ' / ' + num(l.max_claims) : ''} resgates${l.expires_at ? ' · até ' + new Date(l.expires_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</div>
          <div class="link-box"><input class="input" readonly value="${esc(url)}"><button type="button" class="btn sm" data-copy="${esc(url)}">${I('copy')}Copiar</button>
            <a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Ganhe ${l.quantity} número(s) grátis na campanha ${l.campaign}! Resgate aqui: ${url}`)}">${I('whatsapp')}Enviar</a></div>
          <div class="row" style="margin-top:8px">
            <button type="button" class="btn ghost sm" data-toggle="${l.id}" data-on="${l.active ? 1 : 0}">${l.active ? 'Desativar' : 'Ativar'}</button>
            <button type="button" class="btn ghost sm" data-del="${l.id}">Excluir</button>
          </div>
        </div>`;
      }).join('')}`;
    $('#fform').onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (f.expires_at) f.expires_at = new Date(f.expires_at).toISOString();
      await App.busy(e.submitter || e.target.querySelector('[type=submit]'), async () => {
        try { await api('/admin/free-links', { method: 'POST', body: f }); toast('Link criado!'); await stay('free'); } catch (err) { toast(err.message, true); }
      }, 'Criando…');
    };
    view.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => copy(b.dataset.copy));
    const setActive = (card, on) => {
      const btn = card.querySelector('[data-toggle]');
      btn.dataset.on = on ? '1' : '0';
      btn.textContent = on ? 'Desativar' : 'Ativar';
      card.querySelector('.link-state').outerHTML = on ? '<span class="badge ok link-state">Ativo</span>' : '<span class="badge link-state">Desativado</span>';
    };
    view.querySelectorAll('[data-toggle]').forEach((b) => b.onclick = async () => {
      const card = b.closest('.card');
      const on = b.dataset.on !== '1';
      setActive(card, on); // muda na hora
      try { await api('/admin/free-links/' + b.dataset.toggle, { method: 'PUT', body: { active: on } }); }
      catch (e) { setActive(card, !on); toast(e.message, true); }
    });
    view.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      if (!confirm('Excluir este link?')) return;
      const card = b.closest('.card');
      card.classList.add('is-removing');
      try {
        const r = await api('/admin/free-links/' + b.dataset.del, { method: 'DELETE' });
        if (r.deactivated) { card.classList.remove('is-removing'); setActive(card, false); toast('Já tinha resgates, então foi só desativado.'); }
        else { card.remove(); toast('Link excluído.'); }
      } catch (e) { card.classList.remove('is-removing'); toast(e.message, true); }
    });
  }

  // ------------------------------------------------------------ Ajustes
  async function settings() {
    const [s, health] = await Promise.all([api('/admin/settings'), api('/admin/health')]);
    let logo = s.logo_url || '';
    view.innerHTML = `
      <h2 class="admin-title">${I('sliders')}Ajustes do site</h2>
      <div id="setRoot">
      <form id="sform">
      <section class="pane" data-pane="look" data-label="Aparência" data-icon="image">
      <div class="card">
        ${'<h3 class="card-title">' + I('image') + 'Aparência</h3>'}
        <label class="lbl">Nome do site</label><input class="input" name="site_name" value="${esc(s.site_name)}">
        <label class="lbl">Logo</label>
        <div class="row"><div class="thumb" style="width:140px;height:60px;background:#000">${logo ? `<img id="logoImg" src="${esc(logo)}" style="object-fit:contain">` : '<img id="logoImg" class="hidden">'}</div>
          <button type="button" class="btn ghost sm" id="logoBtn">Trocar logo</button>
          <button type="button" class="btn ghost sm" id="logoDel">Remover</button></div>
        <input type="file" id="logoFile" accept="image/*" class="hidden">
        <div class="grid2">
          <div><label class="lbl">Cor principal</label><input class="input color-input" type="color" name="primary_color" value="${esc(s.primary_color)}"></div>
          <div><label class="lbl">Cor de fundo</label><input class="input color-input" type="color" name="background_color" value="${esc(s.background_color)}"></div>
        </div>
        <div class="help">Escolha qualquer cor: o site ajusta sozinho os tons de texto, botões e caixas para manter tudo legível. Fundo escuro vira tema escuro.</div>
        <div id="themePreview" class="theme-preview" aria-label="Prévia das cores"></div>
        <button type="button" class="btn ghost sm" id="themeReset" style="margin-top:10px">${I('refresh')}Voltar às cores padrão</button>
      </div>
      </section><section class="pane" data-pane="contact" data-label="Contato" data-icon="whatsapp">
      <div class="card">
        <h3 class="card-title">${I('whatsapp')}Contato</h3>
        <div class="grid2">
          <div><label class="lbl">WhatsApp do dono</label><input class="input" name="whatsapp" id="waSet" type="tel" value="${esc(s.whatsapp)}" placeholder="(11) 99999-9999">
            <div class="help">Aparece como botão verde flutuante em todas as páginas.</div></div>
          <div><label class="lbl">Instagram</label><input class="input" name="instagram" value="${esc(s.instagram)}" placeholder="@seuperfil"></div>
        </div>
        <label class="lbl">Mensagem automática do WhatsApp</label><input class="input" name="whatsapp_message" value="${esc(s.whatsapp_message)}">
        <label class="lbl">Texto do rodapé</label><input class="input" name="footer_text" value="${esc(s.footer_text)}" placeholder="Ex.: horário de atendimento">
      </div>
      </section><section class="pane" data-pane="owner" data-label="Seus dados" data-icon="building">
      <div class="card">
        <h3 class="card-title">${I('building')}Dados do responsável</h3>
        <p class="help">Aparecem no rodapé, no regulamento e nas políticas. A identificação do fornecedor, com documento e endereço, é exigida em sites de venda (Decreto 7.962/2013, art. 2º).</p>
        <div class="grid2">
          <div><label class="lbl">Nome ou razão social</label><input class="input" name="company_name" value="${esc(s.company_name)}" placeholder="Ex.: João Silva ME"></div>
          <div><label class="lbl">CPF ou CNPJ</label><input class="input" name="company_document" value="${esc(s.company_document)}" placeholder="Ex.: CNPJ 00.000.000/0001-00"></div>
          <div><label class="lbl">Cidade / UF</label><input class="input" name="company_city" value="${esc(s.company_city)}" placeholder="Ex.: Belém - PA"></div>
          <div><label class="lbl">E-mail de contato</label><input class="input" name="contact_email" type="email" value="${esc(s.contact_email)}" placeholder="contato@seusite.com.br"></div>
        </div>
        <label class="lbl">Endereço</label><input class="input" name="company_address" maxlength="160" value="${esc(s.company_address)}" placeholder="Rua, número, bairro, CEP">
        <label class="lbl">Número da autorização</label><input class="input" name="authorization_number" maxlength="80" value="${esc(s.authorization_number)}" placeholder="Ex.: Certificado de Autorização SPA/MF nº 00.000000/0000">
        <div class="help">Rifas e sorteios pagos dependem de autorização prévia do Ministério da Fazenda (Lei 5.768/1971). Sem ela, a operação está sujeita a multa e proibição (art. 12) e pode configurar contravenção penal (Decreto-Lei 3.688/1941, art. 51). Consulte um advogado antes de vender.</div>
        <div class="grid2">
          <div><label class="lbl">Encarregado de dados (LGPD)</label><input class="input" name="dpo_name" maxlength="80" value="${esc(s.dpo_name)}" placeholder="Nome de quem responde sobre dados"></div>
          <div><label class="lbl">E-mail do encarregado</label><input class="input" name="dpo_email" type="email" value="${esc(s.dpo_email)}" placeholder="privacidade@seusite.com.br"></div>
        </div>
        <div class="help">A LGPD (art. 41) pede que você indique quem atende os pedidos sobre dados pessoais. Pode ser você mesmo.</div>
      </div>
      </section><section class="pane" data-pane="legal" data-label="Textos legais" data-icon="scale">
      <div class="card">
        <h3 class="card-title">${I('scale')}Textos legais</h3>
        <p class="help">O site já vem com <a href="/regulamento" target="_blank">Regulamento</a>, <a href="/termos" target="_blank">Termos de uso</a>, <a href="/privacidade" target="_blank">Privacidade</a>, <a href="/reembolso" target="_blank">Cancelamento e reembolso</a> e <a href="/cookies" target="_blank">Cookies</a> prontos, baseados no CDC, na LGPD, no Marco Civil, no ECA e na Lei 5.768/1971, e preenchidos com os seus dados acima. Só escreva aqui se quiser trocar o texto inteiro. Os modelos são gerais: peça a um advogado para revisar.</p>
        <label class="lbl">Termos de uso (opcional)</label><textarea class="input" name="terms_text" rows="3" placeholder="Vazio = usar o texto padrão">${esc(s.terms_text)}</textarea>
        <label class="lbl">Política de privacidade (opcional)</label><textarea class="input" name="privacy_text" rows="3" placeholder="Vazio = usar o texto padrão">${esc(s.privacy_text)}</textarea>
        <label class="lbl">Política de reembolso (opcional)</label><textarea class="input" name="refund_text" rows="3" placeholder="Vazio = usar o texto padrão">${esc(s.refund_text)}</textarea>
      </div>
      </section><section class="pane" data-pane="pay" data-label="Recebimento" data-icon="card">
      <div class="card">
        <h3 class="card-title">${I('card')}Como você quer receber</h3>
        <label class="check pay-opt"><input type="radio" name="payment_mode" value="pix_manual" ${s.payment_mode === 'pix_manual' ? 'checked' : ''}>
          <span><b>Pix direto na minha conta</b> (Inter, Nubank, Caixa, qualquer banco)<br><span class="help">O comprador paga na sua chave Pix. Você confere no app do banco e toca em <b>Aprovar</b> em Pedidos (o painel avisa quando há pedidos aguardando). Não precisa de CNPJ nem de cadastro em nada.</span></span></label>
        <label class="check pay-opt"><input type="radio" name="payment_mode" value="mercadopago" ${s.payment_mode !== 'pix_manual' ? 'checked' : ''}>
          <span><b>Mercado Pago (automático)</b><br><span class="help">A confirmação é sozinha, sem você aprovar. Precisa de conta no Mercado Pago e do token de acesso.</span></span></label>

        <div id="pixManualBox" class="sub-box">
          <h4 class="card-title">${I('key')}Sua chave Pix</h4>
          <div class="grid2">
            <div><label class="lbl">Tipo da chave</label>
              <select class="input" name="pix_key_type">
                ${[['', 'Escolha…'], ['celular', 'Celular'], ['cpf', 'CPF'], ['cnpj', 'CNPJ'], ['email', 'E-mail'], ['aleatoria', 'Chave aleatória']].map(([v, l]) => `<option value="${v}" ${s.pix_key_type === v ? 'selected' : ''}>${l}</option>`).join('')}
              </select></div>
            <div><label class="lbl">Chave Pix</label><input class="input" name="pix_key" value="${esc(s.pix_key || '')}" placeholder="A chave cadastrada no seu banco" autocomplete="off"></div>
            <div><label class="lbl">Nome do recebedor</label><input class="input" name="pix_name" maxlength="25" value="${esc(s.pix_name || '')}" placeholder="Ex.: Joao da Silva"></div>
            <div><label class="lbl">Cidade</label><input class="input" name="pix_city" maxlength="15" value="${esc(s.pix_city || '')}" placeholder="Ex.: Belem"></div>
          </div>
          <div class="help">No app do Inter: <b>Pix → Minhas chaves</b> mostra suas chaves. Use a mesma aqui. Nome e cidade aparecem para quem paga (sem acentos; até 25 e 15 letras).</div>
          <button type="button" class="btn ghost sm" id="pixTest" style="margin-top:10px">${I('qr')}Gerar Pix de teste de R$ 1,00</button>
          <div id="pixTestOut" class="center" style="margin-top:10px"></div>
        </div>

        <div id="mpBox" class="sub-box">
        <h4>Mercado Pago</h4>
        <p>Status: ${s.has_mp_token ? '<span class="badge ok">Configurado</span>' : '<span class="badge warn">Não configurado</span>'}</p>

        <details class="collapse" ${s.has_mp_token ? '' : 'open'} style="margin:8px 0">
          <summary class="card-title" style="font-size:15px;margin:0">${I('book')}Passo a passo para pegar o token</summary>
          <ol class="help" style="font-size:13px;line-height:1.6;padding-left:18px">
            <li>Tenha uma conta no <b>Mercado Pago</b> (de preferência conta empresa) com uma <b>chave Pix cadastrada</b>.</li>
            <li>No computador, acesse <b>mercadopago.com.br/developers</b>, clique em <b>Entrar</b> e depois em <b>Suas integrações → Criar aplicação</b>. O Mercado Pago pode pedir uma verificação de identidade.</li>
            <li>Dê um nome (ex.: o nome do seu site) e escolha: <b>Pagamentos online</b> → loja desenvolvida <b>por conta própria</b> → <b>Checkouts</b> → <b>Checkout Transparente</b>. Confirme.</li>
            <li>Na aplicação, abra <b>Dados da integração → Produção → Credenciais de produção</b>. Na primeira vez, informe o ramo do negócio e o endereço deste site para ativar.</li>
            <li>Copie o <b>Access Token</b> (começa com <code>APP_USR-</code>) e cole no campo abaixo. Clique em <b>Salvar ajustes</b>.</li>
            <li>Faça uma compra de <b>R$ 1</b> para testar. O dinheiro cai na sua conta do Mercado Pago.</li>
          </ol>
        </details>
        <label class="lbl">Access Token de produção</label>
        <input class="input" name="mp_access_token" type="password" autocomplete="off" placeholder="${s.has_mp_token ? '•••••••• (deixe vazio para manter)' : 'APP_USR-...'}">
        ${s.has_mp_token ? '<label class="check"><input type="checkbox" name="remove_mp_token"> Remover token salvo</label>' : ''}
        <div class="help" style="margin-top:10px">Endereço de aviso (webhook), já enviado automaticamente em cada Pix: <code>${esc(location.origin)}/api/webhook/mercadopago</code></div>
        </div>
        <label class="lbl">Minutos para pagar o Pix</label><input class="input" name="reserve_minutes" type="number" min="5" max="1440" value="${s.reserve_minutes}">
        <div class="help">Prazo para o comprador pagar. Não há reserva de números: eles só são sorteados quando o pagamento é confirmado. Com Pix direto na conta, use <b>60 minutos ou mais</b>, para dar tempo de você conferir. Mesmo depois de expirado, você ainda pode aprovar um pedido pago.</div>
      </div>
      </section><section class="pane" data-pane="test" data-label="Modo de teste" data-icon="flask">
      <div class="card" style="${s.test_mode ? 'border:2px solid var(--warn)' : ''}">
        <h3 class="card-title">${I('flask')}Modo de teste</h3>
        <label class="check"><input type="checkbox" name="test_mode" ${s.test_mode ? 'checked' : ''}> Ligar modo de teste (Pix simulado)</label>
        <div class="help">Com o modo de teste ligado, as compras <b>não cobram nada</b>: na tela do Pix aparece o botão "Simular pagamento". Uma faixa de aviso aparece para os visitantes. Use para testar compra, roleta e números grátis.</div>
        <div class="help" style="margin-top:6px"><b>Depois de testar:</b> desligue o modo e clique em "Apagar compras de teste" para liberar os números usados.</div>
        <button type="button" class="btn ghost sm" id="clearTest" style="margin-top:10px">${I('eraser')}Apagar compras de teste</button>
      </div>
      </section>
      <div class="sticky-save"><button type="submit" class="btn" id="saveS">${I('save')}Salvar ajustes</button></div>
      </form>
      <section class="pane" data-pane="pw" data-label="Senha" data-icon="lock">
      <div class="card">
        <h3 class="card-title">${I('lock')}Senha do painel</h3>
        <form id="pwForm">
          <label class="lbl" for="pwCur">Senha atual</label>
          <input class="input" id="pwCur" type="password" autocomplete="current-password" required>
          <div class="grid2">
            <div><label class="lbl" for="pwNew">Senha nova (mínimo 8)</label><input class="input" id="pwNew" type="password" autocomplete="new-password" minlength="8" required></div>
            <div><label class="lbl" for="pwNew2">Repita a senha nova</label><input class="input" id="pwNew2" type="password" autocomplete="new-password" minlength="8" required></div>
          </div>
          <button type="submit" class="btn ghost" style="margin-top:12px">Trocar senha</button>
          <div class="help">Depois de trocar, quem estiver logado em outros aparelhos precisa entrar de novo.</div>
        </form>
      </div>
      </section>
      </div>
      <div class="card small muted row">${I('info')}<span>Banco: ${esc(health.database)}</span><span class="spacer"></span><button type="button" id="logout" class="link-btn text-link">${I('logout')}Sair do painel</button></div>`;
    const setPanes = panes($('#setRoot'), 'settings', { onShow: (k) => { $('#sform .sticky-save').hidden = k === 'pw'; } });
    if (s.test_mode) setPanes.flag('test', 'warn');
    if (!health.test_mode && (health.payment_mode === 'pix_manual' ? !health.pix_key_ok : !health.mercado_pago)) setPanes.flag('pay', 'err');
    if ((health.legal_missing || []).length) setPanes.flag('owner', 'warn');
    maskPhone($('#waSet'));
    // Prévia das cores: mesma conta de contraste usada no site.
    const preview = () => {
      const t = App.theme($('[name=primary_color]').value, $('[name=background_color]').value);
      const box = $('#themePreview');
      for (const [k, v] of Object.entries(t.vars)) box.style.setProperty(k, v);
      box.innerHTML = `
        <div class="tp-page">
          <div class="tp-card">
            <span class="badge brand">${I('star')}Destaque</span>
            <b class="tp-title">Moto 0 km</b>
            <span class="tp-muted">Valor por número</span>
            <b class="tp-price">R$ 0,50</b>
            <a class="tp-link">Ver regulamento</a>
            <span class="btn sm tp-btn">Participar ${I('arrow-right')}</span>
          </div>
        </div>
        ${(() => { const n = [...(t.dark ? ['Tema escuro ativado pelo fundo escuro.'] : []), ...t.notes]; return n.length ? `<ul class="tp-notes">${n.map((x) => `<li>${x}</li>`).join('')}</ul>` : '<p class="tp-notes">Contraste ótimo: textos e botões legíveis.</p>'; })()}`;
    };
    view.querySelectorAll('.color-input').forEach((el) => el.addEventListener('input', preview));
    $('#themeReset').onclick = () => { $('[name=primary_color]').value = '#d94331'; $('[name=background_color]').value = '#f2f5ef'; preview(); };
    preview();
    $('#logoBtn').onclick = () => $('#logoFile').click();
    $('#logoDel').onclick = () => { logo = ''; $('#logoImg').classList.add('hidden'); };
    $('#logoFile').onchange = async () => {
      const f = $('#logoFile').files[0];
      if (!f) return;
      try {
        [logo] = await uploadFiles([f]);
        $('#logoImg').src = logo; $('#logoImg').classList.remove('hidden');
      } catch (e) { toast(e.message, true); }
    };
    $('#sform').onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      f.logo_url = logo;
      f.whatsapp = (f.whatsapp || '').replace(/\D/g, '');
      f.remove_mp_token = !!f.remove_mp_token;
      f.test_mode = !!f.test_mode;
      await App.busy($('#saveS'), async () => {
        try { await api('/admin/settings', { method: 'PUT', body: f }); toast('Ajustes salvos!'); await stay('settings'); } catch (err) { toast(err.message, true); }
      }, 'Salvando…');
    };
    $('#logout').onclick = (e) => { e.preventDefault(); logout(); };
    $('#pwForm').onsubmit = async (e) => {
      e.preventDefault();
      if ($('#pwNew').value !== $('#pwNew2').value) return toast('As duas senhas novas não são iguais.', true);
      try {
        const r = await api('/admin/password', { method: 'POST', body: { current: $('#pwCur').value, new_password: $('#pwNew').value } });
        token = r.token;
        try { localStorage.setItem('adminToken', token); } catch {}
        e.target.reset();
        toast('Senha trocada! Anote em um lugar seguro.');
      } catch (err) { toast(err.message, true); }
    };
    const toggleBoxes = () => {
      const manual = view.querySelector('[name=payment_mode]:checked').value === 'pix_manual';
      $('#pixManualBox').classList.toggle('hidden', !manual);
      $('#mpBox').classList.toggle('hidden', manual);
    };
    view.querySelectorAll('[name=payment_mode]').forEach((r) => r.onchange = toggleBoxes);
    toggleBoxes();
    $('#pixTest').onclick = async () => {
      const f = Object.fromEntries(new FormData($('#sform')));
      try {
        const r = await api('/admin/pix-preview', { method: 'POST', body: f });
        $('#pixTestOut').innerHTML = `<div class="qr" style="width:220px;height:220px">${r.svg}</div>
          <p class="help">Abra o app do seu banco (de outra conta, ou o seu mesmo) e leia este QR Code. Se aparecer o seu nome e <b>R$ 1,00</b>, está tudo certo. Não precisa pagar.</p>
          <div class="copy-box"><input class="input" readonly value="${esc(r.code)}"><button type="button" class="btn sm" id="pixCopy">${I('copy')}Copiar</button></div>`;
        $('#pixCopy').onclick = () => copy(r.code);
      } catch (e) { toast(e.message, true); }
    };
    $('#clearTest').onclick = async () => {
      if (!confirm('Apagar todas as compras feitas com Pix simulado? Os números delas voltam a ficar disponíveis. Compras reais não são afetadas.')) return;
      try {
        const r = await api('/admin/test-data/clear', { method: 'POST' });
        toast(`${r.orders} compra(s) de teste apagada(s).`);
      } catch (e) { toast(e.message, true); }
    };
  }

  // ------------------------------------------------------------ Segurança
  async function security() {
    const d = await api('/admin/security');
    const when = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    const c = d.counts || {};
    const stat = (k, label) => `<div class="stat"><div class="k">${label}</div><div class="v">${num(c[k] || 0)}</div></div>`;
    view.innerHTML = `
      <h2 class="admin-title">${I('shield')}Segurança</h2>
      ${d.ready ? '' : `<div class="notice danger">${I('alert')}<span><b>Registro de segurança indisponível.</b> Rode de novo o arquivo <code>supabase/schema.sql</code> no SQL Editor do Supabase para criar a tabela <code>security_events</code>. Enquanto isso, o site funciona, mas sem registrar nem bloquear.</span></div>`}
      <p class="help" style="margin-top:0">O site tem armadilhas para robôs: campos invisíveis nos formulários, conferência do tempo de preenchimento e endereços falsos (como <code>/wp-admin</code> e <code>/.env</code>) que só robôs procuram. Quem cai numa armadilha fica bloqueado por ${d.block_hours || 24} horas no login do painel (só 3 tentativas por dia) e no resgate de números grátis. As compras nunca são bloqueadas por IP, porque muitos clientes de celular dividem o mesmo IP.</p>
      <div class="stats">
        ${stat('trap', 'Armadilhas (24 h)')}
        ${stat('honeypot', 'Campo isca (24 h)')}
        ${stat('too_fast', 'Rápido demais (24 h)')}
        ${stat('login_fail', 'Senhas erradas (24 h)')}
      </div>
      <div class="card">
        <h3 class="card-title">${I('lock')}IPs bloqueados agora</h3>
        ${d.blocked.length ? d.blocked.map((b) => `
          <div class="order-row">
            <div><b>${esc(b.ip)}</b><div class="small muted">${esc(b.reason)}${b.detail ? ' · ' + esc(b.detail) : ''} · até ${when(b.until)}</div></div>
            <div class="actions"><button type="button" class="btn sm outline" data-unblock="${esc(b.ip)}">${I('key')}Desbloquear</button></div>
          </div>`).join('') : `<p class="help">${I('check-circle')} Nenhum IP bloqueado.</p>`}
      </div>
      <div class="card">
        <h3 class="card-title">${I('bell')}Últimos registros</h3>
        ${d.events.length ? `<ul class="sec-list">${d.events.map((e) => `
          <li>
            <div class="sec-what"><b>${esc(e.label)}</b>${e.blocked_until ? '<span class="badge red">bloqueou</span>' : ''}</div>
            <div class="small muted">${when(e.created_at)} · IP <code>${esc(e.ip)}</code>${e.detail || e.path ? ' · ' + esc(e.detail || e.path) : ''}</div>
          </li>`).join('')}</ul>` : '<p class="help">Nada registrado ainda.</p>'}
        <p class="help">Os registros guardam IP, endereço acessado e navegador, e são apagados depois de 6 meses (Marco Civil da Internet, art. 15).</p>
      </div>`;
    view.querySelectorAll('[data-unblock]').forEach((b) => b.onclick = async () => {
      const row = b.closest('.order-row');
      row.classList.add('is-removing');
      try {
        await api('/admin/security/unblock', { method: 'POST', body: { ip: b.dataset.unblock } });
        toast('IP desbloqueado.');
        stay('security');
      } catch (e) { row.classList.remove('is-removing'); toast(e.message, true); }
    });
  }

  function start() {
    $('#login').classList.add('hidden');
    $('#panel').classList.remove('hidden');
    go('dash');
  }

  if (token) start(); else logout();
})();
