"""Exercise the installed Pi-based wrapper and SDK using an in-memory HTTP transport."""

import asyncio
import json
import tempfile
import time
import unittest
from pathlib import Path

import httpx
from openai_codex_client import (
    CodexCredentials,
    CodexCredentialStore,
    create_codex_openai_client,
)

from host.model import request
from host.smoke import QUESTION, Direction


class WrapperTest(unittest.TestCase):
    def test_forwarding_and_stream_usage(self):
        seen = []

        def transport(req):
            seen.append(json.loads(req.content))
            item = {
                "type": "message",
                "id": "test",
                "role": "assistant",
                "status": "completed",
                "content": [
                    {"type": "output_text", "text": '{"direction":"unclear"}', "annotations": []}
                ],
            }
            usage = {
                "input_tokens": 7,
                "output_tokens": 4,
                "total_tokens": 11,
                "input_tokens_details": {"cached_tokens": 0},
                "output_tokens_details": {"reasoning_tokens": 0},
            }
            events = [
                {"type": "response.output_item.done", "output_index": 0, "item": item},
                {
                    "type": "response.completed",
                    "response": {"model": "fixture", "usage": usage, "output": []},
                },
            ]
            stream = "".join("data: " + json.dumps(e) + "\n\n" for e in events)
            return httpx.Response(200, headers={"Content-Type": "text/event-stream"}, text=stream)

        async def exercise(directory):
            store = CodexCredentialStore(Path(directory) / "fixture.json", pi_fallback=False)
            store.save(
                CodexCredentials("fixture", "fixture", int(time.time() * 1000) + 600000, "fixture")
            )
            packet = {"images": [{"frame": 1, "png": "data:image/png;base64,AA=="}]}
            payload = request("fixture", packet, QUESTION, Direction)
            async with create_codex_openai_client(
                auth_file=store.path,
                max_retries=0,
                http_client=httpx.AsyncClient(transport=httpx.MockTransport(transport)),
            ) as client:
                result = await client.responses.create(**payload)
            self.assertEqual(seen, [payload | {"stream": True}])
            self.assertEqual(result.usage.total_tokens, 11)
            self.assertEqual(Direction.model_validate_json(result.output_text).direction, "unclear")

        with tempfile.TemporaryDirectory() as tmp:
            asyncio.run(exercise(tmp))
