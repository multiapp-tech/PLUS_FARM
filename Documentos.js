// Área "Documentação e Licenciamento" da farmácia (requer etapa2b_documentos.sql)
const STATES = { rascunho: "Rascunho", aguardando_documentos: "Aguardando documentos", em_analise: "Em análise pela +Farm",
  aguardando_encaminhamento: "Aguardando encaminhamento à ARMED", encaminhado: "Encaminhado à ARMED", analise_armed: "Em análise pela ARMED",
  aprovado: "Aprovado", rejeitado: "Rejeitado", incompleta: "Documentação incompleta" };
const KINDS = { legal: "Exigido por lei", plataforma: "Exigido pela +Farm", complementar: "Complementar" };
const input = (row, name, label, type = "text") => `<label>${label}<input name="${name}" type="${type}" value="${esc(row?.[name])}"></label>`;

async function showDocs(box) {
  const id = box.dataset.docs, db = supabaseClient;
  const mine = (t) => db.from(t).select("*").eq("farmacia_id", id);
  const all = await Promise.all([db.from("tipos_documento").select("*"), mine("farmacia_legal"), mine("responsaveis"),
    mine("documentos_farmacia"), mine("processos"), mine("historico").order("criado_em", { ascending: false }).limit(5)]);
  if (all.some((r) => r.error)) return (box.innerHTML = `<p>Documentação indisponível: ${esc(all.find((r) => r.error).error.message)}</p>`);
  const [types, [legal], people, docs, [process], log] = all.map((r) => r.data);
  const person = (role) => people.find((p) => p.papel === role);
  const doc = (code) => docs.filter((d) => d.codigo === code).sort((a, b) => b.enviado_em.localeCompare(a.enviado_em))[0];
  const personForm = (role, title, extra) => `<details><summary>${title}</summary><form data-save="responsaveis" data-role="${role}">
    ${input(person(role), "nome", "Nome completo")}${input(person(role), "bi", "Número do BI")}${extra}
    ${input(person(role), "telefone", "Telefone", "tel")}${input(person(role), "email", "Email", "email")}<button class="btn">Guardar</button></form></details>`;
  const done = [legal?.nif, person("proprietario")?.nome, person("director_tecnico")?.nome,
    types.filter((t) => t.exigencia !== "complementar").every((t) => doc(t.codigo) && doc(t.codigo).estado !== "rejeitado")].filter(Boolean).length;

  box.closest(".card").querySelectorAll("form[data-id]").forEach((f) => (f.hidden = true)); // substitui o envio simples
  box.innerHTML = `<h3>Documentação e Licenciamento</h3>
    <p>Estado: <b>${STATES[process?.estado || "rascunho"]}</b>. ${esc(process?.observacao)}<br>A análise da +Farm não é uma licença nem uma autorização oficial.</p>
    <progress max="4" value="${done}" style="width:100%"></progress><p>${done} de 4 etapas preenchidas. Pode guardar e continuar depois.</p>
    <details><summary>1. Dados da farmácia</summary><form data-save="farmacia_legal">${input(legal, "razao_social", "Razão social")}${input(legal, "nif", "NIF")}${input(legal, "email", "Email institucional", "email")}<button class="btn">Guardar</button></form></details>
    ${personForm("proprietario", "2. Proprietário", input(person("proprietario"), "data_nascimento", "Data de nascimento", "date"))}
    ${personForm("director_tecnico", "3. Director Técnico", input(person("director_tecnico"), "cedula_profissional", "N.º profissional (se aplicável)"))}
    <details><summary>4. Documentos (PDF, JPG ou PNG)</summary>${types.map((t) => {
      const d = doc(t.codigo);
      return `<label><b>${esc(t.nome)}</b><br><span class="tag">${KINDS[t.exigencia]}</span> ${d ? `✓ ${d.estado} ${esc(d.observacao)}` : "em falta"}
        <input type="file" accept=".pdf,.jpg,.jpeg,.png" data-code="${t.codigo}" data-name="${esc(t.nome)}" data-max="${t.max_mb}"></label>`;
    }).join("")}</details>
    <form data-submit><label class="check"><input type="checkbox" required style="width:auto"> Autorizo a +Farm a analisar estes dados e documentos e a encaminhá-los à ARMED.</label><button class="btn">Submeter para análise</button></form>
    <p>${log.map((h) => `${new Date(h.criado_em).toLocaleString("pt-PT")}: ${esc(h.accao)} ${esc(h.detalhe)}`).join("<br>")}</p>`;

  const finish = async (error, message) => {
    if (error) return say("Erro: " + error.message);
    const open = [...box.querySelectorAll("details")].map((d) => d.open);
    await showDocs(box);
    box.querySelectorAll("details").forEach((d, i) => (d.open = open[i]));
    say(message);
  };
  box.querySelectorAll("[data-save]").forEach((form) => (form.onsubmit = async (e) => {
    e.preventDefault();
    const row = { farmacia_id: id, ...Object.fromEntries(new FormData(form)) };
    if (form.dataset.role) row.papel = form.dataset.role;
    if (row.data_nascimento === "") row.data_nascimento = null;
    finish((await db.from(form.dataset.save).upsert(row)).error, "Guardado.");
  }));
  box.querySelectorAll("[data-code]").forEach((field) => (field.onchange = async () => {
    const file = field.files[0];
    if (!file) return;
    if (file.size > field.dataset.max * 1024 * 1024) return say(`O ficheiro tem mais de ${field.dataset.max} MB.`);
    say("A enviar…");
    const path = `${id}/${field.dataset.code}-${Date.now()}.${file.name.split(".").pop().toLowerCase()}`;
    let { error } = await db.storage.from("documentos").upload(path, file);
    if (!error) ({ error } = await db.from("documentos_farmacia").insert({ farmacia_id: id, codigo: field.dataset.code, tipo: field.dataset.name, caminho: path }));
    finish(error, "Documento recebido: " + field.dataset.name);
  }));
  box.querySelector("[data-submit]").onsubmit = async (e) => {
    e.preventDefault();
    finish((await db.rpc("submeter_processo", { f: id, consentimento: true })).error, "Processo submetido para análise.");
  };
}