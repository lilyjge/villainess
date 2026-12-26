"""Offline features from private pixels or words only. Never a caption or target."""

import os
from functools import lru_cache
from io import BytesIO
from itertools import batched

MODEL = "openai/clip-vit-base-patch32"
REVISION = "3d74acf9a28c67741b2f4f2ea7635f0aaf6f0268"


@lru_cache(maxsize=1)
def encoder():
    # Transformers can still probe for metadata with local_files_only on
    # individual loaders. Disable the Hub before importing any loader.
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
    import torch
    from transformers import CLIPImageProcessorPil, CLIPModel, CLIPTokenizer

    torch.set_num_threads(2)
    options = {"revision": REVISION, "local_files_only": True}
    model = CLIPModel.from_pretrained(MODEL, use_safetensors=False, **options).eval()
    tokenizer = CLIPTokenizer.from_pretrained(MODEL, **options)
    processor = CLIPImageProcessorPil.from_pretrained(MODEL, **options)

    @torch.inference_mode()
    def encode(values, visual):
        if visual:
            from PIL import Image, ImageOps

            # Pad the full FOV. The standard centre crop drops peripheral detail.
            images = [
                ImageOps.pad(Image.open(BytesIO(p)).convert("RGB"), (224, 224)) for p in values
            ]
            features = model.get_image_features(**processor(images, return_tensors="pt"))
        else:
            tokens = tokenizer(
                values, padding=True, truncation=True, max_length=77, return_tensors="pt"
            )
            features = model.get_text_features(**tokens)
        return torch.nn.functional.normalize(features.pooler_output).numpy()

    return encode


def rank(db, query, kind, start, end, limit):
    """Populate a disposable index lazily. Rank in blocks, keeping bounded working space."""
    import numpy as np

    encode = encoder()
    image = isinstance(query, bytes)
    visual = kind == "sight"

    # Put both sides of text-to-text comparisons in the same caption
    # context. Raw one-word queries over-rank unrelated short utterances.
    def caption(text):
        return "a photo of " + text

    target = encode([query if visual or image else caption(query)], image)[0]
    condition = "kind='sight'" if visual else "kind!='sight' AND searchable!=''"
    if kind and not visual:
        condition += " AND kind=:kind"
    times = "tick BETWEEN :start AND :end"
    if not visual and start == 0:
        times = f"({times} OR tick IS NULL)"
    params = {"start": start, "end": end, "kind": kind}
    where = f"{condition} AND {times}"
    if visual:
        db.execute("CREATE TABLE IF NOT EXISTS features(digest TEXT PRIMARY KEY, vector BLOB)")
        missing = db.execute(
            f"""SELECT digest FROM history WHERE {where}
            AND digest NOT IN (SELECT digest FROM features)
            GROUP BY digest ORDER BY min(rowid)""",
            params,
        )
        update = "INSERT INTO features(vector,digest) VALUES (?,?)"
        candidates_sql = f"""SELECT ref,features.vector,tick FROM history JOIN features USING(digest)
                             WHERE {where} ORDER BY history.rowid"""
    else:
        missing = db.execute(
            f"SELECT ref,searchable FROM history WHERE {where} AND vector IS NULL ORDER BY rowid",
            params,
        )
        update = "UPDATE history SET vector=? WHERE ref=?"
        candidates_sql = f"SELECT ref,vector,tick FROM history WHERE {where} ORDER BY rowid"
    with db:
        for rows in batched(missing, 16):
            values = [
                db.execute("SELECT data FROM pictures WHERE digest=?", (r["digest"],)).fetchone()[0]
                if visual
                else caption(r["searchable"])
                for r in rows
            ]
            vectors = encode(values, visual)
            db.executemany(
                update, [(v.tobytes(), r[0]) for v, r in zip(vectors, rows, strict=True)]
            )
    candidates = db.execute(candidates_sql, params)
    best = []
    for rows in batched(candidates, 1024):
        matrix = np.frombuffer(b"".join(r["vector"] for r in rows), dtype="float32").reshape(
            len(rows), -1
        )
        scores = matrix @ target
        best.extend(
            (round(float(s), 5), r["tick"] or 0, r["ref"])
            for r, s in zip(rows, scores, strict=True)
        )
        best = sorted(best, reverse=True)[:limit]
    return [ref for _, _, ref in best]
