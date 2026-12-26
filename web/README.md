# The web door

This folder holds the landing page (`public/`), the steps for an AI agent (`public/llms.txt`) and the MCP server over HTTP (`api/mcp.ts`). The tools are the same as in the local server in `../mcp`. There is no login, no cookie and no database. See [What is logged](#what-is-logged).

## Run it on your computer

You need Node 24.2 or later. This folder has no dependency of its own.

```
npm ci --prefix ../mcp
npm run dev
```

Open http://localhost:3000 for the page. Connect an MCP client to http://localhost:3000/mcp. Set `PORT` to use another port. The server listens on 127.0.0.1 only.

`npm test` runs the tests. `npm run typecheck` checks the types.

## Deploy it on Vercel

1. Make a project from this repository.
2. Set the Root Directory to `web`. Keep "Include source files outside of the Root Directory in the Build Step" on.
3. Leave the build settings empty. `vercel.json` sets them.
4. Add one rate limit rule in the Vercel Firewall for the paths `/mcp` and `/api/mcp`. The code has no rate limit, because it stores nothing. Hosted agents can share one IP address, so do not set the limit too low.
5. After the deploy, connect a client and call each tool one time. If a tool says "is not installed", a file did not get into the function.

`vercel.json` copies the `.ts` files of `../mcp/src` into the function, and Node runs them as they are. Do not add `typescript` to `package.json` here: the Vercel builder can then rename the imports, and the tools do not load.

## When the page changes

The content security policy allows files from `public/` and the inline script and style blocks that it has a hash for. After a change to an inline block, run:

```
npm run csp
```

This writes the new hashes to `vercel.json`. The deploy stops if they are old. The policy blocks `style="..."` and `onclick="..."` attributes and every request to another site. The frames of the X posts are the one exception. The local server sends the same policy, so you see a problem before the deploy.

## Limits

| Limit | Value |
|---|---|
| Body | 64 KB, counted on the bytes that arrive |
| Time | 5 seconds for a request, 10 seconds for the function |
| Messages | One for each request. A batch gets an error |
| Methods | POST. GET and DELETE get 405, because there is no stream and no session |

## What is logged

Our code writes one line for each tool call: the tool name and `ok` or `error`. It never writes the arguments. Vercel also keeps its own request logs, and we do not control what they hold.

## What it costs

A call uses about 0.5 to 1.5 ms of CPU (measured on a laptop, 2026-12-24, after the first call). One client that connects and makes one call sends about 5 requests.

The Hobby plan includes 1 million function calls and 4 hours of CPU each month. At these numbers the count of calls runs out first, after about 200,000 such visits (estimate). If a Hobby team goes over, Vercel can pause the page too. On Pro, 1 million calls cost 0.60 USD plus CPU and memory. Prices were read on 2026-12-24 from the [Vercel pricing page](https://vercel.com/docs/functions/usage-and-pricing). The Usage page of your Vercel team shows the real numbers.
