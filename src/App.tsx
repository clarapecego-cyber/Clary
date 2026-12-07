import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Volume2,
  AlertCircle,
} from 'lucide-react';
import {
  CLARA_CONTACT,
  CLARA_CV_PDF_PATH,
  UI_COPY,
  type LanguageCode,
} from './data/claraProfile';
import { useClaryVoice } from './hooks/useClaryVoice';
import { VoiceOrb } from './components/VoiceOrb';
import { CvPreviewModal } from './components/CvPreviewModal';
import { ProfileSections } from './components/ProfileSections';

const LANGUAGES: { code: LanguageCode; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
];

function detectInitialLanguage(): LanguageCode {
  if (typeof navigator === 'undefined') return 'en';
  const lang = (navigator.language || '').toLowerCase();
  if (lang.startsWith('fr')) return 'fr';
  if (lang.startsWith('es')) return 'es';
  return 'en';
}

export default function App() {
  const [language, setLanguage] = useState<LanguageCode>(detectInitialLanguage);
  const [textInput, setTextInput] = useState('');
  const [cvModalOpen, setCvModalOpen] = useState(false);

  const notesEndRef = useRef<HTMLDivElement | null>(null);
  const voiceSectionRef = useRef<HTMLElement | null>(null);

  const {
    status,
    isActive,
    isMuted,
    micUnavailable,
    micIssue,
    error,
    transcript,
    startConversation,
    stopConversation,
    retryMicrophone,
    toggleMute,
    sendTextMessage,
    updateSessionLanguage,
    clearError,
    getAudioLevels,
  } = useClaryVoice();

  const copy = UI_COPY[language];

  useEffect(() => {
    notesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [transcript]);

  const handleLanguageSelect = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (isActive) {
      updateSessionLanguage(nextLang);
    }
  };

  const handleToggleVoice = () => {
    if (isActive) {
      stopConversation();
    } else {
      startConversation(language);
    }
  };

  const handleHeaderAction = () => {
    if (isActive) {
      stopConversation();
    } else {
      voiceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      startConversation(language);
    }
  };

  const handleSuggestionClick = (prompt: string) => {
    voiceSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    sendTextMessage(prompt, language);
  };

  const handleSubmitText = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = textInput.trim();
    if (!trimmed) return;
    setTextInput('');
    sendTextMessage(trimmed, language);
  };

  const statusText = (() => {
    if (status === 'connecting') return copy.voice.statusConnecting;
    if (status === 'speaking') return copy.voice.statusSpeaking;
    if (status === 'listening') {
      return isMuted ? copy.voice.statusMuted : copy.voice.statusListening;
    }
    return copy.voice.statusIdle;
  })();

  return (
    <div className="min-h-screen bg-[#F7F3EC] text-[#1E1B18]">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#1E1B18]/10 bg-[#F7F3EC]/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4 lg:px-10">
          {/* Zone 1: Single-element brand wordmark */}
          <a
            href="#voice-studio"
            className="font-serif text-2xl font-medium tracking-tight text-[#1E1B18] whitespace-nowrap shrink-0"
          >
            Clary
          </a>

          {/* Zone 2: 4 concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-normal text-[#5E564D]"
          >
            <a
              href="#voice-studio"
              className="transition-colors duration-150 hover:text-[#1E1B18] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              {copy.nav.voice}
            </a>
            <a
              href="#experience"
              className="transition-colors duration-150 hover:text-[#1E1B18] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              {copy.nav.experience}
            </a>
            <a
              href="#education"
              className="transition-colors duration-150 hover:text-[#1E1B18] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              {copy.nav.education}
            </a>
            <a
              href="#cv"
              className="transition-colors duration-150 hover:text-[#1E1B18] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
            >
              {copy.nav.cv}
            </a>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleHeaderAction}
              className={`inline-flex min-h-[40px] cursor-pointer items-center justify-center rounded-lg px-5 py-2 text-xs font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E] whitespace-nowrap shrink-0 ${
                isActive
                  ? 'border border-[#1E1B18]/25 bg-transparent text-[#1E1B18] hover:bg-[#EFE8DC]'
                  : 'bg-[#1E1B18] text-[#FCF9F4] hover:bg-[#352F29]'
              }`}
            >
              {isActive ? copy.nav.ctaActive : copy.nav.ctaIdle}
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero & Interactive Voice Atelier */}
        <section
          id="voice-studio"
          ref={voiceSectionRef}
          className="mx-auto max-w-6xl px-6 pt-12 pb-20 lg:px-10 lg:pt-20 lg:pb-28 scroll-mt-16"
        >
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-12 lg:items-stretch lg:gap-12">
            {/* Editorial Introduction & Topic Prompts */}
            <div className="flex flex-col justify-between lg:col-span-6">
              <div>
                <p className="text-xs font-medium tracking-wide text-[#7A5C3E]">
                  {copy.hero.kicker}
                </p>

                <h1 className="mt-5 font-serif text-[2.5rem] font-normal leading-[1.08] tracking-tight text-[#1E1B18] sm:text-5xl lg:text-[3.5rem]">
                  {copy.hero.headline}
                </h1>

                <p className="mt-6 max-w-xl text-base leading-relaxed text-[#5E564D]">
                  {copy.hero.lead}
                </p>

                {/* Functional Language Selector */}
                <div className="mt-9">
                  <p className="text-xs font-medium text-[#5E564D]">
                    {copy.hero.languageLabel}
                  </p>
                  <div
                    role="group"
                    aria-label={copy.hero.languageLabel}
                    className="mt-2.5 inline-flex items-center gap-1 rounded-lg border border-[#1E1B18]/10 bg-[#EFE8DC]/75 p-1"
                  >
                    {LANGUAGES.map((lang) => {
                      const active = language === lang.code;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => handleLanguageSelect(lang.code)}
                          aria-pressed={active}
                          className={`min-h-[36px] cursor-pointer rounded-md px-4 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E] whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-[#FCF9F4] text-[#1E1B18] shadow-[0_1px_2px_rgba(30,27,24,0.08)]'
                              : 'text-[#5E564D] hover:text-[#1E1B18]'
                          }`}
                        >
                          {lang.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Suggested Topics */}
              <div className="mt-12 border-t border-[#1E1B18]/10 pt-7">
                <p className="text-xs font-medium text-[#5E564D]">
                  {copy.hero.suggestionsHeading}
                </p>
                <div className="mt-3 divide-y divide-[#1E1B18]/10">
                  {copy.hero.suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => handleSuggestionClick(suggestion)}
                      className="group flex w-full cursor-pointer items-center justify-between gap-4 py-3.5 text-left text-sm text-[#1E1B18] transition-colors duration-150 hover:text-[#7A5C3E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E]"
                    >
                      <span>{suggestion}</span>
                      <ArrowUpRight
                        className="h-4 w-4 shrink-0 text-[#8C8275] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#7A5C3E]"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Single-Elevation Voice Atelier Panel */}
            <div className="flex flex-col justify-between rounded-xl border border-[#1E1B18]/10 bg-[#FCF9F4] p-7 sm:p-9 lg:col-span-6">
              <div>
                <div className="flex items-baseline justify-between gap-4 border-b border-[#1E1B18]/10 pb-5">
                  <h2 className="font-serif text-2xl font-medium text-[#1E1B18]">
                    {copy.voice.title}
                  </h2>
                  <p className="text-xs text-[#5E564D]">{copy.voice.subtitle}</p>
                </div>

                {/* Harmonic Acoustic Visualizer */}
                <div className="pt-6 pb-4 text-center">
                  <VoiceOrb
                    status={status}
                    isMuted={isMuted}
                    getAudioLevels={getAudioLevels}
                    onToggle={handleToggleVoice}
                    ariaLabel={isActive ? copy.voice.stopButton : copy.voice.startButton}
                  />

                  <div className="mt-2 flex items-center justify-center gap-2 text-sm text-[#5E564D]">
                    {status === 'speaking' && (
                      <Volume2 className="h-4 w-4 text-[#7A5C3E]" aria-hidden="true" />
                    )}
                    <span className={status === 'speaking' ? 'text-[#7A5C3E] font-medium' : ''}>
                      {statusText}
                    </span>
                  </div>

                  {/* Primary Voice Controls */}
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={handleToggleVoice}
                      className={`inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2.5 rounded-lg px-6 py-2.5 text-sm font-medium transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E] whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-[#7A5C3E] text-[#FCF9F4] hover:bg-[#664C32]'
                          : 'bg-[#1E1B18] text-[#FCF9F4] hover:bg-[#352F29]'
                      }`}
                    >
                      {isActive ? (
                        <>
                          <PhoneOff className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {status === 'connecting'
                              ? copy.voice.connecting
                              : copy.voice.stopButton}
                          </span>
                        </>
                      ) : (
                        <>
                          <Mic className="h-4 w-4" aria-hidden="true" />
                          <span>{copy.voice.startButton}</span>
                        </>
                      )}
                    </button>

                    {isActive && !micUnavailable && (
                      <button
                        type="button"
                        onClick={toggleMute}
                        aria-pressed={isMuted}
                        className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#1E1B18]/15 bg-[#F7F3EC] px-4 py-2.5 text-sm font-medium text-[#1E1B18] transition-colors duration-150 hover:bg-[#EFE8DC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E] whitespace-nowrap shrink-0"
                      >
                        {isMuted ? (
                          <>
                            <MicOff className="h-4 w-4 text-[#7A5C3E]" aria-hidden="true" />
                            <span>{copy.voice.unmute}</span>
                          </>
                        ) : (
                          <>
                            <Mic className="h-4 w-4" aria-hidden="true" />
                            <span>{copy.voice.mute}</span>
                          </>
                        )}
                      </button>
                    )}

                    {isActive && micUnavailable && (
                      <button
                        type="button"
                        onClick={() => void retryMicrophone()}
                        className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#1E1B18]/15 bg-[#F7F3EC] px-4 py-2.5 text-sm font-medium text-[#1E1B18] transition-colors duration-150 hover:bg-[#EFE8DC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E] whitespace-nowrap shrink-0"
                      >
                        <Mic className="h-4 w-4 text-[#7A5C3E]" aria-hidden="true" />
                        <span>{copy.voice.retryMic}</span>
                      </button>
                    )}
                  </div>

                  {micUnavailable && isActive && (
                    <p className="mt-4 text-xs leading-relaxed text-[#7A5C3E]">
                      {micIssue === 'denied'
                        ? copy.voice.micDeniedHint
                        : micIssue === 'not-found'
                          ? copy.voice.micNotFoundHint
                          : copy.voice.micUnavailableHint}
                    </p>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="mt-5 flex items-start justify-between gap-3 rounded-lg border border-[#7A5C3E]/30 bg-[#F7F3EC] px-4 py-3 text-left text-xs text-[#1E1B18]"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#7A5C3E]"
                          aria-hidden="true"
                        />
                        <span>{error}</span>
                      </div>
                      <button
                        type="button"
                        onClick={clearError}
                        className="cursor-pointer text-xs font-medium text-[#7A5C3E] underline underline-offset-2 shrink-0"
                      >
                        {copy.voice.dismiss}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Conversation Notes & Text Input */}
              <div className="mt-4 border-t border-[#1E1B18]/10 pt-5">
                <p className="text-xs font-medium text-[#5E564D]">
                  {copy.voice.transcriptHeading}
                </p>

                <div className="notes-scroll mt-3 max-h-44 min-h-[96px] space-y-3 overflow-y-auto pr-1 text-sm">
                  {transcript.length === 0 ? (
                    <p className="leading-relaxed text-[#8C8275]">
                      {copy.voice.transcriptEmpty}
                    </p>
                  ) : (
                    transcript.map((entry) => (
                      <div key={entry.id} className="leading-relaxed">
                        <span
                          className={`mr-2 text-xs font-medium ${
                            entry.speaker === 'clary' ? 'text-[#7A5C3E]' : 'text-[#5E564D]'
                          }`}
                        >
                          {entry.speaker === 'clary'
                            ? copy.voice.speakerClary
                            : copy.voice.speakerYou}
                          :
                        </span>
                        <span className="text-[#1E1B18]">{entry.text}</span>
                      </div>
                    ))
                  )}
                  <div ref={notesEndRef} />
                </div>

                <form
                  onSubmit={handleSubmitText}
                  className="mt-4 flex items-center gap-2 border-t border-[#1E1B18]/10 pt-4"
                >
                  <input
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder={copy.voice.inputPlaceholder}
                    aria-label={copy.voice.inputPlaceholder}
                    className="min-h-[42px] w-full rounded-lg border border-[#1E1B18]/12 bg-[#F7F3EC] px-3.5 py-2 text-sm text-[#1E1B18] placeholder:text-[#8C8275] focus:border-[#7A5C3E] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!textInput.trim()}
                    aria-label={copy.voice.sendLabel}
                    className="inline-flex h-[42px] min-w-[42px] cursor-pointer items-center justify-center rounded-lg bg-[#1E1B18] px-3.5 text-[#FCF9F4] transition-colors duration-150 hover:bg-[#352F29] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7A5C3E] shrink-0"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </section>

        {/* Below-the-fold Editorial Monograph of Clara's CV */}
        <ProfileSections
          copy={copy.sections}
          onOpenCvPreview={() => setCvModalOpen(true)}
        />
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#1E1B18]/10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-8 text-xs text-[#5E564D] sm:flex-row sm:items-center lg:px-10">
          <p>{copy.sections.footerNote}</p>
          <div className="flex items-center gap-6">
            <a
              href={`mailto:${CLARA_CONTACT.email}`}
              className="transition-colors hover:text-[#1E1B18]"
            >
              {CLARA_CONTACT.email}
            </a>
            <a
              href={CLARA_CV_PDF_PATH}
              download="Clara_De_Sousa_Pecego_CV.pdf"
              className="transition-colors hover:text-[#1E1B18]"
            >
              {copy.sections.downloadCv}
            </a>
          </div>
        </div>
      </footer>

      <CvPreviewModal
        isOpen={cvModalOpen}
        onClose={() => setCvModalOpen(false)}
        closeLabel={copy.sections.closePreview}
        downloadLabel={copy.sections.downloadCv}
      />
    </div>
  );
}
