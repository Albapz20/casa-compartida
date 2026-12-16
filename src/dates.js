// Fecha local en formato YYYY-MM-DD 
export const iso = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Mes actual en formato YYYY-MM
export const currentMonth = () => iso().slice(0, 7);

// Suma o resta meses a un "YYYY-MM"
export const shiftMonth = (m, delta) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

// "2026-12" -> "diciembre de 2026"
export const monthLong = (m) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
};

// "2026-12" -> "dic"
export const monthShort = (m) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString("es-ES", { month: "short" }).replace(".", "");
};

// Fecha de un día concreto dentro de un mes "YYYY-MM" (si el mes no tiene ese día, usa el último)
export const dateInMonth = (m, day) => {
  const [y, mo] = m.split("-").map(Number);
  const last = new Date(y, mo, 0).getDate();
  return `${m}-${String(Math.min(day, last)).padStart(2, "0")}`;
};