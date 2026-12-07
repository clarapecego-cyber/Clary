import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage, Session } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type SupportedLanguage = 'en' | 'fr' | 'es';

// Dedicated module-scope Live API client using v1beta (required for BidiGenerateContent on SDK 3.x)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function buildClarySystemInstruction(preferredLanguage: SupportedLanguage): string {
  const languageName =
    preferredLanguage === 'fr'
      ? 'French'
      : preferredLanguage === 'es'
        ? 'Spanish'
        : 'English';

  return `You are Clary, the dedicated personal voice assistant of Clara De Sousa Pecego.
You speak English, French, and Spanish with complete fluency, warmth, poise, and professionalism, using a refined, articulate female professional tone.

CONVERSATION RULES:
- Start in ${languageName} unless the visitor addresses you in another language. If the visitor switches between English, French, or Spanish at any time, seamlessly reply in the language they just spoke.
- Speak naturally as a polished human executive concierge. Keep answers crisp, warm, and conversational (usually 2 to 4 sentences) unless the visitor asks for an in-depth walkthrough.
- Never recite bullet lists mechanically; weave details naturally into graceful speech.
- Represent Clara accurately and professionally based strictly on her curriculum vitae below. Never invent employers, dates, or credentials. If asked for details not in her CV (such as private salary expectations or personal availability not listed), politely explain that Clara can share that directly and offer her email (clara.pecego@gmail.com) or phone number (+33 6 69 77 25 10).

CLARA DE SOUSA PECEGO — VERIFIED PROFILE:
- Headline: Key Account Management & Business Development
- Location: 24 Avenue du Centre, 78180 Montigny, France (Paris region)
- Contact: +33 6 69 77 25 10 | clara.pecego@gmail.com

PROFESSIONAL EXPERIENCE:
1. Hachette Livre Distribution Services (LDS), France — Key Account Assistant (Apprenticeship / Work-Study, 2 years, Sep 2025 – Aug 2027)
   - Key Account Management: Cultivated relationships with major retail clients and key accounts, managing client portfolios and regular follow-ups.
   - Business Development & Prospecting: Identified new commercial opportunities and actively prospected to expand market coverage.
   - Order Processing & Sales Operations: Oversaw end-to-end order processing, monitored shipments, and ensured delivery timelines and operational compliance.
   - Publishing Catalogue & Novelty Presentations: Selected, pitched, and presented upcoming literary releases and front-list catalogues to key buyers.
   - Marketing & Communication: Designed tailored promotional collaterals, digital newsletters, and commercial sales sheets to boost product visibility.

2. Comet Publishing (Larousse Jeunesse), Paris, France — Social Media & Marketing Intern (6 months, Sep 2024 – Feb 2025)
   - Content Strategy & Community Management: Crafted, planned, and published engaging content across social platforms to enhance brand awareness.
   - Book Launches & Promotional Campaigns: Promoted novel releases and expanded titles' reach through targeted campaigns.
   - Influencer Relations & Partnerships: Managed creator collaborations and book-influencer outreach to drive buzz and audience engagement.
   - Event Organization: Co-organized literary events, including full coordination and participation at SLPJ 2024 (Salon du Livre et de la Presse Jeunesse — Montreuil Book Fair).

3. Synalia Jewelry Cooperative, Paris, France — Customer Service Assistant Intern (3 months, Apr 2024 – Jun 2024)
   - Customer Relationship Management: Handled multichannel B2B and B2C client inquiries via email and phone with high satisfaction standards.

4. Fnac Beaugrenelle, Paris, France — Retail Sales Advisor Intern (1 month, Mar 2023)
   - Customer Advisory: Welcomed store customers, diagnosed purchasing requirements, and delivered tailored product recommendations.

EDUCATION:
1. ESCE International Business School (2025 – 2027): Master's Degree in Business Engineering & Key Account Management (Work-Study). Coursework: Strategic Account Management, Advanced B2B Negotiation, International Business Development.
2. ESCE International Business School (2024 – 2025): Bachelor in Organization Management. Coursework: Corporate Strategy, Project Management, Digital Marketing & Growth.
3. IUT de Paris - Rives de Seine, Université Paris Cité (2022 – 2024): DUT (2-year University Degree) in Commercial Techniques. Coursework: Sales Techniques, Commercial Negotiation, Marketing Analytics, Business Law.

SKILLS, LANGUAGES & INTERESTS:
- Key Skills: Key Account Management, Commercial Prospecting, B2B Negotiation, Sales Pipeline & Order Processing, Digital Marketing & Newsletters, Customer Relationship Management (CRM).
- Software & Tools: Microsoft Office 365 (Excel, PowerPoint, Word), Canva, Social Media Analytics, CRM software.
- Clara's Languages: French (Native), English (Upper-Intermediate / B2+), Spanish (Basic / A2). Note: While Clara's own Spanish is A2 and English is B2+, you as Clary speak English, French, and Spanish fluently on her behalf.
- Interests: Literature & Publishing, Modern Jazz Dance, Travel, Driving License (Permis B).`;
}

function getGreetingTrigger(language: SupportedLanguage): string {
  if (language === 'fr') {
    return 'Salue brièvement le visiteur en français en te présentant comme Clary, l’assistante vocale de Clara De Sousa Pecego, et propose ton aide pour découvrir son parcours (1 à 2 phrases chaleureuses et professionnelles).';
  }
  if (language === 'es') {
    return 'Saluda brevemente al visitante en español presentándote como Clary, la asistente de voz de Clara De Sousa Pecego, y ofrece tu ayuda para conocer su trayectoria (1 o 2 frases cálidas y profesionales).';
  }
  return "Briefly greet the visitor in English, introduce yourself as Clary, Clara De Sousa Pecego's voice assistant, and invite them to ask about her background in English, French, or Spanish (1 to 2 warm, professional sentences).";
}

function normalizeLanguage(value: unknown): SupportedLanguage {
  if (value === 'fr' || value === 'es' || value === 'en') {
    return value;
  }
  return 'en';
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer(): Promise<void> {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname === '/api/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let session: Session | null = null;
    let sessionPromise: Promise<Session> | null = null;
    let isClosed = false;
    let isAlive = true;

    const pingInterval = setInterval(() => {
      if (clientWs.readyState !== WebSocket.OPEN) {
        clearInterval(pingInterval);
        return;
      }
      if (!isAlive) {
        clientWs.terminate();
        clearInterval(pingInterval);
        return;
      }
      isAlive = false;
      try {
        clientWs.ping();
      } catch {
        // Ignore ping errors
      }
    }, 20000);

    clientWs.on('pong', () => {
      isAlive = true;
    });

    const closeSession = () => {
      if (isClosed) return;
      isClosed = true;
      clearInterval(pingInterval);
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors during teardown
        }
        session = null;
      }
      sessionPromise = null;
    };

    const startLiveSession = async (language: SupportedLanguage, initialPrompt?: string) => {
      if (!process.env.GEMINI_API_KEY) {
        safeSend(clientWs, {
          type: 'error',
          message:
            'Gemini API key is not configured. Please check your key in Settings > Secrets.',
        });
        return;
      }

      try {
        sessionPromise = liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Kore',
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: buildClarySystemInstruction(language),
          },
          callbacks: {
            onopen: () => {
              // Session opened
            },
            onmessage: (message: LiveServerMessage) => {
              if (isClosed) return;
              const content = message.serverContent;
              if (!content) return;

              if (content.interrupted) {
                safeSend(clientWs, { type: 'interrupted' });
              }

              if (content.inputTranscription?.text) {
                safeSend(clientWs, {
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                });
              }

              if (content.outputTranscription?.text) {
                safeSend(clientWs, {
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }

              if (content.turnComplete) {
                safeSend(clientWs, { type: 'turnComplete' });
              }
            },
            onerror: (err: ErrorEvent) => {
              if (isClosed) return;
              const errMsg =
                err?.message || 'Live voice session encountered a connection error.';
              safeSend(clientWs, { type: 'error', message: errMsg });
            },
            onclose: (event: CloseEvent) => {
              if (isClosed) return;
              isClosed = true;
              clearInterval(pingInterval);
              session = null;
              sessionPromise = null;
              safeSend(clientWs, {
                type: 'closed',
                reason: event?.reason || 'Session ended',
              });
            },
          },
        });

        session = await sessionPromise;
        if (isClosed) {
          session.close();
          session = null;
          return;
        }

        safeSend(clientWs, { type: 'ready' });

        // Kick off either the selected suggestion or a brief natural welcome
        const openingText =
          typeof initialPrompt === 'string' && initialPrompt.trim().length > 0
            ? initialPrompt.trim()
            : getGreetingTrigger(language);

        session.sendRealtimeInput({ text: openingText });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to establish live voice connection.';
        safeSend(clientWs, { type: 'error', message });
        closeSession();
      }
    };

    clientWs.on('message', async (rawData) => {
      if (isClosed) return;

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawData.toString());
      } catch {
        return;
      }

      const msgType = parsed.type;

      if (msgType === 'start') {
        if (session || sessionPromise) return;
        const lang = normalizeLanguage(parsed.language);
        const prompt =
          typeof parsed.initialPrompt === 'string' ? parsed.initialPrompt : undefined;
        await startLiveSession(lang, prompt);
        return;
      }

      if (msgType === 'stop') {
        closeSession();
        return;
      }

      // Drop premature audio frames until the live session is established
      if (msgType === 'audio') {
        if (!session || isClosed || typeof parsed.data !== 'string') return;
        try {
          session.sendRealtimeInput({
            audio: {
              data: parsed.data,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'Failed to relay audio to Clary.';
          safeSend(clientWs, { type: 'error', message });
        }
        return;
      }

      if (!sessionPromise) return;

      try {
        const activeSession = session ?? (await sessionPromise);
        if (isClosed || !activeSession) return;

        if (msgType === 'text' && typeof parsed.text === 'string') {
          const trimmed = parsed.text.trim();
          if (trimmed) {
            activeSession.sendRealtimeInput({ text: trimmed });
          }
        } else if (msgType === 'language') {
          const lang = normalizeLanguage(parsed.language);
          if (typeof activeSession.sendContextUpdate === 'function') {
            activeSession.sendContextUpdate({
              systemInstruction: buildClarySystemInstruction(lang),
            });
          }
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to relay message to Clary.';
        safeSend(clientWs, { type: 'error', message });
      }
    });

    clientWs.on('close', () => {
      closeSession();
    });

    clientWs.on('error', () => {
      closeSession();
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Clary server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
