"""Checks every quote in the skill appears on its cited reference page. Usage: python scripts/check_citations.py <Assignment.pdf>"""
import re, sys, yaml
from pypdf import PdfReader

norm = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())  # ignore spacing, quotes and dashes from PDF extraction
pdf = PdfReader(sys.argv[1])
bad = 0
for c in yaml.safe_load(open('skill/criteria.yaml', encoding='utf-8'))['criteria']:
    page = c['page']
    ok = norm(c['quote']) in norm(pdf.pages[page + 2].extract_text())  # combined page = reference page + 3
    where = [i - 2 for i in range(3, len(pdf.pages)) if norm(c['quote']) in norm(pdf.pages[i].extract_text())]
    bad += not ok
    print(f"{'OK  ' if ok else 'FAIL'} {c['id']:18} cited p.{page}  found on {where}")
sys.exit(1 if bad else 0)
