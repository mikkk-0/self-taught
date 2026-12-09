"""Run actual public references and clean starters through the site's engine."""
import json
from pathlib import Path
import re
import sys

SITE = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(SITE/'runner'))
from engine import run
import engine


def main():
    selected = set(sys.argv[1:])
    if '--inprocess' in selected:
        engine.BROWSER=True
        selected.remove('--inprocess')
    checks=0;failures=[]
    for path in sorted((SITE/'data').glob('*/*.json')):
        lesson=json.loads(path.read_text())
        if selected and lesson['course'] not in selected:continue
        for task in lesson['tasks']:
            if task['kind']=='manual':continue
            source=re.findall(r'```(?:python|go)\n(.*?)\n```',task['solution'],re.S)
            if not source:raise ValueError('Missing reference: '+str(path)+'/'+task['id'])
            primary=task['files'][0]
            for reference in [True,False]:
                result=run(dict(lesson=lesson,task=task['id'],files={primary:source[-1]} if reference else {}))
                checks+=1
                if result['passed'] != reference:failures.append((lesson['course'],task['id'],reference,result['log']))
            print(lesson['course'],task['id'],'checked',flush=True)
    for failure in failures:print(failure,flush=True)
    print(checks,'outcomes,',len(failures),'failures',flush=True)
    return bool(failures)

if __name__=='__main__':raise SystemExit(main())
