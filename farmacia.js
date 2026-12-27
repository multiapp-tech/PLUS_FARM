// Registo da farmácia e envio de documentos
const field = (label, name, extra = "") => `<label>${label}<input name="${name}" required ${extra}></label>`;
let user;

function registerForm() {
  say("Preencha os dados. A farmácia só fica visível depois de aprovada.");
  $("#content").innerHTML = `<form id="reg" class="card">
    ${field("Nome da farmácia", "nome")}${field("Endereço", "endereco")}${field("Bairro", "bairro")}${field("Município", "municipio")}
    ${field("Província", "provincia", 'value="Luanda"')}${field("Telefone", "telefone", 'type="tel"')}
    ${field("Abre (hora)", "abre", 'type="number" min="0" max="23" value="8"')}${field("Fecha (hora)", "fecha", 'type="number" min="1" max="24" value="20"')}
    <button type="button" class="btn ghost" id="gps">◎ Usar a localização actual (esteja na farmácia)</button>
    ${field("Latitude", "latitude", 'type="number" step="any"')}${field("Longitude", "longitude", 'type="number" step="any"')}
    <label class="check"><input type="checkbox" name="faz_entrega" style="width:auto"> Fazemos entregas</label>
    <p>Documentos (PDF, JPG ou PNG, até 5 MB). Também pode enviá-los depois.</p>
    <label>Autorização de funcionamento (ARMED)<input type="file" name="alvara" accept=".pdf,.jpg,.jpeg,.png"></label>
    <label>NIF da empresa<input type="file" name="nif" accept=".pdf,.jpg,.jpeg,.png"></label>
    <button class="btn">Registar farmácia</button></form>`;
  const form = $("#reg");
  $("#gps").onclick = () => !navigator.geolocation ? say("O navegador não suporta GPS. Escreva as coordenadas.") : navigator.geolocation.getCurrentPosition(({ coords }) => {
    form.latitude.value = coords.latitude.toFixed(6);
    form.longitude.value = coords.longitude.toFixed(6);
  }, () => say("Não foi possível obter o GPS. Escreva as coordenadas."));
  form.onsubmit = register;
}

const DOCS = { alvara: "Autorização de funcionamento", nif: "NIF da empresa" };
async function register(e) {
  e.preventDefault();
  const form = e.target, button = form.querySelector("button:not([type=button])");
  if (button.disabled) return; // evita registos duplicados
  const values = Object.fromEntries(new FormData(form));
  const files = Object.keys(DOCS).map((code) => ({ code, file: form.elements[code].files[0] })).filter((d) => d.file);
  Object.keys(DOCS).forEach((code) => delete values[code]);
  values.faz_entrega = form.faz_entrega.checked;
  if (+values.abre >= +values.fecha) return say("A hora de fecho tem de ser depois da abertura.");
  const big = files.find((d) => d.file.size > 5 * 1024 * 1024);
  if (big) return say(`${DOCS[big.code]}: o ficheiro tem mais de 5 MB.`);

  let id, step = "Registo da farmácia";
  const run = async (request, ms) => {
    const { data, error } = await within(request, ms);
    if (error) throw error;
    return data;
  };
  button.disabled = true;
  button.textContent = "A registar…";
  try {
    say("A guardar os dados da farmácia…");
    ({ id } = await run(supabaseClient.from("farmacias").insert(values).select("id").single()));
    step = "Associação à sua conta";
    const members = await run(supabaseClient.from("farmacia_membros").select("farmacia_id").eq("farmacia_id", id));
    if (!members.length) throw new Error("a ligação em farmacia_membros não foi criada");
    for (const { code, file } of files) {
      step = "Envio de " + DOCS[code];
      say(step + "…");
      const path = `${id}/${code}-${Date.now()}.${file.name.split(".").pop().toLowerCase()}`; // pasta = id da farmácia
      await run(supabaseClient.storage.from("documentos").upload(path, file), 60000);
      step = "Registo de " + DOCS[code];
      await run(supabaseClient.from("documentos_farmacia").insert({ farmacia_id: id, codigo: code, tipo: DOCS[code], caminho: path }));
    }
    await load();
    say("Farmácia registada com sucesso. Estado: a aguardar aprovação.");
  } catch (error) {
    const message = `${step} falhou: ${error.message}`;
    if (!id) return say(message);
    await load(); // a farmácia já existe: não repetir o registo
    say(`A farmácia foi registada (pendente), mas ${message}. Envie o documento em baixo.`);
  } finally {
    button.disabled = false;
    button.textContent = "Registar farmácia";
  }
}

// ---- Produtos, preços e stock ----
async function showStock(box) {
  const id = box.dataset.stock;
  const { data, error } = await supabaseClient.from("inventario")
    .select("medicamento_id, preco, quantidade, disponivel, medicamentos(nome, dosagem)").eq("farmacia_id", id);
  if (error) return say("Erro no stock: " + error.message);
  box.innerHTML = `<h3>Produtos e stock</h3>
    <form class="add">${field("Medicamento", "nome")}<label>Dosagem<input name="dosagem" placeholder="Ex.: 500 mg"></label>
      ${field("Preço (Kz)", "preco", 'type="number" min="0" step="0.01"')}<label>Quantidade<input name="quantidade" type="number" min="0" step="1"></label>
      <button class="btn">Adicionar produto</button></form>
    <p>${data.length} produto(s). Para alterar, mude os valores e toque em Guardar.</p>` +
    data.map((i) => `<form class="card item" data-med="${i.medicamento_id}">
      <b>${esc(i.medicamentos.nome)} ${esc(i.medicamentos.dosagem)}</b>
      ${field("Preço (Kz)", "preco", `type="number" min="0" step="0.01" value="${i.preco}"`)}
      <label>Quantidade<input name="quantidade" type="number" min="0" step="1" value="${i.quantidade ?? ""}"></label>
      <label class="check"><input type="checkbox" name="disponivel" style="width:auto" ${i.disponivel ? "checked" : ""}> Disponível</label>
      <div class="row"><button class="btn">Guardar</button><button type="button" class="btn ghost" data-remove>Remover</button></div></form>`).join("");

  const done = (error) => (error ? say("Não foi possível guardar: " + error.message) : showStock(box).then(() => say("Guardado.")));
  const values = (form, medicamento_id) => ({ farmacia_id: id, medicamento_id, preco: form.preco.value,
    quantidade: form.quantidade.value === "" ? null : +form.quantidade.value,
    disponivel: form.disponivel ? form.disponivel.checked : true, actualizado_em: new Date().toISOString() });
  const save = (row) => supabaseClient.from("inventario").upsert(row);

  box.querySelector(".add").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target, nome = form.nome.value.trim(), dosagem = form.dosagem.value.trim();
    e.submitter.disabled = true;
    const catalog = () => supabaseClient.from("medicamentos").select("id").ilike("nome", nome.replace(/[%_\\]/g, "\\$&")).ilike("dosagem", dosagem.replace(/[%_\\]/g, "\\$&")).limit(1);
    let { data: found, error } = await catalog(); // reutiliza o medicamento se já existir
    if (!error && !found.length) ({ data: found, error } = await supabaseClient.from("medicamentos").insert({ nome, dosagem }).select("id"));
    if (!error) ({ error } = await save(values(form, found[0].id)));
    e.submitter.disabled = false;
    done(error);
  };
  box.querySelectorAll(".item").forEach((form) => {
    form.onsubmit = async (e) => { e.preventDefault(); done((await save(values(form, form.dataset.med))).error); };
    form.querySelector("[data-remove]").onclick = async () =>
      done((await supabaseClient.from("inventario").delete().eq("farmacia_id", id).eq("medicamento_id", form.dataset.med)).error);
  });
}

// Nenhum pedido deixa a página presa em "A carregar…"
const fail = (error) => {
  say("Não foi possível carregar: " + (error?.message || "erro desconhecido"));
  $("#content").innerHTML = '<button class="btn" onclick="location.reload()">Tentar novamente</button>';
};
const within = (request, ms = 15000) => Promise.race([request,
  new Promise((_, reject) => setTimeout(() => reject(new Error("o servidor não respondeu a tempo")), ms))]);

async function load() {
  const { data, error } = await within(supabaseClient.from("farmacias")
    .select("id, nome, estado, documentos_farmacia(tipo)").eq("criada_por", user.id));
  if (error) return fail(error);
  if (!data.length) return registerForm();
  const states = { pendente: "A aguardar aprovação", aprovada: "Aprovada", rejeitada: "Rejeitada" };
  say("Envie a licença e o NIF para a verificação (PDF, JPG ou PNG, até 5 MB).");
  $("#content").innerHTML = data.map((f) => `<div class="card">
    <h2>${esc(f.nome)}</h2><span class="tag">${states[f.estado]}</span>
    <p>Documentos enviados: ${f.documentos_farmacia.map((d) => esc(d.tipo)).join(", ") || "nenhum"}</p>
    <form data-id="${f.id}">
      <label>Tipo<select name="tipo"><option>Licença</option><option>NIF</option><option>Outro</option></select></label>
      <label>Ficheiro<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required></label>
      <button class="btn">Enviar documento</button></form>
    <div data-docs="${f.id}"></div>
    ${f.estado === "aprovada" ? `<div data-stock="${f.id}"></div>` : ""}</div>`).join("");
  document.querySelectorAll("form[data-id]").forEach((form) => (form.onsubmit = upload));
  document.querySelectorAll("[data-stock]").forEach(showStock);
  document.querySelectorAll("[data-docs]").forEach(showDocs);
}

async function upload(e) {
  e.preventDefault();
  const form = e.target, file = form.file.files[0], id = form.dataset.id;
  if (file.size > 5 * 1024 * 1024) return say("O ficheiro tem mais de 5 MB.");
  e.submitter.disabled = true;
  say("A enviar…");
  const path = `${id}/${Date.now()}.${file.name.split(".").pop().toLowerCase()}`;
  let { error } = await supabaseClient.storage.from("documentos").upload(path, file);
  if (!error) ({ error } = await supabaseClient.from("documentos_farmacia").insert({ farmacia_id: id, tipo: form.tipo.value, caminho: path }));
  if (error) { e.submitter.disabled = false; return say("Não foi possível enviar: " + error.message); }
  load();
}

(async () => {
  try {
    user = await within(sessionUser());
    await load();
  } catch (error) {
    fail(error);
  }
})();