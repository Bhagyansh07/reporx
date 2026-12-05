"""SQLAlchemy models.

Importing this package registers every table on `Base.metadata`, which is what
Alembic autogenerate and the DDL tests read.

Table count: 23 (tenancy 3, work 4, runs 4, security 4, providers 4, evidence 4).
"""

from app.models.evidence import AuditEvent, Bundle, ProofReport, Trace
from app.models.provider import ApiCall, ApiSlot, LlmUsage, ProviderKey
from app.models.run import Approval, Run, RunEvent, RunNode
from app.models.security import DependencyVerdict, Scan, SecurityFinding, SecurityPolicy
from app.models.tenancy import Membership, Profile, Tenant
from app.models.work import ConstitutionRule, Project, ProjectImport, SpecDocument

__all__ = [
    "ApiCall",
    "ApiSlot",
    "Approval",
    "AuditEvent",
    "Bundle",
    "ConstitutionRule",
    "DependencyVerdict",
    "LlmUsage",
    "Membership",
    "Profile",
    "Project",
    "ProjectImport",
    "ProofReport",
    "ProviderKey",
    "Run",
    "RunEvent",
    "RunNode",
    "Scan",
    "SecurityFinding",
    "SecurityPolicy",
    "SpecDocument",
    "Tenant",
    "Trace",
]
