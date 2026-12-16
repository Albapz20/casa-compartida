import { useState } from "react";
import { addDoc, arrayUnion, collection, doc, getDoc, serverTimestamp, updateDoc } from "firebase/firestore";
import { signOut } from "firebase/auth";
import { auth, db } from "./firebase";

export default function Setup({ user, spaces, onDone, onBack }) {
  const params = new URLSearchParams(window.location.search);
  const [code, setCode] = useState(params.get("join") || "");
  const [familyName, setFamilyName] = useState("");
  const [error, setError] = useState("");

  const myName = user.displayName || user.email.split("@")[0];
  const clearUrl = () => window.history.replaceState({}, "", window.location.pathname);

  const create = async (e) => {
    e.preventDefault();
    const ref = await addDoc(collection(db, "families"), {
      name: familyName.trim(),
      ownerId: user.uid,
      members: [user.uid],
      memberNames: { [user.uid]: myName },
      createdAt: serverTimestamp(),
    });
    clearUrl();
    onDone(ref.id);
  };

  const join = async (e) => {
    e.preventDefault();
    setError("");
    try {
      let c = code.trim();
      try {
        const fromUrl = new URL(c).searchParams.get("join");
        if (fromUrl) c = fromUrl;
      } catch {
        // no era un enlace: se usa como código
      }
      c = c.toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!c) return setError("Código o enlace no válido.");

      const inv = await getDoc(doc(db, "invites", c));
      if (!inv.exists()) return setError("Código no válido o renovado. Pide un enlace nuevo.");

      const familyId = inv.data().familyId;
      if (!spaces.some((s) => s.id === familyId)) {
        await updateDoc(doc(db, "families", familyId), {
          members: arrayUnion(user.uid),
          [`memberNames.${user.uid}`]: myName,
          joinedWith: c,
        });
      }
      clearUrl();
      onDone(familyId);
    } catch {
      setError("No se pudo unir a la unidad familiar.");
    }
  };

  const back = () => {
    clearUrl();
    onBack();
  };

  return (
    <div className="card narrow">
      <h2>Hola, {myName} 👋</h2>

      <h3>Unirme a una unidad familiar</h3>
      <form onSubmit={join}>
        <input placeholder="Código o enlace de invitación" value={code} onChange={(e) => setCode(e.target.value)} required />
        {error && <p className="error">{error}</p>}
        <button className="primary">Unirme</button>
      </form>

      <hr />

      <h3>Crear una nueva</h3>
      <form onSubmit={create}>
        <input placeholder="Nombre (ej. Familia García)" value={familyName} onChange={(e) => setFamilyName(e.target.value)} required />
        <button className="primary">Crear unidad familiar</button>
      </form>

      <hr />
      <button onClick={back}>🔒 Ahora no, ir a mi espacio personal</button>
      <button className="link" onClick={() => signOut(auth)}>Cerrar sesión</button>
    </div>
  );
}