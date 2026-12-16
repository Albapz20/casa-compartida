import { useState } from "react";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { auth } from "./firebase";

export default function Auth() {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      if (mode === "register") {
        const cred = await createUserWithEmailAndPassword(auth, email, pass);
        await updateProfile(cred.user, { displayName: name || email.split("@")[0] });
      } else {
        await signInWithEmailAndPassword(auth, email, pass);
      }
    } catch (err) {
      setError(err.message.replace("Firebase: ", ""));
    }
  };

  const joining = new URLSearchParams(window.location.search).get("join");

  return (
    <div className="card narrow">
      <h1>🏠 Casa Compartida</h1>
      {joining && <p className="info">Te han invitado a una unidad familiar. Entra o regístrate para unirte.</p>}
      <form onSubmit={submit}>
        {mode === "register" && (
          <input placeholder="Tu nombre" value={name} onChange={(e) => setName(e.target.value)} required />
        )}
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Contraseña (mín. 6)" value={pass} onChange={(e) => setPass(e.target.value)} required minLength={6} />
        {error && <p className="error">{error}</p>}
        <button className="primary">{mode === "login" ? "Entrar" : "Crear cuenta"}</button>
      </form>
      <button className="link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
        {mode === "login" ? "¿No tienes cuenta? Regístrate" : "¿Ya tienes cuenta? Entra"}
      </button>
    </div>
  );
}