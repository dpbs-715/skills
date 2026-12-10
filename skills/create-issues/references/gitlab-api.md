# GitLab CLI host checks

Start with the verified HTTP(S) project URL. Its authority is the domain or IP
and any explicit web port, without the scheme or path. An SSH clone port is not
a web port. Use the full project URL with `--repo` on Issue and MR commands.

Before authentication, check whether any API destination overrides (such as
`GITLAB_API_HOST` or the per-host `api_host` and `api_protocol` settings) would
change the intended endpoint. Do not send requests to an unverified endpoint.
Run `glab auth status --hostname "<authority>"`, keeping any explicit port.
Confirm the reported REST API endpoint matches the resolved scheme, host, and
port. Reuse an unchanged verified result. An invalid `glab api` argument is not
an authentication failure.

Prefer normal `glab` commands. For a required raw API operation:

- Use `glab api --hostname "<authority>"` when the installed version accepts
  that authority. Keep the explicit flag for hosts without a port. If support
  for a port is uncertain, check with a read-only request, never a write.
- Some versions (including `glab 1.114.0`) reject `host:port` for `glab api`
  with `invalid hostname` before sending a request. In that case, omit
  `--hostname` only from a checkout that `glab` selects as the exact intended
  project. Never strip the port or use the default host.

Before using checkout context, also verify the selected remote and any host or
repository overrides (for example `GITLAB_HOST`/`GITLAB_URI`, `GITLAB_REPO`,
and `REMOTE_ALIAS` or `remote_alias`). A checkout of a different fork is not a
match. If the local selection is ambiguous or conflicts with the intended
destination, stop before making an inferred request.

From the same verified checkout and environment, use `glab auth status` without
`--hostname` to confirm the inferred REST endpoint. Use
`glab repo view --output json` without a repository override to confirm the
inferred project's `web_url` (including scheme, host, port and full path) and
ID against the intended project. Stop if either check fails or cannot confirm
the destination. Then run e.g.
`glab api --method GET 'projects/<verified-project-id>'` in that same context.

Use the verified project ID or URL-encoded full path in project endpoints.
Use `--method GET` for REST lookups in preflight and previews. Recheck the
destination if the checkout, remotes, or overrides change.
