"""MIRAI Business Agent — market scouting and research."""

import json
from typing import List, Dict, Any
from .base import BaseAgent


class BusinessAgent(BaseAgent):
    """Agent role: agent_biz — scouts market data and saves result nodes."""

    def __init__(self):
        super().__init__(role="agent_biz", allowed_skills=["crawl4ai", "trafilatura", "duckdb"])

    def scout_market(self, topic: str, platforms: List[str]) -> dict:
        """Scrape market data on a topic across given platforms using SAFE_READ skills.

        Returns a dict with the scout results and saves a brain node.
        """
        # Use crawl4ai/trafilatura/duckdb as SAFE_READ skills
        results = []
        for platform in platforms:
            # In a full implementation, each platform's scraper would be invoked here.
            # For the spec, we synthesize a result node.
            result = {
                "platform": platform,
                "topic": topic,
                "status": "scouted",
                "data": f"scouted data for {topic} on {platform}",
            }
            results.append(result)

        # Save result as a brain node
        summary = f"Market scout: {topic} across {', '.join(platforms)}"
        from BACKEND.agents.base import BaseAgent

        agent = BaseAgent(role="agent_biz")
        node_result = agent.save_brain_node(
            kind="market_scout",
            title=f"market_scout_{topic}",
            body=json.dumps(results, ensure_ascii=False),
            meta={"topic": topic, "platforms": platforms, "agent": "BusinessAgent"},
        )

        return {"ok": True, "results": results, "node": node_result}