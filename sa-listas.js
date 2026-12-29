// Clientes, Utilizadores, Farmácias, Entregadores e Documentos (dados reais; o RLS decide o acesso)
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (d) => (d ? new Date(d).toLocaleDateString("pt-PT") : "—");

async function fetchAll(make) { // o Supabase devolve no máximo 1000 linhas por pedido
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make().range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
const table = (name, order) => fetchAll(() => supabaseClient.from(name).select("*").order(order));
let warning = "";
async function accounts() {
  warning = "";
  try {
    return await fetchAll(() => supabaseClient.rpc("admin_contas"));
  } catch (error) { // sem a função, mostra os perfis (sem e-mail)
    warning = "E-mails indisponíveis (execute etapa6_listas.sql): " + error.message;
    return (await table("perfis", "criado_em")).reverse().map((p) => ({ ...p, email: "", estado: "—" }));
  }
}

function modal(html) {
  const box = document.createElement("dialog");
  box.className = "sa-dialog";
  box.innerHTML = `<button class="btn ghost" data-close>Fechar</button>${html}`;
  box.querySelector("[data-close]").onclick = () => box.close();
  box.onclose = () => box.remove();
  document.body.append(box);
  box.showModal();
  return box;
}
const details = (data) => `<dl>${Object.entries(data).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v ?? "—") || "—"}</dd>`).join("")}</dl>`;

// Tabela com pesquisa, filtros por estado e data, paginação e detalhe
function list(rows, columns, open) {
  let page = 0;
  const states = [...new Set(rows.map((r) => r.estado))];
  $("#content").innerHTML = `<div class="filters-bar"><input data-q type="search" placeholder="Pesquisar nome, telefone ou e-mail">
    <select data-state><option value="">Todos os estados</option>${states.map((s) => `<option>${esc(s)}</option>`).join("")}</select>
    <label>Desde<input data-from type="date"></label><label>Até<input data-to type="date"></label><button class="btn" data-refresh>Actualizar</button></div><div data-out></div>`;
  const get = (s) => $("#content").querySelector(s);
  const draw = () => {
    const q = get("[data-q]").value.toLowerCase(), state = get("[data-state]").value, from = get("[data-from]").value, to = get("[data-to]").value;
    const found = rows.filter((r) => `${r.nome} ${r.telefone} ${r.email}`.toLowerCase().includes(q) && (!state || r.estado === state) &&
      (!from || r.data?.slice(0, 10) >= from) && (!to || r.data?.slice(0, 10) <= to));
    const pages = Math.max(1, Math.ceil(found.length / 10));
    page = Math.min(page, pages - 1);
    const shown = found.slice(page * 10, page * 10 + 10);
    get("[data-out]").innerHTML = !found.length ? '<p class="card">Não existem registos.</p>' :
      `<div class="table"><table><thead><tr>${columns.map((c) => `<th>${c[0]}</th>`).join("")}<th></th></tr></thead><tbody>${shown.map((r, i) =>
        `<tr>${columns.map((c) => `<td>${esc(c[1](r) || "—")}</td>`).join("")}<td><button class="btn ghost" data-row="${i}">Ver</button></td></tr>`).join("")}</tbody></table></div>
      <p>${found.length} registo(s) · página ${page + 1} de ${pages} <button class="btn ghost" data-page="-1" ${page ? "" : "disabled"}>Anterior</button>
      <button class="btn ghost" data-page="1" ${page < pages - 1 ? "" : "disabled"}>Seguinte</button></p>`;
    get("[data-out]").onclick = (e) => {
      if (e.target.dataset.page) { page += +e.target.dataset.page; draw(); }
      if (e.target.dataset.row) open(shown[e.target.dataset.row]);
    };
  };
  get(".filters-bar").oninput = () => { page = 0; draw(); };
  get("[data-refresh]").onclick = () => dispatchEvent(new HashChangeEvent("hashchange"));
  draw();
}

async function load(build) {
  const hash = location.hash;
  say("A carregar…");
  warning = "";
  try {
    const show = await build();
    if (location.hash !== hash) return;
    say(warning);
    show();
  } catch (error) {
    say("Não foi possível carregar: " + error.message);
  }
}

const person = [["Nome", (r) => r.nome], ["E-mail", (r) => r.email], ["Telefone", (r) => r.telefone], ["Registo", (r) => day(r.data)], ["Estado", (r) => r.estado]];
const profile = (r) => ({ "Nome completo": r.nome, "E-mail": r.email, Telefone: r.telefone, "Tipo de conta": r.tipo,
  "Data de registo": day(r.data), "Estado da conta": r.estado, Identificador: r.id });
const people = (filter) => () => load(async () => {
  const rows = (await accounts()).filter(filter).map((a) => ({ ...a, data: a.criado_em }));
  return () => list(rows, person, (r) => modal(`<h2>${esc(r.nome)}</h2>${details(profile(r))}`));
});
views.clientes = people((a) => a.tipo === "cliente");
views.utilizadores = people(() => true);

views.entregadores = () => load(async () => {
  const [all, couriers] = await Promise.all([accounts(), table("entregadores", "user_id")]);
  const rows = couriers.map((c) => { const a = all.find((x) => x.id === c.user_id) || {}; return { ...a, veiculo: c.veiculo, estado: c.estado, conta: a.estado, data: a.criado_em }; });
  return () => list(rows, person, (r) => modal(`<h2>${esc(r.nome)}</h2>${details({ ...profile(r), "Estado da conta": r.conta, "Estado de aprovação": r.estado, Veículo: r.veiculo })}`));
});

async function viewDocument(doc) {
  const storage = supabaseClient.storage.from("documentos"), file = doc.caminho.split("/").pop();
  const [view, down] = await Promise.all([storage.createSignedUrl(doc.caminho, 300), storage.createSignedUrl(doc.caminho, 300, { download: true })]);
  if (view.error) return say("Não foi possível abrir o documento: " + view.error.message);
  const url = esc(view.data.signedUrl);
  const box = modal(`<h2>${esc(doc.tipo)}</h2><p>${esc(doc.nome)} · ${esc(file)}</p>
    <p><a class="btn" href="${url}" target="_blank" rel="noopener">Abrir em novo separador</a> <a class="btn ghost" href="${esc(down.data?.signedUrl || url)}">Descarregar</a></p>
    ${/\.pdf$/i.test(file) ? `<iframe src="${url}" title="Documento PDF"></iframe>` : `<div class="zoom"><img src="${url}" alt="Documento"></div><p>Toque na imagem para ampliar.</p>`}`);
  box.querySelector(".zoom")?.addEventListener("click", (e) => e.currentTarget.classList.toggle("big"));
}

views.documentos = () => load(async () => {
  const [farms, docs] = await Promise.all([table("farmacias", "id"), table("documentos_farmacia", "enviado_em")]);
  const rows = docs.reverse().map((d) => { const f = farms.find((x) => x.id === d.farmacia_id) || {}; return { ...d, nome: f.nome, telefone: f.telefone, data: d.enviado_em }; });
  return () => list(rows, [["Farmácia", (r) => r.nome], ["Tipo", (r) => r.tipo], ["Ficheiro", (r) => r.caminho.split("/").pop()], ["Envio", (r) => day(r.data)], ["Estado", (r) => r.estado]], viewDocument);
});

views.farmacias = () => load(async () => {
  const [farms, legal, resp, docs, processes, all] = await Promise.all([table("farmacias", "criada_em"), table("farmacia_legal", "farmacia_id"),
    table("responsaveis", "farmacia_id"), table("documentos_farmacia", "enviado_em"), table("processos", "farmacia_id"), accounts()]);
  const mine = (list, id) => list.filter((x) => x.farmacia_id === id);
  const rows = farms.reverse().map((f) => {
    const l = mine(legal, f.id)[0] || {}, a = all.find((x) => x.id === f.criada_por) || {};
    return { ...f, responsavel: mine(resp, f.id).find((p) => p.papel === "proprietario")?.nome || a.nome, email: l.email || a.email, nif: l.nif, razao: l.razao_social, data: f.criada_em };
  });
  return () => list(rows, [["Farmácia", (r) => r.nome], ["Responsável", (r) => r.responsavel], ["Telefone", (r) => r.telefone], ["E-mail", (r) => r.email], ["NIF", (r) => r.nif], ["Registo", (r) => day(r.data)], ["Estado", (r) => r.estado]], (f) => {
    const files = mine(docs, f.id);
    const box = modal(`<h2>${esc(f.nome)}</h2>${details({ "Estado da aprovação": f.estado, Responsável: f.responsavel, Telefone: f.telefone, "E-mail": f.email,
      "Razão social": f.razao, NIF: f.nif, Endereço: f.endereco, Bairro: f.bairro, Município: f.municipio, Província: f.provincia,
      Horário: `${f.abre}h às ${f.fecha}h`, Entregas: f.faz_entrega ? "Sim" : "Não", "Data de registo": day(f.data), Processo: mine(processes, f.id)[0]?.estado, Identificador: f.id })}
      <p><a class="btn ghost" target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=${+f.latitude}&mlon=${+f.longitude}#map=17/${+f.latitude}/${+f.longitude}">Ver localização</a></p>
      <p class="filters-bar">${[["aprovada", f.estado === "suspensa" ? "Reativar" : "Aprovar"], ["rejeitada", "Rejeitar"], ["suspensa", "Suspender"]]
        .filter(([state]) => state !== f.estado).map(([state, label]) => `<button class="btn" data-decide="${state}">${label}</button>`).join("")}</p><p data-result></p>
      ${mine(resp, f.id).map((p) => `<h3>${p.papel === "proprietario" ? "Proprietário" : "Director Técnico"}</h3>${details({ Nome: p.nome, BI: p.bi, Nascimento: p.data_nascimento && day(p.data_nascimento), "N.º profissional": p.cedula_profissional, Telefone: p.telefone, "E-mail": p.email })}`).join("")}
      <h3>Documentos</h3>${files.map((d, i) => `<p>${esc(d.tipo)} (${esc(d.estado)}) <button class="btn ghost" data-doc="${i}">Ver</button></p>`).join("") || "<p>Sem documentos enviados.</p>"}`);
    box.querySelectorAll("[data-decide]").forEach((b) => (b.onclick = async () => {
      if (!confirm(`${b.textContent} a farmácia "${f.nome}"?`)) return;
      b.disabled = true;
      const { error } = await supabaseClient.rpc("decidir_farmacia", { f: f.id, decisao: b.dataset.decide });
      if (error) { b.disabled = false; box.querySelector("[data-result]").textContent = "Erro: " + error.message; return; }
      box.close();
      views.farmacias();
    }));
    box.querySelectorAll("[data-doc]").forEach((b) => (b.onclick = () => viewDocument({ ...files[b.dataset.doc], nome: f.nome })));
  });
});
