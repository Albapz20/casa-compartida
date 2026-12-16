import { useState } from "react";
import Members from "./Members";
import IconPicker from "./IconPicker";
import { applyTheme, getTheme } from "./theme";
import { askPermission, canNotify, showLocal } from "./notify";
import { deleteAccount } from "./deleteAccount";

const OPTIONS = [
  ["light", "☀️", "Claro", "Fondo blanco y tonos pastel"],
  ["dark", "🌙", "Oscuro", "Más descansado de noche"],
  ["auto", "🖥️", "Automático", "Sigue tu dispositivo"],
];

function NotifSettings() {
  const [perm, setPerm] = useState(canNotify() ? Notification.permission : "unsupported");

  const enable = async () => {
    setPerm(await askPermission());
  };

  return (
    <>
      <h3 className="section-title">Notificaciones</h3>
      {perm === "unsupported" && (
        <p className="muted">Este navegador no admite avisos. En iPhone hay que añadir la app a la pantalla de inicio.</p>
      )}
      {perm === "default" && <button className="primary" onClick={enable}>Activar avisos en este dispositivo</button>}
      {perm === "denied" && <p className="muted">Los avisos están bloqueados. Actívalos en los ajustes del navegador para este sitio.</p>}
      {perm === "granted" && (
        <div className="row">
          <span>Avisos activados ✅</span>
          <button onClick={() => showLocal("Casa Compartida", "Así se verán tus avisos.")}>Enviar prueba</button>
        </div>
      )}
      <p className="muted">
        Recibirás un aviso cuando te asignen una tarea o se añada un evento. Por ahora llegan con la app abierta; la campana 🔔 guarda todos.
      </p>
    </>
  );
}

function DeleteAccount({ user, spaces }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const shared = spaces.filter((s) => !s.personal);
  const alone = shared.filter((s) => s.members.length === 1);
  const others = shared.filter((s) => s.members.length > 1);

  const run = async (e) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await deleteAccount(user, spaces, password);
    } catch (error) {
      const wrong = ["auth/wrong-password", "auth/invalid-credential", "auth/invalid-login-credentials"].includes(error.code);
      const msg = wrong ? "La contraseña no es correcta." : "No se pudo eliminar la cuenta. Inténtalo de nuevo.";
      setErr(msg);
      if (!wrong) alert(msg);
      setBusy(false);
    }
  };

  return (
    <>
      <hr />
      <h3 className="section-title" style={{ marginTop: 0 }}>Eliminar mi cuenta</h3>
      {!open ? (
        <button onClick={() => setOpen(true)} style={{ color: "var(--danger)" }}>Eliminar mi cuenta y mis datos…</button>
      ) : (
        <form className="danger" onSubmit={run}>
          <p style={{ marginTop: 0 }}><b>Esto no se puede deshacer.</b> Se borrará:</p>
          <ul className="muted">
            <li>Tu cuenta de acceso.</li>
            <li>Todo tu espacio personal: gastos, ingresos, ahorros, deseos, notas y calendario.</li>
            {alone.length > 0 && <li>Las unidades donde eres el único miembro: {alone.map((s) => s.name).join(", ")}.</li>}
            {others.length > 0 && (
              <li>
                Saldrás de {others.map((s) => s.name).join(", ")}. Esas unidades siguen para los demás y lo que
                apuntaste en ellas (gastos, eventos…) se queda, sin tu nombre.
              </li>
            )}
          </ul>
          <input type="password" placeholder="Tu contraseña" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <input style={{ marginTop: "0.5rem" }} placeholder="Escribe ELIMINAR para confirmar" value={word} onChange={(e) => setWord(e.target.value)} required />
          {err && <p className="error">{err}</p>}
          <div className="row" style={{ marginTop: "0.7rem", marginBottom: 0 }}>
            <button type="button" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
            <button className="danger-btn" disabled={busy || word.trim().toUpperCase() !== "ELIMINAR" || !password}>
              {busy ? "Eliminando…" : "Eliminar definitivamente"}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

export default function Settings({ family, members, user, ownerId, spaces }) {
  const [theme, setTheme] = useState(getTheme());

  const pick = (t) => {
    setTheme(t);
    applyTheme(t);
  };

  return (
    <section>
      <h2 className="page-title">⚙️ Ajustes</h2>

      <h3 className="section-title" style={{ marginTop: 0 }}>Apariencia</h3>
      <div className="themes">
        {OPTIONS.map(([key, icon, name, desc]) => (
          <button key={key} className={"theme-opt" + (theme === key ? " on" : "")} onClick={() => pick(key)}>
            <span className="t-ico">{icon}</span>
            <b>{name}</b>
            <small>{desc}</small>
          </button>
        ))}
      </div>
      <p className="muted">Se guarda en este dispositivo.</p>

      <NotifSettings />

      {family.personal ? (
        <>
          <h3 className="section-title">Icono de mi espacio personal</h3>
          <IconPicker family={family} defaultIcon="🔒" />
        </>
      ) : (
        <Members family={family} members={members} user={user} ownerId={ownerId} />
      )}

      <DeleteAccount user={user} spaces={spaces} />
    </section>
  );
}