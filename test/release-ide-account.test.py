"""Only the offline release gate; never probes a credential or the registry."""
import contextlib,importlib.util,io,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('ide_release',ROOT/'deployment/publish-kloudy-ide-account.py')
gate=importlib.util.module_from_spec(spec);spec.loader.exec_module(gate)

class OfflineRelease(unittest.TestCase):
    def test_exact_artifact_without_public_or_credential_access(self):
        out=io.StringIO()
        with patch.object(gate,'public',side_effect=AssertionError('No network in validation')),contextlib.redirect_stdout(out):gate.run('validate')
        value=json.loads(out.getvalue());self.assertEqual(value['version'],'1.0.8');self.assertEqual(value['packedFiles'],67);self.assertEqual(value['phase'],'offline-artifact-verified')
    def test_changed_tar_stops(self):
        with tempfile.TemporaryDirectory() as directory:
            changed=Path(directory)/'changed.tgz';changed.write_bytes(b'not-reviewed')
            with patch.object(gate,'ARTIFACT',changed),self.assertRaisesRegex(RuntimeError,'Reviewed tar changed'):gate.artifact()
    def test_changed_inventory_stops(self):
        with tempfile.TemporaryDirectory() as directory:
            changed=Path(directory)/'changed.json';changed.write_text('{}',encoding='utf-8')
            with patch.object(gate,'INVENTORY',changed),self.assertRaisesRegex(RuntimeError,'Reviewed inventory changed'):gate.artifact()
    def test_other_source_stops(self):
        with patch.object(gate,'CLIENT_HEAD','0'*40),self.assertRaisesRegex(RuntimeError,'Reviewed product commit'):gate.artifact()

if __name__=='__main__':unittest.main()
