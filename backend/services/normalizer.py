"""
Normalization service pipeline.
"""

import logging
import time
from copy import deepcopy
from typing import Any, Dict, List, Optional

from backend.domain.rules import default_rules
from backend.domain.rules.base import NormalizationRule
from backend.reports.statistics import build_performance_statistics
from backend.services.reporting import ReportBuilder

logger = logging.getLogger("midi_player.services.normalizer")


class NormalizationService:
    def __init__(self, rules: Optional[List[NormalizationRule]] = None) -> None:
        self.rules = rules or default_rules()

    def normalize(self, midi_data: Dict[str, Any], options: Dict[str, Any]) -> Dict[str, Any]:
        normalized = deepcopy(midi_data)
        normalized.setdefault("tracks", [])
        report_builder = ReportBuilder(normalized)

        start = time.perf_counter()
        for rule in self.rules:
            if rule.should_apply(options):
                rule.apply(normalized, options, report_builder)

        normalized.setdefault("metadata", {})["is_normalized"] = True
        report_builder.set_statistics(build_performance_statistics(normalized))

        duration_ms = round((time.perf_counter() - start) * 1000, 2)
        logger.info("normalization_complete", extra={"duration_ms": duration_ms})

        return {
            "midi_data": normalized,
            "report": report_builder.build_normalization_report(),
            "success": True,
        }


normalizer_service = NormalizationService()


def normalize_midi(midi_data: Dict[str, Any], options: Dict[str, Any]) -> Dict[str, Any]:
    return normalizer_service.normalize(midi_data, options)

