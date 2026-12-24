/** Slow-moving colour behind the public page. Purely decorative. */
export function AmbientBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
      <div className="ambient-orb -right-40 -top-40 [--orb:rgba(99,102,241,0.28)]" />
      <div className="ambient-orb -left-52 top-1/4 [--orb:rgba(6,182,212,0.2)] [animation-delay:-8s]" />
      <div className="ambient-orb left-1/3 top-2/3 [--orb:rgba(139,92,246,0.18)] [animation-delay:-16s]" />
    </div>
  );
}
