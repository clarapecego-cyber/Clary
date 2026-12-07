import { Download, Eye, Mail, MapPin, Phone } from 'lucide-react';
import {
  CLARA_COMPETENCIES,
  CLARA_CONTACT,
  CLARA_CV_PDF_PATH,
  CLARA_EDUCATION,
  CLARA_EXPERIENCE,
  type LanguageCopy,
} from '../data/claraProfile';

interface ProfileSectionsProps {
  copy: LanguageCopy['sections'];
  onOpenCvPreview: () => void;
}

export function ProfileSections({ copy, onOpenCvPreview }: ProfileSectionsProps) {
  return (
    <div className="mx-auto max-w-6xl px-6 lg:px-10">
      {/* 01. Professional Experience */}
      <section
        id="experience"
        className="border-t border-[#1E1B18]/10 py-20 lg:py-28 scroll-mt-16"
      >
        <div className="mb-14 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="text-xs font-medium tracking-wide text-[#7A5C3E]">
              {copy.experienceIndex}
            </p>
          </div>
          <div className="lg:col-span-8">
            <h2 className="font-serif text-3xl font-normal tracking-tight text-[#1E1B18] sm:text-4xl">
              {copy.experienceTitle}
            </h2>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[#5E564D]">
              {copy.experienceSubtitle}
            </p>
          </div>
        </div>

        <div className="divide-y divide-[#1E1B18]/10 border-t border-[#1E1B18]/10">
          {CLARA_EXPERIENCE.map((item) => (
            <article
              key={item.id}
              className="grid grid-cols-1 gap-6 py-10 lg:grid-cols-12 lg:gap-10"
            >
              <div className="lg:col-span-4">
                <p className="text-sm font-medium tabular-nums text-[#1E1B18]">
                  {item.period}
                </p>
                <p className="mt-1 text-xs tabular-nums text-[#5E564D]">
                  {item.duration} · {item.location}
                </p>
              </div>
              <div className="lg:col-span-8">
                <h3 className="font-serif text-2xl font-medium text-[#1E1B18]">
                  {item.company}
                </h3>
                <p className="mt-1 text-sm font-medium text-[#7A5C3E]">
                  {item.role}
                </p>
                <ul className="mt-5 space-y-3 text-[15px] leading-relaxed text-[#5E564D]">
                  {item.highlights.map((hl) => (
                    <li key={hl.label}>
                      <span className="font-medium text-[#1E1B18]">{hl.label}: </span>
                      <span>{hl.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 02. Education & Competencies */}
      <section
        id="education"
        className="border-t border-[#1E1B18]/10 py-20 lg:py-28 scroll-mt-16"
      >
        <div className="mb-14">
          <p className="text-xs font-medium tracking-wide text-[#7A5C3E]">
            {copy.educationIndex}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-16 lg:grid-cols-12 lg:gap-12">
          {/* Education Column */}
          <div className="lg:col-span-7">
            <h2 className="font-serif text-3xl font-normal tracking-tight text-[#1E1B18] sm:text-4xl">
              {copy.educationTitle}
            </h2>
            <div className="mt-10 divide-y divide-[#1E1B18]/10 border-t border-[#1E1B18]/10">
              {CLARA_EDUCATION.map((edu) => (
                <div key={edu.id} className="py-7">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-serif text-2xl font-medium text-[#1E1B18]">
                      {edu.institution}
                    </h3>
                    <span className="text-xs font-medium tabular-nums text-[#5E564D]">
                      {edu.period}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm font-medium text-[#7A5C3E]">
                    {edu.degree}
                  </p>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#5E564D]">
                    {edu.coursework}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Skills & Languages Column */}
          <div className="lg:col-span-5">
            <h2 className="font-serif text-3xl font-normal tracking-tight text-[#1E1B18] sm:text-4xl">
              {copy.skillsTitle}
            </h2>
            <div className="mt-10 space-y-8 border-t border-[#1E1B18]/10 pt-7">
              <div>
                <h3 className="text-xs font-semibold tracking-wide text-[#1E1B18]">
                  {copy.keySkillsLabel}
                </h3>
                <p className="mt-2.5 text-[15px] leading-relaxed text-[#5E564D]">
                  {CLARA_COMPETENCIES.keySkills.join(' · ')}
                </p>
              </div>

              <div className="border-t border-[#1E1B18]/10 pt-6">
                <h3 className="text-xs font-semibold tracking-wide text-[#1E1B18]">
                  {copy.toolsLabel}
                </h3>
                <p className="mt-2.5 text-[15px] leading-relaxed text-[#5E564D]">
                  {CLARA_COMPETENCIES.tools.join(' · ')}
                </p>
              </div>

              <div className="border-t border-[#1E1B18]/10 pt-6">
                <h3 className="text-xs font-semibold tracking-wide text-[#1E1B18]">
                  {copy.languagesLabel}
                </h3>
                <dl className="mt-3 space-y-2 text-[15px]">
                  {CLARA_COMPETENCIES.languages.map((lang) => (
                    <div
                      key={lang.name}
                      className="flex items-baseline justify-between gap-4"
                    >
                      <dt className="font-medium text-[#1E1B18]">{lang.name}</dt>
                      <dd className="text-sm text-[#5E564D]">{lang.level}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="border-t border-[#1E1B18]/10 pt-6">
                <h3 className="text-xs font-semibold tracking-wide text-[#1E1B18]">
                  {copy.interestsLabel}
                </h3>
                <p className="mt-2.5 text-[15px] leading-relaxed text-[#5E564D]">
                  {CLARA_COMPETENCIES.interests.join(' · ')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 03. Curriculum Vitae & Direct Contact */}
      <section
        id="cv"
        className="border-t border-[#1E1B18]/10 py-20 lg:py-28 scroll-mt-16"
      >
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-7">
            <p className="text-xs font-medium tracking-wide text-[#7A5C3E]">
              {copy.cvIndex}
            </p>
            <h2 className="mt-4 font-serif text-3xl font-normal tracking-tight text-[#1E1B18] sm:text-4xl">
              {copy.cvTitle}
            </h2>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#5E564D]">
              {copy.cvDescription}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOpenCvPreview}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg bg-[#1E1B18] px-6 py-2.5 text-sm font-medium text-[#FCF9F4] transition-colors duration-200 hover:bg-[#352F29] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E] whitespace-nowrap shrink-0"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span>{copy.previewCv}</span>
              </button>
              <a
                href={CLARA_CV_PDF_PATH}
                download="Clara_De_Sousa_Pecego_CV.pdf"
                className="inline-flex min-h-[44px] items-center gap-2.5 rounded-lg border border-[#1E1B18]/20 bg-transparent px-6 py-2.5 text-sm font-medium text-[#1E1B18] transition-colors duration-200 hover:bg-[#EFE8DC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E] whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>{copy.downloadCv}</span>
              </a>
            </div>
          </div>

          <div className="border-t border-[#1E1B18]/10 pt-8 lg:col-span-5 lg:border-t-0 lg:pt-9">
            <h3 className="text-xs font-semibold tracking-wide text-[#1E1B18]">
              {copy.contactHeading}
            </h3>
            <ul className="mt-5 space-y-4 text-[15px] text-[#5E564D]">
              <li>
                <a
                  href={`mailto:${CLARA_CONTACT.email}`}
                  className="inline-flex items-center gap-3 text-[#1E1B18] transition-colors hover:text-[#7A5C3E]"
                >
                  <Mail className="h-4 w-4 text-[#7A5C3E] shrink-0" aria-hidden="true" />
                  <span>{CLARA_CONTACT.email}</span>
                </a>
              </li>
              <li>
                <a
                  href={`tel:${CLARA_CONTACT.phone.replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-3 tabular-nums text-[#1E1B18] transition-colors hover:text-[#7A5C3E]"
                >
                  <Phone className="h-4 w-4 text-[#7A5C3E] shrink-0" aria-hidden="true" />
                  <span>{CLARA_CONTACT.phone}</span>
                </a>
              </li>
              <li className="inline-flex items-center gap-3">
                <MapPin className="h-4 w-4 text-[#7A5C3E] shrink-0" aria-hidden="true" />
                <span>{CLARA_CONTACT.address}</span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
