import React, { useCallback, useEffect, useState } from 'react';
import * as api from './api';
import './App.css';

function ToolCard({ tool, form, onFormChange, onDelete, onRent }) {
  async function handleRentSubmit(e) {
    e.preventDefault();
    await onRent(tool.id);
  }

  return (
    <div className="card" data-testid={`tool-${tool.id}`}>
      <div className="card-header">
        <strong>{tool.name}</strong>
        <div>
          <span data-testid={`rev-${tool.id}`} style={{ marginRight: '15px' }}>
            Revenue: ${tool.revenue.toFixed(2)}
          </span>
          <button className="danger" onClick={() => onDelete(tool.id)} data-testid={`del-tool-${tool.id}`}>
            Delete
          </button>
        </div>
      </div>
      <form onSubmit={handleRentSubmit} style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
        <label>
          Start:{' '}
          <input
            type="date"
            value={form.start || ''}
            onChange={(e) => onFormChange(tool.id, 'start', e.target.value)}
            required
          />
        </label>
        <label>
          End:{' '}
          <input
            type="date"
            value={form.end || ''}
            onChange={(e) => onFormChange(tool.id, 'end', e.target.value)}
            required
          />
        </label>
        <button type="submit" className="btn" data-testid={`rent-btn-${tool.id}`}>
          Rent
        </button>
      </form>
    </div>
  );
}

export default function App() {
  const [tools, setTools] = useState([]);
  const [rentals, setRentals] = useState([]);
  const [newTool, setNewTool] = useState({ name: '', rate: '' });
  const [rentalForms, setRentalForms] = useState({});
  const [error, setError] = useState('');

  const fetchData = useCallback(async () => {
    const data = await api.getData();
    setTools(data.tools);
    setRentals(data.rentals);
  }, []);

  useEffect(() => {
    fetchData().catch((e) => setError(e.message));
  }, [fetchData]);

  async function handleAddTool(e) {
    e.preventDefault();
    setError('');
    try {
      await api.addTool(newTool.name, newTool.rate);
      setNewTool({ name: '', rate: '' });
      await fetchData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteTool(id) {
    setError('');
    try {
      await api.deleteTool(id);
      await fetchData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRentTool(id) {
    setError('');
    try {
      const form = rentalForms[id] || {};
      await api.rentTool(id, form.start, form.end);
      setRentalForms((prev) => ({ ...prev, [id]: { start: '', end: '' } }));
      await fetchData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCancelRental(id) {
    setError('');
    try {
      await api.cancelRental(id);
    } catch (err) {
      setError(err.message);
    }
  }

  function updateForm(id, field, value) {
    setRentalForms((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  return (
    <div className="container">
      <h1>ToolShare Dashboard</h1>

      {error && (
        <div className="banner banner--error" data-testid="error-banner">
          {error}
        </div>
      )}

      <div className="app-layout" data-testid="layout-container">
        <div className="panel" data-testid="catalog-panel">
          <h2>Tool Catalog</h2>
          <form onSubmit={handleAddTool} style={{ marginBottom: '20px' }}>
            <input
              value={newTool.name}
              onChange={(e) => setNewTool({ ...newTool, name: e.target.value })}
              placeholder="Tool Name"
              required
              style={{ marginRight: '10px' }}
            />
            <input
              value={newTool.rate}
              onChange={(e) => setNewTool({ ...newTool, rate: e.target.value })}
              type="number"
              step="0.01"
              placeholder="Daily Rate"
              required
              style={{ marginRight: '10px' }}
            />
            <button className="btn" type="submit" data-testid="add-tool-btn">
              Add Tool
            </button>
          </form>

          {tools.map((tool) => (
            <ToolCard
              key={tool.id}
              tool={tool}
              form={rentalForms[tool.id] || {}}
              onFormChange={updateForm}
              onDelete={handleDeleteTool}
              onRent={handleRentTool}
            />
          ))}
        </div>

        <div className="panel" data-testid="rentals-panel">
          <h2>Active Rentals</h2>
          {rentals.map((r) => (
            <div key={r.id} className="card" data-testid={`rental-${r.id}`}>
              <div className="card-header">
                <strong>{r.toolName}</strong>
                <button
                  className="danger"
                  onClick={() => handleCancelRental(r.id)}
                  data-testid={`cancel-rental-${r.id}`}
                >
                  Cancel
                </button>
              </div>
              <div>
                Dates: {r.start} to {r.end}
              </div>
              <div>Cost: ${r.cost.toFixed(2)}</div>
            </div>
          ))}
          {rentals.length === 0 && <p>No active rentals.</p>}
        </div>
      </div>
    </div>
  );
}
