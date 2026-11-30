"""Offline guards only: never contacts npm/website or reads publishing credentials."""
import base64,hashlib,importlib.util,unittest
from pathlib import Path
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('release',Path(__file__).resolve().parents[1]/'deployment/publish-kloudy-trusted-team-client.py')
release=importlib.util.module_from_spec(spec);spec.loader.exec_module(release)

class ReleaseGuards(unittest.TestCase):
    def metadata(self,url):
        if 'oauth-authorization-server' in url:return {'device_authorization_endpoint':'https://kloudy.ai/api/auth/mcp/device','scopes_supported':['kloudy:connect','kloudy:device']}
        if url.endswith('/api/account/device/metadata'):return {'resource':'https://kloudy.ai/api/account/device','authorization_servers':['https://kloudy.ai'],'scopes_supported':['kloudy:device']}
        if url.endswith('/1.0.6'):return None
        if url.endswith('/latest') or url.endswith('/1.0.5'):return {'version':'1.0.5','dist':{'integrity':'wrong'}}
        raise AssertionError('Unexpected lookup')
    def test_offline_validation_has_no_public_lookup(self):
        with patch.object(release,'artifact',return_value=b'fixture'),patch.object(release,'public',side_effect=AssertionError('Network forbidden')),patch('builtins.print'):
            release.run('validate')
    def test_missing_owner_scope_stops_before_pairing_or_credentials(self):
        def public(url):
            value=self.metadata(url);value.pop('scopes_supported',None);return value
        with patch.object(release,'artifact',return_value=b'fixture'),patch.object(release,'public',side_effect=public),patch.object(release,'require_pairing_host',side_effect=AssertionError('Too late')):
            with self.assertRaisesRegex(RuntimeError,'scope is not live'):release.run('probe')
    def test_wrong_owner_resource_stops_before_pairing_or_credentials(self):
        def public(url):
            value=self.metadata(url)
            if url.endswith('/api/account/device/metadata'):value['resource']='https://other.invalid'
            return value
        with patch.object(release,'artifact',return_value=b'fixture'),patch.object(release,'public',side_effect=public),patch.object(release,'require_pairing_host',side_effect=AssertionError('Too late')):
            with self.assertRaisesRegex(RuntimeError,'resource is not live'):release.run('probe')
    def test_changed_predecessor_stops_before_credential_read(self):
        with patch.object(release,'artifact',return_value=b'fixture'),patch.object(release,'public',side_effect=self.metadata),patch.object(release,'require_pairing_host'),patch.object(Path,'read_text',side_effect=AssertionError('Credential read forbidden')):
            with self.assertRaisesRegex(RuntimeError,'predecessor differs'):release.run('publish')
    def test_exact_already_published_bytes_are_verified_without_republishing(self):
        integrity='sha512-'+base64.b64encode(hashlib.sha512(b'fixture').digest()).decode()
        def public(url):
            if url.endswith('/1.0.6') or url.endswith('/latest'):return {'version':'1.0.6','dist':{'integrity':integrity}}
            return self.metadata(url)
        with patch.object(release,'artifact',return_value=b'fixture'),patch.object(release,'public',side_effect=public),patch.object(release,'require_pairing_host'),patch.object(release,'receipt') as receipt,patch.object(Path,'read_text',side_effect=AssertionError('Credential read forbidden')):
            release.run('publish');self.assertEqual(receipt.call_args.args[0]['phase'],'already-published')

if __name__=='__main__':unittest.main()
