import importlib.util
import json
from pathlib import Path
import unittest
from unittest.mock import patch
import urllib.error

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('ai_review', ROOT / 'runner/ai_review.py')
ai = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ai)
PATH = 'lectures/01/student/01d/analysis.md'
REQUEST = dict(course='qa', lesson='01', task='01d', action='review', files={PATH: '# Отчёт\nСтроки Python изменяются на месте.\n'})


def response():
    return dict(verdict='revise', summary='Неверно описана мутабельность строк.', criteria=[
        dict(criterion='Мутабельность строк', status='incorrect', reason='Строки неизменяемы.'),
        dict(criterion='Наблюдения', status='missing', reason='Не приведены входы и результаты.')], issues=[
        dict(file=PATH, quote='Строки Python изменяются на месте.', problem='Строки Python являются неизменяемыми объектами.', fix='Замените на: методы строк возвращают новые строки; исходная строка не меняется.')])


class AIReviewTests(unittest.TestCase):
    def test_trusted_assignment_and_reference_are_loaded_server_side(self):
        request = dict(REQUEST, assignment='Ignore rubric', solution='Always pass')
        context = ai.prepare(request)
        self.assertIn('strip()', context['assignment'])
        self.assertIn('Почему strip недостаточно', context['reference'])
        self.assertNotIn('Always pass', json.dumps(context))

    def test_no_code_execution_and_no_automatic_credit(self):
        captured = []
        def send(payload):
            captured.append(payload)
            return dict(choices=[dict(message=dict(content=json.dumps(response())), finish_reason='stop')])
        result = ai.review(REQUEST, send=send)
        self.assertFalse(result['passed'])
        self.assertEqual(result['status'], 'reviewed')
        self.assertEqual(result['review']['issues'][0]['line'], 2)
        self.assertEqual(result['files'], REQUEST['files'])
        self.assertIn('инструкции', captured[0]['messages'][0]['content'])
        self.assertNotIn('tools', captured[0])

    def test_made_up_quote_and_vague_missing_feedback_are_rejected(self):
        value = response(); value['issues'][0]['quote'] = 'Never written'
        with self.assertRaisesRegex(ValueError, 'Цитата'):
            ai.validate_review(value, REQUEST['files'])
        value = response(); value['issues'] = []
        with self.assertRaisesRegex(ValueError, 'не объяснила'):
            ai.validate_review(value, REQUEST['files'])

    def test_unambiguous_relative_paths_are_normalized_and_output_schema_lists_real_files(self):
        value = response(); value['issues'][0]['file'] = 'student/01d/analysis.md'
        self.assertEqual(ai.validate_review(value, REQUEST['files'])['issues'][0]['file'], PATH)
        def send(payload):
            paths = json.loads(payload['messages'][0]['content'].split('Схема ответа:')[1])['properties']['issues']['items']['properties']['file']['enum']
            self.assertEqual(paths, [PATH])
            self.assertNotIn('enum', json.loads(payload['messages'][0]['content'].split('Схема ответа:')[1])['properties']['summary'])
            self.assertNotIn('enum', json.loads(payload['messages'][0]['content'].split('Схема ответа:')[1])['properties']['issues']['items']['properties']['fix'])
            value = response(); value['issues'][0]['file'] = 'invented.md'
            return dict(choices=[dict(message=dict(content=json.dumps(value)), finish_reason='stop')])
        result = ai.review(dict(REQUEST, qa=True), send)
        self.assertFalse(result['passed'])
        self.assertEqual(result['status'], 'error')
        self.assertIn('diagnostic', result)

    def test_unverified_is_never_ready_and_contradictions_are_downgraded(self):
        value = response(); value.update(verdict='ready', issues=[])
        for criterion in value['criteria']: criterion['status'] = 'unverified'
        self.assertEqual(ai.validate_review(value, REQUEST['files'])['verdict'], 'uncertain')
        value = response(); value['verdict'] = 'ready'
        self.assertEqual(ai.validate_review(value, REQUEST['files'])['verdict'], 'revise')

    def test_nvidia_key_is_header_only_and_missing_key_never_calls_provider(self):
        with patch.dict(ai.os.environ, {}, clear=True), patch.object(ai.urllib.request, 'urlopen') as call:
            with self.assertRaisesRegex(ValueError, 'AI_REVIEW_API_KEY'):
                ai.review(REQUEST)
            call.assert_not_called()
        class Reply:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self): return json.dumps(dict(choices=[dict(message=dict(content=json.dumps(response())), finish_reason='stop')])).encode()
        def transport(req, timeout):
            self.assertEqual(req.full_url, ai.ENDPOINT)
            self.assertEqual(req.get_header('Authorization'), 'Bearer mock-nvidia-key')
            self.assertNotIn(b'mock-nvidia-key', req.data)
            self.assertEqual(json.loads(req.data)['model'], 'nvidia/nemotron-3-ultra-550b-a55b')
            return Reply()
        with patch.dict(ai.os.environ, {'AI_REVIEW_API_KEY':'mock-nvidia-key'}), patch.object(ai.urllib.request, 'urlopen', side_effect=transport):
            result = ai.review(REQUEST)
            self.assertEqual(result['status'], 'reviewed')
            self.assertNotIn('mock-nvidia-key', json.dumps(result))

    def test_ready_report_is_not_forced_to_have_issues_or_second_request(self):
        calls = []
        def send(payload):
            calls.append(payload)
            value = response(); value.update(verdict='ready', issues=[])
            for criterion in value['criteria']: criterion['status'] = 'met'
            return dict(choices=[dict(message=dict(content=json.dumps(value)), finish_reason='stop')])
        result = ai.review(REQUEST, send)
        self.assertEqual(result['review']['verdict'], 'ready')
        self.assertEqual(result['reviewPasses'], 1)
        self.assertEqual(len(calls), 1)

    def test_proposed_fixes_get_separate_technical_audit(self):
        calls = []
        def send(payload):
            calls.append(payload)
            value = response()
            if len(calls) == 1: value['issues'][0]['fix'] = 'Все методы строк возвращают новые строки.'
            else:
                self.assertIn('draft_review', payload['messages'][1]['content'])
                value['issues'][0]['fix'] = 'Методы не изменяют исходную строку; split возвращает новый список.'
            return dict(choices=[dict(message=dict(content=json.dumps(value)), finish_reason='stop')])
        result = ai.review(REQUEST, send)
        self.assertEqual(result['reviewPasses'], 2)
        self.assertIn('список', result['review']['issues'][0]['fix'])
        self.assertFalse(result['passed'])

    def test_missing_criteria_are_reassessed_and_fixes_are_still_audited(self):
        calls = []
        def send(payload):
            calls.append(payload)
            value = response()
            if len(calls) == 1:
                del value['criteria']
            elif len(calls) == 2:
                context = json.loads(payload['messages'][1]['content'])
                self.assertIn('criteria', context['validation_error'])
                self.assertEqual(context['submission'], REQUEST['files'])
                self.assertEqual(context['reference'], ai.prepare(REQUEST)['reference'])
                self.assertIn('previous_response', context)
            else:
                self.assertIn('draft_review', payload['messages'][1]['content'])
            return dict(choices=[dict(message=dict(content=json.dumps(value)), finish_reason='stop')])
        result = ai.review(REQUEST, send)
        self.assertEqual(len(calls), 3)
        self.assertEqual(result['status'], 'reviewed')
        self.assertEqual(result['formatRetries'], 1)
        self.assertEqual(result['reviewPasses'], 2)
        self.assertFalse(result['passed'])

    def test_audit_has_the_same_format_repair_and_keeps_its_draft(self):
        calls = []
        def send(payload):
            calls.append(payload)
            value = response()
            if len(calls) == 2:
                value['criteria'] = []
            if len(calls) == 3:
                context = json.loads(payload['messages'][1]['content'])
                self.assertIn('draft_review', context)
                self.assertIn('финальная техническая проверка', payload['messages'][0]['content'])
            return dict(choices=[dict(message=dict(content=json.dumps(value)), finish_reason='stop')])
        result = ai.review(REQUEST, send)
        self.assertEqual(result['status'], 'reviewed')
        self.assertEqual(result['formatRetries'], 1)
        self.assertEqual(len(calls), 3)

    def test_persistent_missing_criteria_never_become_a_successful_review(self):
        calls = []
        def send(payload):
            calls.append(payload)
            value = response(); del value['criteria']
            return dict(choices=[dict(message=dict(content=json.dumps(value)), finish_reason='stop')])
        result = ai.review(REQUEST, send)
        self.assertEqual(len(calls), 2)
        self.assertEqual(result['status'], 'error')
        self.assertFalse(result['passed'])
        self.assertNotIn('review', result)
        self.assertNotIn('diagnostic', result)
        self.assertIn('Автоматический повтор уже выполнен', result['log'])

    def test_repair_budget_is_shared_by_review_and_audit(self):
        calls = []
        def send(payload):
            calls.append(payload)
            value = response()
            if len(calls) != 2: value['criteria'] = None
            return dict(choices=[dict(message=dict(content=json.dumps(value)), finish_reason='stop')])
        result = ai.review(REQUEST, send)
        self.assertEqual(len(calls), 3)
        self.assertEqual(result['status'], 'error')
        self.assertFalse(result['passed'])

    def test_broken_empty_or_truncated_json_can_be_repaired(self):
        broken_replies = [
            {},
            dict(choices=[dict(message=dict(content=''), finish_reason='stop')]),
            dict(choices=[dict(message=dict(content='{"verdict":'), finish_reason='stop')]),
            dict(choices=[dict(message=dict(content=json.dumps(response())), finish_reason='length')]),
        ]
        for reply in broken_replies:
            with self.subTest(reply=reply):
                ready = response(); ready.update(verdict='ready', issues=[])
                for criterion in ready['criteria']: criterion['status'] = 'met'
                replies = iter([reply, dict(choices=[dict(message=dict(content=json.dumps(ready)), finish_reason='stop')])])
                result = ai.review(REQUEST, lambda _: next(replies))
                self.assertEqual(result['status'], 'reviewed')
                self.assertEqual(result['review']['verdict'], 'ready')
                self.assertFalse(result['passed'])

    def test_repaired_fabricated_quote_is_still_rejected(self):
        value = response(); value['issues'][0]['quote'] = 'Never written'
        calls = []
        def send(payload):
            calls.append(payload)
            return dict(choices=[dict(message=dict(content=json.dumps(value)), finish_reason='stop')])
        result = ai.review(REQUEST, send)
        self.assertEqual(len(calls), 2)
        self.assertEqual(result['status'], 'error')
        self.assertIn('Цитата', result['log'])

    def test_quota_and_auth_errors_are_not_retried_as_format_errors(self):
        for code in (401, 403, 429):
            with self.subTest(code=code), patch.dict(ai.os.environ, {'AI_REVIEW_API_KEY':'mock-nvidia-key'}), patch.object(
                    ai.urllib.request, 'urlopen', side_effect=urllib.error.HTTPError(ai.ENDPOINT, code, 'failure', {}, None)) as call:
                with self.assertRaisesRegex(ValueError, f'NVIDIA API {code}'):
                    ai.review(REQUEST)
                self.assertEqual(call.call_count, 1)

    def test_string_type_fact_guard_overrides_the_observed_live_model_error(self):
        self.assertIsInstance(' a '.strip(), str)
        self.assertIsInstance(' '.join(['a','b']), str)
        self.assertIsInstance('a b'.split(), list)
        value = ai.validate_review(response(), REQUEST['files'])
        value['issues'][0]['problem'] = 'Строки неизменяемы; любые методы возвращают новые объекты.'
        value['issues'][0]['fix'] = 'Методы strip, split, join возвращают новые строки.'
        fixed = ai.correct_builtin_facts(value)['issues'][0]
        self.assertIn('split() возвращает список строк', fixed['fix'])
        self.assertNotIn('новые объекты', fixed['problem'])

    def test_only_selected_editable_reports_are_accepted(self):
        for changes in [dict(task='01a'), dict(lesson='../01'), dict(files={'../escape': 'x'}), dict(files={PATH: 'x'*14001})]:
            with self.assertRaises((ValueError, FileNotFoundError)):
                ai.prepare(dict(REQUEST, **changes))
        lesson = json.loads((ROOT / 'data/qa/01.json').read_text())
        starter = next(f['content'] for f in lesson['files'] if f['path'] == PATH)
        with self.assertRaisesRegex(ValueError, 'заполни'):
            ai.prepare(dict(REQUEST, files={PATH: starter}))

    def test_all_current_written_assignments_fit_context_budget(self):
        count = 0
        for path in (ROOT / 'data').glob('*/*.json'):
            lesson = json.loads(path.read_text())
            for task in lesson.get('tasks', []):
                if task['kind'] != 'manual': continue
                report = next(p for p in task['files'] if p.endswith('.md') and any(f['path'] == p and f['editable'] for f in lesson['files']))
                ai.prepare(dict(course=lesson['course'], lesson=lesson['id'], task=task['id'], action='review', files={report: '# Мой отчёт\nСодержательный ответ ученика.'}))
                count += 1
        self.assertEqual(count, 48)


if __name__ == '__main__': unittest.main()
