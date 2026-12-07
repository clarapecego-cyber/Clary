export type LanguageCode = 'en' | 'fr' | 'es';

export interface ExperienceItem {
  id: string;
  period: string;
  duration: string;
  company: string;
  location: string;
  role: string;
  highlights: {
    label: string;
    detail: string;
  }[];
}

export interface EducationItem {
  id: string;
  period: string;
  institution: string;
  degree: string;
  coursework: string;
}

export interface LanguageCopy {
  code: LanguageCode;
  nativeLabel: string;
  nav: {
    voice: string;
    experience: string;
    education: string;
    cv: string;
    ctaIdle: string;
    ctaActive: string;
  };
  hero: {
    kicker: string;
    headline: string;
    lead: string;
    languageLabel: string;
    suggestionsHeading: string;
    suggestions: string[];
  };
  voice: {
    title: string;
    subtitle: string;
    startButton: string;
    stopButton: string;
    connecting: string;
    mute: string;
    unmute: string;
    statusIdle: string;
    statusConnecting: string;
    statusListening: string;
    statusSpeaking: string;
    statusMuted: string;
    transcriptHeading: string;
    transcriptEmpty: string;
    inputPlaceholder: string;
    sendLabel: string;
    speakerYou: string;
    speakerClary: string;
    micUnavailableHint: string;
    micDeniedHint: string;
    micNotFoundHint: string;
    retryMic: string;
    dismiss: string;
  };
  sections: {
    experienceIndex: string;
    experienceTitle: string;
    experienceSubtitle: string;
    educationIndex: string;
    educationTitle: string;
    skillsTitle: string;
    keySkillsLabel: string;
    toolsLabel: string;
    languagesLabel: string;
    interestsLabel: string;
    cvIndex: string;
    cvTitle: string;
    cvDescription: string;
    previewCv: string;
    closePreview: string;
    downloadCv: string;
    contactHeading: string;
    footerNote: string;
  };
}

export const CLARA_CV_PDF_PATH = '/assets/aistudio/Clara_Pecego_CV_English_f506570c.pdf';

export const CLARA_CONTACT = {
  fullName: 'Clara De Sousa Pecego',
  title: 'Key Account Management & Business Development',
  phone: '+33 6 69 77 25 10',
  email: 'clara.pecego@gmail.com',
  location: 'Montigny-le-Bretonneux, France',
  address: '24 Avenue du Centre, 78180 Montigny, France',
};

export const CLARA_EXPERIENCE: ExperienceItem[] = [
  {
    id: 'hachette',
    period: 'Sep 2025 – Aug 2027',
    duration: 'Work-Study · 2 yrs',
    company: 'Hachette Livre Distribution Services (LDS)',
    location: 'France',
    role: 'Key Account Assistant (Apprenticeship)',
    highlights: [
      {
        label: 'Key Account Management',
        detail:
          'Cultivated relationships with major retail clients and key accounts, managing client portfolios and regular follow-ups.',
      },
      {
        label: 'Business Development & Prospecting',
        detail:
          'Identified new commercial opportunities and actively prospected to expand market coverage.',
      },
      {
        label: 'Order Processing & Sales Operations',
        detail:
          'Oversaw end-to-end order processing, monitored shipments, and ensured delivery timelines and operational compliance.',
      },
      {
        label: 'Publishing Catalogue & Novelty Presentations',
        detail:
          'Selected, pitched, and presented upcoming literary releases and front-list catalogues to key buyers.',
      },
      {
        label: 'Marketing & Communication',
        detail:
          'Designed tailored promotional collaterals, digital newsletters, and commercial sales sheets to boost product visibility.',
      },
    ],
  },
  {
    id: 'comet',
    period: 'Sep 2024 – Feb 2025',
    duration: '6 mos',
    company: 'Comet Publishing (Larousse Jeunesse)',
    location: 'Paris, France',
    role: 'Social Media & Marketing Intern',
    highlights: [
      {
        label: 'Content Strategy & Community Management',
        detail:
          'Crafted, planned, and published engaging content across social platforms to enhance brand awareness.',
      },
      {
        label: 'Book Launches & Promotional Campaigns',
        detail:
          "Promoted novel releases and expanded titles' reach through targeted campaigns.",
      },
      {
        label: 'Influencer Relations & Partnerships',
        detail:
          'Managed creator collaborations and book-influencer outreach to drive buzz and audience engagement.',
      },
      {
        label: 'Event Organization',
        detail:
          'Co-organized literary events, including full coordination and participation at SLPJ 2024 (Montreuil Book Fair).',
      },
    ],
  },
  {
    id: 'synalia',
    period: 'Apr 2024 – Jun 2024',
    duration: '3 mos',
    company: 'Synalia Jewelry Cooperative',
    location: 'Paris, France',
    role: 'Customer Service Assistant Intern',
    highlights: [
      {
        label: 'Customer Relationship Management',
        detail:
          'Handled multichannel B2B and B2C client inquiries via email and phone with high satisfaction standards.',
      },
    ],
  },
  {
    id: 'fnac',
    period: 'Mar 2023',
    duration: '1 mo',
    company: 'Fnac Beaugrenelle',
    location: 'Paris, France',
    role: 'Retail Sales Advisor Intern',
    highlights: [
      {
        label: 'Customer Advisory',
        detail:
          'Welcomed store customers, diagnosed purchasing requirements, and delivered tailored product recommendations.',
      },
    ],
  },
];

export const CLARA_EDUCATION: EducationItem[] = [
  {
    id: 'esce-master',
    period: '2025 – 2027',
    institution: 'ESCE International Business School',
    degree: "Master's Degree in Business Engineering & Key Account Management (Work-Study)",
    coursework:
      'Strategic Account Management, Advanced B2B Negotiation, International Business Development',
  },
  {
    id: 'esce-bachelor',
    period: '2024 – 2025',
    institution: 'ESCE International Business School',
    degree: 'Bachelor in Organization Management',
    coursework: 'Corporate Strategy, Project Management, Digital Marketing & Growth',
  },
  {
    id: 'iut-paris',
    period: '2022 – 2024',
    institution: 'IUT de Paris - Rives de Seine (Université Paris Cité)',
    degree: 'DUT (2-year University Degree) in Commercial Techniques',
    coursework: 'Sales Techniques, Commercial Negotiation, Marketing Analytics, Business Law',
  },
];

export const CLARA_COMPETENCIES = {
  keySkills: [
    'Key Account Management',
    'Commercial Prospecting',
    'B2B Negotiation',
    'Sales Pipeline & Order Processing',
    'Digital Marketing & Newsletters',
    'Customer Relationship Management (CRM)',
  ],
  tools: [
    'Microsoft Office 365 (Excel, PowerPoint, Word)',
    'Canva',
    'Social Media Analytics',
    'CRM software',
  ],
  languages: [
    { name: 'French', level: 'Native' },
    { name: 'English', level: 'Upper-Intermediate (B2+)' },
    { name: 'Spanish', level: 'Basic (A2)' },
  ],
  interests: ['Literature & Publishing', 'Modern Jazz Dance', 'Travel', 'Driving License (Permis B)'],
};

export const UI_COPY: Record<LanguageCode, LanguageCopy> = {
  en: {
    code: 'en',
    nativeLabel: 'English',
    nav: {
      voice: 'Voice Studio',
      experience: 'Experience',
      education: 'Education',
      cv: 'Curriculum Vitae',
      ctaIdle: 'Talk to Clary',
      ctaActive: 'End Session',
    },
    hero: {
      kicker: 'Clara De Sousa Pecego · Key Account Management & Business Development',
      headline: "Meet Clary, Clara's trilingual voice assistant",
      lead: 'Ask about Clara’s work-study experience at Hachette Livre, her publishing marketing background at Larousse Jeunesse, or her studies at ESCE — live by voice in English, French, or Spanish.',
      languageLabel: 'Conversation language',
      suggestionsHeading: 'Suggested topics',
      suggestions: [
        'Tell me about Clara’s current role at Hachette Livre.',
        'What did Clara accomplish during her internship at Larousse Jeunesse?',
        'Summarize Clara’s education and key commercial skills.',
      ],
    },
    voice: {
      title: 'Clary',
      subtitle: 'Live Voice Concierge · EN / FR / ES',
      startButton: 'Start Voice Conversation',
      stopButton: 'End Conversation',
      connecting: 'Connecting…',
      mute: 'Mute mic',
      unmute: 'Unmute mic',
      statusIdle: 'Ready when you are',
      statusConnecting: 'Opening live voice line…',
      statusListening: 'Listening — speak naturally',
      statusSpeaking: 'Clary is speaking',
      statusMuted: 'Microphone muted',
      transcriptHeading: 'Conversation Notes',
      transcriptEmpty:
        'Start a live session to speak with Clary in English, French, or Spanish, or select a topic on the left.',
      inputPlaceholder: 'Or write a question for Clary…',
      sendLabel: 'Send',
      speakerYou: 'You',
      speakerClary: 'Clary',
      micUnavailableHint: 'Microphone unavailable — you can still type to hear Clary respond.',
      micDeniedHint:
        'Microphone access was blocked by your browser. Allow microphone access in the address bar, then retry, or type below.',
      micNotFoundHint:
        'No microphone was detected on this device. Connect a microphone or type below to hear Clary respond.',
      retryMic: 'Enable microphone',
      dismiss: 'Dismiss',
    },
    sections: {
      experienceIndex: '01. Professional Experience',
      experienceTitle: 'Publishing, Key Accounts & Client Relations',
      experienceSubtitle:
        'Commercial development and account portfolio stewardship across leading French publishing houses and retail brands.',
      educationIndex: '02. Academic Background & Competencies',
      educationTitle: 'Education & Skills',
      skillsTitle: 'Competencies & Profile',
      keySkillsLabel: 'Key Skills',
      toolsLabel: 'Software & Tools',
      languagesLabel: 'Languages',
      interestsLabel: 'Interests',
      cvIndex: '03. Curriculum Vitae',
      cvTitle: 'Original Dossier & Direct Contact',
      cvDescription:
        'Review Clara De Sousa Pecego’s complete English curriculum vitae directly in your browser or download a copy for your records.',
      previewCv: 'Preview CV',
      closePreview: 'Close Preview',
      downloadCv: 'Download PDF',
      contactHeading: 'Direct Contact',
      footerNote: 'Clara De Sousa Pecego · Montigny-le-Bretonneux, France',
    },
  },
  fr: {
    code: 'fr',
    nativeLabel: 'Français',
    nav: {
      voice: 'Studio Vocal',
      experience: 'Expérience',
      education: 'Formation',
      cv: 'Curriculum Vitae',
      ctaIdle: 'Parler à Clary',
      ctaActive: 'Terminer',
    },
    hero: {
      kicker: 'Clara De Sousa Pecego · Key Account Management & Business Development',
      headline: 'Découvrez Clary, l’assistante vocale trilingue de Clara',
      lead: 'Échangez de vive voix sur l’alternance de Clara chez Hachette Livre, son expérience marketing chez Larousse Jeunesse ou son Master à l’ESCE — en français, anglais ou espagnol.',
      languageLabel: 'Langue de conversation',
      suggestionsHeading: 'Sujets suggérés',
      suggestions: [
        'Parle-moi des missions de Clara chez Hachette Livre.',
        'Qu’a réalisé Clara lors de son stage chez Larousse Jeunesse ?',
        'Résume le parcours académique et les compétences clés de Clara.',
      ],
    },
    voice: {
      title: 'Clary',
      subtitle: 'Assistante Vocale en Direct · FR / EN / ES',
      startButton: 'Démarrer la conversation',
      stopButton: 'Terminer l’échange',
      connecting: 'Connexion…',
      mute: 'Couper le micro',
      unmute: 'Activer le micro',
      statusIdle: 'Prête à vous écouter',
      statusConnecting: 'Ouverture de la session vocale…',
      statusListening: 'À l’écoute — parlez naturellement',
      statusSpeaking: 'Clary vous répond',
      statusMuted: 'Microphone coupé',
      transcriptHeading: 'Notes d’échange',
      transcriptEmpty:
        'Lancez une session vocale pour parler avec Clary en français, anglais ou espagnol, ou choisissez un sujet à gauche.',
      inputPlaceholder: 'Ou écrivez une question à Clary…',
      sendLabel: 'Envoyer',
      speakerYou: 'Vous',
      speakerClary: 'Clary',
      micUnavailableHint:
        'Microphone indisponible — vous pouvez tout de même écrire pour entendre Clary.',
      micDeniedHint:
        'L’accès au microphone est bloqué par votre navigateur. Autorisez le micro dans la barre d’adresse puis réessayez, ou écrivez ci-dessous.',
      micNotFoundHint:
        'Aucun microphone n’a été détecté sur cet appareil. Branchez un micro ou écrivez ci-dessous pour entendre Clary.',
      retryMic: 'Activer le micro',
      dismiss: 'Fermer',
    },
    sections: {
      experienceIndex: '01. Expérience Professionnelle',
      experienceTitle: 'Édition, Grands Comptes & Relation Client',
      experienceSubtitle:
        'Développement commercial et gestion de portefeuilles grands comptes au sein de maisons d’édition et d’enseignes reconnues.',
      educationIndex: '02. Formation & Compétences',
      educationTitle: 'Parcours Académique',
      skillsTitle: 'Compétences & Profil',
      keySkillsLabel: 'Compétences clés',
      toolsLabel: 'Logiciels & Outils',
      languagesLabel: 'Langues',
      interestsLabel: 'Centres d’intérêt',
      cvIndex: '03. Curriculum Vitae',
      cvTitle: 'Dossier Original & Contact Direct',
      cvDescription:
        'Consultez le curriculum vitae complet de Clara De Sousa Pecego directement dans votre navigateur ou téléchargez la version PDF.',
      previewCv: 'Aperçu du CV',
      closePreview: 'Fermer l’aperçu',
      downloadCv: 'Télécharger le PDF',
      contactHeading: 'Contact direct',
      footerNote: 'Clara De Sousa Pecego · Montigny-le-Bretonneux, France',
    },
  },
  es: {
    code: 'es',
    nativeLabel: 'Español',
    nav: {
      voice: 'Estudio de Voz',
      experience: 'Experiencia',
      education: 'Formación',
      cv: 'Currículum',
      ctaIdle: 'Hablar con Clary',
      ctaActive: 'Finalizar',
    },
    hero: {
      kicker: 'Clara De Sousa Pecego · Key Account Management & Business Development',
      headline: 'Conoce a Clary, la asistente de voz trilingüe de Clara',
      lead: 'Conversa en tiempo real sobre el rol de Clara en Hachette Livre, su experiencia en marketing editorial en Larousse Jeunesse o su máster en ESCE — en español, inglés o francés.',
      languageLabel: 'Idioma de conversación',
      suggestionsHeading: 'Temas sugeridos',
      suggestions: [
        'Cuéntame sobre el trabajo de Clara en Hachette Livre.',
        '¿Qué logros tuvo Clara durante sus prácticas en Larousse Jeunesse?',
        'Resume la formación académica y las competencias comerciales de Clara.',
      ],
    },
    voice: {
      title: 'Clary',
      subtitle: 'Asistente de Voz en Directo · ES / EN / FR',
      startButton: 'Iniciar conversación de voz',
      stopButton: 'Finalizar conversación',
      connecting: 'Conectando…',
      mute: 'Silenciar micro',
      unmute: 'Activar micro',
      statusIdle: 'Lista para escucharte',
      statusConnecting: 'Abriendo sesión de voz…',
      statusListening: 'Escuchando — habla con naturalidad',
      statusSpeaking: 'Clary está hablando',
      statusMuted: 'Micrófono silenciado',
      transcriptHeading: 'Notas de conversación',
      transcriptEmpty:
        'Inicia una sesión para hablar con Clary en español, inglés o francés, o elige un tema a la izquierda.',
      inputPlaceholder: 'O escribe una pregunta para Clary…',
      sendLabel: 'Enviar',
      speakerYou: 'Tú',
      speakerClary: 'Clary',
      micUnavailableHint:
        'Micrófono no disponible — igualmente puedes escribir para escuchar a Clary.',
      micDeniedHint:
        'Tu navegador bloqueó el acceso al micrófono. Permite el micrófono en la barra de direcciones y vuelve a intentarlo, o escribe abajo.',
      micNotFoundHint:
        'No se detectó ningún micrófono en este dispositivo. Conecta un micrófono o escribe abajo para escuchar a Clary.',
      retryMic: 'Activar micrófono',
      dismiss: 'Cerrar',
    },
    sections: {
      experienceIndex: '01. Experiencia Profesional',
      experienceTitle: 'Editorial, Grandes Cuentas y Relación con Clientes',
      experienceSubtitle:
        'Desarrollo comercial y gestión de carteras de grandes cuentas en casas editoriales y marcas de referencia en Francia.',
      educationIndex: '02. Formación y Competencias',
      educationTitle: 'Trayectoria Académica',
      skillsTitle: 'Competencias y Perfil',
      keySkillsLabel: 'Competencias clave',
      toolsLabel: 'Herramientas',
      languagesLabel: 'Idiomas',
      interestsLabel: 'Intereses',
      cvIndex: '03. Currículum Vitae',
      cvTitle: 'Documento Original y Contacto Directo',
      cvDescription:
        'Consulta el currículum vitae completo de Clara De Sousa Pecego directamente aquí o descarga el documento en PDF.',
      previewCv: 'Ver currículum',
      closePreview: 'Cerrar vista previa',
      downloadCv: 'Descargar PDF',
      contactHeading: 'Contacto directo',
      footerNote: 'Clara De Sousa Pecego · Montigny-le-Bretonneux, Francia',
    },
  },
};
