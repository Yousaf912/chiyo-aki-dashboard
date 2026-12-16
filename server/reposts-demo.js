// In-memory Facebook reposts for demo mode and for the mock n8n used in tests. Nothing is really posted.
// It answers in the same shape as the n8n workflow "Facebook reposts".
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

const car = (label, hue) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420"><rect width="640" height="420" fill="hsl(${hue},24%,36%)"/><rect y="250" width="640" height="170" fill="hsl(${hue},18%,24%)"/><path d="M110 270l40-70q10-18 34-18h210q24 0 38 16l50 72z" fill="hsl(${hue},10%,86%)"/><circle cx="195" cy="278" r="34" fill="#111"/><circle cx="445" cy="278" r="34" fill="#111"/><text x="24" y="44" font-family="sans-serif" font-size="26" fill="#fff" opacity=".85">${label}</text></svg>`);

const TAGS = '#CarExport #JapaneseUsedCars';

class RepostsDemo {
  constructor() {
    this.settings = { enabled: true, mode: 'approval', ollamaModel: 'llama3.2', maxAgeHours: 2, maxPostsPerRun: 3, requirePhoto: true, keywordFilter: [], contactLine: '📩 Contact us for pricing and export details.', defaultHashtags: ['#CarExport', '#JapaneseUsedCars'] };
    this.seq = 10;
    const e = (sourceId, status, minAgo, original, text, hue, label, extra = {}) => ({
      sourceId, status, updatedAt: ago(minAgo), createdTime: ago(minAgo + 6), originalMessage: original, finalText: text,
      imageUrl: car(label, hue), permalink: 'https://www.facebook.com/' + sourceId, usedFallback: false, error: '', newPostId: '', ...extra,
    });
    this.history = [
      e('d1', 'pending', 4, 'Toyota Land Cruiser Prado 2022. Excellent condition. Available for export from Japan. Contact us for details.',
        `🚙 Toyota Land Cruiser Prado 2022 – ready for export!\n\nLooking for a reliable SUV with premium comfort and strong performance? This Prado is in excellent condition.\n\n📩 Contact us for pricing and export details.\n\n#ToyotaPrado #LandCruiser ${TAGS}`, 150, 'Prado 2022'),
      e('d2', 'pending', 18, 'Honda Vezel 2021 hybrid, 45,000 km. Ready for export to Kenya.',
        `🚗 Honda Vezel 2021 hybrid, only 45,000 km.\n\nEconomical, comfortable and ready for export to Kenya.\n\n📩 Contact us for pricing and export details.\n\n#HondaVezel #Hybrid ${TAGS}`, 200, 'Vezel 2021'),
      e('d3', 'failed', 32, 'Suzuki Jimny 2020 4WD, auction grade 4.5. Shipping from Yokohama.',
        `🛻 Suzuki Jimny 2020 4WD, auction grade 4.5.\n\nShipping from Yokohama.\n\n📩 Contact us for pricing and export details.\n\n#SuzukiJimny #4x4 ${TAGS}`, 30, 'Jimny 2020', { error: '(#200) Permissions error' }),
      e('d4', 'published', 95, 'Nissan X-Trail 2019 7 seater, low mileage.',
        `🚙 Nissan X-Trail 2019, 7 seats and low mileage.\n\n📩 Contact us for pricing and export details.\n\n#NissanXTrail #SUV ${TAGS}`, 260, 'X-Trail 2019', { newPostId: 'PAGE_9001', publishedUrl: 'https://www.facebook.com/PAGE_9001' }),
      e('d5', 'rejected', 140, 'Mazda CX-5 2018 diesel.', `🚙 Mazda CX-5 2018 diesel.\n\n#MazdaCX5 ${TAGS}`, 340, 'CX-5 2018'),
    ];
    this.lastRun = { at: ago(5), route: 'schedule', fetched: 10, fresh: 2, error: '' };
  }

  stats() {
    const c = (s) => this.history.filter((h) => h.status === s).length;
    return { published: c('published'), pending: c('pending'), preview: c('preview'), failed: c('failed'), rejected: c('rejected'), handled: this.history.length };
  }
  statusBody() {
    const sorted = [...this.history].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return { ok: true, serverTime: new Date().toISOString(), configured: true, needsSetup: false, settings: { ...this.settings }, stats: this.stats(), lastRun: this.lastRun, history: sorted };
  }

  handle(method, name, body) {
    if (name === 'status') return this.statusBody();
    if (name === 'config') return { ok: true, saved: [], configured: true };
    if (name === 'check') return { ok: true, items: [
      { label: 'Company page (posts are read from here)', ok: true, detail: 'Demo mode: nothing is contacted.' },
      { label: 'Your page (posts are published here)', ok: true, detail: 'Demo mode: nothing is contacted.' },
      { label: 'Ollama (writes the captions)', ok: true, detail: 'Demo mode: nothing is contacted.' }] };
    if (name === 'settings') {
      const s = this.settings, b = body || {};
      if (typeof b.enabled === 'boolean') s.enabled = b.enabled;
      if (['dryrun', 'approval', 'auto'].includes(b.mode)) s.mode = b.mode;
      if (Number.isFinite(b.maxAgeHours)) s.maxAgeHours = Math.min(168, Math.max(1, Math.round(b.maxAgeHours)));
      if (Number.isFinite(b.maxPostsPerRun)) s.maxPostsPerRun = Math.min(10, Math.max(1, Math.round(b.maxPostsPerRun)));
      if (typeof b.requirePhoto === 'boolean') s.requirePhoto = b.requirePhoto;
      const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[,\n]/)).map((x) => String(x).trim()).filter(Boolean);
      if (b.keywordFilter !== undefined) s.keywordFilter = list(b.keywordFilter);
      if (b.defaultHashtags !== undefined) s.defaultHashtags = list(b.defaultHashtags).map((t) => '#' + t.replace(/[^\p{L}\p{N}_]/gu, '')).filter((t) => t.length > 1);
      if (typeof b.contactLine === 'string') s.contactLine = b.contactLine.trim();
      if (typeof b.ollamaModel === 'string' && b.ollamaModel.trim()) s.ollamaModel = b.ollamaModel.trim();
      return { ok: true, settings: { ...s } };
    }
    if (name === 'run') {
      setTimeout(() => {
        const id = 'd' + (++this.seq);
        const status = this.settings.mode === 'auto' ? 'published' : this.settings.mode === 'approval' ? 'pending' : 'preview';
        this.history.unshift({ sourceId: id, status, updatedAt: ago(0), createdTime: ago(3), originalMessage: 'Toyota Hilux 2019 diesel double cab. Export ready.',
          finalText: `🛻 Toyota Hilux 2019 diesel double cab, ready for export.\n\n📩 Contact us for pricing and export details.\n\n#ToyotaHilux #Pickup ${TAGS}`,
          imageUrl: car('Hilux 2019', 90), permalink: 'https://www.facebook.com/' + id, usedFallback: false, error: '', newPostId: status === 'published' ? 'PAGE_' + id : '', ...(status === 'published' ? { publishedUrl: 'https://www.facebook.com/PAGE_' + id } : {}) });
        this.lastRun = { at: new Date().toISOString(), route: 'run', fetched: 10, fresh: 1, error: '' };
      }, 1200);
      return { message: 'Workflow was started' };
    }
    if (name === 'approve') {
      const h = this.history.find((x) => x.sourceId === body.sourceId);
      if (!h) return { ok: false, publish: false, error: 'That post is no longer in the dashboard history.' };
      if (!['pending', 'failed', 'preview'].includes(h.status)) return { ok: false, publish: false, error: 'Already ' + h.status + ', nothing to do.' };
      h.updatedAt = ago(0);
      if (body.action === 'reject') { h.status = 'rejected'; return { ok: true, publish: false, sourceId: h.sourceId, status: 'rejected' }; }
      if (typeof body.finalText === 'string' && body.finalText.trim()) h.finalText = body.finalText.trim();
      h.status = 'published'; h.error = ''; h.newPostId = 'PAGE_' + h.sourceId; h.publishedUrl = 'https://www.facebook.com/' + h.newPostId;
      return { ok: true, published: true, sourceId: h.sourceId, newPostId: h.newPostId };
    }
    return { ok: false, error: 'Unknown call' };
  }
}

module.exports = { RepostsDemo };
