import json

from groq import Groq

from app.core.config import settings

_client = None


def _get_client() -> Groq:
    global _client
    if _client is None:
        # Long videos make several calls in a row; retry politely if Groq says
        # "too many requests" instead of failing the whole video.
        _client = Groq(api_key=settings.groq_api_key, max_retries=5)
    return _client


def ask_groq_json(system_prompt: str, user_content: str) -> dict:
    """
    Sends a prompt to Groq and expects a JSON object back.
    Raises if the response isn't valid JSON.
    """
    client = _get_client()
    response = client.chat.completions.create(
        model=settings.groq_model,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_content},
        ],
        temperature=0.3,
        response_format={"type": "json_object"},
    )
    content = response.choices[0].message.content
    return json.loads(content)