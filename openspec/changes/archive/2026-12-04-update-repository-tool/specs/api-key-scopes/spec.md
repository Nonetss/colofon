## MODIFIED Requirements

### Requirement: Permissions on the documentation MCP

For a request authenticated with a limited key, the documentation MCP SHALL list and serve only the documentation tools and the tools whose permission the key holds, and its instructions SHALL describe only those tools. A tool the key lacks SHALL be absent from `tools/list`, and calling it SHALL fail as an unknown tool. `POST /mcp/notices` SHALL answer a key without `notices:read` with no notices.

| Tools | Permission |
| --- | --- |
| `repositories`, `index`, `search`, `read`, `entity`, `skills`, `skill` | always |
| `my_repositories`, `add_repository`, `update_repository`, `sync` | `repositories:manage` |
| `list_files`, `read_files`, `commit_files` | `content:edit` |
| `notices`, `notices_sent` | `notices:read` |
| `notify`, `notice_reply`, `notice_withdraw` | `notices:send` |
| `secrets`, `request` | `secrets:use` |
| `ssh_servers`, `ssh_credentials`, `ssh` | `ssh:run` |
| `ssh_save_server`, `ssh_delete_server`, `ssh_save_group`, `ssh_delete_group` | `ssh:manage` |
| `apis`, `api_operations`, `api_operation`, `api_call`, `api_upload` | `apis:call` |
| `api_save`, `api_document`, `api_delete` | `apis:manage` |
| `mcp_servers`, `mcp_tools`, `mcp_call` | `mcp:call` |
| `mcp_config`, `mcp_save_config` | `mcp:configure` |

The tools that already depend on the server's configuration (secrets enabled, hosted MCP runner configured, the user being an admin) SHALL keep depending on it as well.

#### Scenario: Key without SSH

- **WHEN** a limited key without `ssh:run` or `ssh:manage` lists the MCP's tools
- **THEN** no SSH tool SHALL be listed and the instructions SHALL NOT mention SSH

#### Scenario: Key that can read but not send notices

- **WHEN** a limited key with `notices:read` but without `notices:send` lists the MCP's tools
- **THEN** `notices` and `notices_sent` SHALL be listed and `notify`, `notice_reply` and `notice_withdraw` SHALL NOT

#### Scenario: Documentation-only key

- **WHEN** a limited key with no permission lists the MCP's tools
- **THEN** only `repositories`, `index`, `search`, `read`, `entity`, `skills` and `skill` SHALL be listed
