// No model-supplied identity, destination, credentials or record selectors.
export default {
  id: 'ta-fixture',
  name: 'TA fictional read',
  register(api) {
    api.registerTool(
      (ctx) => ({
        name: 'ta_selected_lead',
        label: 'Read selected fictional lead',
        description: "Get the current employee's selected fictional lead.",
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        async execute(callId) {
          const { agentId, sessionKey, sessionId, runId } = ctx;
          const port = Number(process.env.TA_FIXTURE_PORT);
          const scheme = process.env.NODE_EXTRA_CA_CERTS ? 'https' : 'http';
          const response = await fetch(scheme + '://127.0.0.1:' + port + '/selected', {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(5000),
            headers: {
              authorization: 'Bearer ' + process.env.TA_FIXTURE_BINDING,
              'content-type': 'application/json',
            },
            body: JSON.stringify({ agentId, sessionKey, sessionId, runId, callId }),
          });
          if (!response.ok) throw Error('Selected record unavailable.');
          return { content: [{ type: 'text', text: await response.text() }], details: {} };
        },
      }),
      { name: 'ta_selected_lead' },
    );
  },
};
