"""
Base classes for normalization rules.
"""

from abc import ABC, abstractmethod
from typing import Any, Dict

from backend.services.reporting import ReportBuilder


class NormalizationRule(ABC):
    """
    Base normalization rule interface.
    """

    name: str

    def should_apply(self, options: Dict[str, Any]) -> bool:
        return True

    @abstractmethod
    def apply(self, midi_data: Dict[str, Any], options: Dict[str, Any], report: ReportBuilder) -> None:
        raise NotImplementedError


