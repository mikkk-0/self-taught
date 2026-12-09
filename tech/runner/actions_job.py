#!/usr/bin/env python3
"""Dispatch entry point. User source is passed to Docker only, never a shell."""
import json
import os
from pathlib import Path
import re
from jobs import execute

if __name__ == '__main__':
    request = json.loads(os.environ['SUBMISSION'])
    if not re.fullmatch(r'[a-f0-9-]{36}', request.get('id', '')):
        raise SystemExit('Invalid request ID')
    try:
        result = execute(request)
    except Exception as exc:
        result = dict(passed=False, status='error', log=str(exc))
    result['id'] = request['id']
    Path(os.environ.get('RESULT_PATH', '/tmp/tech-result.json')).write_text(json.dumps(result, ensure_ascii=False))
