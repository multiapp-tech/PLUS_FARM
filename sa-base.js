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

(async () => {
  const toLogin = () => location.replace("login.html");
  try {
    const { data } = await supabaseClient.auth.getSession();
    if (!data.session) return toLogin();
    const { data: isAdmin, error } = await supabaseClient.rpc("is_admin");
    if (error || isAdmin !== true) return location.replace("index.html");
  } catch {
    return toLogin();
  }
  $("#menu").innerHTML = Object.entries(SECTIONS).map(([id, name]) => `<a href="#${id}">${name}</a>`).join("") +
    '<button id="logout">Terminar sessão</button>';
  $("#toggle").onclick = () => $("#menu").classList.toggle("open");
  $("#logout").onclick = async () => { await supabaseClient.auth.signOut(); toLogin(); };
  addEventListener("hashchange", route);
  document.body.hidden = false;
  route();
})();
