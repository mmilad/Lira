# module f3_expressions
from __future__ import annotations
from typing import Protocol

class Note(Protocol):
    title: str

def readTitle(note: Note) -> str:
    return note.title
