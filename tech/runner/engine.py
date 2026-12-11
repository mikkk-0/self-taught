"""One execution engine for Pyodide and disposable server containers.

This is an educational checker, not an adversarial anti-cheating boundary.
Only the server supplies trusted lesson/checker data.
"""
import ast
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import traceback

MAX_OUTPUT = 80000
BROWSER = sys.platform == 'emscripten'


def load(name, path, explain_asserts=False):
    sys.modules.pop(name, None)
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    if explain_asserts:
        # The browser and runner already ship pytest. Rewrite only trusted checks:
        # capture comparison values once, preserving generators and short circuiting.
        source = path.read_bytes()
        tree = ast.parse(source, filename=str(path))
        try:
            from _pytest.assertion.rewrite import rewrite_asserts
        except ModuleNotFoundError:
            # Source-only validation also runs on hosts without runtime packages.
            pass
        else:
            rewrite_asserts(tree, source, str(path))
        exec(compile(tree, str(path), 'exec'), module.__dict__)
    else:
        spec.loader.exec_module(module)
    return module


class Report:
    def __init__(self):
        self.collected = []
        self.events = []

    def pytest_collection_finish(self, session):
        self.collected = [item.nodeid for item in session.items]

    def pytest_collectreport(self, report):
        if report.failed:
            self.events.append(dict(when='collect', outcome='failed', type='CollectionError'))

    def pytest_runtest_makereport(self, item, call):
        self.events.append(dict(nodeid=item.nodeid, when=call.when, outcome='failed' if call.excinfo else 'passed', type=call.excinfo.typename if call.excinfo else None, ordinary_exception=bool(call.excinfo and isinstance(call.excinfo.value, Exception))))

    def pytest_runtest_logreport(self, report):
        if report.skipped or hasattr(report, 'wasxfail'):
            self.events.append(dict(nodeid=report.nodeid, when=report.when, outcome='forbidden'))


def pytest_run(tests, source, kind):
    with tempfile.TemporaryDirectory(prefix='test-') as name:
        work = Path(name)
        (work / 'test_submission.py').write_text(tests)
        (work / ('polka.py' if kind == 'project' else 'sut.py' if kind == 'tests' else 'solution.py')).write_text(source)
        if not BROWSER:
            # A fresh interpreter per variant avoids import/global state leakage.
            script = 'import sys,json;sys.path.insert(0,sys.argv[1]);from engine import _pytest_local;print("\\n__REPORT__"+json.dumps(_pytest_local()))'
            proc = subprocess.run([sys.executable, '-c', script, str(Path(__file__).parent)], cwd=work, capture_output=True, text=True, timeout=15, env={**os.environ, 'PYTEST_DISABLE_PLUGIN_AUTOLOAD': '1', 'PYTHONDONTWRITEBYTECODE': '1'})
            if '__REPORT__' not in proc.stdout:
                return dict(code=2, collected=[], events=[], log=(proc.stdout + proc.stderr)[-MAX_OUTPUT:])
            log, data = proc.stdout.rsplit('__REPORT__', 1)
            result = json.loads(data)
            result['log'] = (log + proc.stderr)[-MAX_OUTPUT:]
            return result
        previous = Path.cwd()
        try:
            os.chdir(work)
            stream = io.StringIO()
            with contextlib.redirect_stdout(stream), contextlib.redirect_stderr(stream):
                result = _pytest_local()
            result['log'] = stream.getvalue()[-MAX_OUTPUT:]
            return result
        finally:
            os.chdir(previous)


def _pytest_local():
    import pytest
    sys.dont_write_bytecode = True
    os.environ['PYTEST_DISABLE_PLUGIN_AUTOLOAD'] = '1'
    for module in ['sut', 'solution', 'polka', 'test_submission']:
        sys.modules.pop(module, None)
    sys.path.insert(0, str(Path.cwd()))
    report = Report()
    try:
        # A broken SUT import is never a killed mutation.
        module = 'sut' if Path('sut.py').is_file() else 'polka' if Path('polka.py').is_file() else 'solution'
        load(module, Path(module + '.py'))
        code = int(pytest.main(['-q', '-p', 'no:cacheprovider', '--strict-markers', '--tb=short', 'test_submission.py'], plugins=[report]))
    except BaseException:
        traceback.print_exc()
        code = 2
    finally:
        sys.path.pop(0)
    return dict(code=code, collected=report.collected, events=report.events)


def baseline(report):
    return report['code'] == 0 and bool(report['collected']) and all(e['outcome'] == 'passed' for e in report['events']) and sum(e['when'] == 'call' for e in report['events']) == len(report['collected'])


def killed(report, base):
    failures = [e for e in report['events'] if e['outcome'] != 'passed']
    return report['code'] == 1 and report['collected'] == base['collected'] and bool(failures) and all(e['when'] == 'call' and e['outcome'] == 'failed' and (e.get('ordinary_exception') or e.get('type') in {'AssertionError','Failed'}) for e in failures)


def raises(kind, fn):
    try:
        fn()
    except kind:
        return
    raise AssertionError(f'Ожидалось исключение {kind.__name__}, но вызов завершился без исключения.')


def rd_check(primary, contract_path):
    """Use identical assertion diagnostics in Pyodide and Actions."""
    submission = load('submission', Path(primary))
    contract_path = Path(contract_path)
    contract = load('contract', contract_path, explain_asserts=True)
    contract.raises = raises
    try:
        contract.verify(submission)
    except Exception as exc:
        print('Контрактная проверка не пройдена.')
        frames = traceback.extract_tb(exc.__traceback__)
        frame = next((f for f in reversed(frames) if f.filename == str(contract_path)), None)
        if frame:
            print(f'Тест: {contract_path.name}, строка {frame.lineno}')
            print(f'Условие: {frame.line}')
        print('Подробности (фактические значения и ожидаемое условие):')
        traceback.print_exception(exc, file=sys.stdout)
        return False
    print('Все контрактные проверки пройдены.')
    return True


def execute(lesson, task_id, submissions, action='check', active=None):
    task = next(t for t in lesson['tasks'] if t['id'] == task_id)
    if task['kind'] == 'manual' and action == 'check':
        return dict(passed=False, log='Письменное задание проверяется вручную по рубрике.', status='manual')
    files = {f['path']: f['content'] for f in lesson['files']}
    allowed = {f['path'] for f in lesson['files'] if f['editable']}
    for path, content in submissions.items():
        if path not in allowed or not isinstance(content, str):
            raise ValueError('Неизвестный или защищённый файл: ' + path)
        files[path] = content
    primary = next((p for p in task['files'] if p in allowed), None)
    if not primary:
        return dict(passed=False, log='Нет исполняемого файла.', status='error')
    selected = active if active in files else primary
    if action == 'run' and lesson['course'] != 'go' and (task['kind'] != 'tests' or selected != primary):
        if not selected.endswith('.py'):
            return dict(passed=False, log='Выбери Python-файл для запуска.', status='error')
        with tempfile.TemporaryDirectory(prefix='run-') as name:
            work = Path(name)
            for path, content in files.items():
                target = work / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(content)
            previous = Path.cwd()
            sys.path.insert(0, str((work / selected).parent))
            try:
                os.chdir(work)
                if lesson['course'] == 'rd' and primary.endswith('.py') and primary != selected:
                    load('submission', work / primary)
                if Path(selected).name.startswith('test_'):
                    import pytest
                    os.environ['PYTEST_DISABLE_PLUGIN_AUTOLOAD'] = '1'
                    pytest.main(['-q','-p','no:cacheprovider','--tb=short',str(work / selected)])
                else:
                    exec(compile(files[selected], selected, 'exec'), {'__name__': '__main__', '__file__': str(work / selected)})
            finally:
                os.chdir(previous)
                sys.path.pop(0)
        return dict(passed=False, status='ran', log='Программа завершилась. Для зачёта нажми «Проверить».')
    spec = lesson['checks'][task_id]
    if spec['kind'] in {'go', 'go-project'}:
        with tempfile.TemporaryDirectory(prefix='go-') as name:
            work = Path(name)
            num = lesson['id']
            prefix = f'lectures/{num}/'
            for path, content in files.items():
                if spec['kind'] == 'go-project':
                    if path.startswith(spec['prefix'] + 'starter/') or path.startswith(spec['prefix'] + 'tests/'):
                        (work / Path(path).name).write_text(content)
                    continue
                if path.startswith(prefix + 'student/' + spec['short'] + '/'):
                    dest = work / Path(path).name
                elif path.startswith(prefix + 'checks/tests/' + spec['short'] + '/'):
                    dest = work / Path(path).name
                elif path == prefix + 'student/go.mod':
                    dest = work / 'go.mod'
                else:
                    continue
                dest.write_text(content)
            proc = subprocess.run(['go', 'test', '-p=1', '-count=1', '-timeout=15s', '.'], cwd=work, text=True, capture_output=True, timeout=45)
            return dict(passed=proc.returncode == 0 and action == 'check', log=(proc.stdout + proc.stderr)[-MAX_OUTPUT:], status='checked')
    if spec['kind'] == 'rd':
        with tempfile.TemporaryDirectory(prefix='rd-') as name:
            work = Path(name)
            for path, content in files.items():
                target = work / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(content)
            if not BROWSER:
                script = 'import sys;sys.path.insert(0,sys.argv[1]);from engine import rd_check;sys.exit(0 if rd_check(sys.argv[2],sys.argv[3]) else 1)'
                proc = subprocess.run([sys.executable, '-c', script, str(Path(__file__).parent), str(work / primary), str(work / spec['contract'])], cwd=work, text=True, capture_output=True, timeout=25)
                return dict(passed=proc.returncode == 0 and action == 'check', log=(proc.stdout + proc.stderr)[-MAX_OUTPUT:], status='checked')
            previous = Path.cwd()
            try:
                os.chdir(work)
                passed = rd_check(work / primary, work / spec['contract'])
            finally:
                os.chdir(previous)
            return dict(passed=passed and action == 'check', log='', status='checked')
    if spec['kind'] == 'qa-project':
        spec = {**spec, 'correct':'polka/__init__.py', 'alternatives':['qa/project_variants/correct_alt.py']}
    if spec['kind'] == 'implementation':
        report = pytest_run(files[spec['contract_tests']], files[primary], 'implementation')
        return dict(passed=baseline(report) and action == 'check', log=report['log'], status='checked')
    base = None
    messages = []
    for label, path in [('correct', spec['correct'])] + [('correct_alt', p) for p in spec['alternatives']]:
        result = pytest_run(files[primary], files[path], 'project' if spec['kind'] == 'qa-project' else 'tests')
        messages.append(f'{label}: ' + ('PASS' if baseline(result) else 'FAIL') + '\n' + result['log'])
        if not baseline(result):
            return dict(passed=False, status='checked', log='Тесты должны проходить на всех корректных реализациях, содержать хотя бы один тест и не использовать skip/xfail.\n\n' + '\n'.join(messages))
        base = base or result
    if action == 'run':
        return dict(passed=False, status='ran', log='\n'.join(messages) + '\nЗапуск на корректных реализациях. «Проверить» также проверит обнаружение дефектов.')
    passed = True
    for mutant in spec['mutants']:
        report = pytest_run(files[primary], files[mutant['file']], 'project' if spec['kind'] == 'qa-project' else 'tests')
        found = killed(report, base)
        passed = passed and found
        messages.append(mutant['name'] + ': ' + ('дефект обнаружен' if found else 'НЕ обнаружен или некорректный запуск') + ('\n' + report['log'] if not found else ''))
    return dict(passed=passed, status='checked', log='\n'.join(messages))


def run(payload):
    output = io.StringIO()
    try:
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            result = execute(payload['lesson'], payload['task'], payload['files'], payload.get('action', 'check'), payload.get('active'))
        result['log'] = (output.getvalue() + result.get('log', ''))[-MAX_OUTPUT:]
        return result
    except BaseException as exc:
        return dict(passed=False, status='error', log=(output.getvalue() + ''.join(traceback.format_exception(exc)))[-MAX_OUTPUT:])


if __name__ == '__main__':
    print(json.dumps(run(json.loads(Path(sys.argv[1]).read_text())), ensure_ascii=False))
