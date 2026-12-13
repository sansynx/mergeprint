import { MAX_PRS, RETENTION_DAYS } from "./public/common.js";

export function discovery(path, origin) {
  if (path === "/robots.txt")
    return new Response(
      "User-agent: *\nAllow: /\nSitemap: " + origin + "/sitemap.xml\n",
    );
  if (path === "/llms.txt")
    return new Response(`# Mergeprint

> Public reports of GitHub pull requests opened in other people's and organizations' repositories

- [Look up a GitHub contributor](${origin}/)
- [Read-only API description](${origin}/openapi.json)

Replace {login} with a GitHub username

- GET ${origin}/{login} returns HTML
- GET ${origin}/api/{login} returns a saved JSON report
- GET ${origin}/card/{login}.png returns the social image

Reports expire after ${RETENTION_DAYS} days from the last successful lookup

A person can request fresh stats after 24 hours using the verification prompt on the site
Do not automate verification or retry a missing report
Read-only requests never initiate lookups

Use updated and expiresAt (Unix milliseconds) when citing a snapshot and link to the HTML report
Counts cover up to the newest ${MAX_PRS.toLocaleString("en-US")} external public pull requests by creation time
Open includes drafts and closed excludes merges
Repositories counts distinct targets
Rows are ordered by merge, closure or opening date, newest first
`);
  if (path === "/openapi.json") {
    const integer = { type: "integer", minimum: 0 };
    const timestamp = {
      type: "integer",
      format: "int64",
      description: "Unix milliseconds",
    };
    const schema = {
      type: "object",
      required: ["login", "updated", "expiresAt", "total", "counts", "rows"],
      properties: {
        login: { type: "string" },
        updated: timestamp,
        expiresAt: timestamp,
        total: { ...integer, maximum: MAX_PRS },
        available: integer,
        counts: {
          type: "object",
          properties: {
            merged: integer,
            open: integer,
            closed: integer,
            repositories: integer,
          },
        },
        rows: {
          type: "array",
          maxItems: MAX_PRS,
          items: {
            type: "object",
            properties: {
              repo: { type: "string" },
              number: { type: "string" },
              title: { type: "string" },
              state: { type: "string", enum: ["merged", "open", "closed"] },
              created: { type: "string", format: "date-time" },
              date: { type: "string", format: "date-time" },
            },
          },
        },
      },
    };
    return Response.json({
      openapi: "3.1.0",
      info: { title: "Mergeprint saved reports", version: "1.0.0" },
      servers: [{ url: origin }],
      paths: {
        "/api/{login}": {
          get: {
            operationId: "readSavedReport",
            summary: "Read an existing public GitHub contribution report",
            parameters: [
              {
                name: "login",
                in: "path",
                required: true,
                schema: { type: "string", minLength: 1, maxLength: 39 },
              },
            ],
            responses: {
              200: {
                description: "Public snapshot",
                content: { "application/json": { schema } },
              },
              404: { description: "No saved report" },
              422: { description: "Organization account" },
              503: { description: "Report store unavailable" },
            },
          },
        },
      },
    });
  }
}
