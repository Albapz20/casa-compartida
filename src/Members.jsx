import { useState } from "react";
import { arrayRemove, deleteField, doc, updateDoc, writeBatch } from "firebase/firestore";
import { updateProfile } from "firebase/auth";
import { auth, db } from "./firebase";
import { useCollection } from "./hooks";
import FamilyIcon from "./FamilyIcon";
import { squareImage } from "./image";
import { ensureInvite, inviteLink, renewInvite } from "./invites";

const EMOJIS = [
  "🏠", "🏡", "🏢", "🏰", "⛺", "🌴", "🏖️", "👨‍👩‍👧", "🐶", "🐱", "🌿", "🌻",
  "⭐", "❤️", "🔥", "🌈", "🚀", "🎮", "🍕", "☕", "🎨", "🎵", "⚽", "🦊",
];

export default function Members({ family, members, user, ownerId }) {
  const tasks = useCollection(family.id, "tasks");
  const isOwner = ownerId === user.uid;
  const famRef = doc(db, "families", family.id);
  const me = members.find((m) => m.uid === user.uid);

  const [famName, setFamName] = useState(family.name);
  const [myName, setMyName] = useState(me?.name || "");
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const link = family.inviteCode ? inviteLink(family.inviteCode) : "";

  const flash = (t) => {
    setMsg(t);
    setTimeout(() => setMsg(""), 2500);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const generate = async () => {
    await ensureInvite(family);
  };

  const renew = async () => {
    if (!window.confirm("Se creará un enlace nuevo y el anterior dejará de funcionar. ¿Continuar?")) return;
    await renewInvite(family);
    flash("Enlace renovado ✅ El anterior ya no sirve.");
  };

  const renameFamily = async (e) => {
    e.preventDefault();
    await updateDoc(famRef, { name: famName.trim() });
    flash("Nombre de la familia actualizado ✅");
  };

  const renameMe = async (e) => {
    e.preventDefault();
    const n = myName.trim();
    if (!n) return;
    await updateDoc(famRef, { [`memberNames.${user.uid}`]: n });
    await updateProfile(auth.currentUser, { displayName: n });
    flash("Tu nombre se ha actualizado ✅");
  };

  const setEmoji = (icon) => updateDoc(famRef, { icon, photo: deleteField() });

  const setPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      await updateDoc(famRef, { photo: await squareImage(file) });
      flash("Foto actualizada ✅");
    } catch {
      flash("No se pudo procesar la imagen.");
    } finally {
      setBusy(false);
    }
  };

  // Deja sin asignar las tareas de alguien que se va
  const unassign = async (uid) => {
    const mine = tasks.filter((t) => t.assignedTo === uid);
    if (!mine.length) return;
    const batch = writeBatch(db);
    mine.forEach((t) => batch.update(doc(db, "families", family.id, "tasks", t.id), { assignedTo: "" }));
    await batch.commit();
  };

  const kick = async (m) => {
    if (!window.confirm(`¿Expulsar a ${m.name} de la unidad familiar?`)) return;
    await unassign(m.uid);
    await updateDoc(famRef, {
      members: arrayRemove(m.uid),
      [`memberNames.${m.uid}`]: deleteField(),
    });
    if (window.confirm("¿Renovar también el enlace de invitación para que no pueda volver a entrar con el antiguo?")) {
      await renewInvite(family);
    }
  };

  const makeOwner = async (m) => {
    if (!window.confirm(`¿Hacer administrador a ${m.name}? Dejarás de serlo tú.`)) return;
    await updateDoc(famRef, { ownerId: m.uid });
  };

  const leave = async () => {
    const alone = family.members.length === 1;
    const text = alone
      ? "Eres el único miembro. Si sales, nadie podrá acceder a los datos de esta unidad. ¿Salir?"
      : "¿Seguro que quieres salir de la unidad familiar?";
    if (!window.confirm(text)) return;

    await unassign(user.uid);
    const upd = {
      members: arrayRemove(user.uid),
      [`memberNames.${user.uid}`]: deleteField(),
    };
    if (isOwner && !alone) upd.ownerId = family.members.find((u) => u !== user.uid);
    await updateDoc(famRef, upd);
  };

  return (
    <section>
      {msg && <p className="info">{msg}</p>}

      <h3 className="section-title">Invitar a alguien</h3>
      {link ? (
        <>
          <div className="row">
            <input readOnly value={link} onFocus={(e) => e.target.select()} />
            <button className="primary" onClick={copy}>{copied ? "✅ Copiado" : "Copiar"}</button>
            <button onClick={renew} title="Crear un enlace nuevo y anular el anterior">🔄 Renovar</button>
          </div>
          <p className="muted">Quien tenga este enlace puede unirse. Si lo ha visto quien no debe, renuévalo.</p>
        </>
      ) : (
        <button className="primary" onClick={generate}>Generar enlace de invitación</button>
      )}

      <h3 className="section-title">Miembros ({members.length})</h3>
      <ul className="list">
        {members.map((m) => (
          <li key={m.uid}>
            <span className="cat-icon" style={{ background: "rgba(91,108,255,.12)" }}>
              {m.name.charAt(0).toUpperCase()}
            </span>
            <span className="grow">
              {m.name}
              {m.uid === user.uid && <small className="muted"> (tú)</small>}{" "}
              {m.uid === ownerId && <span className="badge">👑 Admin</span>}
            </span>
            {isOwner && m.uid !== user.uid && (
              <>
                <button onClick={() => makeOwner(m)} title="Hacer administrador">👑</button>
                <button onClick={() => kick(m)} title="Expulsar">Expulsar</button>
              </>
            )}
          </li>
        ))}
      </ul>

      <h3 className="section-title">Mi nombre</h3>
      <form className="row" onSubmit={renameMe}>
        <input value={myName} onChange={(e) => setMyName(e.target.value)} required />
        <button className="primary">Guardar</button>
      </form>

      {isOwner && (
        <>
          <h3 className="section-title">Nombre de la unidad familiar</h3>
          <form className="row" onSubmit={renameFamily}>
            <input value={famName} onChange={(e) => setFamName(e.target.value)} required />
            <button className="primary">Guardar</button>
          </form>

          <h3 className="section-title">Icono de la unidad</h3>
          <div className="icon-edit">
            <FamilyIcon space={family} size={64} />
            <div className="grow">
              <div className="icon-grid">
                {EMOJIS.map((em) => (
                  <button key={em} className={!family.photo && (family.icon || "🏠") === em ? "on" : ""} onClick={() => setEmoji(em)}>
                    {em}
                  </button>
                ))}
              </div>
              <div className="row" style={{ marginTop: "0.6rem", marginBottom: 0 }}>
                <label className="btn">
                  🖼️ Subir foto
                  <input type="file" accept="image/*" hidden onChange={setPhoto} />
                </label>
                {family.photo && (
                  <button onClick={() => updateDoc(famRef, { photo: deleteField() })}>Quitar foto</button>
                )}
                {busy && <span className="muted">Procesando…</span>}
              </div>
            </div>
          </div>
        </>
      )}

      <hr />
      <button onClick={leave} style={{ color: "var(--danger)" }}>🚪 Salir de la unidad familiar</button>
    </section>
  );
}