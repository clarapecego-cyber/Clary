import 'dotenv/config';
import crypto from 'crypto';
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

type LiveOutboundEvent =
  | { type: 'ready' }
  | { type: 'audio'; data: string }
  | { type: 'inputTranscript'; text: string }
  | { type: 'outputTranscript'; text: string }
  | { type: 'interrupted' }
  | { type: 'turnComplete' }
  | { type: 'error'; message: string }
  | { type: 'closed'; reason: string };

interface ManagedLiveSession {
  sendAudio: (base64Pcm16: string) => void;
  sendText: (text: string) => Promise<void>;
  updateLanguage: (language: SupportedLanguage) => Promise<void>;
  close: () => void;
}

interface HttpLiveSessionEntry {
  managed: ManagedLiveSession;
  queue: LiveOutboundEvent[];
  res: express.Response | null;
  heartbeat: ReturnType<typeof setInterval> | null;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  closed: boolean;
}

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

function createClaryLiveSession(
  language: SupportedLanguage,
  initialPrompt: string | undefined,
  emit: (event: LiveOutboundEvent) => void,
): ManagedLiveSession {
  let session: Session | null = null;
  let isClosed = false;

  const close = () => {
    if (isClosed) return;
    isClosed = true;
    if (session) {
      try {
        session.close();
      } catch {
        // Ignore close errors during teardown
      }
      session = null;
    }
  };

  if (!process.env.GEMINI_API_KEY) {
    emit({
      type: 'error',
      message:
        'Gemini API key is not configured. Please check your key in Settings > Secrets.',
    });
    isClosed = true;
    return {
      sendAudio: () => {},
      sendText: async () => {},
      updateLanguage: async () => {},
      close,
    };
  }

  const sessionPromise: Promise<Session | null> = liveAi.live
    .connect({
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
            emit({ type: 'interrupted' });
          }

          if (content.inputTranscription?.text) {
            emit({
              type: 'inputTranscript',
              text: content.inputTranscription.text,
            });
          }

          if (content.outputTranscription?.text) {
            emit({
              type: 'outputTranscript',
              text: content.outputTranscription.text,
            });
          }

          for (const part of content.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) {
              emit({
                type: 'audio',
                data: part.inlineData.data,
              });
            }
          }

          if (content.turnComplete) {
            emit({ type: 'turnComplete' });
          }
        },
        onerror: (err: ErrorEvent) => {
          if (isClosed) return;
          const errMsg =
            err?.message || 'Live voice session encountered a connection error.';
          emit({ type: 'error', message: errMsg });
        },
        onclose: (event: CloseEvent) => {
          if (isClosed) return;
          isClosed = true;
          session = null;
          emit({
            type: 'closed',
            reason: event?.reason || 'Session ended',
          });
        },
      },
    })
    .then((connected) => {
      if (isClosed) {
        try {
          connected.close();
        } catch {
          // Ignore
        }
        return null;
      }
      session = connected;
      emit({ type: 'ready' });

      const openingText =
        typeof initialPrompt === 'string' && initialPrompt.trim().length > 0
          ? initialPrompt.trim()
          : getGreetingTrigger(language);

      connected.sendRealtimeInput({ text: openingText });
      return connected;
    })
    .catch((err) => {
      if (!isClosed) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to establish live voice connection.';
        emit({ type: 'error', message });
        close();
      }
      return null;
    });

  return {
    sendAudio: (base64Pcm16: string) => {
      if (isClosed || !session) return;
      try {
        session.sendRealtimeInput({
          audio: {
            data: base64Pcm16,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to relay audio to Clary.';
        emit({ type: 'error', message });
      }
    },
    sendText: async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isClosed) return;
      const active = session ?? (await sessionPromise);
      if (!active || isClosed) return;
      try {
        active.sendRealtimeInput({ text: trimmed });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to send message to Clary.';
        emit({ type: 'error', message });
      }
    },
    updateLanguage: async (nextLang: SupportedLanguage) => {
      if (isClosed) return;
      const active = session ?? (await sessionPromise);
      if (!active || isClosed) return;
      try {
        if (typeof active.sendContextUpdate === 'function') {
          active.sendContextUpdate({
            systemInstruction: buildClarySystemInstruction(nextLang),
          });
        }
      } catch {
        // Ignore non-fatal context update failure
      }
    },
    close,
  };
}

function safeWsSend(ws: WebSocket, payload: LiveOutboundEvent): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function writeSseEvent(res: express.Response, event: LiveOutboundEvent): void {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const httpSessions = new Map<string, HttpLiveSessionEntry>();

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  const destroyHttpSession = (sessionId: string) => {
    const entry = httpSessions.get(sessionId);
    if (!entry) return;
    entry.closed = true;
    httpSessions.delete(sessionId);
    if (entry.heartbeat) {
      clearInterval(entry.heartbeat);
      entry.heartbeat = null;
    }
    if (entry.cleanupTimer) {
      clearTimeout(entry.cleanupTimer);
      entry.cleanupTimer = null;
    }
    entry.managed.close();
    if (entry.res && !entry.res.writableEnded) {
      entry.res.end();
    }
    entry.res = null;
  };

  // HTTP/2 SSE + POST bridge for environments where iframe proxies reject WebSocket upgrades
  app.post('/api/live/session', (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Gemini API key is not configured. Please check Settings > Secrets.',
      });
      return;
    }

    const sessionId = crypto.randomUUID();
    const language = normalizeLanguage(req.body?.language);
    const initialPrompt =
      typeof req.body?.initialPrompt === 'string' ? req.body.initialPrompt : undefined;

    const entry: HttpLiveSessionEntry = {
      managed: null as unknown as ManagedLiveSession,
      queue: [],
      res: null,
      heartbeat: null,
      cleanupTimer: setTimeout(() => {
        if (!entry.res) {
          destroyHttpSession(sessionId);
        }
      }, 20000),
      closed: false,
    };

    entry.managed = createClaryLiveSession(language, initialPrompt, (event) => {
      if (entry.closed) return;
      if (entry.res && !entry.res.writableEnded) {
        writeSseEvent(entry.res, event);
        if (event.type === 'closed' || event.type === 'error') {
          destroyHttpSession(sessionId);
        }
      } else {
        entry.queue.push(event);
      }
    });

    httpSessions.set(sessionId, entry);
    res.json({ sessionId });
  });

  app.get('/api/live/stream/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    const entry = httpSessions.get(sessionId);
    if (!entry || entry.closed) {
      res.status(404).json({ error: 'Voice session not found.' });
      return;
    }

    if (entry.cleanupTimer) {
      clearTimeout(entry.cleanupTimer);
      entry.cleanupTimer = null;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    entry.res = res;

    // Flush any events queued while the client opened the SSE stream
    while (entry.queue.length > 0) {
      const next = entry.queue.shift()!;
      writeSseEvent(res, next);
      if (next.type === 'closed' || next.type === 'error') {
        destroyHttpSession(sessionId);
        return;
      }
    }

    entry.heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 15000);

    req.on('close', () => {
      destroyHttpSession(sessionId);
    });
  });

  app.post('/api/live/input/:sessionId', async (req, res) => {
    const { sessionId } = req.params;
    const entry = httpSessions.get(sessionId);
    if (!entry || entry.closed) {
      res.status(404).json({ error: 'Voice session is no longer active.' });
      return;
    }

    const body = req.body ?? {};
    const msgType = body.type;

    if (msgType === 'audio' && typeof body.data === 'string') {
      entry.managed.sendAudio(body.data);
    } else if (msgType === 'text' && typeof body.text === 'string') {
      await entry.managed.sendText(body.text);
    } else if (msgType === 'language') {
      await entry.managed.updateLanguage(normalizeLanguage(body.language));
    } else if (msgType === 'stop') {
      destroyHttpSession(sessionId);
    }

    res.status(204).end();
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
    let managed: ManagedLiveSession | null = null;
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
        // Ignore
      }
    }, 20000);

    clientWs.on('pong', () => {
      isAlive = true;
    });

    const closeAll = () => {
      if (isClosed) return;
      isClosed = true;
      clearInterval(pingInterval);
      if (managed) {
        managed.close();
        managed = null;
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
        if (managed) return;
        const lang = normalizeLanguage(parsed.language);
        const prompt =
          typeof parsed.initialPrompt === 'string' ? parsed.initialPrompt : undefined;
        managed = createClaryLiveSession(lang, prompt, (event) => {
          if (!isClosed) {
            safeWsSend(clientWs, event);
          }
        });
        return;
      }

      if (msgType === 'stop') {
        closeAll();
        return;
      }

      if (!managed) return;

      if (msgType === 'audio' && typeof parsed.data === 'string') {
        managed.sendAudio(parsed.data);
      } else if (msgType === 'text' && typeof parsed.text === 'string') {
        await managed.sendText(parsed.text);
      } else if (msgType === 'language') {
        await managed.updateLanguage(normalizeLanguage(parsed.language));
      }
    });

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);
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
