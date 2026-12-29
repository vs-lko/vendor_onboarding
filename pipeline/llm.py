"""Provider layer: Gemini first, then OpenRouter ':free' models. One function, `ask`.

The LLM only reads documents and drafts text. It never decides a status.
"""
import base64
import json
import os
import re
import time
from pathlib import Path

import pymupdf
import requests
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.5-flash"]
# Free-tier models rotate often; the ':free' suffix is enforced below so a paid model can never be called.
OPENROUTER_MODELS = ["nvidia/nemotron-3.5-super-vl:free", "google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free"]
assert all(m.endswith(":free") for m in OPENROUTER_MODELS)

RETRYABLE = ("429", "503", "UNAVAILABLE", "RESOURCE_EXHAUSTED", "rate-limited", "timed out")


_gemini_client = None  # must stay referenced: a garbage-collected client closes mid-request


def _gemini(model, prompt, pdf, as_json):
    global _gemini_client
    from google import genai
    from google.genai import types

    _gemini_client = _gemini_client or genai.Client(api_key=os.environ["GEMINI_API_KEY"].strip())
    parts = ([types.Part.from_bytes(data=pdf, mime_type="application/pdf")] if pdf else []) + [prompt]
    cfg = types.GenerateContentConfig(response_mime_type="application/json" if as_json else "text/plain")
    return _gemini_client.models.generate_content(model=model, contents=parts, config=cfg).text


def _attachment(pdf):
    """OpenRouter's free PDF engine reads only a text layer, so a scan or photo is sent as page images."""
    uri = lambda mime, data: f"data:{mime};base64," + base64.b64encode(data).decode()
    with pymupdf.open(stream=pdf) as doc:
        if any(page.get_text().strip() for page in doc):
            return [{"type": "file", "file": {"filename": "doc.pdf", "file_data": uri("application/pdf", pdf)}}]
        return [{"type": "image_url", "image_url": {"url": uri("image/png", page.get_pixmap(dpi=120).tobytes("png"))}}
                for page in list(doc)[:3]]


def _openrouter(model, prompt, pdf, as_json):
    content = [{"type": "text", "text": prompt + ("\nReturn ONLY valid JSON." if as_json else "")}]
    if pdf:
        content += _attachment(pdf)
    r = requests.post("https://openrouter.ai/api/v1/chat/completions", timeout=90,
                      headers={"Authorization": "Bearer " + os.environ["OPENROUTER_API_KEY"].strip()},
                      json={"model": model, "messages": [{"role": "user", "content": content}]})
    if r.status_code != 200:
        raise RuntimeError(f"{r.status_code} {r.text[:150]}")
    return r.json()["choices"][0]["message"]["content"]


def _parse_json(text):
    return json.loads(re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip())


def ask(prompt, pdf=None, as_json=False):
    """Return (result, 'provider:model'). Tries every model in order, retrying transient errors once."""
    errors = []
    for provider, fn, models in (("gemini", _gemini, GEMINI_MODELS), ("openrouter", _openrouter, OPENROUTER_MODELS)):
        for model in models:
            for attempt in range(2):
                try:
                    text = fn(model, prompt, pdf, as_json)
                    return (_parse_json(text) if as_json else text.strip()), f"{provider}:{model}"
                except Exception as e:
                    msg = str(e)
                    errors.append(f"{provider}:{model}: {msg[:90]}")
                    if attempt == 0 and any(t in msg for t in RETRYABLE):
                        time.sleep(3)
                        continue
                    break
    raise RuntimeError("All providers failed:\n" + "\n".join(errors[-6:]))
