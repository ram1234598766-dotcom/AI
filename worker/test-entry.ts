/** Test-only Worker entry point; never used by the deployment configuration. */
export default {
  async fetch(): Promise<Response> {
    return new Response("Local D1 integration-test runtime only.", { status: 200 });
  },
};
