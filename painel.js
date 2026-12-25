// +Farm: base comum das páginas privadas (sessão, perfil e utilitários)
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const say = (text) => { $("#message").textContent = text; $("#message").scrollIntoView({ block: "nearest" }); };

async function sessionUser() {
  if (typeof supabaseClient === "undefined") { say("Sem ligação ao serviço. Verifique a Internet e recarregue."); return new Promise(() => {}); }
  const { data } = await supabaseClient.auth.getSession();
  if (!data.session) { location.replace("login.html"); return new Promise(() => {}); }
  const { data: profile, error } = await supabaseClient.from("perfis").select("tipo").eq("id", data.session.user.id).single();
  if (error) say("Não foi possível ler o perfil: " + error.message);
  return { ...data.session.user, tipo: profile?.tipo };
}