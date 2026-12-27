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
    <button class="btn">Registar farmácia</button></form>`;
  const form = $("#reg");
  $("#gps").onclick = () => !navigator.geolocation ? say("O navegador não suporta GPS. Escreva as coordenadas.") : navigator.geolocation.getCurrentPosition(({ coords }) => {
    form.latitude.value = coords.latitude.toFixed(6);
    form.longitude.value = coords.longitude.toFixed(6);
  }, () => say("Não foi possível obter o GPS. Escreva as coordenadas."));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = e.submitter;
    const values = Object.fromEntries(new FormData(form));
    if (+values.abre >= +values.fecha) return say("A hora de fecho tem de ser depois da abertura.");
    button.disabled = true;
    values.faz_entrega = form.faz_entrega.checked;
    const { error } = await supabaseClient.from("farmacias").insert(values);
    if (error) { button.disabled = false; return say("Não foi possível registar: " + error.message); }
    load();
  };
}

// Nenhum pedido deixa a página presa em "A carregar…"
const fail = (error) => {
  say("Não foi possível carregar: " + (error?.message || "erro desconhecido"));
  $("#content").innerHTML = '<button class="btn" onclick="location.reload()">Tentar novamente</button>';
};
const within = (request) => Promise.race([request,
  new Promise((_, reject) => setTimeout(() => reject(new Error("o servidor não respondeu em 15 segundos")), 15000))]);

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
      <button class="btn">Enviar documento</button></form></div>`).join("");
  document.querySelectorAll("form[data-id]").forEach((form) => (form.onsubmit = upload));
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