"""Small web service for the "photo studio" of the Car video screen. The dashboard calls it; nothing else does.
POST /process {image: base64, logo: base64 (optional), options: {...}} -> {ok, image: base64 JPEG, info}
POST /detect  {image: base64} -> {ok, found, box, score}
GET  /health  -> {ok, rembg}
Pictures stay on this computer. Nothing is uploaded anywhere."""
import base64
import json
import os
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import engine
import poster
import pdesigns

MAX_BODY = 48 * 1024 * 1024
LOCK = threading.Lock()   # one picture at a time: the cut-out uses the whole processor


class Handler(BaseHTTPRequestHandler):
    server_version = 'PhotoStudio/1.0'

    def log_message(self, fmt, *args):
        if os.environ.get('STUDIO_LOG'):
            super().log_message(fmt, *args)

    def reply(self, status, obj):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n <= 0 or n > MAX_BODY:
            raise ValueError('The request is empty or too large.')
        return json.loads(self.rfile.read(n))

    def do_GET(self):
        if self.path == '/health':
            return self.reply(200, {'ok': True, 'rembg': engine.rembg_available(), 'version': 1})
        self.reply(404, {'ok': False, 'error': 'Not found.'})

    def do_POST(self):
        try:
            d = self.read_json()
            img = base64.b64decode(d.get('image') or '', validate=True)
            if self.path == '/process':
                logo = base64.b64decode(d['logo'], validate=True) if d.get('logo') else None
                opts = d.get('options') if isinstance(d.get('options'), dict) else {}
                with LOCK:
                    out, info = engine.process(img, opts, logo)
                return self.reply(200, {'ok': True, 'image': base64.b64encode(out).decode(), 'info': info})
            if self.path == '/poster':
                logo = base64.b64decode(d['logo'], validate=True) if d.get('logo') else None
                opts = d.get('options') if isinstance(d.get('options'), dict) else {}
                spec = d.get('spec') if isinstance(d.get('spec'), dict) else {}
                icons = [base64.b64decode(x, validate=True) if x else None for x in (d.get('icons') or [])][:4]
                opts = {**opts, 'ratio': 'poster'}
                design = d.get('design') if d.get('design') in pdesigns.DESIGNS else None
                if design:
                    opts['style'] = 'dz'
                    opts.pop('floor', None)
                elif d.get('background'):
                    opts['_bg'] = base64.b64decode(d['background'], validate=True)
                    opts['style'] = 'photo'
                    for k, lo, hi, dflt in (('floor', 0.55, 0.86, 0.72), ('fx', 0.0, 1.0, 0.5), ('size', 0.6, 1.0, 1.0), ('refl', 0.0, 1.0, 0.5), ('zoom', 1.0, 1.6, 1.0)):
                        try:
                            opts[k] = min(hi, max(lo, float(opts.get(k) if opts.get(k) is not None else dflt)))
                        except (TypeError, ValueError):
                            opts[k] = dflt
                if d.get('background') and not design and opts.get('gy') is not None:
                    try:
                        opts['gy'] = min(1.0, max(0.5, float(opts['gy'])))
                    except (TypeError, ValueError):
                        opts['gy'] = None
                with LOCK:
                    old_post = dict(engine.POSTER)
                    try:
                        if design:
                            dd = pdesigns.DESIGNS[design]
                            engine.POSTER.clear()
                            engine.POSTER.update(dd['post'])
                            engine.DESIGN['bg'] = dd['bg']
                            engine.DESIGN['dark'] = dd['dark']
                        out, info = engine.process(img, opts, logo)
                    finally:
                        engine.POSTER.clear()
                        engine.POSTER.update(old_post)
                        engine.DESIGN['bg'] = None
                    if design and info.get('style') != 'clean':
                        res = pdesigns.render(design, out, spec, logo, icons)
                        return self.reply(200, {'ok': True, 'image': base64.b64encode(res).decode(), 'info': info})
                    if info.get('style') == 'clean':
                        return self.reply(422, {'ok': False, 'error': 'The car could not be cut out cleanly from this picture, so a poster cannot be made from it. ' + ' '.join(info.get('notes') or [])[:200]})
                    spec = {**spec, 'theme': 'dark' if engine.is_dark(info.get('style')) else 'light', 'photo': info.get('style') == 'photo'}
                    res = poster.render(out, spec, logo, icons)
                return self.reply(200, {'ok': True, 'image': base64.b64encode(res).decode(), 'info': info})
            if self.path == '/detect':
                with LOCK:
                    r = engine.detect(img)
                return self.reply(200, {'ok': True, **r})
            self.reply(404, {'ok': False, 'error': 'Not found.'})
        except (ValueError, KeyError, TypeError) as e:
            self.reply(400, {'ok': False, 'error': str(e)[:200] or 'Bad request.'})
        except Exception as e:  # noqa
            traceback.print_exc()
            self.reply(500, {'ok': False, 'error': 'The picture could not be processed: ' + str(e)[:160]})


if __name__ == '__main__':
    port = int(os.environ.get('PORT', '8000'))
    print('Photo studio ready on port', port, '| rembg:', engine.rembg_available(), flush=True)
    ThreadingHTTPServer(('0.0.0.0', port), Handler).serve_forever()
