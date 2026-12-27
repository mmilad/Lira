"""Offline regression tests for bounded source-corpus fetching."""

import hashlib
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, call, patch
import urllib.error


spec = importlib.util.spec_from_file_location(
    "prepare_corpora", Path(__file__).with_name("prepare-corpora.py")
)
prepare = importlib.util.module_from_spec(spec)
spec.loader.exec_module(prepare)


class CorpusFetchTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.output = Path(self.directory.name) / "source" / "file.ts"
        self.slice = {"id": "fixture", "repository": "owner/repo", "commit": "a" * 40}
        self.data = b"const n = 1;\n"
        self.pin = {
            "path": "source/file.ts",
            "bytes": len(self.data),
            "gitBlob": hashlib.sha1(f"blob {len(self.data)}\0".encode() + self.data).hexdigest(),
            "sha256": hashlib.sha256(self.data).hexdigest(),
        }
        self.url = f"https://raw.githubusercontent.com/owner/repo/{'a' * 40}/source/file.ts"

    def http_error(self, code):
        return urllib.error.HTTPError(self.url, code, "test", {}, io.BytesIO())

    def fetch(self):
        prepare.fetch((self.slice, self.pin, self.output))

    def test_two_503s_then_verified_success(self):
        errors = [self.http_error(503), self.http_error(503)]
        response = Mock(wraps=io.BytesIO(self.data))
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        with patch.object(prepare.urllib.request, "urlopen", side_effect=[*errors, response]) as open_url, \
             patch.object(prepare.time, "sleep") as sleep:
            self.fetch()
        self.assertEqual(open_url.call_args_list, [call(self.url, timeout=60)] * 3)
        self.assertEqual(sleep.call_args_list, [call(2), call(5)])
        response.read.assert_called_once_with(prepare.MAX_BYTES + 1)
        self.assertTrue(all(error.fp.closed for error in errors))
        self.assertEqual(self.output.read_bytes(), self.data)

    def test_exhausted_503s_never_write(self):
        errors = [self.http_error(503) for _ in range(3)]
        with patch.object(prepare.urllib.request, "urlopen", side_effect=errors) as open_url, \
             patch.object(prepare.time, "sleep") as sleep:
            with self.assertRaises(urllib.error.HTTPError) as caught:
                self.fetch()
        self.assertIs(caught.exception, errors[-1])
        self.assertEqual(open_url.call_count, 3)
        self.assertEqual(sleep.call_args_list, [call(2), call(5)])
        self.assertFalse(self.output.exists())
        caught.exception.close()

    def test_other_errors_never_retry_or_write(self):
        errors = [self.http_error(code) for code in (403, 404, 429, 500)]
        errors.append(urllib.error.URLError("test transport failure"))
        for error in errors:
            with self.subTest(error=error):
                with patch.object(prepare.urllib.request, "urlopen", side_effect=error) as open_url, \
                     patch.object(prepare.time, "sleep") as sleep:
                    with self.assertRaises(type(error)):
                        self.fetch()
                open_url.assert_called_once_with(self.url, timeout=60)
                sleep.assert_not_called()
                self.assertFalse(self.output.exists())
                if isinstance(error, urllib.error.HTTPError):
                    error.close()

    def test_invalid_bytes_never_retry_or_write(self):
        original = self.pin.copy()
        for pin, data, message in (
            (original, b"x" * (prepare.MAX_BYTES + 1), "Wrong pinned byte count"),
            (original, self.data[:-1], "Wrong pinned byte count"),
            (original, b"x" * len(self.data), "Wrong pinned Git blob"),
            ({**original, "sha256": "0" * 64}, self.data, "Pinned file SHA-256 differs"),
        ):
            with self.subTest(message=message):
                self.pin = pin
                with patch.object(prepare.urllib.request, "urlopen", return_value=io.BytesIO(data)) as open_url, \
                     patch.object(prepare.time, "sleep") as sleep:
                    with self.assertRaisesRegex(ValueError, message):
                        self.fetch()
                open_url.assert_called_once_with(self.url, timeout=60)
                sleep.assert_not_called()
                self.assertFalse(self.output.exists())

    def test_existing_destination_is_never_overwritten(self):
        self.output.parent.mkdir()
        self.output.write_bytes(b"existing")
        with patch.object(prepare.urllib.request, "urlopen", return_value=io.BytesIO(self.data)) as open_url, \
             patch.object(prepare.time, "sleep") as sleep:
            with self.assertRaises(FileExistsError):
                self.fetch()
        open_url.assert_called_once_with(self.url, timeout=60)
        sleep.assert_not_called()
        self.assertEqual(self.output.read_bytes(), b"existing")


if __name__ == "__main__":
    unittest.main()
