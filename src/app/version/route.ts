// The commit this deployment was built from, for `matine-live` (~/.local/bin) to tell
// when a push has reached production. Prerendered at build time: every Vercel deployment
// bakes in its own VERCEL_GIT_COMMIT_SHA, so the CDN copy can never outlive its deploy.
export const dynamic = "force-static";

export function GET() {
  return Response.json({
    sha: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    env: process.env.VERCEL_ENV ?? null,
  });
}
