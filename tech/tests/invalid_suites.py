"""Exercise real pytest reporting, not synthetic PASS/FAIL flags."""
import json
from pathlib import Path
import sys

SITE=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(SITE/'runner'))
from engine import run

lesson=json.loads((SITE/'data/qa/01.json').read_text())
primary=lesson['tasks'][0]['files'][0]
cases={
    'zero-tests':'import sut\n',
    'module-skip':'import pytest\npytest.skip("skip",allow_module_level=True)\n',
    'test-skip':'import pytest\ndef test_skip():pytest.skip("skip")\n',
    'xfail':'import pytest\n@pytest.mark.xfail\ndef test_xfail():assert False\n',
    'xpass':'import pytest\n@pytest.mark.xfail\ndef test_xpass():pass\n',
    'import-error':'import missing_student_dependency\n',
    'baseline-failure':'def test_bad():assert False\n',
    'setup-error':'def setup_function():raise ValueError("bad setup")\ndef test_one():pass\n',
    'teardown-error':'def teardown_function():raise ValueError("bad teardown")\ndef test_one():pass\n',
    'process-control':'import sys\ndef test_exit():sys.exit(1)\n',
    'weak-tests':'import sut\ndef test_one():assert sut.normalize("Title")=="Title"\n',
}
for name,source in cases.items():
    result=run(dict(lesson=lesson,task='01a',files={primary:source}))
    if result['passed']:raise AssertionError((name,result))
    print(name,'rejected',flush=True)
print(len(cases),'invalid submissions rejected')
