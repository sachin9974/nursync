# Policy-as-Code Catalog Foundation

## Included
- Pure declarative catalog for stable policy identifiers and explicit role lists.
- Duplicate IDs and malformed definitions are rejected.
- Unknown policies, missing principals, and unlisted roles fail closed.
- Returned policy metadata is immutable.

## Mandatory security boundary
This catalog is **not an authorization system**. It is suitable only for consistent client-side presentation decisions and future policy metadata organization. A browser can be modified or bypassed. Every read and write must continue to be authorized independently by Supabase Row Level Security and trusted backend checks.

Do not use this catalog to grant access to patient records, staff documents, attendance, invitations, approvals, or any other protected resource. Do not replace existing role checks or database policies with it.

## Deliberately not changed
- Existing eight-role application allowlist and role menus.
- Supabase policies, functions, grants, or schema.
- Edge Functions, invitation and approval workflows.
- Patient or staff data flows.

## Next steps before adoption
Define policy identifiers against the approved role/action matrix, review them with hospital workflow owners, and verify each policy against backend RLS. Only then consider using the catalog for UI consistency; backend enforcement remains authoritative.
