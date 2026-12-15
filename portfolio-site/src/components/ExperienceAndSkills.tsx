import { ArrowUpRight } from 'lucide-react';
import { CORE_SKILLS, EXPERIENCE, PROFILE } from '../data/portfolioData';

interface ExperienceAndSkillsProps {
  selectedSkill: string | null;
  onSelectSkill: (skillName: string | null) => void;
}

export function ExperienceAndSkills({
  selectedSkill,
  onSelectSkill,
}: ExperienceAndSkillsProps) {
  return (
    <section id="experience" className="scroll-mt-16 border-b border-[#D5DEE9] neo-canvas">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Career Timeline */}
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold text-[#1D4ED8]">05. Experience &amp; Technical Leadership</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A]">
              Hands-on studio leadership &amp; shipping history
            </h2>
            <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-[#334155]">
              {PROFILE.about}
            </p>

            <div className="mt-8 space-y-5">
              {EXPERIENCE.map((role) => (
                <article
                  key={`${role.company}-${role.when}`}
                  className="neo-card rounded-2xl p-6"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-[#0F172A]">
                      {role.title}
                    </h3>
                    <span className="font-mono text-xs font-medium text-[#475569] tabular-nums">
                      {role.when}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-[#1D4ED8]">{role.company}</p>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#334155]">{role.summary}</p>
                  <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-[#334155]">
                    {role.highlights.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span className="text-[#64748B]" aria-hidden="true">
                          –
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3.5 border-t border-[#D5DEE9] pt-2.5 font-mono text-[11px] text-[#475569]">
                    Titles &amp; Systems: {role.projects.join(' · ')}
                  </p>
                </article>
              ))}
            </div>

            <div className="neo-raised mt-6 rounded-2xl p-5">
              <p className="text-xs font-semibold text-[#1D4ED8]">Education &amp; Languages</p>
              <p className="mt-1.5 font-display text-base font-bold text-[#0F172A]">
                {PROFILE.degree}
              </p>
              <p className="mt-0.5 text-xs text-[#334155]">{PROFILE.college}</p>
              <p className="mt-2 text-xs text-[#475569]">
                Languages: {PROFILE.languages.join(' · ')}
              </p>
            </div>
          </div>

          {/* Interactive Core Skills Matrix */}
          <div className="lg:col-span-5">
            <div className="neo-card rounded-[22px] p-6 sm:p-7">
              <p className="text-xs font-semibold text-[#1D4ED8]">Technical Depth</p>
              <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#0F172A]">
                Core engineering domains
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#475569]">
                Select any capability to filter the project dossier above and jump directly to
                supporting work.
              </p>

              <div className="mt-5 space-y-3">
                {CORE_SKILLS.map((skill) => {
                  const isActive = selectedSkill === skill.name;
                  const count = skill.relatedProjectIds.length;
                  return (
                    <div
                      key={skill.name}
                      className={`rounded-xl p-4 transition-all ${
                        isActive ? 'neo-inset' : 'neo-raised'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-sm font-semibold text-[#0F172A]">{skill.name}</h3>
                        <button
                          type="button"
                          onClick={() => {
                            if (isActive) {
                              onSelectSkill(null);
                            } else {
                              onSelectSkill(skill.name);
                              document
                                .getElementById('projects')
                                ?.scrollIntoView({ behavior: 'smooth' });
                            }
                          }}
                          className={`neo-button inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                            isActive ? 'text-[#0F172A]' : 'text-[#1D4ED8]'
                          }`}
                        >
                          {isActive
                            ? 'Clear Filter'
                            : `${count} ${count === 1 ? 'Project' : 'Projects'}`}
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
                        {skill.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
