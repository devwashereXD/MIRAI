"""MIRAI YouTube Agent — video planning, studio rendering, and scheduling."""

import json
import os
from typing import List, Dict, Any, Optional
from .base import BaseAgent


class YouTubeAgent(BaseAgent):
    """Agent role: agent_yt — plans videos, renders via video studio, schedules uploads."""

    def __init__(self):
        super().__init__(role="agent_yt", allowed_skills=["yt-dlp", "ffmpeg", "auto-editor", "faster-whisper"])

    def plan_video(self, topic: str, platforms: List[str]) -> dict:
        """Plan a video about a topic for the given platforms.

        Returns a plan dict with stage, preset, and required approvals.
        """
        plan = {
            "topic": topic,
            "platforms": platforms,
            "stages": [
                {"stage": "research", "preset": "research"},
                {"stage": "script", "preset": "script"},
                {"stage": "render", "preset": "1080p60"},
                {"stage": "audit", "preset": "audio_check"},
            ],
            "privacy_default": "private",
        }
        return {"ok": True, "plan": plan}

    def render_master(self, project_id: str, preset: str) -> dict:
        """Render a master video via the video studio pipeline.

        Enqueues a video_job and returns the job id for status tracking.
        """
        from BACKEND.mirai_video_studio import enqueue_studio_job
        from BACKEND import BASE_DIR

        db_path = os.path.join(BASE_DIR, "mirai_video_studio.db")

        # Default payload for render
        payload = {
            "project_id": project_id,
            "preset": preset,
            "action": "render_master",
        }

        job = enqueue_studio_job(db_path, project_id, "render", preset, payload)
        return {"ok": True, "job": job}

    def schedule_upload(
        self, project_id: str, video_path: str, title: str, scheduled_at: str
    ) -> dict:
        """Schedule a video upload.

        Always sets privacyStatus="private" or scheduled.
        Requires CONFIRM_WRITE approval before execution.
        """
        # This action requires CONFIRM_WRITE approval — the caller must
        # obtain an approval_id via require_approval() before proceeding.
        # The actual upload scheduling is an external pipeline step.
        return {
            "ok": True,
            "project_id": project_id,
            "video_path": video_path,
            "title": title,
            "scheduled_at": scheduled_at,
            "privacyStatus": "private",
            "note": "CONFIRM_WRITE approval required before execution",
        }