const express = require('express');
const http = require('http');
const WebSocket = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const PORT = 3000;

app.use(express.static('public'));
app.use(express.json());

// Full recruitment form fields — conversational prompts
const FIELDS = [
  // --- Personal Information ---
  { id: 'name', section: 'Personal Information', prompt: "Hi there! Let's get started with your application. What's your full name?", type: 'text' },
  { id: 'email', section: 'Personal Information', prompt: "Thanks! What's your email address?", type: 'email' },
  { id: 'phone', section: 'Personal Information', prompt: "And your phone number?", type: 'tel' },
  { id: 'dob', section: 'Personal Information', prompt: "What's your date of birth? You can say it like March 15 1995.", type: 'date' },
  { id: 'address', section: 'Personal Information', prompt: "What's your current city or address?", type: 'text' },
  { id: 'linkedin', section: 'Personal Information', prompt: "Do you have a LinkedIn profile URL or username? If not, just say skip.", type: 'text' },

  // --- Position Details ---
  { id: 'position', section: 'Position Details', prompt: "Which position are you applying for? We have Software Engineer, Data Analyst, Product Manager, Designer, or Other.", type: 'select', options: ['Software Engineer', 'Data Analyst', 'Product Manager', 'Designer', 'Other'] },
  { id: 'department', section: 'Position Details', prompt: "Which department would you prefer? Options are Engineering, Marketing, Sales, Operations, or HR.", type: 'select', options: ['Engineering', 'Marketing', 'Sales', 'Operations', 'HR'] },
  { id: 'jobType', section: 'Position Details', prompt: "Are you looking for Full-time, Part-time, Contract, or Internship?", type: 'select', options: ['Full-time', 'Part-time', 'Contract', 'Internship'] },
  { id: 'startDate', section: 'Position Details', prompt: "When can you start? You can say immediately, or a specific date.", type: 'text' },
  { id: 'salaryExpectation', section: 'Position Details', prompt: "What's your expected salary range or annual compensation expectation?", type: 'text' },

  // --- Education ---
  { id: 'degree', section: 'Education', prompt: "What's your highest degree? For example, Bachelor's, Master's, PhD, or High School.", type: 'text' },
  { id: 'university', section: 'Education', prompt: "Which university or institution did you attend?", type: 'text' },
  { id: 'graduationYear', section: 'Education', prompt: "What year did you graduate?", type: 'text' },

  // --- Experience & Skills ---
  { id: 'experience', section: 'Experience & Skills', prompt: "How many years of professional experience do you have?", type: 'number' },
  { id: 'currentCompany', section: 'Experience & Skills', prompt: "Where are you currently working? If you're not working, just say not employed.", type: 'text' },
  { id: 'currentRole', section: 'Experience & Skills', prompt: "What's your current or most recent job title?", type: 'text' },
  { id: 'skills', section: 'Experience & Skills', prompt: "List your key skills. You can name as many as you'd like — for example, JavaScript, Python, React, team management.", type: 'skills' },
  { id: 'certifications', section: 'Experience & Skills', prompt: "Do you have any certifications? Like AWS Certified, PMP, Scrum Master? Say none if not.", type: 'text' },

  // --- Additional Information ---
  { id: 'languages', section: 'Additional Information', prompt: "What languages do you speak? For example, English, Hindi, Spanish.", type: 'text' },
  { id: 'willingToRelocate', section: 'Additional Information', prompt: "Are you willing to relocate if needed? Say yes or no.", type: 'select', options: ['Yes', 'No', 'Maybe'] },
  { id: 'referral', section: 'Additional Information', prompt: "How did you hear about us? For example, LinkedIn, referral, job board, or company website.", type: 'text' },
  { id: 'coverLetter', section: 'Additional Information', prompt: "Last one! Tell me briefly why you'd be a great fit for this role.", type: 'textarea' }
];

// Confirmation templates
const CONFIRMATIONS = {
  name: (v) => `Great, nice to meet you ${v}!`,
  email: (v) => `Email noted as ${v}.`,
  phone: (v) => `Got your number.`,
  dob: (v) => `Date of birth recorded.`,
  address: (v) => `Location noted as ${v}.`,
  linkedin: (v) => v.toLowerCase() === 'skip' ? `No problem, moving on.` : `LinkedIn noted.`,
  position: (v) => `${v}, nice choice!`,
  department: (v) => `${v} department, got it.`,
  jobType: (v) => `${v} position, noted.`,
  startDate: (v) => `Start date: ${v}.`,
  salaryExpectation: (v) => `Salary expectation noted.`,
  degree: (v) => `${v}, nice!`,
  university: (v) => `${v}, noted.`,
  graduationYear: (v) => `Graduated ${v}, got it.`,
  experience: (v) => `${v} years of experience, great.`,
  currentCompany: (v) => `Currently at ${v}, noted.`,
  currentRole: (v) => `${v}, got it.`,
  skills: (v) => `Great skills! I've noted them all down.`,
  certifications: (v) => v.toLowerCase() === 'none' ? `No certifications, no worries.` : `Certifications noted.`,
  languages: (v) => `Languages recorded.`,
  willingToRelocate: (v) => `Relocation preference: ${v}.`,
  referral: (v) => `Thanks for letting us know.`,
  coverLetter: (v) => `Thanks for sharing that!`
};

const clients = new Map();

wss.on('connection', (ws) => {
  console.log('Client connected');
  const clientState = { index: 0, formData: {} };
  clients.set(ws, clientState);
  sendState(ws, null);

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

  const currentField = FIELDS[state.index];
  if (!currentField) {
    sendState(ws, null);
    return;
  }

  const value = extractForField(currentField, transcript);

  if (value) {
    state.formData[currentField.id] = value;
    console.log(`Filled ${currentField.id}: ${value}`);
    updateIndex(state);
    const confirm = (CONFIRMATIONS[currentField.id] || (() => 'Got it.'))(value);
    sendState(ws, confirm);
  } else {
    ws.send(JSON.stringify({
      type: 'retry',
      message: `Sorry, I didn't quite catch that. ${currentField.prompt}`
    }));
  }
}

function extractForField(field, text) {
  const lowerText = text.toLowerCase().trim();
  const cleanText = text.trim();

  switch (field.id) {
    case 'name': {
      const cleaned = text.replace(/[^a-zA-Z\s]/g, '').trim();
      if (cleaned.length >= 2) {
        return cleaned.split(' ')
          .filter(w => w.length > 0)
          .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ');
      }
      return '';
    }
    case 'email': {
      let normalized = text
        .replace(/\s+at\s+/gi, '@')
        .replace(/\s+dot\s+/gi, '.')
        .replace(/\s/g, '');
      const emailMatch = normalized.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
      return emailMatch ? emailMatch[1].toLowerCase() : '';
    }
    case 'phone': {
      const digits = text.replace(/[^\d+]/g, '');
      if (digits.length >= 10) return digits;
      const phoneMatch = text.match(/(\+?\d[\d\s\-().]{8,})/);
      return phoneMatch ? phoneMatch[1].replace(/\s/g, '') : '';
    }
    case 'dob': {
      // Accept spoken dates like "March 15 1995" or "15/03/1995"
      return cleanText || '';
    }
    case 'address':
    case 'linkedin':
    case 'startDate':
    case 'salaryExpectation':
    case 'university':
    case 'graduationYear':
    case 'currentCompany':
    case 'currentRole':
    case 'certifications':
    case 'languages':
    case 'referral': {
      return cleanText || '';
    }
    case 'position': {
      const posMatch = field.options.find(opt => lowerText.includes(opt.toLowerCase()));
      return posMatch || '';
    }
    case 'department': {
      const depMatch = field.options.find(opt => lowerText.includes(opt.toLowerCase()));
      return depMatch || '';
    }
    case 'jobType': {
      const typeMatch = field.options.find(opt => lowerText.includes(opt.toLowerCase()));
      return typeMatch || '';
    }
    case 'willingToRelocate': {
      if (lowerText.includes('maybe')) return 'Maybe';
      if (lowerText.includes('yes') || lowerText.includes('sure') || lowerText.includes('yeah')) return 'Yes';
      if (lowerText.includes('no') || lowerText.includes('nah') || lowerText.includes('not')) return 'No';
      return '';
    }
    case 'experience': {
      const numMatch = text.match(/(\d+)/);
      return numMatch ? numMatch[1] : '';
    }
    case 'degree': {
      return cleanText || '';
    }
    case 'skills': {
      // Accept full spoken text as comma-separated skills
      // Clean up and normalize
      const cleaned = text
        .replace(/\band\b/gi, ',')
        .replace(/\balso\b/gi, ',')
        .split(/[,]+/)
        .map(s => s.trim())
        .filter(s => s.length > 0 && !/^(my|skills|are|i|know|have|include|like|such|as)$/i.test(s))
        .map(s => s.charAt(0).toUpperCase() + s.slice(1))
        .join(', ');
      return cleaned || '';
    }
    case 'coverLetter': {
      return cleanText || '';
    }
    default:
      return cleanText || '';
  }
}

function updateIndex(state) {
  const filledIds = Object.keys(state.formData);
  const nextIndex = FIELDS.findIndex(f => !filledIds.includes(f.id));
  state.index = nextIndex === -1 ? FIELDS.length : nextIndex;
}

function sendState(ws, confirmMessage) {
  const state = clients.get(ws);
  if (!state) return;

  const nextPrompt = state.index < FIELDS.length
    ? FIELDS[state.index].prompt
    : "That's everything! Your application is complete. You can go ahead and submit it now.";
  const isComplete = state.index >= FIELDS.length;
  const currentField = state.index < FIELDS.length ? FIELDS[state.index] : null;

  ws.send(JSON.stringify({
    type: 'state',
    index: state.index,
    formData: state.formData,
    prompt: nextPrompt,
    confirmMessage: confirmMessage || null,
    complete: isComplete,
    currentFieldId: currentField ? currentField.id : null,
    currentSection: currentField ? currentField.section : null,
    totalFields: FIELDS.length,
    fields: FIELDS.map(f => ({ id: f.id, section: f.section }))
  }));
}

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
