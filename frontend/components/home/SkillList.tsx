import type { KnowledgeSkill } from "@/lib/knowledge";
import { lineAnchor } from "@/lib/marks";

/** Skills are a sentence, not a wall of tags: the order is the owner's. */
export function SkillList({ skills }: { skills: KnowledgeSkill[] }) {
  return (
    <ul className="q-3 max-w-[24em] !leading-[1.3] [text-wrap:pretty]">
      {skills.map(({ name }, index) => (
        <li key={name} id={lineAnchor({ kind: "skill", id: String(index + 1) })} className="inline">
          <span className="mark mark-target">
            {name}
          </span>
          {index < skills.length - 1 ? ", " : "."}
        </li>
      ))}
    </ul>
  );
}
