#!/usr/bin/env python3
"""Publish in an isolated checkout; preserve existing TCS files and dirty worktrees."""
import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path
import sys

SITE=Path(__file__).resolve().parents[1]


def command(args,cwd=None):
    subprocess.run(args,cwd=cwd,check=True)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply',action='store_true',help='Commit and push the verified site')
    parser.add_argument('--remote',default='git@github.com:mikkk-0/self-taught.git')
    args=parser.parse_args()
    command([sys.executable,'-m','unittest','discover','-s',str(SITE/'tests'),'-v'])
    if not args.apply:
        print('Local checks passed. To publish: python3 scripts/publish.py --apply')
        return
    with tempfile.TemporaryDirectory(prefix='tech-publish-') as name:
        checkout=Path(name)/'repo'
        command(['git','clone','--depth=1','--branch','main',args.remote,str(checkout)])
        shutil.copytree(SITE,checkout/'tech',dirs_exist_ok=True,ignore=shutil.ignore_patterns('.git','__pycache__','.venv','node_modules','tech-solutions','.env'))
        for asset in (SITE/'site-root').iterdir():
            if asset.is_file():shutil.copyfile(asset,checkout/asset.name)
        workflow=checkout/'.github/workflows/tech-runner.yml';workflow.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(SITE/'runner/tech-runner.yml',workflow)
        command(['git','add','--','tech','.github/workflows/tech-runner.yml','README.md','index.html','app.js','styles.css','theme.js'],checkout)
        dirty=subprocess.run(['git','diff','--cached','--quiet'],cwd=checkout).returncode
        if not dirty:
            print('Published sources already match.');return
        command(['git','commit','-m','Add online tech learning workspace with code execution and progress'],checkout)
        command(['git','push','origin','HEAD:main'],checkout)
    print('Sources pushed. Follow Actions / Tech runner and Pages deployment before claiming the site is live.')


if __name__=='__main__':main()
