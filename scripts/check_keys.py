"""Sanity-check both API keys with tiny calls. Never prints the keys."""
import os
import sys
from pathlib import Path

import requests
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
gem = os.getenv("GEMINI_API_KEY", "").strip()
orr = os.getenv("OPENROUTER_API_KEY", "").strip()
print("GEMINI key present:", bool(gem), "| OPENROUTER key present:", bool(orr))

# --- Gemini ---
if gem:
    try:
        from google import genai

        client = genai.Client(api_key=gem)
        names = [m.name.replace("models/", "") for m in client.models.list()]
        flash = sorted(n for n in names if "flash" in n and "image" not in n and "tts" not in n)
        print("Gemini OK. flash models:", flash[:8])
        pick = next((n for n in flash if n.endswith("flash")), flash[0] if flash else None)
        if pick:
            r = client.models.generate_content(model=pick, contents="Reply with the single word: pong")
            print(f"Gemini call on {pick}:", (r.text or "").strip()[:40])
    except Exception as e:
        print("Gemini FAILED:", type(e).__name__, str(e)[:200])

# --- OpenRouter ---
if orr:
    try:
        h = {"Authorization": f"Bearer {orr}"}
        k = requests.get("https://openrouter.ai/api/v1/key", headers=h, timeout=30)
        print("OpenRouter key check:", k.status_code)
        m = requests.get("https://openrouter.ai/api/v1/models", timeout=30).json()["data"]
        free_vision = [
            x["id"] for x in m
            if x["id"].endswith(":free") and "image" in x.get("architecture", {}).get("input_modalities", [])
        ]
        print("OpenRouter free vision models:", free_vision[:10])
        if free_vision:
            r = requests.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers=h,
                json={"model": free_vision[0], "messages": [{"role": "user", "content": "Reply with the single word: pong"}]},
                timeout=60,
            )
            print(f"OpenRouter call on {free_vision[0]}:", r.status_code, r.text[:150].replace("\n", " "))
    except Exception as e:
        print("OpenRouter FAILED:", type(e).__name__, str(e)[:200])
