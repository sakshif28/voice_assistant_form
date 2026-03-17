const express = require('express');
const http = require('http');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = 3000;

// Serve static files
app.use(express.static('public'));
app.use(express.json());

// Form fields order and prompts
const FIELDS = [
  { id: 'name', prompt: 'What is your full name?', type: 'text' },
  { id: 'email', prompt: 'What is your email?', type: 'email' },
  { id: 'phone', prompt: 'Phone number?', type: 'tel' },
  { id: 'position', prompt: 'Position applying for? (Software Engineer, Data Analyst, Product Manager, Designer, Other)', type: 'select', options: ['Software Engineer', 'Data Analyst', 'Product Manager', 'Designer', 'Other'] },
  { id: 'experience', prompt: 'Years of experience?', type: 'number' },
  { id: 'skills', prompt: 'Key skills, comma separated?', type: 'text' },
  { id: 'coverLetter', prompt: 'Why are you a good fit? Tell me about yourself.', type: 'textarea' }
];

// Client state
const clients = new Map(); // ws -> {index: 0, formData: {}}

wss.on('connection', (ws) => {
  console.log('Client connected');
  const clientState = { index: 0, formData: {} };
  clients.set(ws, clientState);

  sendState(ws);

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      if (data.type === 'transcript') {
        processTranscript(ws, data.transcript);
      }
    } catch (e) {
      console.error('Message parse error:', e);
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    console.log('Client disconnected');
  });
});

function processTranscript(ws, transcript) {
  const state = clients.get(ws);
  if (!state) return;

  const extracts = extractAll(transcript);
  let filledAny = false;
  Object.entries(extracts).forEach(([id, val]) => {
    if (val && !state.formData[id]) {
      state.formData[id] = val;
      console.log(`Filled ${id}: ${val}`);
      filledAny = true;
    }
  });

  if (filledAny) {
    updateIndex(state);
  } else {
    console.log('No new info matched');
  }

  sendState(ws);
}

function extractAll(text) {
  const results = {};
  const lowerText = text.toLowerCase();

  // Name - capitalized phrases
  const nameMatch = text.match(/[A-Z][a-z]+(?: [A-Z][a-z]+)+/);
  if (nameMatch) results.name = nameMatch[0];

  // Email - robust, keep original case
  const emailMatch = text.match(/([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*)/);
  if (emailMatch) results.email = emailMatch[1];


  // Phone
  const phoneMatch = text.match(/(\+?\d[\d -().]{8,})/);
  if (phoneMatch) results.phone = phoneMatch[1];


  // Position fuzzy
  const posMatch = FIELDS[3].options.find(opt => lowerText.includes(opt.toLowerCase()));
  if (posMatch) results.position = posMatch;

  // Experience
  const expMatch = lowerText.match(/(\d+(?:\.\d+)?)/);
  if (expMatch) results.experience = parseInt(expMatch[1]);

  // Skills - keywords or list
  if (lowerText.includes('skills') || lowerText.match(/[a-z]+ (?:, |and )?[a-z]+/i)) {
    const skillsMatch = text.match(/[A-Za-z ,]+/g);
    if (skillsMatch) results.skills = skillsMatch.slice(0,5).join(', ');
  }

  // Cover letter - fallback long text
  if (lowerText.includes('why') || lowerText.includes('fit') || text.length > 50) {
    results.coverLetter = text;
  }

  return results;
}

function updateIndex(state) {
  const filledIds = Object.keys(state.formData);
  state.index = FIELDS.findIndex(f => !filledIds.includes(f.id));
  if (state.index === -1) state.index = FIELDS.length;
}

function sendState(ws) {
  const state = clients.get(ws);
  if (!state) return;

  const nextPrompt = state.index < FIELDS.length ? FIELDS[state.index].prompt : 'All fields complete!';
  const isComplete = state.index >= FIELDS.length;

  ws.send(JSON.stringify({
    type: 'state',
    index: state.index,
    formData: state.formData,
    prompt: nextPrompt,
    complete: isComplete
  }));
}

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
