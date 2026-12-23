import tempfile
import unittest
from pathlib import Path

import httpx

from host.events import create_app
from host.store import Store


class EventTests(unittest.IsolatedAsyncioTestCase):
    async def test_local_stream_resumes_and_never_serves_prompts_or_an_action_route(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(Path(directory))
            for i in range(2):
                receipt = store.reserve(("example", i, "decision"), "fixture", "private", 1, 2)
                store.finish(
                    receipt,
                    42,
                    "ok",
                    "fixture",
                    {"total_tokens": 12},
                    {"text": "private speech"},
                    {"text": "private reply"},
                )
            store.db.close()
            transport = httpx.ASGITransport(app=create_app(Path(directory)))
            async with httpx.AsyncClient(
                transport=transport, base_url="http://127.0.0.1"
            ) as client:
                url = "/events?follow=false"
                first = await client.get(url)
                self.assertEqual(first.text.count("event: receipt"), 2)
                self.assertNotIn("private", first.text)
                self.assertIn("total_tokens", first.text)
                self.assertEqual(first.headers["cache-control"], "no-store")
                next_event = (await client.get(url, headers={"Last-Event-ID": "1"})).text
                self.assertNotIn("id: 1", next_event)
                self.assertIn("id: 2", next_event)
                self.assertEqual((await client.post(url)).status_code, 405)
                self.assertEqual(
                    (await client.get(url, headers={"Host": "elsewhere"})).status_code, 400
                )
