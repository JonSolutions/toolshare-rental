const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// In-memory data store. Kept intentionally simple since the app only
// needs to survive a single server process lifetime for this exercise.
let tools = [];
let rentals = [];
let nextToolId = 1;
let nextRentalId = 1;

function findTool(id) {
  return tools.find((t) => t.id === id) || null;
}

function enrichTool(tool) {
  const activeRentals = rentals.filter((r) => r.toolId === tool.id && !r.canceled);
  const revenue = activeRentals.reduce((sum, r) => sum + r.cost, 0);
  return { ...tool, revenue: Math.floor(revenue * 100) / 100 };
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/tools', (req, res) => {
  res.json({
    tools: tools.map(enrichTool),
    rentals: rentals.filter((r) => !r.canceled)
  });
});

app.post('/api/tools', (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const rate = Number(req.body.rate);
  if (!name || !Number.isFinite(rate) || rate <= 0) {
    return res.status(400).json({ error: 'name and a positive daily rate are required' });
  }
  const tool = { id: nextToolId++, name, rate };
  tools.push(tool);
  res.status(201).json(enrichTool(tool));
});

app.delete('/api/tools/:id', (req, res) => {
  const id = req.params.id;
  const index = tools.findIndex((t) => t.id === id);
  if (index === -1) {
    return res.status(404).json({ error: `no tool with id ${id}` });
  }
  tools.splice(index, 1);
  res.status(200).json({ deleted: true, id });
});

app.post('/api/tools/:id/rent', (req, res) => {
  const toolId = Number(req.params.id);
  const tool = findTool(toolId);
  if (!tool) {
    return res.status(404).json({ error: `no tool with id ${toolId}` });
  }

  const newStart = new Date(req.body.start).getTime();
  const newEnd = new Date(req.body.end).getTime();
  if (!Number.isFinite(newStart) || !Number.isFinite(newEnd) || newStart >= newEnd) {
    return res.status(400).json({ error: 'a valid start date before the end date is required' });
  }

  const overlap = rentals.some((r) => {
    if (r.toolId !== toolId) return false;
    const rStart = new Date(r.start).getTime();
    const rEnd = new Date(r.end).getTime();
    return newStart <= rEnd && newEnd >= rStart;
  });
  if (overlap) {
    return res.status(409).json({ error: 'these dates overlap an existing rental' });
  }

  const days = (newEnd - newStart) / (1000 * 60 * 60 * 24);
  const cost = Math.floor(tool.rate * days * 100) / 100;

  const rental = {
    id: nextRentalId++,
    toolId,
    start: req.body.start,
    end: req.body.end,
    cost,
    canceled: false,
    toolName: tool.name
  };
  rentals.push(rental);
  res.status(201).json(rental);
});

app.delete('/api/rentals/:id', (req, res) => {
  const id = Number(req.params.id);
  const rental = rentals.find((r) => r.id === id);
  if (!rental) {
    return res.status(404).json({ error: `no rental with id ${id}` });
  }
  rental.canceled = true;
  res.status(200).json({ canceled: true, id });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`ToolShare backend listening on port ${PORT}`);
});

module.exports = app;
