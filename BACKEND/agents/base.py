"""MIRAI Agent base class with skill loading and CONFIRM_WRITE gating."""

import json
import os
from pathlib import Path
from typing import List, Optional, Dict, Any

_PROJECT_ROOT = Path(__file__).resolve().parents[2]


class BaseAgent:
    """Base agent with role, skill loading, and CONFIRM_WRITE safety gating."""

    def __init__(self, role: str, allowed_skills: Optional[List[str]] = None):
        self.role = role
        self.allowed_skills = allowed_skills or []
        # Manifest is at project root skills/manifest.json
        self.manifest_path = str(_PROJECT_ROOT / "skills" / "manifest.json")

    def load_skills(self, manifest_path: str = None) -> List[Dict[str, Any]]:
        """Load the curated skills manifest.

        Returns the list of repo entries from skills/manifest.json.
        """
        mpath = self.manifest_path if self.manifest_path else manifest_path
        if not os.path.isabs(mpath):
            mpath = os.path.join(os.getcwd(), mpath)
        with open(mpath, encoding="utf-8") as f:
            data = json.load(f)
        return data.get("repos", [])

    def run_skill(
        self, skill_id: str, args: dict, approval_id: Optional[str] = None
    ) -> dict:
        """Run a skill by id, with CONFIRM_WRITE gate.

        If the skill's safety_tier is CONFIRM_WRITE, approval_id must be provided
        and the approval must be resolved (approved=True) via the gate.
        Returns the skill's result dict.
        """
        repos = self.load_skills(self.manifest_path)
        skill = None
        for r in repos:
            if r.get("id") == skill_id:
                skill = r
                break

        if skill is None:
            return {"ok": False, "error": f"Skill '{skill_id}' not found in manifest."}

        safety_tier = skill.get("safety_tier", "SAFE_READ")

        # CONFIRM_WRITE gate: reject unless explicitly approved
        if safety_tier == "CONFIRM_WRITE":
            if approval_id is None:
                return {
                    "ok": False,
                    "error": f"Skill '{skill_id}' requires CONFIRM_WRITE approval. Provide approval_id.",
                }
            # Verify the approval was resolved as approved
            from BACKEND.gate import get_approval
            approval = get_approval(approval_id)
            if approval.get("status") != "approved":
                return {
                    "ok": False,
                    "error": f"Skill '{skill_id}' not approved. Approval status: {approval.get('status')}",
                }

        # Simulate skill execution (in real usage, this would invoke the actual tool)
        # For now, return a metadata envelope
        return {
            "ok": True,
            "skill_id": skill_id,
            "role": skill.get("role"),
            "safety_tier": safety_tier,
            "result": f"executed {skill_id} with args {json.dumps(args, ensure_ascii=False)}",
        }

    def save_brain_node(
        self, kind: str, title: str, body: str, meta: Optional[dict] = None
    ) -> dict:
        """Save a brain node via mirai_brain_store.

        Delegates to the MiraiBrainStore.create_node method.
        """
        from BACKEND.mirai_brain_store import MiraiBrainStore

        store = MiraiBrainStore()
        result = store.create_node(kind=kind, title=title, body=body, meta_json=meta or {})
        return {"ok": True, "result": result}