import { JOINT } from "./categories";

export default function PayerSelect({ value, onChange, members, prefix = "Pagó" }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} title="Quién paga">
      {members.map((m) => (
        <option key={m.uid} value={m.uid}>{prefix}: {m.name}</option>
      ))}
      {members.length > 1 && <option value={JOINT}>🏦 Cuenta conjunta</option>}
    </select>
  );
}