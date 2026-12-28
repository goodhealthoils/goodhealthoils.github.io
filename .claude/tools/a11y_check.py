#!/usr/bin/env python3
"""Accessibility check (WCAG 2.1 AA + axe best practices) on the built site, using axe-core in headless Chromium.

  python3 build.py && python3 .claude/tools/a11y_check.py [YYYY-MM-DD ...]

Checks the main pages plus the current holiday/seasonal page. Dated promos (BOGO, holiday) change with the date, so pass the dates that matter, e.g. a day
during a BOGO sale and a day after it; with no dates it checks today (US Eastern). Prints PASS or each problem.
Needs Node + Playwright (preinstalled in cloud sessions); installs axe-core into a temp folder the first time.
"""
import datetime, glob, json, os, subprocess, sys, tempfile, threading, functools, http.server, socketserver
import yaml
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BASE_PAGES = ['', 'about/', 'how-to-use/', 'newsletter/', 'learn/', 'shop/', '90-day-reset/', 'bogo/', 'join/']

def pages():
    # the 8 main pages + the detail page of every current seasonal promo (on the home page or not yet ended)
    extra = []
    for f in sorted(glob.glob(os.path.join(ROOT, 'content', 'promos', '*.yml'))):
        p = yaml.safe_load(open(f, encoding='utf-8')) or {}
        end = p.get('end')
        current = end is None or str(end) >= datetime.datetime.now(ZoneInfo('America/New_York')).date().isoformat()
        if p.get('type') == 'seasonal' and p.get('detail') and (p.get('show_on_home') or current):
            extra.append(f"promos/{p.get('slug') or os.path.basename(f)[:-4]}/")
    if os.path.exists(os.path.join(ROOT, '_site', 'overstock')): extra.append('overstock/')   # only after build.py --drafts
    return BASE_PAGES + extra

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
WORK = os.path.join(tempfile.gettempdir(), 'ghoils-a11y')
JS = r"""
const {chromium}=require('playwright');const fs=require('fs');
const axe=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');
const [port,pages,dates]=[process.argv[2],JSON.parse(process.argv[3]),JSON.parse(process.argv[4])];
(async()=>{const b=await chromium.launch();let bad=0;
for(const day of dates){console.log('=== '+day);
 for(const pg of pages){const c=await b.newContext({viewport:{width:1280,height:900},timezoneId:'America/New_York'});
  await c.clock.setFixedTime(new Date(day+'T10:00:00-05:00'));const p=await c.newPage();
  const r0=await p.goto('http://localhost:'+port+'/'+pg,{waitUntil:'load'});
  if(!r0||r0.status()>=400){console.log(pg+': page not found (skipped)');await c.close();continue}
  await p.waitForTimeout(300);await p.addScriptTag({content:axe});
  const r=await p.evaluate(async()=>await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']},resultTypes:['violations']}));
  const v=r.violations;bad+=v.length;console.log((pg||'home')+': '+(v.length?v.map(x=>x.id+'('+x.nodes.length+')').join(', '):'PASS'));
  for(const x of v)for(const n of x.nodes.slice(0,3))console.log('    '+x.id+' '+n.target.join(' ')+' | '+(n.failureSummary||'').split('\n')[1]);
  await c.close();}}
await b.close();process.exit(bad?1:0);})();
"""

def main():
    dates = sys.argv[1:] or [datetime.datetime.now(ZoneInfo('America/New_York')).date().isoformat()]
    os.makedirs(WORK, exist_ok=True)
    if not os.path.exists(os.path.join(WORK, 'node_modules', 'axe-core')):
        subprocess.run(['npm', 'install', '--silent', '--prefix', WORK, 'axe-core@4.10.2'], check=True)
    js = os.path.join(WORK, 'scan.js'); open(js, 'w').write(JS)
    handler = functools.partial(Quiet, directory=os.path.join(ROOT, '_site'))
    with socketserver.TCPServer(('127.0.0.1', 0), handler) as srv:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        glob = subprocess.run(['npm', 'root', '-g'], capture_output=True, text=True).stdout.strip()   # preinstalled Playwright
        paths = [os.path.join(WORK, 'node_modules'), glob] + [x for x in os.environ.get('NODE_PATH', '').split(os.pathsep) if x]
        env = dict(os.environ, NODE_PATH=os.pathsep.join(paths))
        code = subprocess.run(['node', js, str(srv.server_address[1]), json.dumps(pages()), json.dumps(dates)], cwd=WORK, env=env).returncode
        srv.shutdown()
    print('All pages pass.' if code == 0 else 'Accessibility problems found - fix them before publishing.')
    sys.exit(code)

if __name__ == '__main__':
    main()
