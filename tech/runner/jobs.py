"""Validate input and run a single job in a resource-limited Docker container."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import uuid

SITE = Path(__file__).resolve().parents[1]
IMAGE = 'self-taught-runner:1'


def prepare_request(request):
    if not isinstance(request, dict):
        raise ValueError('Ожидается JSON object')
    course, lesson, task = (request.get(k, '') for k in ('course', 'lesson', 'task'))
    if course not in {'qa', 'rd', 'go'} or not isinstance(lesson, str) or not re.fullmatch(r'\d{2}|project-[a-z]+', lesson):
        raise ValueError('Неизвестный курс или лекция')
    path = SITE / 'data' / course / (lesson + '.json')
    if not path.is_file():
        raise ValueError('Лекция не найдена')
    data = json.loads(path.read_text())
    selected = next((t for t in data['tasks'] if t['id'] == task), None)
    if not selected or (selected['kind'] == 'manual' and request.get('action','check') == 'check'):
        raise ValueError('Неизвестное кодовое задание')
    files = request.get('files')
    if not isinstance(files, dict) or len(files) > 40:
        raise ValueError('Неверный список файлов')
    allowed = {f['path'] for f in data['files'] if f['editable']}
    if any(p not in allowed or not isinstance(text, str) or len(text.encode()) > 100000 for p, text in files.items()):
        raise ValueError('Неизвестный, защищённый или слишком большой файл')
    if request.get('action', 'check') not in {'check', 'run'}:
        raise ValueError('Неизвестная операция')
    active = request.get('active')
    if active is not None and active not in {f['path'] for f in data['files']}:
        raise ValueError('Неизвестный активный файл')
    return dict(lesson=data, task=task, files=files, action=request.get('action', 'check'), active=active)


def execute(request, timeout=90):
    payload = prepare_request(request)
    name = 'tech-job-' + uuid.uuid4().hex
    with tempfile.TemporaryDirectory(prefix='tech-job-') as folder:
        work = Path(folder)
        work.chmod(0o755)
        (work / 'payload.json').write_text(json.dumps(payload))
        shutil.copyfile(SITE / 'runner/engine.py', work / 'engine.py')
        for path in work.iterdir():
            path.chmod(0o644)
        command = ['docker', 'run', '--name', name, '--rm', '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges', '--pids-limit=128', '--memory=1g', '--memory-swap=1g', '--cpus=1', '--ulimit', 'nofile=256:256', '--log-driver=none', '--tmpfs', '/tmp:rw,exec,nosuid,nodev,size=384m,mode=1777', '--mount', f'type=bind,src={work},dst=/job,readonly', IMAGE]
        try:
            with tempfile.TemporaryFile() as output:
                process = subprocess.Popen(command, stdout=output, stderr=subprocess.STDOUT)
                deadline = time.monotonic() + timeout
                while process.poll() is None:
                    if time.monotonic() > deadline or output.tell() > 200000:
                        subprocess.run(['docker', 'rm', '-f', name], capture_output=True, timeout=10)
                        process.kill()
                        process.wait(timeout=10)
                        return dict(passed=False, status='timeout', log='Превышен лимит времени или вывода. Проверь циклы и ожидания.')
                    time.sleep(.15)
                output.seek(0)
                text = output.read(200000).decode('utf-8', errors='replace')
            if process.returncode:
                return dict(passed=False, status='error', log=('Ошибка окружения запуска:\n' + text)[-80000:])
            result = json.loads(text)
            if not isinstance(result.get('passed'), bool) or not isinstance(result.get('log'), str):
                raise ValueError('Неверный ответ проверяющего модуля')
            return result
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            return dict(passed=False, status='error', log=str(exc)[-10000:])
        finally:
            try:
                subprocess.run(['docker', 'rm', '-f', name], capture_output=True, timeout=10)
            except (OSError, subprocess.SubprocessError):
                pass
