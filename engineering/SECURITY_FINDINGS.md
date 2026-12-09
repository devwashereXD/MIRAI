# Security Findings Summary

| Severity | Finding | Status |
|---|---|---|
| High | FastAPI is loopback-only by default; optional shared bearer enables remote access but has no user identity/tenant isolation; Docker binds `0.0.0.0` | Open; do not expose publicly; add per-user authorization and durable controls |
| High | Cloud NIM endpoint lacks durable rate limiting/per-user spend budgets | Open; Turnstile added, insufficient alone |
| High | Shared SQLite thread memory has no authenticated user boundary | Open; no public multi-user hosting |
| Medium | Prompt injection can influence allowed model tools; model compliance is not a security boundary | Partially mitigated by permissions/allowlists/confirmation; broader adversarial cases open |
| Medium | Custom domain must be added in Turnstile parent/hostname allowlists | Open until domains configured |
| Informational | No Git history exists in source bundle; Gitleaks covered filtered working files only | Not available |

Reproduction steps, root causes, lessons, and evidence are in `docs/SECURITY_AUDIT.md`.
