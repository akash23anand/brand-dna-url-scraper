import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import { brandDNARouter } from './routes/brand-dna.js';
import { env, requireOpenAIKey } from './env.js';

requireOpenAIKey();

const app = express();
app.use(
  cors({
    origin: true
  })
);
app.use(express.json({ limit: '10mb' }));

app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/brand-dna', brandDNARouter());

app.listen(env.PORT, () => {
  console.log(`Brand DNA API listening on port ${env.PORT}`);
});
