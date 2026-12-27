// Aprovação e rejeição de farmácias (só administrador; a base de dados confirma a permissão)
async function load() {
  const { data, error } = await supabaseClient.from("farmacias")
    .select("*, documentos_farmacia(tipo, caminho)").order("criada_em", { ascending: false });
  if (error) return say("Erro: " + error.message);
  say(data.length ? `${data.length} farmácia(s) registada(s).` : "Ainda não há farmácias registadas.");
  const cards = await Promise.all(data.map(async (f) => {
    const docs = await Promise.all(f.documentos_farmacia.map(async (d) => {
      const { data: link } = await supabaseClient.storage.from("documentos").createSignedUrl(d.caminho, 600);
      return link ? `<a class="link" href="${esc(link.signedUrl)}" target="_blank" rel="noopener">${esc(d.tipo)}</a>` : esc(d.tipo);
    }));
    return `<div class="card"><h2>${esc(f.nome)}</h2><span class="tag">${esc(f.estado)}</span>
      <p>${esc(f.endereco)}, ${esc(f.bairro)}, ${esc(f.municipio)}<br>${esc(f.telefone)} · ${f.latitude}, ${f.longitude}</p>
      <p>Documentos: ${docs.join(" · ") || "nenhum"}</p>
      <div class="row"><button class="btn" data-id="${f.id}" data-state="aprovada">Aprovar</button>
      <button class="btn ghost" data-id="${f.id}" data-state="rejeitada">Rejeitar</button></div><h3>Validação de Farmácias</h3><div data-val="${f.id}"></div></div>`;
  }));
  $("#content").innerHTML = cards.join("");
  document.querySelectorAll("[data-val]").forEach(showValidation);
}

$("#content").onclick = async (e) => {
  const { id, state } = e.target.dataset;
  if (!id) return;
  e.target.disabled = true;
  const { error } = await supabaseClient.rpc("decidir_farmacia", { f: id, decisao: state });
  if (error) { e.target.disabled = false; return say("Erro: " + error.message); }
  load();
};

sessionUser().then((u) => (u.tipo === "admin" ? (showConfig(), load()) : say("Esta página é só para administradores.")));