import json
from pathlib import Path
import sys
import unittest

SITE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SITE / 'runner'))
from engine import baseline, killed, run
from jobs import prepare_request


class Bundles(unittest.TestCase):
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
