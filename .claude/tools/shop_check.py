#!/usr/bin/env python3
"""Check every product on the Shop page against doterra.com: wholesale price, size, Add to Bag, and that OwnerID survives.

  python3 .claude/tools/shop_check.py [OUT_DIR]      # writes OUT_DIR/shop-audit.json and prints a report

Needs Playwright (preinstalled in cloud sessions) and network access to www.doterra.com. doterra.com has bot protection,
so this drives a real headless Chromium rather than curl. Checks one page at a time with a pause (faster trips doterra.com's bot blocker); ~5 minutes for ~25 product pages.
If most pages come back 403, the bot blocker has kicked in: stop, wait an hour or more, and run it again - don't retry in a loop.
link.doterra.com short links need that host allowed in the cloud environment.
"""
import json, os, subprocess, sys, tempfile, urllib.request, urllib.error
import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
JS = r"""
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const items=JSON.parse(fs.readFileSync(process.argv[2]));const b=await chromium.launch();
const c=await b.newContext({userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'});
const res=[];let i=0;
async function worker(){let p=await c.newPage();while(i<items.length){const it=items[i++];const r={...it};
 try{const resp=await Promise.race([p.goto(it.url,{waitUntil:'domcontentloaded',timeout:45000}),new Promise((_,rej)=>setTimeout(()=>rej(new Error('timed out')),50000))]);await p.waitForTimeout(9000);
  r.status=resp?resp.status():0;r.final=p.url();r.title=await p.title();
  const t=await p.evaluate(()=>(document.querySelector('main')||document.body).innerText);
  r.wholesale=[...t.matchAll(/Wholesale:\s*\$([\d,.]+)/g)].map(m=>m[1]);
  r.size=(t.match(/Size:\s*([^\n]+)/)||[])[1]||'';
  r.addToBag=/Add to Bag/i.test(t);
  r.flags=[...new Set((t.match(/out of stock|sold out|unavailable|discontinued|no longer available|notify me|coming soon|backorder/gi)||[]).map(x=>x.toLowerCase()))];
 }catch(e){r.err=e.message.slice(0,100);try{await p.close()}catch(_){};p=await c.newPage()}
 res.push(r);process.stdout.write('.');}await p.close();}
await worker(); /* one page at a time - parallel requests trip doterra.com's bot blocker (403) */ fs.writeFileSync(process.argv[3],JSON.stringify(res,null,1));await b.close();})();
"""

def main():
    out = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
    shop = yaml.safe_load(open(os.path.join(ROOT, 'content', 'shop.yml'), encoding='utf-8'))
    allitems = [{'section': s['title'], 'name': it['name'], 'price': it.get('price', ''), 'url': it['url']}
                for s in shop['sections'] for it in s['items']]
    # link.doterra.com short links are Stephne's enrollment-cart links (they forward to svc.doterra.com, no product page
    # or price to read). Just confirm each still forwards.
    for it in [i for i in allitems if 'link.doterra.com' in i['url']]:
        print(('OK     ' if short_link_ok(it['url']) else 'CHECK  ') + f"{it['section']} | {it['name']}: short link "
              + ('forwards' if short_link_ok(it['url']) else 'is BROKEN') + f" ({it['url']})")
    items = [i for i in allitems if 'link.doterra.com' not in i['url']]
    src, res = os.path.join(out, 'items.json'), os.path.join(out, 'shop-audit.json')
    json.dump(items, open(src, 'w'))
    js = os.path.join(out, 'shop_check.js'); open(js, 'w').write(JS)
    subprocess.run(['node', js, src, res], check=True, cwd=out)
    report(json.load(open(res)))

class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k): return None

def short_link_ok(url):
    try: urllib.request.build_opener(_NoRedirect).open(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30)
    except urllib.error.HTTPError as e: return 300 <= e.code < 400 and 'doterra.com' in (e.headers.get('Location') or '')
    except Exception: return False
    return False

def money(x): return float(str(x).replace('$', '').replace(',', '') or 0)

def report(rows):
    ok = 0
    for r in sorted(rows, key=lambda r: (r['section'], r['name'])):
        problems = []
        if r.get('err') or r.get('status', 0) >= 400: problems.append(f"page error {r.get('status')} {r.get('err','')}")
        # link.doterra.com short links are Stephne's own and carry her referral without a visible OwnerID
        if 'OwnerID=88739' not in r.get('final', ''):
            problems.append('OwnerID lost -> ' + r.get('final', ''))
        if not r.get('addToBag'): problems.append('no Add to Bag')
        if r.get('flags'): problems.append('page says: ' + ', '.join(r['flags']))
        ws = r.get('wholesale') or []
        if not ws: problems.append('no wholesale price found')
        elif r['price'] and abs(money(ws[0]) - money(r['price'])) > 0.001:
            problems.append(f"price {r['price']} on site, doterra.com wholesale ${ws[0]}" + (f" (all sizes: {', '.join('$'+w for w in ws)})" if len(ws) > 1 else ''))
        if problems: print(f"CHECK  {r['section']} | {r['name']}: " + '; '.join(problems))
        else: ok += 1
    print(f'{ok} of {len(rows)} products match (price, in stock, OwnerID kept).')

if __name__ == '__main__':
    main()
