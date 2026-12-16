export const CATEGORIES = {
  Alimentación:  { color: "#34c38f", icon: "🍎" },
  Hogar:         { color: "#5b8def", icon: "🏠" },
  Facturas:      { color: "#f5a524", icon: "🧾" },
  Suscripciones: { color: "#8fbf3f", icon: "📺" },
  Ocio:          { color: "#a66cff", icon: "🎬" },
  Coche:         { color: "#ef5b5b", icon: "🚗" },
  Salud:         { color: "#22c1d6", icon: "💊" },
  Animales:      { color: "#ff8a4c", icon: "🐾" },
  Ropa:          { color: "#ec5fa7", icon: "👕" },
  Otros:         { color: "#9aa3b2", icon: "📦" },
};

// Categorías antiguas que ya no existen cuentan como "Otros"
export const catOf = (x) => (CATEGORIES[x.category] ? x.category : "Otros");

// Pagado desde la cuenta conjunta
export const JOINT = "joint";

export const payerName = (uid, members) =>
  uid === JOINT ? "🏦 Cuenta conjunta" : members.find((m) => m.uid === uid)?.name || "Antiguo miembro";