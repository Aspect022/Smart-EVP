"""Run with: python -m unittest test_call_intake"""
import unittest
from unittest.mock import patch

import call_intake

GOOD = {
    "severity": "CRITICAL",
    "complaint": "Chest pain, sweating",
    "location": "Vasanth Nagar",
    "patient": "62, male",
    "ask": "Is he awake?",
}


class ReadCall(unittest.TestCase):
    def read(self, answer, text="My father has chest pain in Jayanagar"):
        with patch.object(call_intake, "ask_claude_json", return_value=answer), \
             patch.object(call_intake, "_ask_gemini", return_value=None):
            return call_intake.read_call(text)

    def test_uses_the_ai_answer(self):
        self.assertEqual(self.read(GOOD), {**GOOD, "read_by": "AI"})

    def test_falls_back_when_the_answer_is_unusable(self):
        for bad in (None, [], "text", {}, {**GOOD, "severity": "LOW"}, {**GOOD, "complaint": None}):
            result = self.read(bad)
            self.assertEqual(
                (result["read_by"], result["severity"], result["location"]),
                ("word check", "CRITICAL", "Jayanagar, Bengaluru"),
            )

    def test_drops_fields_that_are_not_text(self):
        result = self.read({**GOOD, "location": {"a": 1}, "patient": "null", "ask": 5})
        self.assertEqual((result["location"], result["patient"], result["ask"]), (None, None, None))

    def test_empty_call(self):
        self.assertEqual(self.read(GOOD, "   ")["read_by"], "word check")

    def test_survives_a_failing_service(self):
        with patch.object(call_intake, "ask_claude_json", return_value=None), \
             patch.object(call_intake, "_ask_gemini", side_effect=call_intake.requests.Timeout):
            self.assertEqual(call_intake.read_call("He collapsed")["severity"], "CRITICAL")


if __name__ == "__main__":
    unittest.main()
