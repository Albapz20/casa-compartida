import { useState } from "react";
import { deleteField, doc, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import FamilyIcon from "./FamilyIcon";
import { squareImage } from "./image";

const EMOJIS = [
  "🔒", "⭐", "❤️", "🌿", "🌻", "🌈", "🔥", "🚀", "🎮", "🎨", "🎵", "☕",
  "🍕", "⚽", "🦊", "🐶", "🐱", "🌴", "🏖️", "📚", "💼", "🧘", "✈️", "🎧",
];

export default function IconPicker({ family, defaultIcon = "🔒" }) {
  const ref = doc(db, "families", family.id);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const current = family.icon || defaultIcon;

  const flash = (t) => {
    setMsg(t);
    setTimeout(() => setMsg(""), 2500);
  };

  const setEmoji = (icon) => updateDoc(ref, { icon, photo: deleteField() });

  const setPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      await updateDoc(ref, { photo: await squareImage(file) });
      flash("Foto actualizada ✅");
    } catch {
      flash("No se pudo procesar la imagen.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="icon-edit">
      <FamilyIcon space={family} size={64} />
      <div className="grow">
        <div className="icon-grid">
          {EMOJIS.map((em) => (
            <button key={em} className={!family.photo && current === em ? "on" : ""} onClick={() => setEmoji(em)}>
              {em}
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: "0.6rem", marginBottom: 0 }}>
          <label className="btn">
            Subir foto
            <input type="file" accept="image/*" hidden onChange={setPhoto} />
          </label>
          {family.photo && <button onClick={() => updateDoc(ref, { photo: deleteField() })}>Quitar foto</button>}
          {busy && <span className="muted">Procesando…</span>}
          {msg && <span className="muted">{msg}</span>}
        </div>
      </div>
    </div>
  );
}