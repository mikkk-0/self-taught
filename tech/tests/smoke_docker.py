import json
from pathlib import Path
import re
import sys

SITE=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(SITE/'runner'))
from jobs import execute

cases=[('qa','01','01a'),('qa','04','04c'),('qa','13','13c'),('rd','01','01a'),('rd','05','05a'),('rd','18','18a'),('rd','21','21a'),('go','01','c01-t01'),('go','05','c05-t01'),('rd','project-mini','project-mini'),('rd','project-capstone','project-capstone'),('qa','project-mini','project-mini'),('go','project-batch','project-batch')]
for course,lecture,tid in cases:
    lesson=json.loads((SITE/'data'/course/(lecture+'.json')).read_text());task=next(t for t in lesson['tasks'] if t['id']==tid)
    reference=re.findall(r'```(?:python|go)\n(.*?)\n```',task['solution'],re.S)[-1]
    for good in [True,False]:
        result=execute(dict(course=course,lesson=lecture,task=tid,files={task['files'][0]:reference} if good else {}))
        print(course,tid,'reference' if good else 'starter',result['passed'],flush=True)
        if result['passed'] != good:raise AssertionError(result)
print('26 expected container outcomes passed')
