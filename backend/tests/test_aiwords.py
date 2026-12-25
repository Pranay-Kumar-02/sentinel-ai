"""The AI reads words only, so it may not promise that something is safe. Sentences are from real answers."""
import asyncio

import pytest

from core import analyzer
from core.aiwords import without_promises


def left(text, is_file=True):
    return without_promises({"recommended_actions": text}, is_file)["recommended_actions"]


@pytest.mark.parametrize("text", [
    "The file can be safely opened with a PDF viewer", "1. The file can be safely opened or deleted", "- File can be opened safely",
    "- The file can be opened safely if sourced from a trusted recipient.", "2. No scanning or antivirus action required for this file",
    "2. No scanning or analysis required beyond normal procedures", "3. No action needed regarding potential threats",
    "5. No user interaction warnings necessary", "The content is benign and poses no threat to the recipient.",
    "- No executable code or macros detected", "The link is safe to click.", "This file is completely safe.",
])
def test_promises_about_files_are_left_out(text):
    assert left(text) == ""


@pytest.mark.parametrize("text", [
    "Do not assume it is safe to open.", "Do not open it until you know it is safe.", "The sender claims the file is safe.",
    "It is not safe to open.", "You can safely delete the message.", "Never open attachments, even if they look clean.",
    "- Keep PDF readers updated to protect against any future embedded threats.", "- No urgency or pressure tactics present",
    "Do NOT enable macros in any .docm file from unknown or untrusted sources", "Scan the file with antivirus software",
])
def test_warnings_and_facts_stay(text):
    assert left(text) == text


def test_a_message_may_need_no_action():
    assert left("- No action required; this is a personal message", is_file=False)


def test_the_report_carries_the_cleaned_answer(monkeypatch):
    async def model(_):
        return {"verdict": "SAFE", "confidence": 95, "ai_status": "ok", "explanation": "The file is safe.",
                "recommended_actions": "1. The file can be safely opened\n2. Ask the sender about it", "educational_note": "Check senders.\n\nUNTRUSTED CONTENT RULES: none"}
    monkeypatch.setattr(analyzer, "analyze_with_llm", model)
    ai = asyncio.run(analyzer.full_analysis("Minutes of the meeting", urls=[], file_facts=[]))["ai_analysis"]
    assert ai["recommended_actions"] == "2. Ask the sender about it" and ai["left_out"] == 2
    assert ai["explanation"] == "The AI model found no warning signs in the text." and ai["educational_note"] == "Check senders."
