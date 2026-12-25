import type { KnowledgeSkill } from "@/lib/knowledge";
import { lineAnchor } from "@/lib/marks";

/** Skills are a sentence, not a wall of tags: the order is the owner's. */
export function SkillList({ skills }: { skills: KnowledgeSkill[] }) {
  return (
    <ul className="max-w-[46rem] text-[1.375rem] leading-[1.5]">
      {skills.map(({ name }, index) => (
        <li key={name} id={lineAnchor({ kind: "skill", id: String(index + 1) })} className="inline">
          <span data-kind="skill" className="mark mark-target">
            {name}
          </span>
          {index < skills.length - 1 ? ", " : "."}
        </li>
      ))}
    </ul>
  );
}
