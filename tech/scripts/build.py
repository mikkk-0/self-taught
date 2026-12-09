#!/usr/bin/env python3
"""Export teaching materials only. Never copy a learner's student directory."""
import ast
import json
import re
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
COURSES = SITE.parents[2] / 'self_cources' / 'tech'
CONFIG = [
    ('python_qa_automation', 'qa', 'Python · QA automation', 'Тесты, которым можно доверять', 'От контрактов и pytest до API, SQL и стратегии тестирования.', 'PY / QA'),
    ('python_applied_rd', 'rd', 'Python · Applied R&D', 'От модели к работающему коду', 'NumPy, pandas, SciPy, статистика, оптимизация и async.', 'PY / R&D'),
    ('golang_refresher', 'go', 'Go · Повторение', 'Вернуться в Go', 'Коллекции, интерфейсы, ошибки, конкурентность и HTTP.', 'GO'),
]


def read(path):
    return path.read_text(encoding='utf-8') if path.is_file() else ''


def fresh_python(path):
    """Public signatures come from author solutions, never learner work."""
    tree = ast.parse(read(path))
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            node.body = [ast.Raise(exc=ast.Call(func=ast.Name(id='NotImplementedError', ctx=ast.Load()), args=[ast.Constant('TODO')], keywords=[]))]
        elif isinstance(node, ast.ClassDef):
            for member in node.body:
                if isinstance(member, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    member.body = [ast.Raise(exc=ast.Call(func=ast.Name(id='NotImplementedError', ctx=ast.Load()), args=[ast.Constant('TODO')], keywords=[]))]
    return ast.unparse(ast.fix_missing_locations(tree)) + '\n'


def file(path, content, editable=False):
    return {'path': path, 'content': content, 'editable': editable}


def section(text, task):
    matches = list(re.finditer(r'^## (\d\d[a-d])\.[^\n]*', text, re.M))
    for i, match in enumerate(matches):
        if match[1] == task:
            return text[:text.find('\n## ')] + '\n\n' + text[match.start():matches[i + 1].start() if i + 1 < len(matches) else len(text)]
    return text


def title(text, fallback):
    return next((re.sub(r'^#+\s*', '', line).strip() for line in text.splitlines() if line.startswith('# ')), fallback)


def export():
    catalogue = []
    for folder, slug, name, headline, description, label in CONFIG:
        root = COURSES / folder
        if not root.is_dir():
            raise FileNotFoundError(root)
        manifest = json.loads(read(root / 'scripts/tasks.json')) if slug == 'qa' else {}
        course = dict(id=slug, folder=folder, title=name, headline=headline, description=description, label=label, lessons=[], documents={})
        for doc in ['README.md', 'SYLLABUS.md', 'ENVIRONMENT.md', 'DIAGNOSTIC.md', 'QUICK_REFERENCE.md', 'PYTHON_BRIDGE.md', 'PRACTICE.md']:
            if (root / doc).is_file():
                course['documents'][doc] = read(root / doc)
        if (root/'sources/INDEX.md').is_file():
            course['documents']['INDEX.md']=read(root/'sources/INDEX.md')
        for lecture in sorted((root / 'lectures').iterdir()):
            if not lecture.is_dir() or not lecture.name.isdigit():
                continue
            num = lecture.name
            prefix = f'lectures/{num}/'
            text = read(lecture / 'lecture.md')
            lesson = dict(course=slug, id=num, title=title(text, num), lecture=text, tasks=[], files=[], checks={})
            # Only author-owned fixtures, examples, checkers and hints. No student reads.
            for category in ['examples', 'fixtures', 'checks']:
                for p in sorted((lecture / category).rglob('*')):
                    if p.is_file() and '__pycache__' not in p.parts and p.suffix in {'.py', '.go', '.md', '.json', '.csv', '.txt', '.mod', '.yaml', '.yml', '.html', '.sql'}:
                        lesson['files'].append(file(str(p.relative_to(root)), read(p)))
            if slug == 'qa':
                assignment = read(lecture / 'assignments' / f'{num}.md')
                for letter in 'abcd':
                    tid = num + letter
                    manual = letter == 'd'
                    task = dict(id=tid, title=manifest.get(tid, {}).get('title', 'Исследование и отчёт'), kind='manual' if manual else manifest[tid]['kind'], assignment=section(assignment, tid), hint=read(lecture / 'hints' / f'{tid}.md'), solution=read(lecture / 'solutions' / f'{tid}.md'), files=[], runtime='server' if num == '13' and not manual else 'browser')
                    base = prefix + f'student/{tid}/'
                    if manual:
                        path = base + 'analysis.md'
                        task['files'].append(path)
                        lesson['files'].append(file(path, '# ' + tid + '\n\n## Наблюдения\n\n## Объяснение\n\n## Вывод\n', True))
                        task['files'] += [f['path'] for f in lesson['files'] if '/fixtures/manual/' in f['path']]
                    else:
                        spec = manifest[tid]
                        lesson['checks'][tid] = spec
                        path = base + spec['file']
                        task['files'].append(path)
                        content = 'import sut\n\n\ndef test_contract():\n    raise NotImplementedError("Добавьте проверки контракта")\n' if spec['kind'] == 'tests' else fresh_python(lecture / 'solutions' / tid / 'solution.py')
                        lesson['files'].append(file(path, content, True))
                        if spec['kind'] == 'tests':
                            sut = base + 'sut.py'
                            lesson['files'].append(file(sut, read(root / spec['correct'])))
                            task['files'].append(sut)
                        author = lecture / 'solutions' / tid
                        task['solution'] = read(author / 'README.md') + '\n\n```python\n' + read(author / spec['file']) + '\n```'
                    lesson['tasks'].append(task)
            elif slug == 'rd':
                info = {t['id']: t for t in json.loads(read(root / 'manifest.json'))['coding']}
                for letter in 'abd':
                    tid = num + letter
                    manual = letter == 'd'
                    path = prefix + 'student/' + tid + ('.md' if manual else '.py')
                    task = dict(id=tid, title=info.get(tid, {}).get('title', 'Исследование и отчёт'), kind='manual' if manual else 'implementation', assignment=read(lecture / 'assignments' / (tid + '.md')), hint=read(lecture / 'hints' / (tid + '.md')), solution=read(lecture / 'solutions' / (tid + '.md')), files=[path], runtime='server' if int(num) >= 5 else 'browser')
                    lesson['files'].append(file(path, '# Наблюдения\n\n## Объяснение\n\n## Вывод\n' if manual else fresh_python(lecture / 'solutions' / (tid + '.py')), True))
                    if not manual:
                        task['solution'] += '\n\n```python\n' + read(lecture / 'solutions' / (tid + '.py')) + '\n```'
                        lesson['checks'][tid] = {'kind': 'rd', 'contract': prefix + f'checks/{tid}.py'}
                    lesson['tasks'].append(task)
            else:
                lesson['files'].append(file(prefix + 'student/go.mod', read(root / 'shared/student.go.mod')))
                for i in range(1, 5):
                    tid = f'c{num}-t{i:02}'
                    short = f't{i:02}'
                    paths = []
                    # Author starter is guaranteed TODO; refuse to publish anything else.
                    starter = read(lecture / 'student' / short / 'impl.go')
                    without_imports = re.sub(r'import\s*\([^)]*\)\s*', '', starter)
                    if not re.fullmatch(r'package task\s+(?:func[^\n]*\{\s*panic\("TODO[^\n]*\)\s*\}\s*)+', without_imports):
                        raise ValueError(f'Go starter changed: {num}/{short}; use an author starter, never publish learner code')
                    for filename, content, editable in [('impl.go', starter, True), ('api.go', read(lecture / 'student' / short / 'api.go'), False)]:
                        path = prefix + f'student/{short}/{filename}'
                        paths.append(path)
                        lesson['files'].append(file(path, content, editable))
                    task = dict(id=tid, title=title(read(lecture / 'assignments' / (tid + '.md')), tid), kind='implementation', assignment=read(lecture / 'assignments' / (tid + '.md')), hint=read(lecture / 'hints' / (tid + '.md')), solution=read(lecture / 'solutions' / (tid + '.md')) + '\n\n```go\n' + read(lecture / 'solutions/code' / short / 'impl.go') + '\n```', files=paths, runtime='server')
                    lesson['tasks'].append(task)
                    lesson['checks'][tid] = {'kind': 'go', 'short': short}
            if slug != 'go':
                for task in lesson['tasks']:
                    primary = task['files'][0]
                    scratch = str(Path(primary).parent / ('scratch_' + task['id'] + '.py'))
                    lesson['files'].append(file(scratch, '# Свои эксперименты. Выбери этот файл и нажми «Запустить».\n', True))
                    task['files'].append(scratch)
                    if task['kind'] == 'manual' and slug == 'qa':
                        fixture = lecture / 'fixtures/manual' / task['id'] / 'sut.py'
                        if fixture.is_file():
                            sut = str(Path(primary).parent / 'sut.py')
                            lesson['files'].append(file(sut, read(fixture)))
                            task['files'].append(sut)
            dest = SITE / 'data' / slug
            dest.mkdir(parents=True, exist_ok=True)
            (dest / f'{num}.json').write_text(json.dumps(lesson, ensure_ascii=False, separators=(',', ':')))
            course['lessons'].append({'id': num, 'title': lesson['title'], 'tasks': [{'id': t['id'], 'title': t['title'], 'kind': t['kind'], 'runtime': t['runtime']} for t in lesson['tasks']]})
        for project in sorted((root / 'projects').iterdir()):
            if not project.is_dir() or not (project / 'README.md').is_file():
                continue
            name = project.name
            pid = 'project-' + name
            prefix = f'projects/{name}/'
            lesson = dict(course=slug, id=pid, title=title(read(project/'README.md'), name), lecture=read(project/'README.md')+'\n\n'+read(project/'RUBRIC.md'), tasks=[], files=[], checks={})
            paths = []
            for category in ['checks', 'tests', 'fixtures']:
                for p in (project/category).rglob('*'):
                    if p.is_file() and '__pycache__' not in p.parts and p.suffix in {'.py','.go','.md','.json','.csv'}:
                        lesson['files'].append(file(str(p.relative_to(root)),read(p)))
            if slug == 'rd':
                source = project/'solutions/project.py'
                path = prefix+'student/project.py'; paths.append(path)
                lesson['files'].append(file(path,fresh_python(source),True))
                spec = {'kind':'rd','contract':prefix+('checks/full.py' if name=='capstone' else 'checks/contract.py')}
                solution = read(project/'solutions/README.md')+'\n\n```python\n'+read(source)+'\n```'
            elif slug == 'qa':
                path = prefix+'student/test_submission.py'; paths.append(path)
                lesson['files'].append(file(path,'import polka\n\ndef test_contract():\n    raise NotImplementedError("Добавьте проверки API проекта")\n',True))
                lesson['files'].append(file('polka/__init__.py',read(root/'polka/__init__.py')))
                lesson['files'].append(file('qa/project_variants/correct_alt.py',read(root/'qa/project_variants/correct_alt.py')))
                spec = {'kind':'qa-project','mutants':[m for m in json.loads(read(root/'qa/project_manifest.json')) if name=='capstone' or m['level']=='mini']}
                for m in spec['mutants']:
                    lesson['files'].append(file(m['file'],read(root/m['file'])))
                reference=root/'qa/reference_projects'/name
                solution='\n\n'.join('```python\n'+read(p)+'\n```' for p in sorted(reference.rglob('test*.py')))
                lesson['files'].append(file('projects/API_CONTRACT.md',read(root/'projects/API_CONTRACT.md')))
                lesson['lecture'] += '\n\n'+read(root/'projects/API_CONTRACT.md')
            else:
                for filename in ['impl.go','api.go','go.mod']:
                    content=read(project/'starter'/filename)
                    if filename=='impl.go':
                        stripped=re.sub(r'import\s*\([^)]*\)\s*','',content)
                        if not re.fullmatch(r'package batch\s+(?:func[^\n]*\{\s*panic\("TODO[^\n]*\)\s*\}\s*)+',stripped):
                            raise ValueError('Project starter modified; refuse learner publication')
                    path=prefix+'starter/'+filename;paths.append(path)
                    lesson['files'].append(file(path,content,filename=='impl.go'))
                spec={'kind':'go-project','prefix':prefix}
                solution='```go\n'+read(root/'qa/reference_project/impl.go')+'\n```'
            report=prefix+'student/REPORT.md'
            lesson['files'].append(file(report,'# Стратегия и ограничения\n\n## Решение\n\n## Проверка\n',True));paths.append(report)
            lesson['checks'][pid]=spec
            lesson['tasks'].append(dict(id=pid,title=lesson['title'],kind='tests' if slug=='qa' else 'implementation',assignment=lesson['lecture'],hint=read(project/'HINTS.md'),solution=solution,files=paths,runtime='server'))
            (SITE/'data'/slug/(pid+'.json')).write_text(json.dumps(lesson,ensure_ascii=False,separators=(',',':')))
            course['lessons'].append({'id':pid,'title':lesson['title'],'tasks':[{'id':pid,'title':lesson['title'],'kind':lesson['tasks'][0]['kind'],'runtime':'server'}]})
        catalogue.append(course)
    (SITE / 'data/catalogue.json').write_text(json.dumps(catalogue, ensure_ascii=False, separators=(',', ':')))
    print(f'{len(catalogue)} courses; {sum(len(c["lessons"]) for c in catalogue)} lessons; {sum(len(l["tasks"]) for c in catalogue for l in c["lessons"])} tasks')


if __name__ == '__main__':
    export()
