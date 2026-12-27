// "Validação de Farmácias": revisão de documentos e encaminhamento à ARMED
const PROCESS = { em_analise: "Em análise pela +Farm", aguardando_documentos: "Aguardando documentos", incompleta: "Documentação incompleta",
  analise_armed: "Em análise pela ARMED", aprovado: "Aprovado", rejeitado: "Rejeitado" };
const check = (error, then) => (error ? say("Erro: " + error.message) : then());

async function showConfig() {
  const { data, error } = await supabaseClient.from("configuracao").select("*").single();
  if (error) return;
  $("#content").insertAdjacentHTML("beforebegin", `<form id="config" class="card"><h3>Email oficial da ARMED</h3>
    <input name="email" type="email" value="${esc(data.email_armed)}" placeholder="Introduza o endereço confirmado pela ARMED">
    <label class="check"><input name="ok" type="checkbox" style="width:auto" ${data.canal_confirmado ? "checked" : ""}> A ARMED confirmou que aceita este canal</label>
    <button class="btn">Guardar</button></form>`);
  $("#config").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const { error } = await supabaseClient.from("configuracao").update({ email_armed: f.email.value, canal_confirmado: f.ok.checked }).eq("id", true);
    check(error, () => say("Configuração guardada."));
  };
}

async function showValidation(box) {
  const id = box.dataset.val, db = supabaseClient;
  const get = (t) => db.from(t).select("*").eq("farmacia_id", id);
  const all = await Promise.all([get("farmacia_legal"), get("responsaveis"), get("documentos_farmacia"), get("processos"), get("envios_armed"), get("historico")]);
  if (all.some((r) => r.error)) return (box.innerHTML = `<p>Validação indisponível: ${esc(all.find((r) => r.error).error.message)}</p>`);
  const [[legal], people, docs, [process], sends, log] = all.map((r) => r.data);
  box.innerHTML = `<p><b>Processo:</b> ${esc(process?.estado || "rascunho")}<br>${esc(legal?.razao_social)} · NIF ${esc(legal?.nif)} · ${esc(legal?.email)}<br>
    ${people.map((p) => `${p.papel === "proprietario" ? "Proprietário" : "Director Técnico"}: ${esc(p.nome)}, BI ${esc(p.bi)}, ${esc(p.telefone)}`).join("<br>")}</p>
    ${docs.map((d) => `<div class="row">${esc(d.tipo)} (${d.estado}) <button class="btn ghost" data-doc="${d.id}" data-as="aceite">Aceitar</button><button class="btn ghost" data-doc="${d.id}" data-as="rejeitado">Rejeitar</button></div>`).join("")}
    <label>Observações<input data-obs></label>
    <label>Estado<select data-state><option value="">Alterar estado…</option>${Object.entries(PROCESS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
    <button class="btn" data-prepare>Preparar email à ARMED</button>
    ${sends.map((s) => `<div class="card"><b>${s.estado === "preparado" ? "Por enviar" : "Envio: " + esc(s.estado)}</b> para ${esc(s.destinatario)}
      <textarea readonly rows="7" style="width:100%">${esc(s.corpo)}</textarea>
      ${s.estado === "preparado" ? `<a class="btn" href="mailto:${encodeURIComponent(s.destinatario)}?subject=${encodeURIComponent(s.assunto)}&body=${encodeURIComponent(s.corpo)}">Abrir no email (anexe os documentos)</a>
      <button class="btn ghost" data-sent="${s.id}">Confirmo que enviei</button>` : ""}</div>`).join("")}
    <p>${log.map((h) => `${new Date(h.criado_em).toLocaleString("pt-PT")}: ${esc(h.accao)} ${esc(h.detalhe)}`).join("<br>")}</p>`;
  const obs = () => box.querySelector("[data-obs]").value || null;
  const run = async (name, args) => check((await db.rpc(name, args)).error, () => showValidation(box).then(() => say("Actualizado.")));
  box.querySelectorAll("[data-doc]").forEach((b) => (b.onclick = () => run("avaliar_documento", { d: b.dataset.doc, decisao: b.dataset.as, obs: obs() })));
  box.querySelector("[data-state]").onchange = (e) => e.target.value && run("mudar_estado", { f: id, novo: e.target.value, obs: obs() });
  box.querySelector("[data-prepare]").onclick = () => run("preparar_envio", { f: id });
  box.querySelectorAll("[data-sent]").forEach((b) => (b.onclick = () => run("confirmar_envio_manual", { e: b.dataset.sent })));
}