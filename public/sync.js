'use strict';
const $ = (id) => document.getElementById(id);
const jobId = location.pathname.split('/').pop();
let started = Date.now();
let lastPhase = '';
let consecutiveFailures = 0;
let ended = false;
const clock = setInterval(updateClock, 1000);
function updateClock() {
  const seconds = Math.max(0, Math.floor((Date.now() - started) / 1000));
  $('elapsed').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  $('slow').hidden = seconds < 60;
}
function announce(text) {
  if ($('announcement').textContent !== text) $('announcement').textContent = text;
}
function phase(value) {
  // The existing sync loops over software SKUs; assignment and cleanup may repeat.
  // Keep the public stages monotonic and report cleanup as part of processing.
  const normalized = value === 'cleanup' ? 'licenses' : value;
  const previous = lastPhase;
  lastPhase = normalized;
  const order = ['bookings','licenses','finalizing'];
  const index = order.indexOf(normalized);
  if (index < 0) return;
  if (previous !== normalized) order.forEach((id, i) => {
    const el = $(id);
    el.className = i < index ? 'done' : i === index ? 'current' : '';
    el.querySelector('.mark').textContent = i < index ? '\u2713' : i === index ? '\u25CF' : '\u25CB';
    el.querySelector('.step-status').textContent = i < index ? 'Complete' : i === index ? 'In progress' : 'Waiting';
  });
  announce(value === 'cleanup' ? 'Checking for expired licenses.' : ['Retrieving library reservations.', 'Processing Microsoft 365 licenses.', 'Finalizing synchronization.'][index]);
}
function finish(ok, message) {
  ended = true; clearInterval(clock);
  $('working').hidden = true;
  const panel = ok ? 'success' : 'failure';
  if (message) $('failure-message').textContent = message;
  $(panel).hidden = false;
  $(panel + '-title').focus();
}
async function poll() {
  if (ended) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch('/sync/status/' + encodeURIComponent(jobId), {cache:'no-store', signal:controller.signal});
    if (response.status === 404) return finish(false, 'This activation session is no longer available. The server may have restarted. Please try again.');
    if (!response.ok) throw new Error('status unavailable');
    const data = await response.json();
    consecutiveFailures = 0;
    if (Number.isFinite(data.startedAt)) started = data.startedAt;
    updateClock();
    if (data.state === 'success') return finish(true);
    if (data.state === 'failed') return finish(false);
    if (data.state !== 'running') throw new Error('invalid status');
    phase(data.phase);
  } catch (error) {
    consecutiveFailures++;
    announce('Connection interrupted. Reconnecting to check activation status...');
    if (consecutiveFailures >= 8) return finish(false, 'We could not reconnect to the activation service. Synchronization may still be running. Try again to reconnect or contact the Library.');
  } finally { clearTimeout(timeout); }
  if (!ended) setTimeout(poll, 2000);
}
poll();
