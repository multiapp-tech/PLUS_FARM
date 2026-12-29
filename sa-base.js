// Acesso exclusivo, menu e navegação. A segurança real está nas políticas RLS.
const $ = (s) => document.querySelector(s);
const say = (text) => ($("#message").textContent = text);
const views = {}; // cada módulo regista a sua secção: views.id = função
const SECTIONS = { dashboard: "Dashboard", clientes: "Clientes", farmacias: "Farmácias", documentos: "Documentos", utilizadores: "Utilizadores",
  encomendas: "Encomendas", pagamentos: "Pagamentos", entregadores: "Entregadores", notificacoes: "Notificações",
  historico: "Histórico de actividades", configuracoes: "Configurações" };

function route() {
  const id = SECTIONS[location.hash.slice(1)] ? location.hash.slice(1) : "dashboard";
  $("#title").textContent = SECTIONS[id];
  $("#content").innerHTML = "";
  say("");
  document.querySelectorAll("#menu a").forEach((a) => a.classList.toggle("on", a.hash === "#" + id));
  $("#menu").classList.remove("open");
  views[id] ? views[id]() : say("Esta secção chega num dos próximos módulos.");
}

// Aprovação de farmácias e documentos continua disponível a partir do painel
views.farmacias = views.documentos = () => ($("#content").innerHTML = '<a class="btn" href="aprovacoes.html">Abrir aprovação de farmácias e documentos</a>');

const problem = (text) => { // mostra o erro em vez de um ecrã vazio
  document.body.hidden = false;
  say(text);
};

(async () => {
  const toLogin = () => location.replace("login.html");
  if (typeof supabaseClient === "undefined") return problem("Sem ligação ao Supabase. Confirme supabase.js e a Internet.");
  try {
    const { data } = await supabaseClient.auth.getSession();
    if (!data.session) return toLogin();
    const { data: isAdmin, error } = await supabaseClient.rpc("is_admin");
    if (error) return problem("Não foi possível confirmar a permissão: " + error.message);
    if (isAdmin !== true) return location.replace("index.html");
  } catch (error) {
    return problem("Erro ao abrir o painel: " + error.message);
  }
  $("#menu").innerHTML = Object.entries(SECTIONS).map(([id, name]) => `<a href="#${id}">${name}</a>`).join("") +
    '<button id="logout">Terminar sessão</button>';
  $("#toggle").onclick = () => $("#menu").classList.toggle("open");
  $("#logout").onclick = async () => { await supabaseClient.auth.signOut(); toLogin(); };
  addEventListener("hashchange", route);
  document.body.hidden = false;
  route();
})();
