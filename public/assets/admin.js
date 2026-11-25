// Painel do dono do site.
(() => {
  const { esc, brl, num, $, toast, maskPhone, waLink, copy } = App;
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

  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pass').value }) });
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
      const r = await fetch('/api/admin/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: $('#rCode').value, new_password: $('#rPass').value }) });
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
  const tabs = { dash, camps, orders, free, settings };
  $('#tabs').onclick = (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    go(b.dataset.tab);
  };
  function go(tab, ...args) {
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === tab));
    view.innerHTML = '<div class="skeleton">Carregando…</div>';
    window.scrollTo(0, 0);
    tabs[tab](...args).catch((e) => { view.innerHTML = `<div class="empty">${esc(e.message)}</div>`; });
  }

  // ------------------------------------------------------------ Início
  async function dash() {
    const [s, health] = await Promise.all([api('/admin/stats'), api('/admin/health')]);
    view.innerHTML = `
      ${health.test_mode ? `<div class="card notice">🧪 <b>Modo de teste ligado:</b> as compras não cobram nada. Quando terminar, desligue em <b>Ajustes</b> e apague as compras de teste.</div>` : ''}
      ${health.pending_manual ? `<a class="card notice" style="display:block;text-decoration:none" href="#" id="goPending">🔔 <b>${num(health.pending_manual)} pedido(s) de Pix para conferir</b> (aguardando ou com prazo vencido nos últimos 3 dias). Confira no app do banco e toque em Aprovar nos que foram pagos. ➜</a>` : ''}
      ${health.payment_mode === 'pix_manual' && health.reserve_minutes < 30 ? `<div class="card notice">⏱️ O prazo para pagar está em <b>${health.reserve_minutes} minutos</b>. Com Pix direto na conta, recomendamos <b>60 minutos</b> (Ajustes → Minutos para pagar o Pix), para dar tempo de o comprador pagar e de você conferir.</div>` : ''}
      ${(health.overdue_draws || []).length ? `<div class="card notice">📅 A data do sorteio já passou e a campanha continua aberta: <b>${health.overdue_draws.map(esc).join(', ')}</b>. Faça o sorteio ou atualize a data em Campanhas.</div>` : ''}
      ${!health.test_mode && (health.payment_mode === 'pix_manual' ? !health.pix_key_ok : !health.mercado_pago) ? `<div class="card notice">⚠️ O recebimento ainda não está configurado, então ninguém consegue comprar. Vá em <b>Ajustes → Como você quer receber</b> e cadastre sua chave Pix (qualquer banco) ou o Mercado Pago.</div>` : ''}
      <details class="card" ${s.campaigns.length ? '' : 'open'}>
        <summary style="cursor:pointer;font-weight:700">🚀 Guia rápido: deixe seu site pronto</summary>
        <ol class="help" style="font-size:14px;line-height:1.7;padding-left:18px;margin-top:10px">
          <li><b>Ajustes:</b> nome do site, logo, cores, WhatsApp e seus dados (nome/CPF ou CNPJ, cidade, e-mail).</li>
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
        <div class="row"><h3 style="margin:0">Campanhas</h3><span class="spacer"></span><button class="btn sm" id="newCamp">+ Nova campanha</button></div>
        ${s.campaigns.length ? `<table class="table" style="margin-top:8px">
          <tr><th>Campanha</th><th>Vendidos</th><th>Faturado</th></tr>
          ${s.campaigns.map((c) => `<tr>
            <td><a href="#" data-edit="${c.id}">${esc(c.title)}</a> ${badge(c.status)}</td>
            <td>${num(c.numbers_sold)} / ${num(c.total_numbers)}${c.free_numbers ? `<div class="help">+${num(c.free_numbers)} grátis</div>` : ''}</td>
            <td>${brl(c.revenue)}</td></tr>`).join('')}
        </table>` : '<div class="empty">Crie sua primeira campanha para começar.</div>'}
      </div>
      <div class="card">
        <h3>💬 Gerador de link do WhatsApp</h3>
        <p class="help">Crie um link que abre direto a conversa com qualquer número, já com a mensagem escrita.</p>
        <div class="grid2">
          <div><label class="lbl">Número (com DDD)</label><input class="input" id="waNum" type="tel" placeholder="(11) 99999-9999"></div>
          <div><label class="lbl">Mensagem</label><input class="input" id="waMsg" placeholder="Olá! Quero participar da rifa"></div>
        </div>
        <div class="link-box"><input class="input" id="waOut" readonly placeholder="O link aparece aqui"><button class="btn sm" id="waCopy">Copiar</button></div>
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
      <div class="row" style="margin:14px 0"><h2 style="margin:0">Campanhas</h2><span class="spacer"></span><button class="btn sm" id="newCamp">+ Nova campanha</button></div>
      ${list.length ? list.map((c) => `
        <div class="camp-row">
          ${c.images && c.images[0] ? `<img src="${esc(c.images[0])}" alt="">` : '<div class="ph"></div>'}
          <div>
            <b>${esc(c.title)}</b> ${badge(c.status)}
            <div class="help">${brl(c.price)} · ${num(c.counts.paid)} pagos · ${num(c.counts.reserved)} aguardando Pix · ${num(c.total_numbers)} no total</div>
          </div>
          <button class="btn sm ghost" data-edit="${c.id}">Editar</button>
        </div>`).join('') : '<div class="empty">Nenhuma campanha ainda.</div>'}`;
    $('#newCamp').onclick = () => go('camps', 'new');
    view.querySelectorAll('[data-edit]').forEach((b) => b.onclick = () => go('camps', b.dataset.edit));
  }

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
    const link = c.slug ? siteUrl('/c/' + c.slug) : '';

    view.innerHTML = `
      <div class="row" style="margin:14px 0">
        <button class="btn ghost sm" id="back">← Voltar</button>
        <h2 style="margin:0">${id ? 'Editar campanha' : 'Nova campanha'}</h2>
      </div>
      ${link ? `<div class="card">
        <b>Link da campanha</b> ${badge(c.status)}
        <div class="link-box"><input class="input" readonly value="${esc(link)}"><button class="btn sm" id="cpLink">Copiar</button>
        <a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(c.title + ' ' + link)}">Enviar</a></div>
        <div class="help">${num(c.counts.paid)} números pagos · ${num(c.counts.reserved)} em pedidos aguardando Pix</div>
      </div>` : ''}

      <form id="cform">
      <div class="card">
        <h3>📸 Fotos</h3>
        <p class="help">A primeira foto é a capa. Use as setas para mudar a ordem. Use só fotos suas ou que você tenha permissão para usar.</p>
        <div class="thumbs" id="thumbs"></div>
        <input type="file" id="imgFile" accept="image/*" multiple class="hidden">
      </div>

      <div class="card">
        <h3>📝 Informações</h3>
        <label class="lbl">Título *</label>
        <input class="input" name="title" required maxlength="120" value="${esc(c.title)}" placeholder="Ex.: Moto Titan 160 0km ou R$ 15 mil no Pix">
        <label class="lbl">Subtítulo</label>
        <input class="input" name="subtitle" maxlength="160" value="${esc(c.subtitle || '')}" placeholder="Ex.: Ação de menos números">
        <label class="lbl">Descrição / regulamento</label>
        <textarea class="input" name="description" rows="8" placeholder="Detalhes do prêmio, regras, como será o sorteio…">${esc(c.description || '')}</textarea>
        <div class="grid2">
          <div><label class="lbl">Status</label>
            <select class="input" name="status">
              ${['draft', 'active', 'paused', 'finished'].map((s) => `<option value="${s}" ${c.status === s ? 'selected' : ''}>${STATUS[s][0]}</option>`).join('')}
            </select>
            <div class="help">Rascunho não aparece no site. Pausada aparece, mas não vende.</div>
          </div>
          <div><label class="lbl">Endereço (link)</label><input class="input" name="slug" value="${esc(c.slug || '')}" placeholder="gerado pelo título"></div>
        </div>
        <label class="check"><input type="checkbox" name="show_progress" ${c.show_progress ? 'checked' : ''}> Mostrar barra de progresso (% vendido)</label>
        <label class="check"><input type="checkbox" name="featured" ${c.featured ? 'checked' : ''}> Destacar no topo da página inicial</label>
      </div>

      <div class="card">
        <h3>💰 Números e preço</h3>
        <div class="grid2">
          <div><label class="lbl">Preço por número (R$)</label><input class="input" name="price" type="number" step="0.01" min="0" value="${c.price}"></div>
          <div><label class="lbl">Total de números</label><input class="input" name="total_numbers" type="number" min="1" value="${c.total_numbers}">
            <div class="help">Ex.: 100000 gera números de 00000 a 99999.</div></div>
          <div><label class="lbl">Mínimo por compra</label><input class="input" name="min_qty" type="number" min="1" value="${c.min_qty}"></div>
          <div><label class="lbl">Máximo por compra</label><input class="input" name="max_qty" type="number" min="1" value="${c.max_qty}"></div>
        </div>
        <label class="lbl">Botões de pacote (+10, +50…)</label>
        <div id="pkgs"></div>
        <button type="button" class="btn ghost sm" id="addPkg">+ Adicionar pacote</button>
      </div>

      <div class="card">
        <h3>📅 Sorteio</h3>
        <div class="grid2">
          <div><label class="lbl">Data do sorteio</label><input class="input" name="draw_date" type="datetime-local" value="${dtLocal(c.draw_date)}"></div>
          <div><label class="lbl">Como será sorteado</label><input class="input" name="draw_info" maxlength="300" value="${esc(c.draw_info || '')}" placeholder="Ex.: Pela Loteria Federal"></div>
        </div>
      </div>

      <div class="card">
        <h3>✨ Destaque na página</h3>
        <label class="lbl">Etiqueta na foto</label>
        <input class="input" name="ex_badge" maxlength="60" value="${esc((c.extras || {}).badge || '')}" placeholder="Ex.: Corre que está acabando!">
        <div class="help">Aparece em cima do título, na foto. Deixe vazio para não mostrar.</div>
        <label class="lbl">Caixa de promoção: título</label>
        <input class="input" name="ex_title" maxlength="80" value="${esc((c.extras || {}).highlight_title || '')}" placeholder="Ex.: 🎮 PS5 ou R$ 3.500 🎮">
        <label class="lbl">Caixa de promoção: texto</label>
        <input class="input" name="ex_text" maxlength="160" value="${esc((c.extras || {}).highlight_text || '')}" placeholder="Ex.: 🔥 Menor cota (compras de 10 ou mais) 🔥">
        <div class="grid2">
          <div><label class="lbl">Válido de (opcional)</label><input class="input" name="ex_from" type="datetime-local" value="${dtLocal((c.extras || {}).highlight_from)}"></div>
          <div><label class="lbl">Válido até (contagem regressiva)</label><input class="input" name="ex_until" type="datetime-local" value="${dtLocal((c.extras || {}).highlight_until)}"></div>
        </div>
        <div class="help">A caixa vermelha aparece acima dos pacotes, com "Encerra em X dias" contando até a data final. Some sozinha quando a data passa. Deixe o título vazio para não mostrar.</div>
      </div>

      <div class="card">
        <h3>🏆 Títulos premiados (prêmio na hora)</h3>
        <p class="help">Quem comprar um destes números ganha o prêmio na hora. O nome aparece na página da campanha.</p>
        <div id="prizes"></div>
        <div class="row" style="flex-wrap:wrap">
          <button type="button" class="btn ghost sm" id="addPrize">+ Adicionar número</button>
          <button type="button" class="btn ghost sm" id="randPrize">🎲 Gerar números aleatórios</button>
        </div>
      </div>

      <div class="card">
        <h3>🎯 Roleta instantânea</h3>
        <label class="lbl">Dar 1 giro a cada quantos títulos comprados?</label>
        <input class="input" name="roulette_every" type="number" min="0" value="${c.roulette_every || 0}">
        <div class="help">0 = roleta desligada. Ex.: 10 → quem compra 30 títulos ganha 3 giros. Números grátis não dão giros.</div>
        <label class="lbl">Prêmios da roleta</label>
        <div class="help">Chance = % de ganhar em cada giro. A soma não pode passar de 100%. O resto é "não foi dessa vez".</div>
        <div id="roul"></div>
        <button type="button" class="btn ghost sm" id="addRoul">+ Adicionar prêmio</button>
      </div>

      <div class="sticky-save row">
        <button class="btn" id="saveBtn">💾 Salvar campanha</button>
        ${id ? '<button type="button" class="btn ghost sm" id="delBtn" style="width:auto">Excluir</button>' : ''}
      </div>
      </form>

      ${id ? `
      <div class="card">
        <h3>🎰 Realizar sorteio</h3>
        ${c.winner_number !== null && c.winner_number !== undefined ? `
          <div class="notice">Ganhador: <b>${esc(c.winner_name)}</b> — número <b>${c.winner_number}</b> — ${esc(c.winner_phone || '')}
            <a href="${waLink(c.winner_phone, `Parabéns, ${c.winner_name}! Você ganhou a campanha ${c.title}!`)}" target="_blank" rel="noopener">avisar no WhatsApp</a></div>
          <button class="btn ghost sm" id="reopen" style="margin-top:10px">Desfazer e reabrir campanha</button>` : `
          <p class="help">Digite o número sorteado (ex.: pela Loteria Federal). Se ele não foi vendido, vale o número vendido mais próximo.</p>
          <div class="grid2">
            <input class="input" id="drawNum" type="number" min="0" placeholder="Número sorteado">
            <button class="btn" id="drawBtn">Definir ganhador</button>
          </div>
          <button class="btn ghost" id="drawRand" style="margin-top:8px">🎲 Sortear automaticamente</button>`}
        <label class="lbl">Consultar dono de um número</label>
        <div class="grid2"><input class="input" id="lookNum" type="number" min="0" placeholder="Número"><button class="btn ghost" id="lookBtn">Consultar</button></div>
        <div id="lookOut" class="help" style="font-size:14px"></div>
      </div>` : ''}`;

    $('#back').onclick = () => go('camps');
    if (link) $('#cpLink').onclick = () => copy(link);

    // Fotos
    const thumbs = $('#thumbs');
    const fileInput = $('#imgFile');
    function renderThumbs() {
      thumbs.innerHTML = state.images.map((src, i) => `
        <div class="thumb"><img src="${esc(src)}" alt="">${i === 0 ? '<span class="cover">Capa</span>' : ''}
          <div class="tools"><button type="button" data-l="${i}">◀</button><button type="button" data-d="${i}">🗑</button><button type="button" data-r="${i}">▶</button></div>
        </div>`).join('') + '<div class="upload-box" id="addImg">+ Adicionar<br>fotos</div>';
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

    // Linhas editáveis genéricas
    function lines(container, list, cols, fields, empty) {
      const el = $(container);
      const render = () => {
        el.innerHTML = list.length ? list.map((item, i) => `
          <div class="line-edit" style="grid-template-columns:${cols}">
            ${fields.map((f) => f.type === 'checkbox'
              ? `<label class="check" style="margin:0"><input type="checkbox" data-i="${i}" data-k="${f.key}" ${item[f.key] ? 'checked' : ''}>${f.label}</label>`
              : `<input class="input" data-i="${i}" data-k="${f.key}" type="${f.type || 'text'}" placeholder="${f.label}" value="${esc(item[f.key] ?? '')}" ${f.step ? `step="${f.step}"` : ''}>`).join('')}
            <button type="button" class="x-btn" data-del="${i}">×</button>
          </div>`).join('') : `<div class="help">${empty}</div>`;
        el.querySelectorAll('[data-k]').forEach((inp) => inp.oninput = inp.onchange = () => {
          const it = list[inp.dataset.i];
          it[inp.dataset.k] = inp.type === 'checkbox' ? inp.checked : inp.value;
        });
        el.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { list.splice(+b.dataset.del, 1); render(); });
      };
      render();
      return render;
    }
    const rPk = lines('#pkgs', state.packages, '1fr auto 36px', [{ key: 'qty', label: 'Quantidade', type: 'number' }, { key: 'popular', label: 'Mais popular', type: 'checkbox' }], 'Sem pacotes: o comprador escolhe só pelo + e −.');
    const rPr = lines('#prizes', state.prizes, '110px 1fr 36px', [{ key: 'number', label: 'Número', type: 'number' }, { key: 'prize', label: 'Prêmio (ex.: R$ 100 no Pix)' }], 'Nenhum título premiado.');
    const rRo = lines('#roul', state.roulette, '1fr 80px 80px 36px', [{ key: 'label', label: 'Prêmio' }, { key: 'quantity', label: 'Qtd', type: 'number' }, { key: 'chance', label: '% chance', type: 'number', step: '0.01' }], 'Nenhum prêmio na roleta.');
    $('#addPkg').onclick = () => { state.packages.push({ qty: '', popular: false }); rPk(); };
    $('#addPrize').onclick = () => { state.prizes.push({ number: '', prize: '' }); rPr(); };
    $('#addRoul').onclick = () => { state.roulette.push({ label: '', quantity: 1, chance: 5 }); rRo(); };
    $('#randPrize').onclick = () => {
      const total = parseInt($('[name=total_numbers]').value, 10) || 0;
      const qty = parseInt(prompt('Quantos números premiados gerar?', '10'), 10);
      if (!qty || qty < 1) return;
      const prize = prompt('Qual o prêmio de cada um?', 'R$ 100 no Pix') || '';
      const used = new Set(state.prizes.map((p) => +p.number));
      for (let k = 0; k < qty && used.size < total; k++) {
        let n; do { n = Math.floor(Math.random() * total); } while (used.has(n));
        used.add(n); state.prizes.push({ number: n, prize });
      }
      rPr();
    };

    // Salvar
    $('#cform').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const body = {
        title: f.get('title'), subtitle: f.get('subtitle'), description: f.get('description'), status: f.get('status'),
        slug: f.get('slug') || undefined,
        price: parseFloat(f.get('price')), total_numbers: parseInt(f.get('total_numbers'), 10),
        min_qty: parseInt(f.get('min_qty'), 10), max_qty: parseInt(f.get('max_qty'), 10),
        roulette_every: parseInt(f.get('roulette_every'), 10) || 0,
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
        prize_numbers: state.prizes.filter((p) => p.number !== '' && p.prize),
        roulette_prizes: state.roulette.filter((p) => p.label).map((p) => ({ ...p, quantity: +p.quantity, chance: +p.chance })),
      };
      const btn = $('#saveBtn');
      btn.disabled = true;
      try {
        const saved = await api(id ? '/admin/campaigns/' + id : '/admin/campaigns', { method: id ? 'PUT' : 'POST', body });
        toast('Campanha salva!');
        go('camps', saved.id);
      } catch (err) { toast(err.message, true); btn.disabled = false; }
    };

    if (!id) return;
    $('#delBtn').onclick = async () => {
      if (!confirm('Excluir esta campanha? Isso não pode ser desfeito.')) return;
      try { await api('/admin/campaigns/' + id, { method: 'DELETE' }); toast('Excluída.'); go('camps'); } catch (e) { toast(e.message, true); }
    };
    const showDraw = (r) => alert(`🏆 Ganhador: ${r.name}\nNúmero: ${r.number}\nTelefone: ${r.phone}${r.note ? '\n\n' + r.note : ''}`);
    if ($('#drawBtn')) {
      $('#drawBtn').onclick = async () => {
        const n = $('#drawNum').value;
        if (n === '') return toast('Digite o número.', true);
        if (!confirm(`Definir o ganhador pelo número ${n}? A campanha será finalizada.`)) return;
        try { showDraw(await api(`/admin/campaigns/${id}/draw`, { method: 'POST', body: { number: n } })); go('camps', id); } catch (e) { toast(e.message, true); }
      };
      $('#drawRand').onclick = async () => {
        if (!confirm('Sortear automaticamente entre os números pagos? A campanha será finalizada.')) return;
        try { showDraw(await api(`/admin/campaigns/${id}/draw`, { method: 'POST', body: { random: true } })); go('camps', id); } catch (e) { toast(e.message, true); }
      };
    }
    if ($('#reopen')) $('#reopen').onclick = async () => {
      if (!confirm('Remover o ganhador e reabrir as vendas?')) return;
      await api(`/admin/campaigns/${id}/reopen`, { method: 'POST' }); go('camps', id);
    };
    $('#lookBtn').onclick = async () => {
      const n = $('#lookNum').value;
      if (n === '') return;
      const r = await api(`/admin/campaigns/${id}/number/${n}`);
      $('#lookOut').innerHTML = r.sold
        ? `Número ${esc(n)}: <b>${esc(r.name)}</b> — ${esc(r.phone)} (pago) <a href="${waLink(r.phone)}" target="_blank" rel="noopener">WhatsApp</a>`
        : `Número ${esc(n)} ainda não foi vendido.`;
    };
  }

  // ------------------------------------------------------------ Pedidos
  async function orders(filters = {}) {
    const camps = await api('/admin/campaigns');
    const q = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
    const data = await api('/admin/orders?' + q);
    view.innerHTML = `
      <h2 style="margin:14px 0">Pedidos</h2>
      <div class="card grid3">
        <select class="input" id="fCamp"><option value="">Todas as campanhas</option>${camps.map((c) => `<option value="${c.id}" ${filters.campaign_id === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select>
        <select class="input" id="fStatus"><option value="">Todos os status</option>${['paid', 'pending', 'expired', 'cancelled'].map((s) => `<option value="${s}" ${filters.status === s ? 'selected' : ''}>${STATUS[s][0]}</option>`).join('')}</select>
        <input class="input" id="fQ" placeholder="Nome, telefone ou #código" value="${esc(filters.q || '')}">
      </div>
      <div class="row"><span class="muted small">${num(data.total)} pedido(s)</span><span class="spacer"></span><button class="btn ghost sm" id="csv">⬇ Exportar CSV</button></div>
      ${data.orders.map((o) => `
        <div class="order-row">
          <div>
            <b>${esc(o.name)}</b> <span class="muted small">#${o.code}</span> ${badge(o.status)} ${o.is_free ? '<span class="badge">Grátis</span>' : ''} ${o.manual && o.status === 'pending' ? '<span class="badge warn">Conferir Pix</span>' : ''}
            <div class="help">${esc(o.campaign)} · ${num(o.quantity)} título(s) · ${brl(o.amount)} · ${new Date(o.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</div>
            <div class="help">📱 ${esc(o.phone)}${o.spins_total ? ` · 🎯 ${o.spins_used}/${o.spins_total} giros` : ''}</div>
          </div>
          <div class="actions">
            <a class="btn sm wa" target="_blank" rel="noopener" href="${waLink(o.phone, `Olá, ${o.name.split(' ')[0]}! Sobre seu pedido na campanha ${o.campaign}:`)}">WhatsApp</a>
            <button class="btn sm ghost" data-see="${o.id}">Números</button>
            ${o.status === 'pending' || o.status === 'expired' ? `<button class="btn sm ok" data-approve="${o.id}">Aprovar</button>` : ''}
            ${o.status === 'pending' ? `<button class="btn sm ghost" data-cancel="${o.id}">Cancelar</button>` : ''}
          </div>
        </div>`).join('') || '<div class="empty">Nenhum pedido encontrado.</div>'}
      <div class="row" style="justify-content:center;margin:14px 0">
        ${data.page > 1 ? '<button class="btn ghost sm" id="prev">← Anterior</button>' : ''}
        <span class="muted small">Página ${data.page} de ${data.pages}</span>
        ${data.page < data.pages ? '<button class="btn ghost sm" id="next">Próxima →</button>' : ''}
      </div>`;
    const reload = (extra = {}) => go('orders', { campaign_id: $('#fCamp').value, status: $('#fStatus').value, q: $('#fQ').value, ...extra });
    $('#fCamp').onchange = () => reload();
    $('#fStatus').onchange = () => reload();
    $('#fQ').onkeydown = (e) => { if (e.key === 'Enter') reload(); };
    if ($('#prev')) $('#prev').onclick = () => reload({ page: data.page - 1 });
    if ($('#next')) $('#next').onclick = () => reload({ page: data.page + 1 });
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
    view.querySelectorAll('[data-approve]').forEach((b) => b.onclick = async () => {
      const ord = data.orders.find((x) => x.id === b.dataset.approve);
      if (!confirm(`Confirmar que o Pix de ${brl(ord.amount)} do pedido #${ord.code} (${ord.name}) caiu na sua conta? Os números serão liberados para o comprador.`)) return;
      try { await api(`/admin/orders/${b.dataset.approve}/approve`, { method: 'POST' }); toast('Pedido aprovado.'); reload({ page: data.page }); } catch (e) { toast(e.message, true); }
    });
    view.querySelectorAll('[data-cancel]').forEach((b) => b.onclick = async () => {
      if (!confirm('Cancelar este pedido e liberar os números?')) return;
      try { await api(`/admin/orders/${b.dataset.cancel}/cancel`, { method: 'POST' }); reload({ page: data.page }); } catch (e) { toast(e.message, true); }
    });
  }

  // ------------------------------------------------------------ Números grátis
  async function free() {
    const [links, camps] = await Promise.all([api('/admin/free-links'), api('/admin/campaigns')]);
    const activeCamps = camps.filter((c) => c.status !== 'finished');
    view.innerHTML = `
      <h2 style="margin:14px 0">🎁 Números grátis</h2>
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
          <button class="btn" style="margin-top:14px" ${activeCamps.length ? '' : 'disabled'}>Criar link</button>
          ${activeCamps.length ? '' : '<div class="help">Crie uma campanha primeiro.</div>'}
        </form>
      </div>
      ${links.map((l) => {
        const url = siteUrl('/gratis/' + l.code);
        return `
        <div class="card">
          <div class="row"><b>${esc(l.title)}</b><span class="spacer"></span>${l.active ? '<span class="badge ok">Ativo</span>' : '<span class="badge">Desativado</span>'}</div>
          <div class="help">${esc(l.campaign)} · ${num(l.quantity)} número(s) por pessoa · ${num(l.claims)}${l.max_claims ? ' / ' + num(l.max_claims) : ''} resgates${l.expires_at ? ' · até ' + new Date(l.expires_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}</div>
          <div class="link-box"><input class="input" readonly value="${esc(url)}"><button class="btn sm" data-copy="${esc(url)}">Copiar</button>
            <a class="btn sm wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`🎁 Ganhe ${l.quantity} número(s) grátis na campanha ${l.campaign}! Resgate aqui: ${url}`)}">Enviar</a></div>
          <div class="row" style="margin-top:8px">
            <button class="btn ghost sm" data-toggle="${l.id}" data-on="${l.active ? 1 : 0}">${l.active ? 'Desativar' : 'Ativar'}</button>
            <button class="btn ghost sm" data-del="${l.id}">Excluir</button>
          </div>
        </div>`;
      }).join('')}`;
    $('#fform').onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (f.expires_at) f.expires_at = new Date(f.expires_at).toISOString();
      try { await api('/admin/free-links', { method: 'POST', body: f }); toast('Link criado!'); go('free'); } catch (err) { toast(err.message, true); }
    };
    view.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => copy(b.dataset.copy));
    view.querySelectorAll('[data-toggle]').forEach((b) => b.onclick = async () => {
      await api('/admin/free-links/' + b.dataset.toggle, { method: 'PUT', body: { active: b.dataset.on !== '1' } }); go('free');
    });
    view.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
      if (!confirm('Excluir este link?')) return;
      const r = await api('/admin/free-links/' + b.dataset.del, { method: 'DELETE' });
      if (r.deactivated) toast('Já tinha resgates, então foi só desativado.');
      go('free');
    });
  }

  // ------------------------------------------------------------ Ajustes
  async function settings() {
    const [s, health] = await Promise.all([api('/admin/settings'), api('/admin/health')]);
    let logo = s.logo_url || '';
    view.innerHTML = `
      <h2 style="margin:14px 0">⚙️ Ajustes do site</h2>
      <form id="sform">
      <div class="card">
        <h3>Aparência</h3>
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
      </div>
      <div class="card">
        <h3>Contato</h3>
        <div class="grid2">
          <div><label class="lbl">WhatsApp do dono</label><input class="input" name="whatsapp" id="waSet" type="tel" value="${esc(s.whatsapp)}" placeholder="(11) 99999-9999">
            <div class="help">Aparece como botão verde flutuante em todas as páginas.</div></div>
          <div><label class="lbl">Instagram</label><input class="input" name="instagram" value="${esc(s.instagram)}" placeholder="@seuperfil"></div>
        </div>
        <label class="lbl">Mensagem automática do WhatsApp</label><input class="input" name="whatsapp_message" value="${esc(s.whatsapp_message)}">
        <label class="lbl">Texto do rodapé</label><input class="input" name="footer_text" value="${esc(s.footer_text)}" placeholder="Ex.: autorização, horário de atendimento…">
      </div>
      <div class="card">
        <h3>🏢 Dados do responsável</h3>
        <p class="help">Aparecem no rodapé e nas páginas de termos e privacidade. Mostrar quem é o responsável passa confiança e é exigido pelo Código de Defesa do Consumidor.</p>
        <div class="grid2">
          <div><label class="lbl">Nome ou razão social</label><input class="input" name="company_name" value="${esc(s.company_name)}" placeholder="Ex.: João Silva ME"></div>
          <div><label class="lbl">CPF ou CNPJ</label><input class="input" name="company_document" value="${esc(s.company_document)}" placeholder="Ex.: CNPJ 00.000.000/0001-00"></div>
          <div><label class="lbl">Cidade / UF</label><input class="input" name="company_city" value="${esc(s.company_city)}" placeholder="Ex.: Belém - PA"></div>
          <div><label class="lbl">E-mail de contato</label><input class="input" name="contact_email" type="email" value="${esc(s.contact_email)}" placeholder="contato@seusite.com.br"></div>
        </div>
      </div>
      <div class="card">
        <h3>📜 Textos legais</h3>
        <p class="help">O site já vem com <a href="/termos" target="_blank">Termos de uso</a>, <a href="/privacidade" target="_blank">Privacidade</a>, <a href="/reembolso" target="_blank">Reembolso</a> e <a href="/cookies" target="_blank">Cookies</a> prontos, preenchidos com os seus dados acima. Só escreva aqui se quiser trocar o texto inteiro. Os modelos são gerais: peça a um advogado para revisar.</p>
        <label class="lbl">Termos de uso (opcional)</label><textarea class="input" name="terms_text" rows="3" placeholder="Vazio = usar o texto padrão">${esc(s.terms_text)}</textarea>
        <label class="lbl">Política de privacidade (opcional)</label><textarea class="input" name="privacy_text" rows="3" placeholder="Vazio = usar o texto padrão">${esc(s.privacy_text)}</textarea>
        <label class="lbl">Política de reembolso (opcional)</label><textarea class="input" name="refund_text" rows="3" placeholder="Vazio = usar o texto padrão">${esc(s.refund_text)}</textarea>
      </div>
      <div class="card">
        <h3>💳 Como você quer receber</h3>
        <label class="check pay-opt"><input type="radio" name="payment_mode" value="pix_manual" ${s.payment_mode === 'pix_manual' ? 'checked' : ''}>
          <span><b>Pix direto na minha conta</b> (Inter, Nubank, Caixa, qualquer banco)<br><span class="help">O comprador paga na sua chave Pix. Você confere no app do banco e toca em <b>Aprovar</b> em Pedidos (o painel avisa quando há pedidos aguardando). Não precisa de CNPJ nem de cadastro em nada.</span></span></label>
        <label class="check pay-opt"><input type="radio" name="payment_mode" value="mercadopago" ${s.payment_mode !== 'pix_manual' ? 'checked' : ''}>
          <span><b>Mercado Pago (automático)</b><br><span class="help">A confirmação é sozinha, sem você aprovar. Precisa de conta no Mercado Pago e do token de acesso.</span></span></label>

        <div id="pixManualBox" class="sub-box">
          <h4>🔑 Sua chave Pix</h4>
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
          <button type="button" class="btn ghost sm" id="pixTest" style="margin-top:10px">🧪 Gerar Pix de teste de R$ 1,00</button>
          <div id="pixTestOut" class="center" style="margin-top:10px"></div>
        </div>

        <div id="mpBox" class="sub-box">
        <h4>Mercado Pago</h4>
        <p>Status: ${s.has_mp_token ? '<span class="badge ok">Configurado</span>' : '<span class="badge warn">Não configurado</span>'}</p>

        <details class="collapse" ${s.has_mp_token ? '' : 'open'} style="margin:8px 0">
          <summary style="text-align:left">📘 Passo a passo para pegar o token</summary>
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
      <div class="card" style="border:2px solid ${s.test_mode ? '#f59e0b' : 'transparent'}">
        <h3>🧪 Modo de teste</h3>
        <label class="check"><input type="checkbox" name="test_mode" ${s.test_mode ? 'checked' : ''}> Ligar modo de teste (Pix simulado)</label>
        <div class="help">Com o modo de teste ligado, as compras <b>não cobram nada</b>: na tela do Pix aparece o botão "Simular pagamento". Uma faixa amarela avisa os visitantes. Use para testar compra, roleta e números grátis.</div>
        <div class="help" style="margin-top:6px"><b>Depois de testar:</b> desligue o modo e clique em "Apagar compras de teste" para liberar os números usados.</div>
        <button type="button" class="btn ghost sm" id="clearTest" style="margin-top:10px">🧹 Apagar compras de teste</button>
      </div>
      <div class="sticky-save"><button class="btn" id="saveS">💾 Salvar ajustes</button></div>
      </form>
      <div class="card">
        <h3>🔐 Senha do painel</h3>
        <form id="pwForm">
          <label class="lbl" for="pwCur">Senha atual</label>
          <input class="input" id="pwCur" type="password" autocomplete="current-password" required>
          <div class="grid2">
            <div><label class="lbl" for="pwNew">Senha nova (mínimo 8)</label><input class="input" id="pwNew" type="password" autocomplete="new-password" minlength="8" required></div>
            <div><label class="lbl" for="pwNew2">Repita a senha nova</label><input class="input" id="pwNew2" type="password" autocomplete="new-password" minlength="8" required></div>
          </div>
          <button class="btn ghost" style="margin-top:12px">Trocar senha</button>
          <div class="help">Depois de trocar, quem estiver logado em outros aparelhos precisa entrar de novo.</div>
        </form>
      </div>
      <div class="card small muted">Banco: ${esc(health.database)} · <a href="#" id="logout">Sair do painel</a></div>`;
    maskPhone($('#waSet'));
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
      try { await api('/admin/settings', { method: 'PUT', body: f }); toast('Ajustes salvos!'); go('settings'); } catch (err) { toast(err.message, true); }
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
          <div class="copy-box"><input class="input" readonly value="${esc(r.code)}"><button type="button" class="btn sm" id="pixCopy">Copiar</button></div>`;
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

  function start() {
    $('#login').classList.add('hidden');
    $('#panel').classList.remove('hidden');
    go('dash');
  }

  if (token) start(); else logout();
})();
