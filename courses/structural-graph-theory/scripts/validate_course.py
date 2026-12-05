#!/usr/bin/env python3
"""Check inventory, cross-links, numbering, exam policy, and optional PDF freshness."""
import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KINDS = ('notes','assignments','hints','solutions')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pdf', action='store_true')
    args = parser.parse_args()
    errors = []
    stems = sorted(p.stem for p in (ROOT/'notes').glob('[0-9][0-9]-*.md'))
    if len(stems) != 30 or [int(s[:2]) for s in stems] != list(range(1,31)):
        errors.append('Expected exactly notes 01–30')
    for kind in KINDS:
        if sorted(p.stem for p in (ROOT/kind).glob('*.md')) != stems:
            errors.append(f'Mismatched inventory: {kind}')
    for stem in stems:
        num = stem[:2]
        for kind in KINDS[1:]:
            path = ROOT/kind/f'{stem}.md'
            if not path.exists():
                continue
            ids = re.findall(r'^## Задача (\d{2}\.\d+)\.', path.read_text(), re.M)
            if ids != [f'{num}.{i}' for i in (1,2,3)]:
                errors.append(f'Wrong task IDs: {path.relative_to(ROOT)} {ids}')
        note = (ROOT/'notes'/f'{stem}.md').read_text()
        if not note.startswith(f'# {num}. '):
            errors.append(f'Wrong lecture heading: {stem}')
        if '## Самопроверка' not in note or 'https://' not in note:
            errors.append(f'No self-check or source URL: {stem}')
        numbers = re.findall(r'^> \*\*(?:Внешняя [^\n]*?|Определение|Лемма|Теорема|Следствие|Утверждение|Алгоритм) (\d+\.\d+)', note,re.M)
        if len(numbers) != len(set(numbers)):
            errors.append(f'Duplicate local result number: {stem}')
    for path in ROOT.rglob('*.md'):
        if 'build' in path.relative_to(ROOT).parts:
            continue
        content = path.read_text()
        for target in re.findall(r'\]\(([^)]+)\)', content):
            if '://' in target or target.startswith('#'):
                continue
            target = target.split('#',1)[0]
            if target and not (path.parent/target).exists():
                errors.append(f'Broken link: {path.relative_to(ROOT)} -> {target}')
    for path in ROOT.iterdir():
        if re.search(r'exam.*(?:answer|solution|hint)|(?:answer|solution|hint).*exam',path.name,re.I):
            errors.append(f'Forbidden exam answer artifact: {path.name}')
    for name in ('exam.md','exam_rubric.md','SYLLABUS.md','README.md','sources/README.md',
                 'methodology/EXTERNAL_RESULTS.md'):
        if not (ROOT/name).exists():
            errors.append(f'Missing {name}')
    if args.pdf:
        manifest_path = ROOT/'build/manifest.json'
        if not manifest_path.exists():
            errors.append('Missing build manifest; run build_all.sh')
        else:
            manifest = json.loads(manifest_path.read_text())
            expected = {f'{kind}/{stem}.md' for kind in KINDS for stem in stems}
            expected.update({'course.md','exam.md','exam_rubric.md','SYLLABUS.md'})
            if {r['source'] for r in manifest} != expected:
                errors.append('Manifest does not describe the 124 expected PDFs')
            for entry in manifest:
                for key,hash_key in [('source','source_sha256'),('pdf','pdf_sha256')]:
                    path = ROOT/entry[key]
                    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != entry[hash_key]:
                        errors.append(f'Missing or stale {key}: {entry[key]}')
    if errors:
        for error in errors:
            print('ERROR:',error)
        raise SystemExit(1)
    print(f'OK: {len(stems)} lectures, 90 tasks, matched hints/solutions, links and exam policy'
          + ('; 124 current PDFs' if args.pdf else ''))

if __name__ == '__main__':
    main()
