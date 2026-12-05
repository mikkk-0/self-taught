#!/usr/bin/env python3
"""Compile the actual Markdown sources; never maintain a second handwritten text."""
import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
KINDS = ('notes', 'assignments', 'hints', 'solutions')

def compile_one(source, output, toc=False):
    relative = source.relative_to(ROOT)
    job = '-'.join(relative.with_suffix('').parts)
    build = ROOT / 'build' / job
    build.mkdir(parents=True, exist_ok=True)
    tex = build / 'document.tex'
    # Keep Markdown links local for reading sources, but make PDF links resolve
    # between the published PDFs. Other source documents point to their Git view.
    def rewrite_link(match):
        label, target = match.groups()
        if '://' in target or not target.endswith('.md'):
            return match.group(0)
        path = (source.parent / target).resolve()
        try:
            rel = path.relative_to(ROOT)
        except ValueError:
            return match.group(0)
        if len(rel.parts) == 2 and rel.parts[0] in KINDS:
            pdf = ROOT/'pdf'/rel.with_suffix('.pdf')
            link = Path(os.path.relpath(pdf, output.parent)).as_posix()
        elif len(rel.parts) == 1 and rel.stem in ('exam','exam_rubric','SYLLABUS'):
            link = Path(os.path.relpath(ROOT/rel.with_suffix('.pdf'), output.parent)).as_posix()
        else:
            link = 'https://github.com/mikkk-0/tcs-notes/blob/main/courses/structural-graph-theory/' + rel.as_posix()
        return f'[{label}]({link})'
    render_source = build/'render-source.md'
    render_source.write_text(re.sub(r'\[([^\]]*)\]\(([^)]+)\)', rewrite_link, source.read_text()))
    cmd = ['pandoc', str(render_source), '-f', 'markdown+tex_math_dollars', '-t', 'latex',
           '-s', '--template', str(ROOT/'scripts/latex-template.tex'), '-o', str(tex)]
    if toc:
        cmd += ['--toc', '--toc-depth=1']
    p = subprocess.run(cmd, capture_output=True, text=True)
    (build/'pandoc.log').write_text(p.stderr)
    if p.returncode:
        raise RuntimeError(f'{relative}: {p.stderr}')
    for pass_number in (1, 2):
        p = subprocess.run(['pdflatex', '-interaction=nonstopmode', '-halt-on-error',
                            f'-output-directory={build}', str(tex)],
                           cwd=source.parent, stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT, text=True, errors='replace')
        (build/f'pass-{pass_number}.log').write_text(p.stdout)
        if p.returncode:
            raise RuntimeError(f'{relative}: see {build}/pass-{pass_number}.log\n{p.stdout[-1800:]}')
    output.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(build/'document.pdf', output)
    print(f'PDF: {output.relative_to(ROOT)}', flush=True)
    return {'source': relative.as_posix(), 'source_sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
            'pdf': output.relative_to(ROOT).as_posix(),
            'pdf_sha256': hashlib.sha256(output.read_bytes()).hexdigest()}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--number', type=int, choices=range(1,31))
    group.add_argument('--all', action='store_true')
    parser.add_argument('--jobs', type=int, default=2)
    args = parser.parse_args()
    for tool in ('pandoc','pdflatex'):
        if not shutil.which(tool):
            parser.error(f'Missing executable: {tool}')
    tasks = []
    for kind in KINDS:
        sources = sorted((ROOT/kind).glob('[0-9][0-9]-*.md'))
        if args.number is not None:
            sources = [p for p in sources if int(p.name[:2]) == args.number]
        expected = 30 if args.all else 1
        if len(sources) != expected:
            parser.error(f'{kind}: expected {expected} sources, got {len(sources)}')
        tasks += [(p, ROOT/'pdf'/kind/p.with_suffix('.pdf').name, False) for p in sources]
    if args.all:
        for stem in ('exam','exam_rubric','SYLLABUS'):
            tasks.append((ROOT/f'{stem}.md', ROOT/f'{stem}.pdf', False))
        parts = ['# Структурная теория графов\n\nПолный текст лекций. Редакция 2026-12-05.\n\n']
        for p in sorted((ROOT/'notes').glob('[0-9][0-9]-*.md')):
            parts += ['\n\\newpage\n\n', p.read_text()]
        (ROOT/'course.md').write_text(''.join(parts))
        tasks.append((ROOT/'course.md',ROOT/'course.pdf',True))
    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1,args.jobs)) as pool:
        futures = [pool.submit(compile_one,*task) for task in tasks]
        for f in concurrent.futures.as_completed(futures):
            results.append(f.result())
    manifest_path = ROOT/'build/manifest.json'
    if args.all or not manifest_path.exists():
        manifest = {}
    else:
        manifest = {r['source']:r for r in json.loads(manifest_path.read_text())}
    manifest.update({r['source']:r for r in results})
    manifest_path.write_text(json.dumps(sorted(manifest.values(), key=lambda r:r['source']),
                                        ensure_ascii=False,indent=2)+'\n')
    print(f'Completed {len(results)} PDFs.', flush=True)

if __name__ == '__main__':
    main()
