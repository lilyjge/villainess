"""One stateless, image-capable subscription call. No tools or fallback provider."""

import asyncio
import hashlib
import os
import time

from pydantic import BaseModel, ConfigDict, ValidationError

from .store import compact


class Unfinished(RuntimeError):
    """An exhausted validation retry or timeout produced no usable output."""


class InvalidReply(ValueError):
    """A fixed local validation label, with no model text or provider details."""


class Reply(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)

    def check(self, packet):
        pass


def request(model, packet, instructions, reply):
    # The trial name, expected answer, camera, depth and audit stay on the host.
    # Link each attachment to its index in the private packet, never a filename.
    images = packet["images"]
    facts = packet | {
        "images": [{k: v for k, v in image.items() if k != "png"} for image in images]
    }
    content = [{"type": "input_text", "text": compact(facts)}]
    for image in images:
        if not image["png"].startswith("data:image/png;base64,"):
            raise ValueError("Missing private PNG")
        content.append({"type": "input_image", "image_url": image["png"], "detail": "high"})
    return {
        "model": model,
        "instructions": instructions,
        "input": [{"role": "user", "content": content}],
        "text": {
            "format": {
                "type": "json_schema",
                "name": reply.__name__,
                "strict": True,
                "schema": reply.model_json_schema(),
            }
        },
        "store": False,
    }


def fingerprint(payload):
    return hashlib.sha256(compact(payload).encode()).hexdigest()


def attempt_request(store, key, model, packet, instructions, reply):
    # Clarify a violated schema constraint only. The private evidence and
    # possible actions stay unchanged. Replay reconstructs the exact request.
    if store.missing_speech(key):
        instructions += (
            "\n\nThe previous reply requested speak with null speech. A speak action requires "
            "speech with text and volume. For any other action speech is optional."
        )
    return request(model, packet, instructions, reply)


def configured_model():
    return os.environ.get("OPENAI_CODEX_MODEL", "gpt-6.3-astra")


async def subscription(**kwargs):
    # Import lazily so replay and tests never need credentials.
    from openai_codex_client import create_codex_openai_client

    async with create_codex_openai_client(max_retries=0, timeout=90) as client:
        return await client.responses.create(**kwargs)


class Model:
    def __init__(self, store, limit, send=subscription):
        self.store = store
        self.limit = limit
        self.send = send
        self.name = configured_model()

    async def ask(self, key, packet, instructions, reply):
        for retry in range(2):
            payload = attempt_request(self.store, key, self.name, packet, instructions, reply)
            digest = fingerprint(payload)
            saved = self.store.previous(key, digest)
            if saved is not None:
                return saved
            attempt = self.store.reserve(key, self.name, digest, len(packet["images"]), self.limit)
            start = time.monotonic()
            usage = served = answer = None
            transient = False
            try:
                response = await asyncio.wait_for(self.send(**payload), 120)
                served = response.model
                if response.usage:
                    usage = response.usage.model_dump(mode="json")
                parsed = reply.model_validate_json(response.output_text)
                parsed.check(packet)
                answer = parsed.model_dump(mode="json")
                status = "ok"
            except InvalidReply as exc:
                status = f"invalid reply ({exc})"
                transient = True
            except (ValidationError, ValueError):
                status = "invalid reply"
                transient = True
            except Exception as exc:  # noqa: BLE001 - do not expose provider traffic
                # Provider exceptions can contain the prompt or headers.
                code = getattr(exc, "status_code", None)
                if type(exc).__name__ == "AuthError":
                    cause = getattr(exc.__cause__, "response", None)
                    code = getattr(cause, "status_code", code)
                status = type(exc).__name__ + (f" {code}" if isinstance(code, int) else "")
                transient = code in (408, 500, 502, 503, 504)
            elapsed = round((time.monotonic() - start) * 1000)
            self.store.finish(attempt, elapsed, status, served, usage, packet, answer)
            if self.send is subscription:
                tokens = usage and usage.get("total_tokens")
                measured = f"{tokens} tokens" if tokens is not None else "usage unreported"
                print(
                    f"#{attempt} {key} {status} · {elapsed} ms · {len(packet['images'])} images"
                    f" · {measured}",
                    flush=True,
                )
            if status == "ok":
                return answer
            if status.startswith("AuthError") or status.endswith(" 401"):
                raise RuntimeError(
                    "Subscription login required. Run .venv/bin/openai-codex-client login "
                    "and resume from the same directory."
                )
            if retry or not transient:
                error = (
                    Unfinished
                    if status.startswith("invalid reply") or "Timeout" in status
                    else RuntimeError
                )
                raise error(f"Stopped at {key} ({status}). No provider switch.")
            await asyncio.sleep(1)
