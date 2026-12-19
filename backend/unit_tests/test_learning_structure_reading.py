"""The AI's structure answer is read the way real answers come back: prose or
code fences around the JSON, null for "not known", numbers where text is
expected. (Live failure, 19 Dec 2026: every journey stopped at "couldn't look
this up".)"""
from __future__ import annotations

import json

import pytest

import learning_ai
from claude_client import AssistantUnavailable

BODY = {
    "facts": [{"key": "exam_window", "label": "Exam window", "value": 2027, "source_url": None,
               "sources_disagree": None, "alternatives": None}],
    "stages": [{"key": "foundation", "name": "Foundation", "exam_date": None, "exam_date_source": None,
                "subjects": [{"key": "accounts", "name": "Accounting", "class_hours": "about 60 hours", "self_study_hours": 80,
                              "hours_source": None, "exam_hours": "3",
                              "chapters": [{"key": "basics", "name": "Basics", "weight": None}, {"key": "x", "name": "X", "weight": "high"}]}]}],
    "requirements": [{"what": "Register with ICAI", "due": None, "source_url": "https://icai.org", "fee": None},
                     {"what": "Exam fee", "fee": "Rs 1,500 + GST"}, {"what": "Registration", "fee": "₹9,000"},
                     {"what": "Books", "fee": "varies"}],
    "techniques": None,
}


def test_prose_fences_nulls_and_numbers_are_read():
    text = ('I searched {"query": "ICAI exam dates"} and the official pages {see sources}. Here it is:\n```json\n'
            + json.dumps(BODY) + "\n```\nLet me know {if} anything is off.")
    st = learning_ai.read_structure(text)
    assert st.facts[0].value == "2027" and st.facts[0].source_url == ""
    stage = st.stages[0]
    assert stage.exam_date == "" and stage.subjects[0].class_hours == 60
    assert stage.subjects[0].chapters[0].weight == 1.0
    assert [r.fee for r in st.requirements] == [0, 1500, 9000, 0] and st.techniques == []
    assert stage.subjects[0].exam_hours == 3 and stage.subjects[0].chapters[1].weight == 1.0


def test_no_json_is_still_unavailable():
    with pytest.raises(AssistantUnavailable):
        learning_ai.read_structure("Sorry, I couldn't find the syllabus.")
