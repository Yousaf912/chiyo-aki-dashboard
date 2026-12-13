// Small JSON-file store so run history survives restarts. Lives in ./data (a Docker volume).
const fs = require('node:fs');
const path = require('node:path');

class Store {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
    this.runsFile = path.join(dir, 'runs.json');
    this.localFile = path.join(dir, 'local-results.json');
    this.runs = this.read(this.runsFile);
    this.local = this.read(this.localFile);
    // A run that was "running" when the app stopped can no longer be followed.
    for (const r of this.runs) {
      if (r.status === 'running') {
        r.status = 'failed';
        r.finishedAt = new Date().toISOString();
        r.error = 'The app was restarted while this run was in progress. If the workflow finished in n8n, the result is in your Google Sheet.';
        const open = r.steps.find((s) => s.state === 'running');
        if (open) open.state = 'failed';
      }
    }
    this.saveRuns();
  }
  read(file) {
    try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  write(file, data) {
    try {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, file);
    } catch (e) { console.error('Could not write', file, e.message); }
  }
  saveRuns() { this.runs = this.runs.slice(0, 100); this.write(this.runsFile, this.runs); }
  saveLocal() { this.local = this.local.slice(0, 200); this.write(this.localFile, this.local); }
  addRun(run) { this.runs.unshift(run); this.saveRuns(); }
  addLocalResult(result) {
    this.local = this.local.filter((r) => r.runId !== result.runId);
    this.local.unshift(result);
    this.saveLocal();
  }
}

module.exports = { Store };
