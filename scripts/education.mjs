#!/usr/bin/env node
/**
 * Build the education pack from the code.
 *
 * The manual is data and the explanations are data, so the teaching material can be generated
 * instead of maintained twice. This writes docs/EDUCATION.md: four short lessons, the exact words
 * to say, the figures worth explaining, and the questions to ask before calling a lesson done.
 *
 * Regenerate with `npm run docs:education`. `docs:audit` fails if a manual card is missing here.
 */

import { MANUAL as cards } from '../src/manual/entries.ts';
import { EXPLANATIONS } from '../src/core/explain.ts';
import { WORDS } from '../src/manual/words.ts';
import { publishGuide } from './guide-output.mjs';
const explains = Object.values(EXPLANATIONS);

const LESSONS = [
  {
    n: 1,
    title: 'What slip is (and is not)',
    minutes: 3,
    cards: ['wallets', 'demo-link', 'explainer', 'glossary'],
    say: [
      'slip is a Give A Bit till. No sign-up. Your own wallet receives the money.',
      'A public wallet code lets slip make receiving addresses. Keep it private: it can reveal sales.',
      'If anything ever asks for a seed phrase, it is not slip.',
    ],
    check: ['They can say where the money lands.', 'They know slip cannot refund or move funds.'],
  },
  {
    n: 2,
    title: 'Take a sale, honestly',
    minutes: 4,
    cards: ['till', 'lightning', 'livetest'],
    say: [
      'Seen means the payment is still in the queue. Paid means it is inside a block.',
      'For an on-chain payment, check both the amount and the confirmation. Never rely on a customer screenshot.',
      'A manual confirmation records your word, not a network check.',
    ],
    check: ['They can explain seen vs paid without notes.', 'They know the exact-amount warning matters.'],
  },
  {
    n: 3,
    title: 'Close the day and keep proof',
    minutes: 4,
    cards: ['history', 'anchor', 'verify', 'letter'],
    say: [
      'The day close counts completed sales only, split by how the money arrived.',
      'A digest is a fingerprint of your books. Sending it for a timestamp is not yet proof.',
      'A receipt proof is a record the customer keeps; you can check one in seconds.',
    ],
    check: ['They can read a day close aloud.', 'They know stamped is not the same as confirmed.'],
  },
  {
    n: 4,
    title: 'Hand it over and keep it safe',
    minutes: 3,
    cards: ['pair', 'backup', 'assist', 'selftest'],
    say: [
      'A handover note tells the next person what is in flight.',
      'Test your encrypted backup before you need it. It cannot restore the wallet that spends your coins.',
      'Use Assistance to choose how much help appears on screen.',
    ],
    check: ['They can hand over and read the note.', 'They know where backups live and what is inside.'],
  },
];

const lines = [];
lines.push('# Education pack — slip');
lines.push('');
lines.push('_Generated from `src/manual/entries.ts` and `src/core/explain.ts`. Regenerate with `npm run docs:education`; `npm run docs:audit` fails if a card is missing here._');
lines.push('');
lines.push('## The four lessons (14 minutes total)');
lines.push('');
lines.push('| # | Lesson | Minutes | Cards used |');
lines.push('|---|---|---|---|');
for (const l of LESSONS) lines.push(`| ${l.n} | ${l.title} | ${l.minutes} | ${l.cards.join(', ')} |`);
lines.push('');

for (const l of LESSONS) {
  lines.push(`## Lesson ${l.n} — ${l.title} (${l.minutes} min)`);
  lines.push('');
  lines.push('**Say:**');
  for (const s of l.say) lines.push(`- ${s}`);
  lines.push('');
  lines.push('**Show:**');
  for (const id of l.cards) {
    const c = cards.find((x) => x.id === id);
    if (!c) throw new Error(`Unknown lesson card: ${id}`);
    lines.push(`- \`${id}\` — ${c.title}: ${c.why}`);
  }
  lines.push('');
  lines.push('**Check before moving on:**');
  for (const c of l.check) lines.push(`- [ ] ${c}`);
  lines.push('');
}

lines.push('## Every card, in its own words');
lines.push('');
for (const c of cards) {
  lines.push(`### ${c.title}  \`${c.id}\``);
  lines.push('');
  lines.push(c.why, '', `**Say:** ${c.say}`, '', `**Tap:** ${c.where.join(' → ')}`);
  lines.push('');
  for (const s of c.steps) lines.push(`1. ${s}`);
  lines.push('');
  lines.push(`**Limit:** ${c.limit}`);
  lines.push('');
}

lines.push('## Figures worth explaining on camera');
lines.push('');
lines.push('| Figure | One sentence |');
lines.push('|---|---|');
for (const e of explains) lines.push(`| ${e.title} | ${e.plain} ${e.caveat} |`);
lines.push('');
lines.push('## Claims we can safely make');
lines.push('');
lines.push('- “No slip account or spending keys. Online checks use outside services.”');
lines.push('- “Seen is not paid. Check your own wallet if you are unsure.”');
lines.push('- “The money goes to your wallet, not to slip.”');
lines.push('- “Stamped means the digest was submitted — the Bitcoin attestation arrives later.”');
lines.push('- “A manual line is a human\'s word, and the day close says how much of it was manual.”');
lines.push('');
lines.push('## Claims we must never make');
lines.push('');
lines.push('- That slip holds, moves, refunds or recovers money.');
lines.push('- That a mempool payment is confirmed.');
lines.push('- That a Silent Payment can be watched without the wallet\'s scan key.');
lines.push('- That a demo or a rehearsal involved real money.');
lines.push('');

publishGuide('EDUCATION',lines);
publishGuide('GLOSSARY',[
  '# Plain words for the counter', '',
  'Generated from the same words you can search in slip. Edit `src/manual/words.ts`, then run `npm run docs:sync`.', '',
  '[Set up a wallet](MERCHANT_GUIDE.md) · [Practice a sale](TRIAL-KIT.md) · [Teach a teammate](EDUCATION.md)', '',
  ...WORDS.flatMap(e=>[`## ${e.term}`, '', e.plain, '', `**In detail:** ${e.technical}`, '']),
]);
