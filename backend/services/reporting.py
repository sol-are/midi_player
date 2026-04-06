"""
Reporting helpers for service layers.
"""

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


class ReportBuilder:
    """
    Mutable builder for normalization and validation reports.
    """

    def __init__(self, midi_data: Dict[str, Any]) -> None:
        self.midi_data = midi_data
        self.modifications: List[Dict[str, Any]] = []
        self.warnings: List[Dict[str, Any]] = []
        self.recommendations: List[Dict[str, Any]] = []
        self.statistics: Optional[Dict[str, Any]] = None

    def add_modification(self, payload: Dict[str, Any]) -> None:
        self.modifications.append(payload)

    def add_warning(self, payload: Dict[str, Any]) -> None:
        self.warnings.append(payload)

    def add_recommendation(self, payload: Dict[str, Any]) -> None:
        self.recommendations.append(payload)

    def set_statistics(self, statistics: Dict[str, Any]) -> None:
        self.statistics = statistics

    def build_normalization_report(self) -> Dict[str, Any]:
        return {
            "timestamp": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "original_file": self.midi_data.get("metadata", {}).get("filename", "unknown"),
            "modifications": self.modifications,
            "warnings": self.warnings,
            "recommendations": self.recommendations,
            "statistics": self.statistics or {},
        }

