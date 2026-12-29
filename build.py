#!/usr/bin/env python3
"""Build the Good Health Oils website.

Reads content/*.yml and content/promos/*.yml, renders templates/*.html, and writes the
finished static site to _site/. GitHub Actions runs this on every push (see
.github/workflows/pages.yml). Run locally with:  python3 build.py
Add --drafts to build the Overstock page with its sample items instead of the real ones.
"""
import datetime, hashlib, os, re, shutil, sys
import yaml
from jinja2 import Environment, FileSystemLoader, select_autoescape

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, '_site')
TYPES = ('monthly', 'seasonal', 'bogo')
warnings = []

def load(path):
    with open(os.path.join(ROOT, 'content', path), encoding='utf-8') as f:
        return yaml.safe_load(f) or {}

def as_date(v):
    if v in (None, ''): return None
    if isinstance(v, datetime.date): return v
    return datetime.date.fromisoformat(str(v))

def check_image(path, where):
    if path and not path.startswith('http') and not os.path.exists(os.path.join(ROOT, path)):
        warnings.append(f'missing image {path} ({where})')

def load_promos():
    promos = []
    folder = os.path.join(ROOT, 'content', 'promos')
    for name in sorted(os.listdir(folder)):
        if not name.endswith(('.yml', '.yaml')): continue
        p = load(os.path.join('promos', name))
        p.setdefault('slug', name.rsplit('.', 1)[0])
        if p.get('type') not in TYPES:
            sys.exit(f'{name}: type must be one of {TYPES}')
        p['start'], p['end'] = as_date(p.get('start')), as_date(p.get('end'))
        # BOGO only: show_from / show_until are when the page and home picture appear and disappear
        # (start/end are the sale days). Everything else uses start/end for both.
        p['show_from'], p['show_until'] = as_date(p.get('show_from')), as_date(p.get('show_until'))
        p['home_start'], p['home_end'] = p['show_from'] or p['start'], p['show_until'] or p['end']
        p['soon_until'] = p['start'] - datetime.timedelta(days=1) if p['start'] else None   # last "coming" day
        # BOGO with an eBook: after the sale the home page shows an eBook card instead of the sale card
        p['ebook_from'] = p['end'] + datetime.timedelta(days=1) if (p['type'] == 'bogo' and p['end'] and (p.get('detail') or {}).get('ebook')) else None
        p['has_page'] = bool(p.get('detail'))
        for it in (p.get('items') or []) + ((p.get('detail') or {}).get('items') or []):
            check_image(it.get('image'), name)
        for key in ('banner', 'home_card'):
            if p.get(key): check_image(p[key].get('image'), name)
        promos.append(p)
    return promos

NEW_TAB_LINK = re.compile(r'(<a\b[^>]*\btarget="_blank"[^>]*>)(.*?)(</a>)', re.S)
NEW_TAB_NOTE = '<span class="visually-hidden"> (opens in new tab)</span>'

def mark_new_tab_links(html):
    """Accessibility: every link that opens a new tab says so to screen readers (hidden text, no visible change)."""
    return NEW_TAB_LINK.sub(lambda m: m.group(0) if 'opens in new tab' in m.group(2)
                            else m.group(1) + m.group(2) + NEW_TAB_NOTE + m.group(3), html)

SKIP_KEYS = {'image', 'hero_image', 'photo', 'alt', 'banner_options', 'banner', 'id', 'video', 'button',
             'slug', 'show_on_home', 'type', 'home_card', 'hero', 'hero_alt', 'kicker_style', 'keywords', 'podcast',
             'pdf', 'pages', 'playlist_featured', 'playlist_label', 'show_from', 'soon_until', 'soon_banner', 'live_banner'}

def flatten(value, indent=''):
    """Turn YAML content into short plain-text lines for the chat helper (pictures and layout fields left out)."""
    lines = []
    if isinstance(value, dict):
        if value.get('status') and value.get('title'):   # put "SOLD OUT" right on the name so the bot can't miss it
            note = ' - not available' if 'sold out' in str(value['status']).lower() else ''
            value = {**value, 'title': f"{value['title']} ({value['status']}{note})"}
            value.pop('status')
        for k, v in value.items():
            if k in SKIP_KEYS or v in (None, '', [], {}): continue
            if isinstance(v, (dict, list)):
                lines.append(f'{indent}{k}:'); lines += flatten(v, indent + '  ')
            else:
                lines.append(f'{indent}{k}: {str(v).strip()}')
    elif isinstance(value, list):
        for v in value:
            sub = flatten(v, indent + '  ')
            if sub: lines.append(f'{indent}- ' + sub[0].strip()); lines += sub[1:]
    elif value not in (None, ''):
        lines.append(f'{indent}{str(value).strip()}')
    return lines

def write_chat_knowledge(site, promos):
    """Write _site/chat-knowledge.txt: everything the chat helper knows, rebuilt from content/ on every publish."""
    base = 'https://' + site.get('domain', 'www.goodhealthoils.com') + '/'
    parts = [f"# About this website\nSite: {site['name']} ({base}), run by {site['owner_name']}, {site.get('rank', '')} Wellness Advocate.",
             f"Pages: " + ', '.join(f"{n['label']} {base}{n['url'].lstrip('/')}" for n in site['nav']),
             'Links:'] + [f'  {k}: {v}' for k, v in site['links'].items() if k != 'certified_badge']
    parts.append('\n# Promotions shown on the site right now (each runs only between its start and end dates, if given)')
    for p in promos:
        today = datetime.date.today()
        live_page = p['has_page'] and p['end'] and (p['start'] or today) <= today <= p['end']   # e.g. holiday page still up
        if not (p.get('show_on_home') or live_page) or (p['end'] and p['end'] < today): continue   # ended promos left out
        dates = f" (runs {p['start'] or '?'} to {p['end'] or '?'})" if (p['start'] or p['end']) else ''
        page = f" Details page: {base}{p['page_path']}/" if p['has_page'] else ''
        parts.append(f"\n## {p['type']} promotion{dates}.{page}")
        parts += flatten({k: v for k, v in p.items() if k not in ('start', 'end', 'has_page', 'page_path')})
    pages = [('Home page cards', 'home.yml'), ('Shop (wholesale prices)', 'shop.yml'), ('How to use', 'how-to-use.yml'),
             ('About Stephne', 'about.yml'), ('90 Day Reset', '90-day-reset.yml'), ('Newsletter', 'newsletter.yml'),
             ('Learn videos', 'learn.yml'), ('Shop by concern', 'concerns.yml'), ('Join', 'join.yml')]
    for label, f in pages:
        parts.append(f'\n# {label}'); parts += flatten(load(f))
    text = '\n'.join(parts) + '\n'
    with open(os.path.join(OUT, 'chat-knowledge.txt'), 'w', encoding='utf-8') as fh: fh.write(text)
    if len(text) > 60000: warnings.append(f'chat-knowledge.txt is large ({len(text)} chars); the free AI allowance will go less far')

def write_short_links():
    """Short links for social posts: content/go.yml lists {slug, url, title}; each becomes /go/<slug>/,
    a tiny page that sends visitors straight on to the full link. Social Autopilot keeps go.yml up to date."""
    import html, json
    if not os.path.exists(os.path.join(ROOT, 'content', 'go.yml')): return
    for g in load('go.yml').get('links') or []:
        slug, url, title = str(g.get('slug', '')), str(g.get('url', '')), str(g.get('title') or 'Good Health Oils')
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,59}', slug) or not re.match(r'https?://', url):
            warnings.append(f'go.yml: skipped short link {slug!r} (bad slug or url)'); continue
        u, t = html.escape(url, quote=True), html.escape(title)
        os.makedirs(os.path.join(OUT, 'go', slug), exist_ok=True)
        with open(os.path.join(OUT, 'go', slug, 'index.html'), 'w', encoding='utf-8') as f:
            f.write(f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{t}</title>'
                    f'<meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url={u}">'
                    f'<link rel="canonical" href="{u}"><script>location.replace({json.dumps(url)})</script></head>'
                    f'<body><p>Taking you to <a href="{u}">{t}</a>…</p></body></html>')

def main():
    site = load('site.yml')
    env = Environment(loader=FileSystemLoader(os.path.join(ROOT, 'templates')),
                      autoescape=select_autoescape(['html']), trim_blocks=True, lstrip_blocks=True)
    promos = load_promos()
    # The BOGO turned on with show_on_home also lives at the fixed address /bogo/ (dates decide when it shows).
    live_bogos = [p for p in promos if p['type'] == 'bogo' and p.get('show_on_home') and p['has_page']]
    current_bogo = max(live_bogos, key=lambda p: p['start'] or datetime.date.min) if live_bogos else None
    for p in promos: p['page_path'] = 'bogo' if p is current_bogo else f"promos/{p['slug']}"
    env.globals['day'] = datetime.timedelta(days=1)
    env.globals['concerns'] = load('concerns.yml')
    env.globals['current_bogo'] = current_bogo   # for the "BOGO's are LIVE" banner under the menu
    home_promos = {t: [p for p in promos if p['type'] == t and p.get('show_on_home')] for t in TYPES}

    if os.path.exists(OUT): shutil.rmtree(OUT)
    os.makedirs(OUT)
    shutil.copytree(os.path.join(ROOT, 'assets'), os.path.join(OUT, 'assets'))
    for extra in ('CNAME', 'favicon.ico'):
        if os.path.exists(os.path.join(ROOT, extra)): shutil.copy(os.path.join(ROOT, extra), OUT)

    # version tag on the stylesheet so phones and browsers pick up CSS changes right away
    with open(os.path.join(ROOT, 'assets', 'css', 'site.css'), 'rb') as f: css_v = hashlib.md5(f.read()).hexdigest()[:8]
    with open(os.path.join(ROOT, 'assets', 'js', 'site.js'), 'rb') as f: js_v = hashlib.md5(f.read()).hexdigest()[:8]
    with open(os.path.join(ROOT, 'assets', 'js', 'chat.js'), 'rb') as f: env.globals['chat_v'] = hashlib.md5(f.read()).hexdigest()[:8]

    def render(template, url_path, **ctx):
        depth = url_path.strip('/').count('/') + 1 if url_path.strip('/') else 0
        root = '../' * depth
        html = env.get_template(template).render(site=site, root=root, current='/' + url_path.strip('/') + ('/' if url_path.strip('/') else ''),
                                                 year=datetime.date.today().year, css_v=css_v, js_v=js_v, **ctx)
        dest = os.path.join(OUT, url_path.strip('/'), 'index.html')
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, 'w', encoding='utf-8') as f: f.write(mark_new_tab_links(html))

    render('index.html', '', page=load('home.yml'), promos=home_promos, title=None)
    render('about.html', 'about', page=load('about.yml'), title='About')
    render('how-to-use.html', 'how-to-use', page=load('how-to-use.yml'), title='How To Use')
    render('newsletter.html', 'newsletter', page=load('newsletter.yml'), title='Newsletter')
    render('learn.html', 'learn', page=load('learn.yml'), title='Learn')
    render('shop.html', 'shop', page=load('shop.yml'), title='Shop')
    render('reset.html', '90-day-reset', page=load('90-day-reset.yml'), title='90 Day Reset')
    # Overstock is only at its address, not in the menu or in search, until the shop opens. --drafts shows its sample items instead.
    overstock = load('overstock.yml')
    if '--drafts' in sys.argv[1:]: overstock['shop_service'] = ''
    if overstock['shop_service'] or '--drafts' in sys.argv[1:]:
        render('overstock.html', 'overstock', page=overstock, title='Overstock', noindex=True)
    monthly_now = next(iter(home_promos.get('monthly') or []), {})
    render('join.html', 'join', page=load('join.yml'), new_member=monthly_now.get('new_member'), title='Join')
    for p in promos:
        if p['has_page']:
            # every promo keeps a preview/archive copy here (the BOGO copy is not date-gated, so keep it out of search)
            render('promo.html', f"promos/{p['slug']}", promo=p, title=p['detail'].get('title'), noindex=p['type'] == 'bogo')
        if p.get('banner_options'):
            render('banner-options.html', f"promos/{p['slug']}/banner-options", promo=p, title='Banner options', noindex=True)
    render('bogo.html', 'bogo', promo=current_bogo, title='BOGO Week')
    render('promo-archive.html', 'promos', promos=promos, title='All Promotions', noindex=True)
    write_chat_knowledge(site, promos)
    write_short_links()
    with open(os.path.join(OUT, '404.html'), 'w', encoding='utf-8') as f:
        f.write(mark_new_tab_links(env.get_template('404.html').render(site=site, root='/', current='', year=datetime.date.today().year, title='Page not found', css_v=css_v, js_v=js_v)))
    for w in warnings: print('WARNING:', w)
    print(f'Built {sum(len(fs) for _,_,fs in os.walk(OUT))} files into _site/')

if __name__ == '__main__':
    main()
