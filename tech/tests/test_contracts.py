import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
import importlib.util
import re

SITE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SITE / 'runner'))
from engine import baseline, killed, run
import engine
from jobs import prepare_request


class Bundles(unittest.TestCase):
    def test_shared_browser_modules_have_one_import_url(self):
        imports = {}
        for path in SITE.glob('*.js'):
            for url in re.findall(r'''(?:from\s*|import\s*)['"](\./[^'"]+\.js(?:\?[^'"]*)?)['"]''', path.read_text()):
                imports.setdefault(url.split('?')[0], set()).add(url)
        for module, urls in imports.items():
            self.assertEqual(len(urls), 1, f'{module} loads separate state instances: {sorted(urls)}')

    def test_complete_course_graph(self):
        catalogue = json.loads((SITE / 'data/catalogue.json').read_text())
        count = 0
        for course in catalogue:
            for entry in course['lessons']:
                lesson = json.loads((SITE / 'data' / course['id'] / (entry['id'] + '.json')).read_text())
                self.assertEqual(len(entry['tasks']), len(lesson['tasks']))
                files = {f['path']: f for f in lesson['files']}
                self.assertEqual(len(files), len(lesson['files']), f'Duplicate files: {course["id"]}/{entry["id"]}')
                for task in lesson['tasks']:
                    count += 1
                    self.assertTrue(task['assignment'])
                    self.assertTrue(task['solution'], task['id'])
                    for path in task['files']:
                        self.assertIn(path, files)
                    if task['kind'] != 'manual':
                        self.assertIn(task['id'], lesson['checks'])
                        self.assertIn('NotImplementedError' if course['id'] != 'go' else 'TODO', files[task['files'][0]]['content'], f'Not a clean starter: {task["id"]}')
        self.assertEqual(count, 195)

    def test_no_runtime_data_or_user_tests_published(self):
        for path in (SITE/'data').rglob('*.json'):
            data = path.read_text()
            self.assertNotIn('assert sut.normalize("A    B CD")', data)
            self.assertNotIn('site-packages', data)
            self.assertNotIn('ghp_', data)


class Grading(unittest.TestCase):
    def test_no_empty_suite_pass(self):
        self.assertFalse(baseline(dict(code=0, collected=[], events=[])))

    def test_setup_errors_and_skip_not_mutant_kill(self):
        base = dict(code=0, collected=['test_one'], events=[dict(when='call', outcome='passed')])
        self.assertTrue(baseline(base))
        for event in [dict(when='setup', outcome='failed', ordinary_exception=True), dict(when='call', outcome='forbidden'), dict(when='collect', outcome='failed', ordinary_exception=True)]:
            self.assertFalse(killed(dict(code=1, collected=['test_one'], events=[event]), base))
        self.assertFalse(killed(dict(code=1, collected=['test_other'], events=[dict(when='call', outcome='failed', ordinary_exception=True)]), base))
        self.assertTrue(killed(dict(code=1, collected=['test_one'], events=[dict(when='call', outcome='failed', ordinary_exception=True)]), base))
        self.assertTrue(killed(dict(code=1, collected=['test_one'], events=[dict(when='call', outcome='failed', ordinary_exception=False,type='Failed')]), base))

    def test_real_rd_reference_and_mutant(self):
        lesson = json.loads((SITE/'data/rd/01.json').read_text())
        path = lesson['tasks'][0]['files'][0]
        good = 'import copy\ndef configs(base,names):return {n:copy.deepcopy(base) for n in names}\n'
        bad = 'def configs(base,names):return dict.fromkeys(names,base)\n'
        self.assertTrue(run(dict(lesson=lesson, task='01a', files={path:good}))['passed'])
        self.assertFalse(run(dict(lesson=lesson, task='01a', files={path:bad}))['passed'])
        self.assertFalse(run(dict(lesson=lesson, task='01a', files={}))['passed'])

    def test_run_does_not_award_credit(self):
        lesson = json.loads((SITE/'data/rd/01.json').read_text())
        path = lesson['tasks'][0]['files'][0]
        result = run(dict(lesson=lesson, task='01a', files={path:'print("hello")'}, action='run'))
        self.assertFalse(result['passed'])
        self.assertIn('hello',result['log'])

    def test_run_executes_selected_scratch_in_test_writing_task(self):
        lesson=json.loads((SITE/'data/qa/01.json').read_text())
        scratch=next(p for p in lesson['tasks'][0]['files'] if 'scratch' in p)
        result=run(dict(lesson=lesson,task='01a',files={scratch:'import sut\nprint(sut.normalize(" A   B "))'},action='run',active=scratch))
        self.assertEqual(result['status'],'ran')
        self.assertIn('A B',result['log'])
        self.assertFalse(result['passed'])

    def test_rd_scratch_can_import_current_submission(self):
        lesson=json.loads((SITE/'data/rd/01.json').read_text())
        primary=lesson['tasks'][0]['files'][0]
        scratch=next(p for p in lesson['tasks'][0]['files'] if 'scratch' in p)
        result=run(dict(lesson=lesson,task='01a',files={primary:'def configs(*args):return 42',scratch:'import submission\nprint(submission.configs())'},action='run',active=scratch))
        self.assertEqual(result['status'],'ran')
        self.assertIn('42',result['log'])


class RDDiagnostics(unittest.TestCase):
    def check_both_runtimes(self, source, contract=None):
        lesson = json.loads((SITE / 'data/rd/01.json').read_text())
        path = lesson['tasks'][1]['files'][0]
        if contract:
            contract_path = lesson['checks']['01b']['contract']
            next(f for f in lesson['files'] if f['path'] == contract_path)['content'] = contract
        for browser in (True, False):
            with self.subTest(browser=browser), patch.object(engine, 'BROWSER', browser):
                yield run(dict(lesson=lesson, task='01b', files={path: source}))

    def test_failure_names_condition_and_values(self):
        for result in self.check_both_runtimes('def unique_rows(rows): return []'):
            self.assertFalse(result['passed'])
            self.assertEqual(result['status'], 'checked')
            self.assertIn('Тест: 01b.py, строка 2', result['log'])
            self.assertIn('Условие: assert s.unique_rows', result['log'])
            if importlib.util.find_spec('_pytest'):
                self.assertIn("assert [] == [('b', 2), ('a', 1), ('a', 3)]", result['log'])

    def test_assertions_do_not_repeat_stateful_calls(self):
        source = "calls=0\ndef unique_rows(rows):\n global calls\n calls+=1\n assert calls==1\n return list(dict.fromkeys(rows))"
        contract = "def verify(s):\n it=iter([('a',1),('a',1)])\n assert s.unique_rows(it)==[('a',1)] and list(it)==[]\n assert True or s.unique_rows([])"
        for result in self.check_both_runtimes(source, contract):
            self.assertTrue(result['passed'], result['log'])

    def test_compound_failure_preserves_mutation_evidence(self):
        lesson = json.loads((SITE / 'data/rd/01.json').read_text())
        path = lesson['tasks'][0]['files'][0]
        for browser in (True, False):
            with self.subTest(browser=browser), patch.object(engine, 'BROWSER', browser):
                result = run(dict(lesson=lesson, task='01a', files={path:'def configs(base,names): return dict.fromkeys(names,base)'}))
                self.assertFalse(result['passed'])
                self.assertIn('строка 5', result['log'])
                if importlib.util.find_spec('_pytest'):
                    self.assertIn('[1, 2, 3]', result['log'])
                    self.assertIn('[1, 2]', result['log'])

    def test_missing_exception_is_explicit(self):
        contract = 'def verify(s):\n raises(ValueError, lambda:s.unique_rows([]))'
        for result in self.check_both_runtimes('def unique_rows(rows):return []', contract):
            self.assertFalse(result['passed'])
            self.assertIn('Ожидалось исключение ValueError', result['log'])
            self.assertIn('без исключения', result['log'])

    def test_student_exception_keeps_traceback(self):
        for result in self.check_both_runtimes('def unique_rows(rows):raise RuntimeError("student failure")'):
            self.assertFalse(result['passed'])
            self.assertIn('RuntimeError: student failure', result['log'])
            self.assertIn('student/01b.py', result['log'])


class InputBoundary(unittest.TestCase):
    def request(self):
        return dict(course='qa', lesson='01', task='01a', action='check', files={'lectures/01/student/01a/test_submission.py':'def test_one():pass'})

    def test_trusted_checks_come_from_server(self):
        request = self.request(); request['checks'] = {'pass': True}
        result = prepare_request(request)
        self.assertNotIn('pass',result['lesson']['checks'])

    def test_reject_protected_and_traversal_paths(self):
        for path in ['../engine.py', '/etc/passwd', 'lectures/01/checks/tests/01a/correct.py']:
            request = self.request(); request['files'] = {path:'pass'}
            with self.assertRaises(ValueError): prepare_request(request)

    def test_reject_missing_course_task_and_action(self):
        for key, value in [('course','../qa'), ('lesson','../../01'), ('task','not-found'), ('action','shell')]:
            request = self.request();request[key]=value
            with self.assertRaises(ValueError): prepare_request(request)

    def test_reject_manual_auto_grading(self):
        request=self.request();request['task']='01d'
        with self.assertRaises(ValueError):prepare_request(request)

    def test_reject_large_or_nontext_submission(self):
        for text in [None, 'a'*100001]:
            request=self.request();request['files']={next(iter(request['files'])):text}
            with self.assertRaises(ValueError):prepare_request(request)


if __name__ == '__main__':unittest.main()
