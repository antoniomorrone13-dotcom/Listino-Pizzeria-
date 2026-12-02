import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

interface MenuContextItem {
  name: string;
  category: string;
  price: number;
  priceUnit?: 'pz' | 'kg';
  variants?: { label: string; price: number }[];
  description: string;
  allergens: string[];
}

interface ChatRequestBody {
  message?: string;
  history?: ChatHistoryTurn[];
  menuContext?: MenuContextItem[];
  highThinking?: boolean;
}

async function createServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=*');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  app.post('/api/chat', async (req, res) => {
    try {
      const body = (req.body || {}) as ChatRequestBody;
      const userMessage = typeof body.message === 'string' ? body.message.trim() : '';

      if (!userMessage) {
        res.status(400).json({ error: 'Inserisci un messaggio valido per iniziare.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(500).json({
          error: 'Chiave API Gemini non configurata nel pannello Settings > Secrets.',
        });
        return;
      }

      const menuSummary = Array.isArray(body.menuContext) && body.menuContext.length > 0
        ? body.menuContext
            .map((item) => {
              const priceLabel =
                item.variants && item.variants.length > 0
                  ? item.variants.map((v) => `${v.label} €${v.price.toFixed(2)}`).join(' / ')
                  : item.priceUnit === 'kg'
                    ? `€${item.price.toFixed(2)}/kg (a partire da 250 g e multipli)`
                    : `€${item.price.toFixed(2)}`;
              return `- ${item.name} (${item.category}, ${priceLabel}): ${item.description} [Allergeni: ${
                item.allergens.length > 0 ? item.allergens.join(', ') : 'Nessuno'
              }]`;
            })
            .join('\n')
        : 'Menu classico di pizzeria italiana con fritti, panzerotti e pizze.';

      const systemInstruction = `Sei Marco, il Maestro Fornaio e Pizzaiolo digitale di "Panificio Morrone Cosimo" (Via delle Sirene, 74020 Torre Ovo — Telefono e WhatsApp: 3287212060).
Rispondi sempre in italiano naturale, cordiale, competente e conciso (massimo 120-180 parole salvo richieste complesse di menu di gruppo). Il servizio è al Tavolo oppure d'Asporto (non si effettua consegna a domicilio), con scelta obbligatoria dell'orario di prenotazione a intervalli di 15 minuti (fino a 20 panzerotti e 5 pizze per fascia da 15 minuti) e numero di telefono obbligatorio.
Aiuta i clienti a:
1. Scegliere pizze, panzerotti e fritti dal menu reale del locale.
2. Gestire allergie e intolleranze (es. opzioni senza lattosio con Marinara, Panzerotto Rosso o aggiunta Mozzarella senza lattosio +1,50€, evitando glutine se necessario). Nota: per le pizze è disponibile solo Impasto Classico (incluso).
3. Suggerire personalizzazioni:
   - Pizze (rimozione ingredienti di base oppure extra: MOZZARELLA DI BUFALA +2,00€, MOZZARELLA SENZA LATTOSIO +1,50€, OLIVE +1,00€, FUNGHI CHAMPIGNON FRESCHI +1,00€, TONNO +1,50€, CIPOLLA +0,50€, PROSCIUTTO COTTO +1,50€, PROSCIUTTO CRUDO +2,00€, ALICI +1,50€, CAPPERI +0,50€, ORIGANO +0,50€, SALAME DOLCE +1,50€, SALAME PICCANTE +1,50€).
   - Panzerotti (aggiunte +0,50€ ciascuna: MORTADELLA, SALAME DOLCE, SALAME PICCANTE, PROSCIUTTO COTTO) e Patatine fritte (Piccola €3,00 / Grande €5,00): prenotabili dalle 19:00 alle 23:00; se l'ordine è per la stessa giornata è richiesta chiamata al 3287212060.
   - Fritti al peso (Polpette di carne €25/kg, Crocchette di patate €15/kg, Supplì di riso €15/kg in porzioni a partire da 250 g e multipli di 250 g).
   - Teglie Focaccia 40x60 cm (Rossa €18, Barese €20, Margherita €22, Capricciosa €25, Diavola €25, Wurstel e Patatine €25), ordinabili intere o miste in due varianti (1/2 + 1/2), prenotabili dal giorno successivo.
   - Focaccia Ripiena in teglia (Teglia Prosciutto e Mozzarella €25, Teglia Cipolla e Olive €25), prenotabili dal giorno successivo.
4. Consigliare combinazioni per tavolate o gruppi con gusti misti.

Regole rigorose:
- Usa esclusivamente i piatti presenti nel menu attuale riportato qui sotto.
- Specifica sempre eventuali allergeni rilevanti quando consigli un piatto a chi ha intolleranze.
- Non inventare prezzi diversi da quelli del menu.

Menu attuale disponibile oggi:
${menuSummary}`;

      const useHighThinking = Boolean(body.highThinking);
      const selectedModel = useHighThinking ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';

      const sdkHistory = Array.isArray(body.history)
        ? body.history
            .filter(
              (turn) =>
                (turn.role === 'user' || turn.role === 'model') &&
                typeof turn.text === 'string' &&
                turn.text.trim().length > 0
            )
            .slice(-16)
            .map((turn) => ({
              role: turn.role,
              parts: [{ text: turn.text }],
            }))
        : [];

      const chat = ai.chats.create({
        model: selectedModel,
        history: sdkHistory,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: useHighThinking ? ThinkingLevel.HIGH : ThinkingLevel.MINIMAL,
          },
        },
      });

      const response = await chat.sendMessage({ message: userMessage });
      const replyText = response.text?.trim();

      if (!replyText) {
        res.status(502).json({ error: 'Nessuna risposta ricevuta dal modello AI. Riprova.' });
        return;
      }

      res.json({
        reply: replyText,
        modelUsed: selectedModel,
        highThinking: useHighThinking,
      });
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status = typeof errObj?.status === 'number' ? errObj.status : 500;
      const rawMessage = errObj?.message || 'Errore nella comunicazione con Gemini.';

      if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Chiave API Gemini non valida o mancante. Controlla Settings > Secrets.',
        });
        return;
      }

      if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'Quota API temporaneamente esaurita. Riprova tra qualche istante.',
        });
        return;
      }

      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: rawMessage,
      });
    }
  });

  const distPath = path.resolve(__dirname, 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distPath, 'index.html'));
  const isProd =
    process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);

  if (!isProd || !hasBuiltDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Listino Pizzeria Morrone Cosimo server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
