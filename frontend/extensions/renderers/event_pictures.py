"""
Write the events' fitted pictures. See extensions/event_pictures.py.
"""

import logging
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from ursus.config import config
from ursus.context_processors import Context
from ursus.renderers import Renderer

from extensions.event_pictures import write

logger = logging.getLogger(__name__)


class EventPicturesRenderer(Renderer):
    def render(self, context: Context, changed_files: set[Path] | None = None) -> set[Path]:
        events = context["EVENTS"]
        pics = {
            event["pic"]["card"]: event["pic"]
            for event in [*events["dated"], *events["annual"], *events["past"]]
            if event["pic"]["kind"] == "picture"
        }
        with ThreadPoolExecutor(4) as pool:
            written = [path for paths in pool.map(lambda p: write(p, config.output_path), pics.values()) for path in paths]
        logger.info("Event pictures: %d events, %d files", len(pics), len(written))
        return {path.relative_to(config.output_path) for path in written}
