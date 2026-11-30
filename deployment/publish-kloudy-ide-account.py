"""Publish only the reviewed Kloudy tar using the existing owned protected workflow.

No repack, token output, global npm config change, identity creation or host edits.
The credential source is pinned by the owned kloudy-open release script and its
successful historical receipt. Probe verifies actual publisher access first.
"""
import argparse, base64, hashlib, io, json, os, re, shutil, subprocess, sys, tarfile, tempfile
import urllib.error, urllib.request
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
CLIENT=ROOT
# Immutable authored product commit; later commits may contain only release evidence.
CLIENT_HEAD='338e342e76262ec0860c5d9d86ef7fe5c00e2c71'
INVENTORY=Path(__file__).with_name('ide-account-npm-inventory.json')
INVENTORY_SHA='6d0c183fc968c6103250aaa54e4333cacc5b594a49638f6a533f736fbc63a57c'
ARTIFACT=CLIENT/'.cache/ide-account-onboarding/kloudy-1.0.8.tgz'
SHA='1b61fffc4613c6326d0d1db361ff12dcc2ee5e51a83167d480482fe3b8eabd55'
PREVIOUS_INTEGRITY='sha512-Cgqz04VoisgEIGR1W4NC4weSZSq06h8dQwmzCaOxspa9ObboNrdaF7TMGq8BMr3cv//yYKttho6j9HquWoAvog=='
OWNER='patternaftererror'
REGISTRY='https://registry.npmjs.org'
OUT=ROOT/'.cache/ide-account-onboarding/release'

def require(ok,message):
    if not ok:raise RuntimeError(message)

def public(url):
    require(url.startswith(REGISTRY+'/') or url.startswith('https://kloudy.ai/'),'Unexpected public destination')
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Kloudy-reviewed-release/1'}),timeout=30) as response:return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code==404:return None
        raise RuntimeError('Public read failed: HTTP '+str(error.code)) from None

def artifact():
    raw=ARTIFACT.read_bytes();require(hashlib.sha256(raw).hexdigest()==SHA,'Reviewed tar changed')
    source=subprocess.check_output(['git','-C',str(CLIENT),'rev-parse','HEAD'],text=True).strip()
    require(subprocess.run(['git','-C',str(CLIENT),'merge-base','--is-ancestor',CLIENT_HEAD,source],capture_output=True).returncode==0,'Reviewed product commit is not in this checkout')
    require(not subprocess.check_output(['git','-C',str(CLIENT),'status','--porcelain','--untracked-files=no'],text=True).strip(),'Client tracked source is dirty')
    inventory=INVENTORY.read_bytes().replace(b'\r\n',b'\n');require(hashlib.sha256(inventory).hexdigest()==INVENTORY_SHA,'Reviewed inventory changed')
    expected=json.loads(inventory);require(len(expected)==67,'Inventory must contain exactly 67 files')
    with tarfile.open(fileobj=io.BytesIO(raw),mode='r:gz') as archive:
        members=archive.getmembers();require(len(members)==67 and len({x.name.lower() for x in members})==67,'Unexpected package inventory')
        for member in members:
            require(member.isfile() and member.name.startswith('package/') and '..' not in Path(member.name).parts,'Unexpected tar entry')
            path=member.name[len('package/'):];value=archive.extractfile(member).read()
            require({'sha256':hashlib.sha256(value).hexdigest(),'bytes':len(value)}==expected.get(path),'Packed bytes differ from reviewed source')
            require((CLIENT/path).read_bytes()==value,'Working source differs from the reviewed tar')
            authored=subprocess.check_output(['git','-C',str(CLIENT),'show',CLIENT_HEAD+':'+path])
            require(authored.replace(b'\r\n',b'\n')==value.replace(b'\r\n',b'\n'),'Packed file differs from immutable authored source')
            require(path.startswith(('src/','bin/','schemas/')) or path in ['README.md','AGENTS.md','MCP-DEFAULT.md','LICENSE','package.json'],'Unexpected packed file')
            if path=='package.json':
                package=json.loads(value);require(package['name']=='kloudy' and package['version']=='1.0.8' and package['publishConfig']=={'access':'public','registry':REGISTRY},'Wrong release metadata')
    return raw

def receipt(data):
    OUT.mkdir(parents=True,exist_ok=True)
    (OUT/'receipt.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf-8');print(json.dumps(data))

def registry_readback(integrity):
    exact=public(REGISTRY+'/kloudy/1.0.8')
    require(isinstance(exact,dict) and exact.get('version')=='1.0.8' and exact.get('dist',{}).get('integrity')==integrity,'Published exact version is not verified; do not republish or retag')
    latest=public(REGISTRY+'/kloudy/latest')
    require(isinstance(latest,dict) and latest.get('version')=='1.0.8' and latest.get('dist',{}).get('integrity')==integrity,'Latest does not attest reviewed 1.0.8; no retag performed')
    return {'exactVersionVerified':True,'latestVerified':True,'latest':'1.0.8'}

def require_pairing_host():
    # Invalid nonce/client cannot claim, register or enroll anyone.
    request=urllib.request.Request('https://kloudy.ai/api/auth/mcp/pair/claim',method='POST',headers={'Content-Type':'application/x-www-form-urlencoded','User-Agent':'Kloudy-reviewed-release/1'},data=b'client_id=invalid&pairing_code=ABCDE-FGHJK&device_code=invalid&resource=https%3A%2F%2Fkloudy.ai%2Fapi%2Fmcp')
    try:
        with urllib.request.urlopen(request,timeout=30) as response:raise RuntimeError('Invalid pairing claim unexpectedly succeeded')
    except urllib.error.HTTPError as error:
        require(error.code==400,'Owner pairing host is not ready')
        require(error.headers.get('content-type','').startswith('application/json'),'Pairing rejection type differs')
        require(json.loads(error.read(65537)).get('error')=='invalid_grant','Owner pairing rejection differs')

def run(phase):
    raw=artifact();integrity='sha512-'+base64.b64encode(hashlib.sha512(raw).digest()).decode()
    if phase=='validate':
        print(json.dumps({'phase':'offline-artifact-verified','version':'1.0.8','source':CLIENT_HEAD,'sha256':SHA,'inventorySha256':INVENTORY_SHA,'integrity':integrity,'packedFiles':67}));return
    meta=public('https://kloudy.ai/.well-known/oauth-authorization-server')
    require(meta.get('device_authorization_endpoint')=='https://kloudy.ai/api/auth/mcp/device','Device account host is not live')
    require('kloudy:device' in meta.get('scopes_supported',[]),'Trusted-device scope is not live')
    owner_meta=public('https://kloudy.ai/api/account/device/metadata')
    require(owner_meta and owner_meta.get('resource')=='https://kloudy.ai/api/account/device' and owner_meta.get('authorization_servers')==['https://kloudy.ai'] and owner_meta.get('scopes_supported')==['kloudy:device'],'Trusted-device protected resource is not live')
    require(owner_meta.get('human_reauthentication_interval_seconds')==2592000 and owner_meta.get('same_device_reauthentication') is True,'Same-device monthly renewal is not live')
    require_pairing_host()
    existing=public(REGISTRY+'/kloudy/1.0.8')
    if existing:
        require(existing['dist']['integrity']==integrity,'Version 1.0.8 already contains different bytes')
        verified=registry_readback(integrity)
        receipt({'phase':'already-published','version':'1.0.8','sha256':SHA,'integrity':integrity,**verified});return
    latest=public(REGISTRY+'/kloudy/latest');require(latest['version']=='1.0.7','Another release changed latest')
    previous=public(REGISTRY+'/kloudy/1.0.7')
    require(previous and previous.get('dist',{}).get('integrity')==PREVIOUS_INTEGRITY and latest.get('dist',{}).get('integrity')==PREVIOUS_INTEGRITY,'Reviewed 1.0.7 predecessor differs')
    token_file=Path(os.environ['USERPROFILE'])/'Documents/keys_boi/npm_kloudy_publish_token_2026-10-04.txt'
    require(token_file.is_file() and token_file.stat().st_size<=16384,'Owned npm publishing credential unavailable')
    secret=token_file.read_text(encoding='utf-8-sig').strip()
    require(secret and not any(c.isspace() for c in secret),'Invalid protected credential format')
    npm=shutil.which('npm.cmd') or shutil.which('npm');require(npm,'npm executable unavailable')
    env={k:v for k,v in os.environ.items() if not k.upper().startswith('NPM_CONFIG_') and k.upper() not in ['NODE_OPTIONS','NODE_PATH','NPM_TOKEN']}
    env.update(NPM_TOKEN=secret,NPM_CONFIG_REGISTRY=REGISTRY,NPM_CONFIG_LOGS_MAX='0',NPM_CONFIG_IGNORE_SCRIPTS='true',NPM_CONFIG_STRICT_SSL='true')
    with tempfile.TemporaryDirectory(prefix='kloudy-reviewed-publish-') as directory:
        d=Path(directory);config=d/'npmrc';config.write_text('//registry.npmjs.org/:_authToken=${NPM_TOKEN}\n',encoding='utf-8');(d/'globalnpmrc').write_text('',encoding='utf-8')
        env.update(NPM_CONFIG_USERCONFIG=str(config),NPM_CONFIG_GLOBALCONFIG=str(d/'globalnpmrc'),NPM_CONFIG_CACHE=str(d/'cache'))
        def command(args):
            completed=subprocess.run([npm,*args,'--registry',REGISTRY,'--json'],cwd=d,env=env,capture_output=True,text=True,encoding='utf-8',timeout=90)
            if completed.returncode:
                match=re.search(r'\b(E401|E403|ENEEDAUTH|EOTP|EPUBLISHCONFLICT|ENOTFOUND|ETIMEDOUT)\b',completed.stdout+'\n'+completed.stderr)
                raise RuntimeError('npm '+args[0]+' '+(match.group(1) if match else 'operation_failed')+'; credential diagnostics suppressed')
            return json.loads(completed.stdout)
        who=command(['whoami']);require(who==OWNER,'Protected credential belongs to a different publisher')
        # Package-scoped tokens may legitimately reject account-wide access
        # listing. Do not demand broader rights or treat that as token expiry.
        require(any(x.get('name')==OWNER for x in latest.get('maintainers',[])),'Authenticated publisher is not a recorded kloudy maintainer')
        data={'phase':'publisher-authenticated','publisher':OWNER,'package':'kloudy','version':'1.0.8','sha256':SHA,'integrity':integrity,'previousLatest':'1.0.7','packedFiles':67,'writeAccessVerified':False}
        if phase=='publish':
            before=public(REGISTRY+'/kloudy/latest')
            require(before.get('version')=='1.0.7' and before.get('dist',{}).get('integrity')==PREVIOUS_INTEGRITY,'Latest changed before publication')
            snapshot=d/'kloudy-1.0.8.tgz';snapshot.write_bytes(raw)
            require(hashlib.sha256(snapshot.read_bytes()).hexdigest()==SHA,'Publish snapshot changed')
            command(['publish',str(snapshot),'--access','public','--ignore-scripts','--tag','latest'])
            data['phase']='published-verified';data['writeAccessVerified']=True
            data.update(registry_readback(integrity))
        del env['NPM_TOKEN'];secret=None
        receipt(data)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('phase',choices=['validate','probe','publish']);args=parser.parse_args()
    try:run(args.phase)
    except Exception as error:
        print(json.dumps({'phase':'stopped','error':str(error) if isinstance(error,RuntimeError) else type(error).__name__}),file=sys.stderr);sys.exit(1)
