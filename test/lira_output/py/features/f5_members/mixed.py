# module f5_members
from __future__ import annotations
class Account:
    def __init__(self) -> None:
        self.name = "anon"


    secret: object

    version = 1.0

    def ping(self) -> str:
        return "ok"


    @staticmethod
    def normalize(value: str) -> str:
        return value
