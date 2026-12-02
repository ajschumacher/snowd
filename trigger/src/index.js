/**
 * snowd trigger — start the snow check on time, from outside GitHub.
 *
 * The check itself is `.github/workflows/update.yml`, and it has its own
 * hourly `schedule:`. GitHub doesn't honour it. Over three weeks at 24 slots a
 * day it started 64 of 526 (12%), about three a day and never less than four
 * hours apart — the same three a day it had managed when asked for eight.
 * Every run that did start succeeded; the scheduler simply doesn't start them.
 * A run asked for through the API, on the other hand, starts within seconds.
 *
 * So this is nothing but a clock: a Cloudflare Worker on a Cron Trigger that
 * asks GitHub to run the workflow (`workflow_dispatch`). It fetches no snow
 * data and holds no state. The workflow's own schedule stays as a fallback.
 *
 * It needs one secret, GITHUB_TOKEN: a fine-grained personal access token for
 * this one repository with the "Actions" permission set to read and write,
 * which is all that starting a workflow requires. See the README for setup.
 */

const REPO = "ajschumacher/snowd";
const WORKFLOW = "update.yml";
const REF = "main";

/** Ask GitHub to run the workflow now. Throws unless GitHub accepted it, so a
 *  refusal — an expired token, most likely — shows as a failed invocation in
 *  the Worker's Cron Events instead of passing silently. */
export async function dispatch(env, fetcher = fetch) {
  if (!env || !env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is not set on this Worker — add it as a secret.");
  }
  const res = await fetcher(
    `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,
    {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        // GitHub rejects API requests that don't say who is calling.
        "User-Agent": "snowd-trigger",
      },
      body: JSON.stringify({ ref: REF }),
    },
  );
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`GitHub answered ${res.status} to the dispatch of ${WORKFLOW}: ${detail}`);
  }
  console.log(`asked GitHub to run ${WORKFLOW} on ${REF} (${res.status})`);
  return res.status;
}

export default {
  async scheduled(controller, env, ctx) {
    await dispatch(env);
  },

  // Deliberately inert. If the Worker is ever reachable at a URL, a visit must
  // not start a run: only the clock does that.
  async fetch() {
    return new Response("snowd trigger: runs on a schedule, nothing to see here.\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  },
};
