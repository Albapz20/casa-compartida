export const spaceLabel = (s) =>
  s.personal ? `${s.icon || "🔒"} Mi espacio personal` : `${s.icon || "🏠"} ${s.name}`;

export default function FamilyIcon({ space, size = 44 }) {
  if (space.photo) {
    return <img className="fam-img" src={space.photo} alt="" style={{ width: size, height: size }} />;
  }
  return (
    <span className="fam-emoji" style={{ width: size, height: size, fontSize: size * 0.58 }}>
      {space.icon || (space.personal ? "🔒" : "🏠")}
    </span>
  );
}