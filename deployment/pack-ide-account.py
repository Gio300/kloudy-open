"""Pack the owned source offline, without reading user npm configuration."""
import hashlib, json, os, shutil, subprocess, tempfile
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'.cache/ide-account-onboarding'
def main():
    OUT.mkdir(parents=True,exist_ok=True)
    npm=shutil.which('npm.cmd') or shutil.which('npm')
    if not npm:raise RuntimeError('npm executable unavailable')
    env={k:v for k,v in os.environ.items() if not k.upper().startswith('NPM_CONFIG_') and k.upper() not in ['NODE_OPTIONS','NODE_PATH','NPM_TOKEN']}
    with tempfile.TemporaryDirectory(prefix='kloudy-offline-pack-') as directory:
        tmp=Path(directory)
        for name in ['npmrc','globalnpmrc']:(tmp/name).write_text('',encoding='utf-8')
        env.update(NPM_CONFIG_USERCONFIG=str(tmp/'npmrc'),NPM_CONFIG_GLOBALCONFIG=str(tmp/'globalnpmrc'),NPM_CONFIG_CACHE=str(tmp/'cache'),NPM_CONFIG_LOGS_MAX='0',NPM_CONFIG_IGNORE_SCRIPTS='true',NPM_CONFIG_OFFLINE='true')
        result=subprocess.run([npm,'pack','--ignore-scripts','--offline','--json','--pack-destination',str(OUT)],cwd=ROOT,env=env,capture_output=True,text=True,encoding='utf-8',timeout=60)
        if result.returncode:raise RuntimeError('Offline npm pack failed; output suppressed')
        data=json.loads(result.stdout)[0]
    (OUT/'pack.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf-8')
    raw=(OUT/data['filename']).read_bytes()
    print(json.dumps({'file':str(OUT/data['filename']),'version':data['version'],'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'integrity':data['integrity'],'files':len(data['files'])}))
if __name__=='__main__':main()
